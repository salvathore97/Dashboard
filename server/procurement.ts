import crypto from 'node:crypto';
import { db } from './db.js';
import { getDecryptedConnectionsByType } from './vault.js';
import { generateHermesReply } from './crm.js';
import { notifyN8nApprovalNeeded } from './enterprise.js';

export interface ScrapedProduct {
  source: 'amazon' | 'aliexpress';
  title: string;
  price: string;
  rating: string;
  url: string;
}

export interface PriceHistoryEntry {
  id: string;
  query_key: string;
  product_title: string;
  source: string;
  unit_price: number;
  url: string;
  recorded_at: string;
}

export interface ProcurementRecord {
  id: string;
  product_query: string;
  quantity: number;
  target_budget: number;
  shipping_cost?: number;
  margin_pct?: number;
  idempresa?: number;
  source: string;
  agent_profile: string;
  status: string;
  current_step?: string;
  selected_product_url?: string;
  erp_order_code?: string;
  erp_sync_status?: string;
  results_json: string;
  agent_recommendation: string;
  approved_by: string;
  created_at: string;
  updated_at: string;
  price_history?: PriceHistoryEntry[];
}

function parseNumericPrice(priceStr: string): number {
  const num = Number(String(priceStr || '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : 0;
}

export function getPriceHistoryForQuery(query: string, limit = 15): PriceHistoryEntry[] {
  const rawDb = db.getRawDb();
  if (!rawDb) return [];
  const key = query.trim().toLowerCase();
  const stmt = rawDb.prepare(
    `SELECT * FROM price_history WHERE query_key = ? ORDER BY recorded_at DESC LIMIT ?`
  );
  stmt.bind([key, limit]);
  const list: PriceHistoryEntry[] = [];
  while (stmt.step()) {
    list.push(stmt.getAsObject() as unknown as PriceHistoryEntry);
  }
  stmt.free();
  return list;
}

function recordPriceHistory(query: string, items: ScrapedProduct[]): void {
  const rawDb = db.getRawDb();
  if (!rawDb || items.length === 0) return;
  const key = query.trim().toLowerCase();
  const now = new Date().toISOString();

  for (const it of items) {
    const num = parseNumericPrice(it.price);
    if (num <= 0) continue;
    const id = `ph-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    rawDb.run(
      `INSERT INTO price_history (id, query_key, product_title, source, unit_price, url, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, key, it.title.slice(0, 120), it.source, num, it.url, now]
    );
  }
  db.persist();
}

export function listProcurementRequests(): ProcurementRecord[] {
  const rawDb = db.getRawDb();
  if (!rawDb) return [];
  const stmt = rawDb.prepare(`SELECT * FROM procurement_requests ORDER BY created_at DESC LIMIT 50`);
  const list: ProcurementRecord[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as unknown as ProcurementRecord;
    row.price_history = getPriceHistoryForQuery(row.product_query, 10);
    list.push(row);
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
    row.price_history = getPriceHistoryForQuery(row.product_query, 10);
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
    return { items: [], error: err?.name === 'AbortError' ? 'Apify timeout (>65s)' : err?.message };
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
  shipping_cost?: number;
  margin_pct?: number;
  idempresa?: number;
  source?: 'amazon' | 'aliexpress' | 'both';
  agent_profile?: string;
}): ProcurementRecord {
  const rawDb = db.getRawDb();
  if (!rawDb) throw new Error('Database not initialized');
  const id = `proc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();

  rawDb.run(
    `INSERT INTO procurement_requests (
      id, product_query, quantity, target_budget, shipping_cost, margin_pct, idempresa, source, agent_profile, status, current_step, results_json, agent_recommendation, approved_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'searching', 'apify', '[]', '', '', ?, ?)`,
    [
      id,
      input.product_query.trim(),
      Number(input.quantity) || 1,
      Number(input.target_budget) || 0,
      Number(input.shipping_cost) || 0,
      input.margin_pct !== undefined ? Number(input.margin_pct) : 35,
      Number(input.idempresa) || 1,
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
    const previousHistory = getPriceHistoryForQuery(req.product_query, 5);
    const { items, apifyConfigured } = await searchProductsViaApify(
      req.product_query,
      (req.source as any) || 'both'
    );

    // Record new prices into price_history
    recordPriceHistory(req.product_query, items);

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

    const shipping = Number(req.shipping_cost) || 0;
    const margin = Number(req.margin_pct) || 35;

    const prompt = `Eres el especialista de compras (@${req.agent_profile}).
Necesidad de compra:
- Producto: ${req.product_query}
- Cantidad: ${req.quantity}
- Envío estimado: $${shipping}
- Margen objetivo de reventa: ${margin}%
- Presupuesto objetivo: ${req.target_budget > 0 ? `$${req.target_budget}` : 'Sin límite definido'}
- Historial previo encontrado: ${previousHistory.length > 0 ? `Sí (último registro: $${previousHistory[0].unit_price})` : 'Primera búsqueda'}

Resultados encontrados en Apify:
${itemsSummary}

Analiza costo unitario + envío, precio sugerido de venta con ${margin}% de margen y recomienda la mejor opción para aprobar e ingresar al ERP de Facturación.`;

    let { reply, provider } = await generateHermesReply([], prompt, req.agent_profile);
    if (provider === 'deterministic-fallback' || reply.includes('Launchpad AI listo')) {
      const priced = items
        .map((it) => ({ ...it, numPrice: parseNumericPrice(it.price) }))
        .filter((it) => it.numPrice > 0)
        .sort((a, b) => a.numPrice - b.numPrice);
      const best = priced[0];
      if (best) {
        const unitWithShip = best.numPrice + shipping / Math.max(1, req.quantity);
        const suggestedSale = unitWithShip * (1 + margin / 100);
        const histNote =
          previousHistory.length > 0
            ? `\n• Comparativa histórica: último precio $${previousHistory[0].unit_price.toFixed(2)} (${
                best.numPrice <= previousHistory[0].unit_price ? 'más barato o igual hoy' : 'más caro hoy'
              })`
            : '';
        reply = `Análisis de @${req.agent_profile} (${items.length} opciones encontradas):\n• Mejor precio: ${best.title} (${best.price}, ★ ${best.rating})\n• Costo unitario (con envío): $${unitWithShip.toFixed(2)} · Total x${req.quantity}: $${(unitWithShip * req.quantity).toFixed(2)}\n• Precio sugerido de venta (+${margin}%): $${suggestedSale.toFixed(2)}${histNote}\n• Listo para aprobar y enviar al ERP.`;
      } else {
        reply = `Análisis de @${req.agent_profile}: Se encontraron ${items.length} opciones para "${req.product_query}". Revisa los enlaces arriba y aprueba la compra.`;
      }
    }

    const now = new Date().toISOString();
    rawDb.run(
      `UPDATE procurement_requests SET status = 'pending_approval', current_step = 'done', results_json = ?, agent_recommendation = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(items), reply, now, id]
    );
    db.persist();
    notifyN8nApprovalNeeded({
      event: 'procurement.pending_approval',
      id,
      title: `Cotización: ${req.product_query} (x${req.quantity})`,
      summary: reply.slice(0, 600),
    }).catch(() => {});
  } catch (err: any) {
    const now = new Date().toISOString();
    rawDb.run(
      `UPDATE procurement_requests SET status = 'failed', agent_recommendation = ?, updated_at = ? WHERE id = ?`,
      [err?.message || 'Error en búsqueda de compras', now, id]
    );
    db.persist();
  }
}

