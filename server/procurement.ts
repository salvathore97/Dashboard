import crypto from 'node:crypto';
import { db } from './db.js';
import { getDecryptedConnectionsByType } from './vault.js';
import { generateHermesReply } from './crm.js';

export interface ScrapedProduct {
  source: 'amazon' | 'aliexpress';
  title: string;
  price: string;
  rating: string;
  url: string;
}

export interface ProcurementRecord {
  id: string;
  product_query: string;
  quantity: number;
  target_budget: number;
  source: string;
  agent_profile: string;
  status: string;
  current_step?: string;
  selected_product_url?: string;
  results_json: string;
  agent_recommendation: string;
  approved_by: string;
  created_at: string;
  updated_at: string;
}

export function listProcurementRequests(): ProcurementRecord[] {
  const rawDb = db.getRawDb();
  if (!rawDb) return [];
  const stmt = rawDb.prepare(`SELECT * FROM procurement_requests ORDER BY created_at DESC LIMIT 50`);
  const list: ProcurementRecord[] = [];
  while (stmt.step()) {
    list.push(stmt.getAsObject() as unknown as ProcurementRecord);
  }
  stmt.free();
  return list;
}

export function getProcurementRequest(id: string): ProcurementRecord | null {
  const rawDb = db.getRawDb();
  if (!rawDb) return null;
  const stmt = rawDb.prepare(`SELECT * FROM procurement_requests WHERE id = ?`);
  stmt.bind([id]);
  let row: ProcurementRecord | null = null;
  if (stmt.step()) {
    row = stmt.getAsObject() as unknown as ProcurementRecord;
  }
  stmt.free();
  return row;
}

async function runApifyActor(actorId: string, token: string, input: any): Promise<{ items: any[]; error?: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 65000);
  try {
    const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&limit=12&maxItems=12`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(input),
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { items: [], error: `Apify HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    const data = await res.json().catch(() => []);
    return { items: Array.isArray(data) ? data : [] };
  } catch (err: any) {
    clearTimeout(timeoutId);
    return { items: [], error: err?.name === 'AbortError' ? 'Apify timeout (>45s)' : err?.message };
  }
}

export async function searchProductsViaApify(
  query: string,
  source: 'amazon' | 'aliexpress' | 'both'
): Promise<{ items: ScrapedProduct[]; apifyConfigured: boolean; error?: string }> {
  const apifyConn = getDecryptedConnectionsByType('apify')[0];
  if (!apifyConn || !apifyConn.secret) {
    return { items: [], apifyConfigured: false };
  }

  // Optional custom actor IDs stored in conn.model as "amazonActor|aliexpressActor"
  const [customAmazon, customAli] = (apifyConn.model || '').split('|').map((s) => s.trim());
  const amazonActor = customAmazon || 'junglee~free-amazon-product-scraper';
  const aliActor = customAli || 'epctex~aliexpress-scraper';

  const items: ScrapedProduct[] = [];
  const errors: string[] = [];

  if (source === 'amazon' || source === 'both') {
    const { items: rawAmz, error } = await runApifyActor(amazonActor, apifyConn.secret, {
      categoryUrls: [{ url: `https://www.amazon.com/s?k=${encodeURIComponent(query)}` }],
      maxItemsPerStartUrl: 12,
      maxSearchPagesPerKeyword: 3,
      scrapeProductDetails: false,
    });
    if (error) errors.push(`Amazon: ${error}`);
    for (const r of rawAmz.slice(0, 8)) {
      let priceStr = 'N/D';
      if (r.price && typeof r.price === 'object' && r.price.value !== undefined) {
        const num = Number(r.price.value);
        priceStr = `${r.price.currency || '$'}${Number.isFinite(num) ? num.toFixed(2) : r.price.value}`;
      } else if (r.price !== null && r.price !== undefined) {
        const num = Number(r.price);
        priceStr = Number.isFinite(num) ? `$${num.toFixed(2)}` : String(r.price);
      } else if (r.priceText) {
        priceStr = String(r.priceText);
      }
      const directUrl =
        r.url ||
        r.productUrl ||
        (r.asin ? `https://www.amazon.com/dp/${r.asin}` : `https://www.amazon.com/s?k=${encodeURIComponent(query)}`);
      items.push({
        source: 'amazon',
        title: String(r.title || r.name || query).slice(0, 120),
        price: priceStr,
        rating: String(r.stars ?? r.rating ?? '--'),
        url: String(directUrl),
      });
    }
  }

  if (source === 'aliexpress' || source === 'both') {
    const { items: rawAli, error } = await runApifyActor(aliActor, apifyConn.secret, {
      searchTerms: [query],
      maxItems: 8,
    });
    if (error) errors.push(`AliExpress: ${error}`);
    for (const r of rawAli.slice(0, 8)) {
      items.push({
        source: 'aliexpress',
        title: String(r.title || r.subject || r.name || query).slice(0, 120),
        price: String(r.salePrice || r.price || r.minPrice || 'N/D'),
        rating: String(r.averageStar || r.rating || '--'),
        url: String(r.productUrl || r.url || `https://www.aliexpress.com/wholesale?SearchText=${encodeURIComponent(query)}`),
      });
    }
  }

  return { items, apifyConfigured: true, error: errors.length > 0 ? errors.join(' | ') : undefined };
}