function inferBrandFromTitle(title: string): string {
  const cleaned = String(title || '')
    .replace(/[^A-Za-z0-9\s-]/g, ' ')
    .trim()
    .split(/\s+/)[0];
  if (!cleaned || cleaned.length < 2) return 'Generico';
  return cleaned.slice(0, 32);
}

async function erpApiJson(
  origin: string,
  secret: string,
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: any
): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(`${origin}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(10000),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data?.ok !== false, status: res.status, data };
}

async function sendApprovedPurchaseToErp(
  req: ProcurementRecord,
  selectedItem: ScrapedProduct | null,
  shippingCost: number,
  marginPct: number,
  idempresa: number,
  erpOpts?: { codproveedor?: string; familia?: string; marca?: string }
): Promise<{ ok: boolean; orderCode?: string; message: string }> {
  const unitBase = selectedItem ? parseNumericPrice(selectedItem.price) : 0;
  const qty = Math.max(1, Number(req.quantity) || 1);
  const unitWithShip = Number((unitBase + shippingCost / qty).toFixed(2));
  const effectiveUnitCost = unitWithShip > 0 ? unitWithShip : Number(req.target_budget || 1);
  const salePrice = Number((effectiveUnitCost * (1 + marginPct / 100)).toFixed(2));
  const prodDesc = (selectedItem?.title || req.product_query).slice(0, 140);

  // 1. Si hay ERP Empresa API (sg_live_*), ejecutar el flujo oficial de 5 pasos:
  //    Proveedor -> Familia -> Marca -> Producto (stock) -> Orden de Compra
  const companyApis = getDecryptedConnectionsByType('erp_company_api');
  if (companyApis.length > 0) {
    try {
      for (const conn of companyApis) {
        const origin = normalizeErpApiOrigin(conn.base_url);
        const empCall = await erpApiJson(origin, conn.secret, '/api/v1/erp/empresa');
        if (!empCall.ok) continue;

        const empId = Number(empCall.data?.empresa?.idempresa);
        if (idempresa && empId && empId !== idempresa && companyApis.length > 1) {
          continue;
        }
        const perms: string[] = Array.isArray(empCall.data?.permisos) ? empCall.data.permisos : [];
        const canWriteCompras = perms.includes('*') || perms.includes('write:compras');
        const canWriteProductos = perms.includes('*') || perms.includes('write:productos');
        const canWriteProveedores = perms.includes('*') || perms.includes('write:proveedores');

        if (!canWriteCompras) {
          return {
            ok: false,
            message: `La llave de ${empCall.data?.empresa?.nombre || `Empresa #${empId}`} es solo lectura (sin permiso write:compras).`,
          };
        }

        const empName = empCall.data?.empresa?.nombre || `Empresa #${empId}`;

        // PASO 1: Proveedor (buscar o crear)
        let codproveedor = (erpOpts?.codproveedor || '').trim();
        if (!codproveedor) {
          const sourceHint = (selectedItem?.source || req.source || 'amazon').toLowerCase();
          const defaultProvName = sourceHint.includes('aliexpress')
            ? 'AliExpress'
            : 'Amazon.com Services LLC';
          const provSearch = await erpApiJson(
            origin,
            conn.secret,
            `/api/v1/erp/proveedores?q=${encodeURIComponent(sourceHint === 'both' ? 'amazon' : sourceHint)}&limit=20`
          );
          const provs: any[] = Array.isArray(provSearch.data?.proveedores) ? provSearch.data.proveedores : [];
          if (provs.length > 0) {
            codproveedor = String(provs[0].codproveedor || '');
          } else {
            const allProvs = await erpApiJson(origin, conn.secret, `/api/v1/erp/proveedores?limit=20`);
            const anyProv = Array.isArray(allProvs.data?.proveedores) ? allProvs.data.proveedores[0] : null;
            if (anyProv?.codproveedor) {
              codproveedor = String(anyProv.codproveedor);
            } else if (canWriteProveedores) {
              const createdProv = await erpApiJson(origin, conn.secret, '/api/v1/erp/proveedores', 'POST', {
                nombre: defaultProvName,
                observaciones: 'Creado automáticamente por Launchpad Compras',
                client_tx_id: `prov-${defaultProvName.toLowerCase().replace(/[^a-z0-9]/g, '')}-emp${empId}`,
              });
              if (createdProv.ok && createdProv.data?.codproveedor) {
                codproveedor = String(createdProv.data.codproveedor);
              }
            }
          }
        }
        if (!codproveedor) {
          return {
            ok: false,
            message: 'Paso 1 fallido: No hay proveedor disponible ni permiso write:proveedores para crearlo.',
          };
        }

        // PASO 2: Familia (categoría)
        const familiaNombre = (erpOpts?.familia || '').trim() || 'General';
        let codfamilia = '';
        const famSearch = await erpApiJson(
          origin,
          conn.secret,
          `/api/v1/erp/familias?q=${encodeURIComponent(familiaNombre)}`
        );
        const fams: any[] = Array.isArray(famSearch.data?.familias) ? famSearch.data.familias : [];
        const exactFam = fams.find(
          (f) => String(f.nombre || f.descripcion || '').toLowerCase() === familiaNombre.toLowerCase()
        ) || fams[0];
        if (exactFam?.codfamilia) {
          codfamilia = String(exactFam.codfamilia);
        } else if (canWriteProductos) {
          const createdFam = await erpApiJson(origin, conn.secret, '/api/v1/erp/familias', 'POST', {
            nombre: familiaNombre,
            descripcion: `Categoría ${familiaNombre}`,
            client_tx_id: `fam-${familiaNombre.toLowerCase().replace(/[^a-z0-9]/g, '')}-emp${empId}`,
          });
          if (createdFam.ok && createdFam.data?.codfamilia) {
            codfamilia = String(createdFam.data.codfamilia);
          }
        }

        // PASO 3: Marca (fabricante)
        const marcaNombre = (erpOpts?.marca || '').trim() || inferBrandFromTitle(prodDesc);
        let codfabricante = '';
        const mrcSearch = await erpApiJson(
          origin,
          conn.secret,
          `/api/v1/erp/marcas?q=${encodeURIComponent(marcaNombre)}`
        );
        const mrcs: any[] = Array.isArray(mrcSearch.data?.marcas) ? mrcSearch.data.marcas : [];
        const exactMrc = mrcs.find(
          (m) => String(m.nombre || '').toLowerCase() === marcaNombre.toLowerCase()
        ) || mrcs[0];
        if (exactMrc?.codfabricante) {
          codfabricante = String(exactMrc.codfabricante);
        } else if (canWriteProductos) {
          const createdMrc = await erpApiJson(origin, conn.secret, '/api/v1/erp/marcas', 'POST', {
            nombre: marcaNombre,
            client_tx_id: `mrc-${marcaNombre.toLowerCase().replace(/[^a-z0-9]/g, '')}-emp${empId}`,
          });
          if (createdMrc.ok && createdMrc.data?.codfabricante) {
            codfabricante = String(createdMrc.data.codfabricante);
          }
        }

        // PASO 4: Producto en catálogo / stock
        let idproducto: number | undefined;
        let referencia = '';
        const searchTerms = prodDesc.split(/\s+/).slice(0, 4).join(' ');
        const prodSearch = await erpApiJson(
          origin,
          conn.secret,
          `/api/v1/erp/productos?q=${encodeURIComponent(searchTerms)}&limit=15`
        );
        const foundProds: any[] = Array.isArray(prodSearch.data?.productos) ? prodSearch.data.productos : [];
        const matchedProd = foundProds.find(
          (p) => String(p.descripcion || '').toLowerCase() === prodDesc.toLowerCase()
        ) || foundProds.find(
          (p) => String(p.descripcion || '').toLowerCase().includes(req.product_query.toLowerCase())
        );

        if (matchedProd?.idproducto) {
          idproducto = Number(matchedProd.idproducto);
          referencia = String(matchedProd.referencia || '');
        } else {
          if (!canWriteProductos) {
            return {
              ok: false,
              message: `Paso 4 bloqueado: El producto no existe en catálogo de ${empName} y tu llave sg_live_* no tiene permiso "write:productos" (necesario para crear Familia, Marca y Producto antes de la OC).`,
            };
          }
          const createdProd = await erpApiJson(origin, conn.secret, '/api/v1/erp/productos', 'POST', {
            descripcion: prodDesc,
            codfamilia: codfamilia || undefined,
            codfabricante: codfabricante || undefined,
            coste: effectiveUnitCost,
            precio: salePrice,
            stock_minimo: Math.max(1, qty),
            observaciones: `Creado desde Launchpad Compras (${selectedItem?.source || 'apify'}) ${selectedItem?.url || ''}`.slice(0, 220),
            client_tx_id: `prod-${req.id}`,
          });
          if (!createdProd.ok || !createdProd.data?.idproducto) {
            return {
              ok: false,
              message: `Error creando Producto/Stock en ERP (${createdProd.status}): ${createdProd.data?.error || 'Error desconocido'}`,
            };
          }
          idproducto = Number(createdProd.data.idproducto);
          referencia = String(createdProd.data.referencia || '');
        }

        // PASO 5: Orden de Compra vinculada al idproducto y referencia reales
        const txNonce = Date.now().toString(36);
        const ocCall = await erpApiJson(origin, conn.secret, '/api/v1/erp/ordenes-compra', 'POST', {
          codproveedor,
          client_tx_id: `oc-${req.id}-${txNonce}`,
          observaciones: `Compra Launchpad (${selectedItem?.source || 'apify'}) · Ref ${referencia} · Margen +${marginPct}% · ${selectedItem?.url || ''}`.slice(0, 250),
          items: [
            {
              idproducto,
              referencia,
              descripcion: prodDesc,
              cantidad: qty,
              precio_unitario: effectiveUnitCost,
            },
          ],
        });

        if (!ocCall.ok) {
          return {
            ok: false,
            message: `Producto ${referencia} listo (ID #${idproducto}), pero error creando Orden de Compra (${ocCall.status}): ${ocCall.data?.error || 'Error desconocido'}`,
          };
        }

        const orderCode =
          ocCall.data?.codigo ||
          ocCall.data?.orden?.codigo ||
          ocCall.data?.data?.codigo ||
          `OC-EMP${empId}`;
        return {
          ok: true,
          orderCode,
          message: `Orden ${orderCode} creada en ${empName} · Suplidor ${codproveedor} · Familia ${codfamilia || '-'} · Marca ${codfabricante || '-'} · Producto ${referencia} (ID #${idproducto}, ${qty} x $${effectiveUnitCost.toFixed(2)}).`,
        };
      }

      return {
        ok: false,
        message: `No se encontró llave ERP configurada para la Empresa #${idempresa}.`,
      };
    } catch (err: any) {
      return { ok: false, message: err?.message || 'Error enviando Orden de Compra al ERP' };
    }
  }

  const erpConn = getDecryptedConnectionsByType('erp_insforge')[0];
  if (!erpConn || !erpConn.base_url || !erpConn.secret) {
    return { ok: false, message: 'ERP InsForge no configurado en Bóveda' };
  }

  const subtotal = Number((unitWithShip * qty).toFixed(2));
  const orderCode = `OC-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
  const today = new Date().toISOString().slice(0, 10);

  try {
    // 1. Insert Purchase Order into public.ordenes_compra
    const orderRes = await fetch(`${erpConn.base_url}/api/database/records/ordenes_compra`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: erpConn.secret,
        Authorization: `Bearer ${erpConn.secret}`,
        Prefer: 'return=representation',
      },
      body: JSON.stringify([
        {
          codigo: orderCode,
          descripcion: `Compra Launchpad: ${prodDesc}`,
          subtotal,
          itbis: 0,
          total: subtotal,
          moneda: 'USD',
          estado: 'aprobada',
          fecha_emision: today,
          detalles: {
            origen: 'Launchpad Compras & Apify',
            idempresa,
            items: [
              {
                item: 1,
                cant: qty,
                unidad: 'Und',
                descripcion: prodDesc,
                precio_unit: unitWithShip,
                total: subtotal,
                url: selectedItem?.url || '',
              },
            ],
          },
        },
      ]),
    });

    if (!orderRes.ok) {
      const errTxt = await orderRes.text().catch(() => '');
      return { ok: false, message: `Error creando orden en ERP (${orderRes.status}): ${errTxt.slice(0, 120)}` };
    }

    // 2. Insert Product into salvathorefactos.productos (multi-tenant by idempresa)
    const refCode = `CMP-${String(Date.now()).slice(-6)}`;
    const prodRes = await fetch(`${erpConn.base_url}/api/database/records/productos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: erpConn.secret,
        Authorization: `Bearer ${erpConn.secret}`,
        'Content-Profile': 'salvathorefactos',
        Prefer: 'return=representation',
      },
      body: JSON.stringify([
        {
          referencia: refCode,
          descripcion: prodDesc,
          coste: unitWithShip,
          precio: salePrice,
          stockfis: qty,
          codimpuesto: 'EXENTO',
          sevende: true,
          secompra: true,
          es_servicio: false,
          disponible: true,
          fechaalta: today,
          idempresa,
          observaciones: `Orden ${orderCode} (${selectedItem?.source || 'apify'}): ${selectedItem?.url || ''}`,
        },
      ]),
    });

    if (!prodRes.ok) {
      const errTxt = await prodRes.text().catch(() => '');
      return {
        ok: true,
        orderCode,
        message: `Orden ${orderCode} creada en ERP, pero no se pudo insertar producto (${prodRes.status}): ${errTxt.slice(0, 100)}`,
      };
    }

    return {
      ok: true,
      orderCode,
      message: `Orden ${orderCode} y producto ${refCode} creados en ERP (Empresa #${idempresa}, Venta $${salePrice.toFixed(2)}).`,
    };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Error enviando al ERP' };
  }
}

export async function decideProcurementRequest(
  id: string,
  decision: 'approved' | 'rejected',
  username: string,
  opts?: {
    selected_product_url?: string;
    shipping_cost?: number;
    margin_pct?: number;
    idempresa?: number;
    codproveedor?: string;
    familia?: string;
    marca?: string;
    send_to_erp?: boolean;
  }
): Promise<ProcurementRecord | null> {
  const rawDb = db.getRawDb();
  if (!rawDb) return null;
  const existing = getProcurementRequest(id);
  if (!existing) return null;

  const selectedUrl = opts?.selected_product_url || existing.selected_product_url || '';
  const shippingCost = opts?.shipping_cost !== undefined ? Number(opts.shipping_cost) : (Number(existing.shipping_cost) || 0);
  const marginPct = opts?.margin_pct !== undefined ? Number(opts.margin_pct) : (Number(existing.margin_pct) || 35);
  const idempresa = opts?.idempresa !== undefined ? Number(opts.idempresa) : (Number(existing.idempresa) || 5);

  let erpOrderCode = existing.erp_order_code || '';
  let erpSyncStatus = existing.erp_sync_status || '';

  if (decision === 'approved' && opts?.send_to_erp) {
    let items: ScrapedProduct[] = [];
    try {
      items = JSON.parse(existing.results_json || '[]');
    } catch {
      items = [];
    }
    const matched = items.find((i) => i.url === selectedUrl) || items[0] || null;
    const erpRes = await sendApprovedPurchaseToErp(
      existing,
      matched,
      shippingCost,
      marginPct,
      idempresa,
      {
        codproveedor: opts?.codproveedor,
        familia: opts?.familia,
        marca: opts?.marca,
      }
    );
    erpOrderCode = erpRes.orderCode || erpOrderCode;
    erpSyncStatus = erpRes.message;
  }

  const now = new Date().toISOString();
  rawDb.run(
    `UPDATE procurement_requests
     SET status = ?, approved_by = ?, selected_product_url = ?, shipping_cost = ?, margin_pct = ?, idempresa = ?, erp_order_code = ?, erp_sync_status = ?, updated_at = ?
     WHERE id = ?`,
    [decision, username, selectedUrl, shippingCost, marginPct, idempresa, erpOrderCode, erpSyncStatus, now, id]
  );
  db.persist();
  db.logAudit(
    decision === 'approved' ? 'PROCUREMENT_APPROVED' : 'PROCUREMENT_REJECTED',
    `${username} ${decision === 'approved' ? 'aprobó' : 'rechazó'} compra "${existing.product_query}" (x${existing.quantity})${erpOrderCode ? ` · ERP ${erpOrderCode}` : ''}`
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

function normalizeErpApiOrigin(baseUrl: string): string {
  return (baseUrl || 'https://ai.salvathore.lat')
    .trim()
    .replace(/\/mcp\/?$/i, '')
    .replace(/\/+$/, '');
}

export async function fetchErpLowStockProducts(requestedIdempresa?: number) {
  // 1. Prioridad: API/MCP aislada por empresa (sg_live_*, Solo Lectura)
  const companyConns = getDecryptedConnectionsByType('erp_company_api');
  if (companyConns.length > 0) {
    try {
      const empresaInfos = await Promise.all(
        companyConns.map(async (conn) => {
          const origin = normalizeErpApiOrigin(conn.base_url);
          const res = await fetch(`${origin}/api/v1/erp/empresa`, {
            headers: { Authorization: `Bearer ${conn.secret}` },
            signal: AbortSignal.timeout(7000),
          });
          if (!res.ok) return null;
          const d: any = await res.json().catch(() => null);
          if (!d?.empresa?.idempresa) return null;
          return {
            conn,
            origin,
            empresa: d.empresa,
            permisos: Array.isArray(d.permisos) ? d.permisos : [],
          };
        })
      );

      const validInfos = empresaInfos.filter((x): x is NonNullable<typeof x> => x !== null);
      if (validInfos.length === 0) {
        return {
          configured: true,
          readOnly: true,
          mode: 'company_readonly',
          products: [],
          empresas: [],
          error: 'No se pudo autenticar con la API de empresa (verifica la llave sg_live_* en Bóveda).',
        };
      }

      const selected =
        (requestedIdempresa ? validInfos.find((v) => Number(v.empresa.idempresa) === Number(requestedIdempresa)) : null) ||
        validInfos[0];

      const headers = { Authorization: `Bearer ${selected.conn.secret}` };
      const [prodRes, resRes, provRes, famRes, mrcRes] = await Promise.all([
        fetch(`${selected.origin}/api/v1/erp/productos?limit=100`, {
          headers,
          signal: AbortSignal.timeout(7000),
        }),
        fetch(`${selected.origin}/api/v1/erp/resumen`, {
          headers,
          signal: AbortSignal.timeout(7000),
        }).catch(() => null),
        fetch(`${selected.origin}/api/v1/erp/proveedores?limit=50`, {
          headers,
          signal: AbortSignal.timeout(7000),
        }).catch(() => null),
        fetch(`${selected.origin}/api/v1/erp/familias`, {
          headers,
          signal: AbortSignal.timeout(7000),
        }).catch(() => null),
        fetch(`${selected.origin}/api/v1/erp/marcas`, {
          headers,
          signal: AbortSignal.timeout(7000),
        }).catch(() => null),
      ]);

      const prodData: any = prodRes.ok ? await prodRes.json().catch(() => ({})) : {};
      const rawProducts = Array.isArray(prodData?.productos) ? prodData.productos : [];
      rawProducts.sort((a: any, b: any) => Number(a.stockfis || 0) - Number(b.stockfis || 0));

      const resumenData: any = resRes && resRes.ok ? await resRes.json().catch(() => null) : null;
      const provData: any = provRes && provRes.ok ? await provRes.json().catch(() => ({})) : {};
      const famData: any = famRes && famRes.ok ? await famRes.json().catch(() => ({})) : {};
      const mrcData: any = mrcRes && mrcRes.ok ? await mrcRes.json().catch(() => ({})) : {};
      const proveedores = Array.isArray(provData?.proveedores) ? provData.proveedores : [];
      const familias = Array.isArray(famData?.familias) ? famData.familias : [];
      const marcas = Array.isArray(mrcData?.marcas) ? mrcData.marcas : [];
      const canWriteCompras =
        selected.permisos.includes('*') || selected.permisos.includes('write:compras');
      const canWriteProductos =
        selected.permisos.includes('*') || selected.permisos.includes('write:productos');

      return {
        configured: true,
        readOnly: !canWriteCompras,
        canWriteCompras,
        canWriteProductos,
        mode: 'company_readonly',
        selectedIdempresa: Number(selected.empresa.idempresa),
        selectedEmpresaNombre: String(selected.empresa.nombre || `Empresa #${selected.empresa.idempresa}`),
        empresas: validInfos.map((v) => ({
          idempresa: Number(v.empresa.idempresa),
          nombre: String(v.empresa.nombre || `Empresa #${v.empresa.idempresa}`),
          modulo_activo: v.empresa.modulo_activo || '',
        })),
        proveedores,
        familias,
        marcas,
        products: rawProducts.slice(0, 25),
        resumen: resumenData?.ok ? resumenData : null,
      };
    } catch (err: any) {
      return {
        configured: true,
        readOnly: true,
        mode: 'company_readonly',
        products: [],
        empresas: [],
        error: err?.message || 'Error consultando API de empresa (Solo Lectura)',
      };
    }
  }

  // 2. Respaldo legado (erp_insforge): SIEMPRE filtrado estrictamente por idempresa seleccionado
  const erpConn = getDecryptedConnectionsByType('erp_insforge')[0];
  if (!erpConn || !erpConn.base_url || !erpConn.secret) {
    return { configured: false, readOnly: true, mode: 'none', products: [], empresas: [] };
  }

  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 7000);
    const headers = {
      apikey: erpConn.secret,
      Authorization: `Bearer ${erpConn.secret}`,
      'Accept-Profile': 'salvathorefactos',
    };
    const empRes = await fetch(`${erpConn.base_url}/api/database/records/empresas?select=idempresa,nombre&order=idempresa.asc`, {
      signal: controller.signal,
      headers,
    });
    const empresas = empRes.ok ? await empRes.json().catch(() => []) : [];
    const empList = Array.isArray(empresas) ? empresas : [];
    const defaultEmpId = Number(erpConn.model) || Number(empList[0]?.idempresa) || 1;
    const activeEmpId = requestedIdempresa ? Number(requestedIdempresa) : defaultEmpId;

    const prodRes = await fetch(
      `${erpConn.base_url}/api/database/records/productos?idempresa=eq.${activeEmpId}&select=idproducto,referencia,descripcion,precio,coste,stockfis,idempresa&order=stockfis.asc&limit=20`,
      {
        signal: controller.signal,
        headers,
      }
    );
    clearTimeout(t);

    const products = prodRes.ok ? await prodRes.json().catch(() => []) : [];
    const activeEmpObj = empList.find((e: any) => Number(e.idempresa) === activeEmpId);

    return {
      configured: true,
      readOnly: false,
      mode: 'insforge',
      selectedIdempresa: activeEmpId,
      selectedEmpresaNombre: activeEmpObj?.nombre || `Empresa #${activeEmpId}`,
      empresas: empList,
      products: Array.isArray(products) ? products : [],
    };
  } catch (err: any) {
    return { configured: true, readOnly: false, products: [], empresas: [], error: err?.message || 'Error conectando al ERP' };
  }
}