export function createProcurementRequest(input: {
  product_query: string;
  quantity?: number;
  target_budget?: number;
  source?: 'amazon' | 'aliexpress' | 'both';
  agent_profile?: string;
}): ProcurementRecord {
  const rawDb = db.getRawDb();
  if (!rawDb) throw new Error('Database not initialized');
  const id = `proc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();

  rawDb.run(
    `INSERT INTO procurement_requests (
      id, product_query, quantity, target_budget, source, agent_profile, status, current_step, results_json, agent_recommendation, approved_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'searching', 'apify', '[]', '', '', ?, ?)`,
    [
      id,
      input.product_query.trim(),
      Number(input.quantity) || 1,
      Number(input.target_budget) || 0,
      input.source || 'both',
      (input.agent_profile || 'marcos').trim(),
      now,
      now,
    ]
  );
  db.persist();

  void processProcurementInBackground(id);
  return getProcurementRequest(id)!;
}

async function processProcurementInBackground(id: string) {
  const rawDb = db.getRawDb();
  if (!rawDb) return;
  const req = getProcurementRequest(id);
  if (!req) return;

  try {
    const { items, apifyConfigured } = await searchProductsViaApify(
      req.product_query,
      (req.source as any) || 'both'
    );

    // Move to Hermes analysis step
    rawDb.run(
      `UPDATE procurement_requests SET current_step = 'hermes', results_json = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(items), new Date().toISOString(), id]
    );
    db.persist();

    const itemsSummary =
      items.length > 0
        ? items.map((it, i) => `${i + 1}. [${it.source.toUpperCase()}] ${it.title} | Precio: ${it.price} | Rating: ${it.rating}`).join('\n')
        : apifyConfigured
        ? 'Apify no devolvió resultados directos para esta búsqueda.'
        : 'Apify aún no está configurado en Bóveda & Conexiones.';

    const prompt = `Eres el especialista de compras (@${req.agent_profile}).
Necesidad de compra:
- Producto: ${req.product_query}
- Cantidad: ${req.quantity}
- Presupuesto objetivo: ${req.target_budget > 0 ? `$${req.target_budget}` : 'Sin límite definido'}
- Tiendas consultadas: ${req.source}

Resultados encontrados en Apify:
${itemsSummary}

Analiza costo unitario vs total, tiempo de envío estimado (Amazon vs AliExpress), y recomienda la mejor opción para aprobar e ingresar al ERP de Facturación.`;

    let { reply, provider } = await generateHermesReply([], prompt, req.agent_profile);
    if (provider === 'deterministic-fallback' || reply.includes('Launchpad AI listo')) {
      const priced = items
        .map((it) => ({ ...it, numPrice: Number(String(it.price).replace(/[^0-9.]/g, '')) }))
        .filter((it) => Number.isFinite(it.numPrice) && it.numPrice > 0)
        .sort((a, b) => a.numPrice - b.numPrice);
      const best = priced[0];
      reply = best
        ? `Análisis de @${req.agent_profile} (${items.length} opciones encontradas):\n• Mejor precio: ${best.title} (${best.price}, ★ ${best.rating})\n• Total estimado x${req.quantity}: $${(best.numPrice * req.quantity).toFixed(2)}\n• Listo para aprobar e ingresar al ERP.`
        : `Análisis de @${req.agent_profile}: Se encontraron ${items.length} opciones para "${req.product_query}". Revisa los enlaces arriba y aprueba la compra.`;
    }
    const now = new Date().toISOString();

    rawDb.run(
      `UPDATE procurement_requests SET status = 'pending_approval', current_step = 'done', results_json = ?, agent_recommendation = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(items), reply, now, id]
    );
    db.persist();
  } catch (err: any) {
    const now = new Date().toISOString();
    rawDb.run(
      `UPDATE procurement_requests SET status = 'failed', agent_recommendation = ?, updated_at = ? WHERE id = ?`,
      [err?.message || 'Error en búsqueda de compras', now, id]
    );
    db.persist();
  }
}

export function decideProcurementRequest(
  id: string,
  decision: 'approved' | 'rejected',
  username: string,
  selectedProductUrl = ''
): ProcurementRecord | null {
  const rawDb = db.getRawDb();
  if (!rawDb) return null;
  const existing = getProcurementRequest(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  rawDb.run(
    `UPDATE procurement_requests SET status = ?, approved_by = ?, selected_product_url = ?, updated_at = ? WHERE id = ?`,
    [decision, username, selectedProductUrl, now, id]
  );
  db.persist();
  db.logAudit(
    decision === 'approved' ? 'PROCUREMENT_APPROVED' : 'PROCUREMENT_REJECTED',
    `${username} ${decision === 'approved' ? 'aprobó' : 'rechazó'} compra: "${existing.product_query}" (x${existing.quantity})`
  );
  return getProcurementRequest(id);
}

export function deleteProcurementRequest(id: string): boolean {
  const rawDb = db.getRawDb();
  if (!rawDb) return false;
  rawDb.run(`DELETE FROM procurement_requests WHERE id = ?`, [id]);
  db.persist();
  return true;
}

export async function fetchErpLowStockProducts() {
  const erpConn = getDecryptedConnectionsByType('erp_insforge')[0];
  if (!erpConn || !erpConn.base_url || !erpConn.secret) {
    return { configured: false, products: [] };
  }

  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 7000);
    // Query salvathorefactos.producto ordered by stock/existencia ascending
    const res = await fetch(`${erpConn.base_url}/rest/v1/producto?select=*&limit=20`, {
      signal: controller.signal,
      headers: {
        apikey: erpConn.secret,
        Authorization: `Bearer ${erpConn.secret}`,
        'Accept-Profile': 'salvathorefactos',
      },
    });
    clearTimeout(t);
    if (!res.ok) {
      return { configured: true, products: [], error: `ERP HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => []);
    return { configured: true, products: Array.isArray(data) ? data : [] };
  } catch (err: any) {
    return { configured: true, products: [], error: err?.message || 'Error conectando al ERP' };
  }
}
