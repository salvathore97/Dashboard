import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { db } from './db.js';
import { getDecryptedConnectionsByType } from './vault.js';
import { sendEmailViaResend, getEmailSignature, renderEmailSignatureHtml } from './email.js';
import { generateHermesReply } from './crm.js';
import { fetchErpLowStockProducts, decideProcurementRequest } from './procurement.js';
import { buildCombinedAgentPrompt, decideInterDeptWorkflow, notifyN8nApprovalNeeded } from './enterprise.js';

function getDb() {
  const raw = db.getRawDb();
  if (!raw) throw new Error('Base de datos SQLite no inicializada');
  return raw;
}

// ==================== 02. VENTAS: COTIZADOR ERP + SEGUIMIENTO ====================

export interface SalesQuoteItem {
  referencia: string;
  descripcion: string;
  cantidad: number;
  costo_unitario: number;
  precio_unitario: number;
  total_linea: number;
}

export interface SalesQuoteRecord {
  id: string;
  quote_number: string;
  client_name: string;
  client_email: string;
  client_rnc: string;
  items: SalesQuoteItem[];
  subtotal: number;
  itbis: number;
  total: number;
  margin_pct: number;
  notes: string;
  status: 'draft' | 'sent' | 'accepted' | 'expired';
  agent_profile: string;
  email_sent_at: string;
  follow_up_count: number;
  last_follow_up_at: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

function rowToSalesQuote(cols: string[], vals: any[]): SalesQuoteRecord {
  const obj: Record<string, any> = {};
  cols.forEach((c, i) => {
    obj[c] = vals[i];
  });
  let items: SalesQuoteItem[] = [];
  try {
    items = JSON.parse(String(obj.items_json || '[]'));
  } catch {
    items = [];
  }
  return {
    id: String(obj.id),
    quote_number: String(obj.quote_number || ''),
    client_name: String(obj.client_name || ''),
    client_email: String(obj.client_email || ''),
    client_rnc: String(obj.client_rnc || ''),
    items,
    subtotal: Number(obj.subtotal || 0),
    itbis: Number(obj.itbis || 0),
    total: Number(obj.total || 0),
    margin_pct: Number(obj.margin_pct || 30),
    notes: String(obj.notes || ''),
    status: (obj.status as SalesQuoteRecord['status']) || 'draft',
    agent_profile: String(obj.agent_profile || 'valeria'),
    email_sent_at: String(obj.email_sent_at || ''),
    follow_up_count: Number(obj.follow_up_count || 0),
    last_follow_up_at: String(obj.last_follow_up_at || ''),
    created_by: String(obj.created_by || 'admin'),
    created_at: String(obj.created_at || ''),
    updated_at: String(obj.updated_at || ''),
  };
}

export function listSalesQuotes(limit = 30): SalesQuoteRecord[] {
  const rawDb = getDb();
  const res = rawDb.exec(`SELECT * FROM sales_quotes ORDER BY created_at DESC LIMIT ?`, [limit]);
  if (!res[0]) return [];
  return res[0].values.map((row) => rowToSalesQuote(res[0].columns, row));
}

export function getSalesQuote(id: string): SalesQuoteRecord | null {
  const rawDb = getDb();
  const res = rawDb.exec(`SELECT * FROM sales_quotes WHERE id = ?`, [id]);
  if (!res[0]?.values[0]) return null;
  return rowToSalesQuote(res[0].columns, res[0].values[0]);
}

export function createSalesQuote(
  input: {
    client_name: string;
    client_email: string;
    client_rnc?: string;
    items: Array<{
      referencia?: string;
      descripcion: string;
      cantidad: number;
      costo_unitario?: number;
      precio_unitario: number;
    }>;
    margin_pct?: number;
    apply_itbis?: boolean;
    notes?: string;
    agent_profile?: string;
  },
  actor = 'admin'
): SalesQuoteRecord {
  const rawDb = getDb();
  const id = `qt_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const existingCount = Number(rawDb.exec(`SELECT COUNT(*) FROM sales_quotes`)[0]?.values[0]?.[0] || 0) + 1;
  const quoteNumber = `COT-${new Date().getFullYear()}-${String(existingCount).padStart(4, '0')}`;

  const normalizedItems: SalesQuoteItem[] = (input.items || []).map((it) => {
    const qty = Math.max(1, Number(it.cantidad || 1));
    const price = Math.max(0, Number(it.precio_unitario || 0));
    const cost = Math.max(0, Number(it.costo_unitario || 0));
    return {
      referencia: String(it.referencia || 'CUSTOM').trim(),
      descripcion: String(it.descripcion || '').trim(),
      cantidad: qty,
      costo_unitario: Number(cost.toFixed(2)),
      precio_unitario: Number(price.toFixed(2)),
      total_linea: Number((qty * price).toFixed(2)),
    };
  });

  const subtotal = Number(normalizedItems.reduce((acc, i) => acc + i.total_linea, 0).toFixed(2));
  const useItbis = input.apply_itbis !== false;
  const itbis = useItbis ? Number((subtotal * 0.18).toFixed(2)) : 0;
  const total = Number((subtotal + itbis).toFixed(2));

  rawDb.run(
    `INSERT INTO sales_quotes
     (id, quote_number, client_name, client_email, client_rnc, items_json, subtotal, itbis, total, margin_pct, notes, status, agent_profile, email_sent_at, follow_up_count, last_follow_up_at, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, '', 0, '', ?, ?, ?)`,
    [
      id,
      quoteNumber,
      input.client_name.trim(),
      input.client_email.trim(),
      String(input.client_rnc || '').trim(),
      JSON.stringify(normalizedItems),
      subtotal,
      itbis,
      total,
      Number(input.margin_pct ?? 30),
      String(input.notes || '').trim(),
      String(input.agent_profile || 'valeria'),
      actor,
      now,
      now,
    ]
  );
  db.persist();
  db.logAudit('SALES_QUOTE_CREATED', `${quoteNumber} para ${input.client_name} (Total $${total.toFixed(2)})`);
  return getSalesQuote(id)!;
}

export async function sendSalesQuoteViaResend(
  id: string,
  actor = 'admin'
): Promise<{ ok: boolean; resend_id?: string; quote?: SalesQuoteRecord; error?: string }> {
  const quote = getSalesQuote(id);
  if (!quote) return { ok: false, error: 'Cotización no encontrada' };
  if (!quote.client_email) return { ok: false, error: 'La cotización no tiene correo de cliente' };

  const itemsRowsHtml = quote.items
    .map(
      (it) => `<tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-size:12px;">${it.referencia}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;">${it.descripcion}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;">${it.cantidad}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">$${it.precio_unitario.toFixed(2)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">$${it.total_linea.toFixed(2)}</td>
      </tr>`
    )
    .join('');

  const htmlBody = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;max-width:680px;">
      <div style="background:#0f172a;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0;">
        <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#f59e0b;font-weight:700;">Salvathore Group, S.R.L.</div>
        <div style="font-size:18px;font-weight:800;margin-top:2px;">Cotización Formal ${quote.quote_number}</div>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:0;padding:18px 20px;border-radius:0 0 10px 10px;">
        <p style="margin-top:0;font-size:13px;">Estimado(a) <strong>${quote.client_name}</strong>${quote.client_rnc ? ` (RNC/Cédula: ${quote.client_rnc})` : ''},</p>
        <p style="font-size:13px;color:#334155;">Adjuntamos el detalle de nuestra propuesta comercial conforme a su solicitud:</p>
        <table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:14px 0;">
          <thead>
            <tr style="background:#f8fafc;color:#475569;font-size:11px;text-transform:uppercase;">
              <th style="padding:8px 10px;text-align:left;border-bottom:2px solid #cbd5e1;">Ref</th>
              <th style="padding:8px 10px;text-align:left;border-bottom:2px solid #cbd5e1;">Descripción</th>
              <th style="padding:8px 10px;text-align:center;border-bottom:2px solid #cbd5e1;">Cant</th>
              <th style="padding:8px 10px;text-align:right;border-bottom:2px solid #cbd5e1;">P. Unit</th>
              <th style="padding:8px 10px;text-align:right;border-bottom:2px solid #cbd5e1;">Importe</th>
            </tr>
          </thead>
          <tbody>${itemsRowsHtml}</tbody>
        </table>
        <div style="text-align:right;font-size:13px;line-height:1.7;margin-top:10px;">
          <div>Subtotal: <strong>$${quote.subtotal.toFixed(2)}</strong></div>
          <div>ITBIS (18%): <strong>$${quote.itbis.toFixed(2)}</strong></div>
          <div style="font-size:16px;color:#b45309;font-weight:800;">Total General: $${quote.total.toFixed(2)}</div>
        </div>
        ${quote.notes ? `<p style="font-size:12px;color:#475569;background:#f8fafc;padding:10px;border-radius:8px;margin-top:14px;"><strong>Notas y Condiciones:</strong> ${quote.notes}</p>` : ''}
      </div>
    </div>
  `;

  const textLines = quote.items
    .map((it) => `- ${it.referencia} | ${it.descripcion} x${it.cantidad} @ $${it.precio_unitario.toFixed(2)} = $${it.total_linea.toFixed(2)}`)
    .join('\n');

  const textBody = `Estimado(a) ${quote.client_name},\n\nAdjuntamos la Cotización Formal ${quote.quote_number}:\n\n${textLines}\n\nSubtotal: $${quote.subtotal.toFixed(2)}\nITBIS (18%): $${quote.itbis.toFixed(2)}\nTotal: $${quote.total.toFixed(2)}\n\n${quote.notes ? `Notas: ${quote.notes}\n\n` : ''}Quedamos a su disposición.`;

  const res = await sendEmailViaResend(
    null,
    {
      to_email: quote.client_email,
      subject: `Cotización Formal ${quote.quote_number} — Salvathore Group`,
      body_text: textBody,
      html_body: htmlBody,
      agent_profile: quote.agent_profile || 'valeria',
      include_signature: true,
    },
    actor
  );

  if (!res.ok) return { ok: false, error: res.error };

  const now = new Date().toISOString();
  getDb().run(
    `UPDATE sales_quotes SET status = 'sent', email_sent_at = ?, updated_at = ? WHERE id = ?`,
    [now, now, id]
  );
  db.persist();
  return { ok: true, resend_id: res.resend_id, quote: getSalesQuote(id)! };
}

export function updateSalesQuoteStatus(id: string, status: SalesQuoteRecord['status']): SalesQuoteRecord | null {
  const existing = getSalesQuote(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  getDb().run(`UPDATE sales_quotes SET status = ?, updated_at = ? WHERE id = ?`, [status, now, id]);
  db.persist();
  return getSalesQuote(id);
}

export function getFollowUpDueQuotes(minDaysSinceSent = 3): Array<SalesQuoteRecord & { days_waiting: number }> {
  const quotes = listSalesQuotes(60);
  const nowMs = Date.now();
  return quotes
    .filter((q) => q.status === 'sent' && q.email_sent_at && q.follow_up_count < 2)
    .map((q) => {
      const refDate = q.last_follow_up_at || q.email_sent_at;
      const days = Math.floor((nowMs - new Date(refDate).getTime()) / 86_400_000);
      return { ...q, days_waiting: Number.isFinite(days) ? days : 0 };
    })
    .filter((q) => q.days_waiting >= minDaysSinceSent);
}

export function markQuoteFollowUp(id: string): SalesQuoteRecord | null {
  const existing = getSalesQuote(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  getDb().run(
    `UPDATE sales_quotes SET follow_up_count = follow_up_count + 1, last_follow_up_at = ?, updated_at = ? WHERE id = ?`,
    [now, now, id]
  );
  db.persist();
  return getSalesQuote(id);
}

export function deleteSalesQuote(id: string): void {
  getDb().run(`DELETE FROM sales_quotes WHERE id = ?`, [id]);
  db.persist();
}

// ==================== 03. COMERCIAL & MARKETING: COLA EDITORIAL + GHOST ====================

export interface MarketingContentRecord {
  id: string;
  title: string;
  channel: 'ghost' | 'instagram' | 'linkedin' | 'tiktok' | 'campaign';
  status: 'draft' | 'ready' | 'scheduled' | 'published';
  content_body: string;
  hooks: string[];
  agent_profile: string;
  ghost_post_url: string;
  scheduled_for: string;
  created_at: string;
  updated_at: string;
}

function rowToMarketing(cols: string[], vals: any[]): MarketingContentRecord {
  const obj: Record<string, any> = {};
  cols.forEach((c, i) => {
    obj[c] = vals[i];
  });
  let hooks: string[] = [];
  try {
    hooks = JSON.parse(String(obj.hooks_json || '[]'));
  } catch {
    hooks = [];
  }
  return {
    id: String(obj.id),
    title: String(obj.title || ''),
    channel: (obj.channel as MarketingContentRecord['channel']) || 'ghost',
    status: (obj.status as MarketingContentRecord['status']) || 'draft',
    content_body: String(obj.content_body || ''),
    hooks: Array.isArray(hooks) ? hooks : [],
    agent_profile: String(obj.agent_profile || 'steven'),
    ghost_post_url: String(obj.ghost_post_url || ''),
    scheduled_for: String(obj.scheduled_for || ''),
    created_at: String(obj.created_at || ''),
    updated_at: String(obj.updated_at || ''),
  };
}

export function listMarketingContent(limit = 30): MarketingContentRecord[] {
  const res = getDb().exec(`SELECT * FROM marketing_content ORDER BY created_at DESC LIMIT ?`, [limit]);
  if (!res[0]) return [];
  return res[0].values.map((row) => rowToMarketing(res[0].columns, row));
}

export function createMarketingContent(input: {
  title: string;
  channel?: MarketingContentRecord['channel'];
  status?: MarketingContentRecord['status'];
  content_body: string;
  hooks?: string[];
  agent_profile?: string;
  ghost_post_url?: string;
  scheduled_for?: string;
}): MarketingContentRecord {
  const id = `mkt_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  getDb().run(
    `INSERT INTO marketing_content
     (id, title, channel, status, content_body, hooks_json, agent_profile, ghost_post_url, scheduled_for, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.title.trim(),
      input.channel || 'ghost',
      input.status || 'draft',
      input.content_body,
      JSON.stringify(input.hooks || []),
      input.agent_profile || 'steven',
      input.ghost_post_url || '',
      input.scheduled_for || '',
      now,
      now,
    ]
  );
  db.persist();
  return listMarketingContent(50).find((m) => m.id === id)!;
}

export function updateMarketingContent(
  id: string,
  patch: Partial<Pick<MarketingContentRecord, 'title' | 'channel' | 'status' | 'content_body' | 'hooks' | 'ghost_post_url' | 'scheduled_for'>>
): MarketingContentRecord | null {
  const cur = listMarketingContent(100).find((m) => m.id === id);
  if (!cur) return null;
  const now = new Date().toISOString();
  getDb().run(
    `UPDATE marketing_content
     SET title = ?, channel = ?, status = ?, content_body = ?, hooks_json = ?, ghost_post_url = ?, scheduled_for = ?, updated_at = ?
     WHERE id = ?`,
    [
      patch.title ?? cur.title,
      patch.channel ?? cur.channel,
      patch.status ?? cur.status,
      patch.content_body ?? cur.content_body,
      JSON.stringify(patch.hooks ?? cur.hooks),
      patch.ghost_post_url ?? cur.ghost_post_url,
      patch.scheduled_for ?? cur.scheduled_for,
      now,
      id,
    ]
  );
  db.persist();
  return listMarketingContent(100).find((m) => m.id === id) || null;
}

export async function generateMarketingPack(
  topic: string,
  channel: MarketingContentRecord['channel'] = 'ghost',
  agentProfile = 'steven'
): Promise<MarketingContentRecord> {
  const { hermesProfile, combinedSystemPrompt } = buildCombinedAgentPrompt(agentProfile, 'dept_commercial');
  const prompt = [
    `Genera un paquete editorial completo para Salvathore Group sobre el tema: "${topic}".`,
    `Canal principal: ${channel}.`,
    'Responde en español con este formato exacto:',
    'TITULO: <título atractivo SEO>',
    'HOOK 1: <gancho corto para redes>',
    'HOOK 2: <segundo gancho con dato o problema>',
    'HOOK 3: <tercer gancho con llamado a la acción>',
    'CUERPO:',
    '<artículo o guion completo listo para publicar con subtítulos en Markdown>',
  ].join('\n');

  const res = await generateHermesReply([], prompt, hermesProfile, combinedSystemPrompt);
  const raw = res.reply || '';

  const titleMatch = raw.match(/TITULO:\s*(.+)/i);
  const title = titleMatch?.[1]?.trim() || topic.slice(0, 80);

  const hooks: string[] = [];
  for (const m of raw.matchAll(/HOOK\s*\d:\s*(.+)/gi)) {
    if (m[1]?.trim()) hooks.push(m[1].trim());
  }

  const bodySplit = raw.split(/CUERPO:\s*/i);
  const body = (bodySplit[1] || raw).trim();

  return createMarketingContent({
    title,
    channel,
    status: 'ready',
    content_body: body,
    hooks,
    agent_profile: agentProfile,
  });
}

export function deleteMarketingContent(id: string): void {
  getDb().run(`DELETE FROM marketing_content WHERE id = ?`, [id]);
  db.persist();
}

// ==================== 05. ADMINISTRACIÓN: SAAS & FINANZAS ERP ====================

export interface SaasSubscriptionRecord {
  id: string;
  name: string;
  provider: string;
  category: string;
  billing_cycle: 'monthly' | 'annual';
  amount_usd: number;
  renewal_date: string;
  auto_renew: boolean;
  notes: string;
  active: boolean;
  days_until_renewal: number;
  created_at: string;
  updated_at: string;
}

export function ensureDefaultSubscriptions(): void {
  const rawDb = getDb();
  const count = Number(rawDb.exec(`SELECT COUNT(*) FROM saas_subscriptions`)[0]?.values[0]?.[0] || 0);
  if (count > 0) return;

  const now = new Date().toISOString();
  const addDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const defaults = [
    ['sub_vps1', 'Coolify VPS Producción', 'Hetzner / Contabo', 'Infraestructura', 'monthly', 24.0, addDays(12), 'Servidor principal apps web y CRM'],
    ['sub_apify', 'Apify Scraping Starter', 'Apify', 'IA & Datos', 'monthly', 39.0, addDays(9), 'Actores Amazon/AliExpress para 01. Compras'],
    ['sub_gemini', 'Google Gemini API / Workspace', 'Google', 'IA & Modelos', 'monthly', 20.0, addDays(18), 'Modelos de contexto amplio (@legal, @alex, @mateo)'],
    ['sub_resend', 'Resend Email Transaccional', 'Resend', 'Comunicaciones', 'monthly', 0.0, addDays(25), 'Plan Free @salvathore.lat (3,000 correos/mes)'],
    ['sub_dom', 'Dominio salvathore.lat', 'Cloudflare Registrar', 'Dominios & DNS', 'annual', 14.0, addDays(95), 'DNS + Email Routing @salvathore.lat'],
  ];

  for (const [id, name, provider, category, cycle, amount, renewal, notes] of defaults) {
    rawDb.run(
      `INSERT OR IGNORE INTO saas_subscriptions
       (id, name, provider, category, billing_cycle, amount_usd, renewal_date, auto_renew, notes, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)`,
      [id, name, provider, category, cycle, amount, renewal, notes, now, now]
    );
  }
  db.persist();
}

export function listSubscriptions(): SaasSubscriptionRecord[] {
  ensureDefaultSubscriptions();
  const res = getDb().exec(`SELECT * FROM saas_subscriptions ORDER BY renewal_date ASC`);
  if (!res[0]) return [];
  const todayMs = Date.now();
  return res[0].values.map((row) => {
    const obj: Record<string, any> = {};
    res[0].columns.forEach((c, i) => {
      obj[c] = row[i];
    });
    const rMs = new Date(String(obj.renewal_date)).getTime();
    const days = Number.isFinite(rMs) ? Math.ceil((rMs - todayMs) / 86_400_000) : 999;
    return {
      id: String(obj.id),
      name: String(obj.name),
      provider: String(obj.provider),
      category: String(obj.category || 'Infraestructura'),
      billing_cycle: obj.billing_cycle === 'annual' ? 'annual' : 'monthly',
      amount_usd: Number(obj.amount_usd || 0),
      renewal_date: String(obj.renewal_date),
      auto_renew: Boolean(obj.auto_renew),
      notes: String(obj.notes || ''),
      active: Boolean(obj.active),
      days_until_renewal: days,
      created_at: String(obj.created_at),
      updated_at: String(obj.updated_at),
    };
  });
}

export function upsertSubscription(input: {
  id?: string;
  name: string;
  provider: string;
  category?: string;
  billing_cycle?: 'monthly' | 'annual';
  amount_usd: number;
  renewal_date: string;
  auto_renew?: boolean;
  notes?: string;
  active?: boolean;
}): SaasSubscriptionRecord {
  ensureDefaultSubscriptions();
  const rawDb = getDb();
  const now = new Date().toISOString();
  const id = input.id && input.id.trim() ? input.id.trim() : `sub_${crypto.randomUUID().slice(0, 8)}`;

  const existing = rawDb.exec(`SELECT id FROM saas_subscriptions WHERE id = ?`, [id])[0]?.values[0];
  if (existing) {
    rawDb.run(
      `UPDATE saas_subscriptions
       SET name = ?, provider = ?, category = ?, billing_cycle = ?, amount_usd = ?, renewal_date = ?, auto_renew = ?, notes = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.name.trim(),
        input.provider.trim(),
        String(input.category || 'Infraestructura').trim(),
        input.billing_cycle === 'annual' ? 'annual' : 'monthly',
        Number(input.amount_usd || 0),
        input.renewal_date,
        input.auto_renew === false ? 0 : 1,
        String(input.notes || '').trim(),
        input.active === false ? 0 : 1,
        now,
        id,
      ]
    );
  } else {
    rawDb.run(
      `INSERT INTO saas_subscriptions
       (id, name, provider, category, billing_cycle, amount_usd, renewal_date, auto_renew, notes, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.name.trim(),
        input.provider.trim(),
        String(input.category || 'Infraestructura').trim(),
        input.billing_cycle === 'annual' ? 'annual' : 'monthly',
        Number(input.amount_usd || 0),
        input.renewal_date,
        input.auto_renew === false ? 0 : 1,
        String(input.notes || '').trim(),
        input.active === false ? 0 : 1,
        now,
        now,
      ]
    );
  }
  db.persist();
  return listSubscriptions().find((s) => s.id === id)!;
}

export function deleteSubscription(id: string): void {
  getDb().run(`DELETE FROM saas_subscriptions WHERE id = ?`, [id]);
  db.persist();
}

export function getUpcomingSubscriptions(withinDays = 7): SaasSubscriptionRecord[] {
  return listSubscriptions().filter((s) => s.active && s.days_until_renewal <= withinDays && s.days_until_renewal >= -3);
}

export async function getAdminFinancialSummary(idempresa?: number) {
  const subs = listSubscriptions();
  const activeSubs = subs.filter((s) => s.active);
  const monthlyBurnUsd = Number(
    activeSubs
      .reduce((acc, s) => acc + (s.billing_cycle === 'annual' ? s.amount_usd / 12 : s.amount_usd), 0)
      .toFixed(2)
  );
  const upcomingRenewals = getUpcomingSubscriptions(7);
  const erp = await fetchErpLowStockProducts(idempresa).catch(() => null);
  const quotes = listSalesQuotes(30);
  const pendingQuotesTotal = Number(
    quotes.filter((q) => q.status === 'sent' || q.status === 'draft').reduce((acc, q) => acc + q.total, 0).toFixed(2)
  );
  const acceptedQuotesTotal = Number(
    quotes.filter((q) => q.status === 'accepted').reduce((acc, q) => acc + q.total, 0).toFixed(2)
  );

  return {
    monthlyBurnUsd,
    activeSubscriptionsCount: activeSubs.length,
    upcomingRenewals,
    subscriptions: subs,
    erpResumen: erp?.resumen || null,
    erpEmpresa: erp?.selectedEmpresaNombre || null,
    erpIdempresa: erp?.selectedIdempresa || null,
    pendingQuotesTotal,
    acceptedQuotesTotal,
  };
}

// ==================== 06. LEGAL RD: EXTRACTOR PDF/DOCX + PLANTILLAS RD ====================

export const LEGAL_RD_TEMPLATES = [
  {
    id: 'nda_rd',
    title: 'Acuerdo de Confidencialidad (NDA) — República Dominicana',
    category: 'Ley 172-13 · Ley 479-08',
    content: `ACUERDO DE CONFIDENCIALIDAD Y NO DIVULGACIÓN (NDA)

En la ciudad de Santo Domingo de Guzmán, Distrito Nacional, República Dominicana, a los [DÍA] días del mes de [MES] del año [AÑO].

ENTRE:
1) SALVATHORE GROUP, S.R.L., sociedad comercial organizada de conformidad con la Ley General de Sociedades Comerciales No. 479-08, provista del RNC [RNC SALVATHORE], con domicilio social en [DIRECCIÓN SANTO DOMINGO], debidamente representada por [NOMBRE REPRESENTANTE], cédula [CÉDULA], (en lo adelante "LA PARTE REVELADORA"); y
2) [RAZÓN SOCIAL CONTRAPARTE], sociedad comercial provista del RNC/Cédula No. [RNC CONTRAPARTE], con domicilio en [DIRECCIÓN CONTRAPARTE], (en lo adelante "LA PARTE RECEPTORA").

PRIMERO (Objeto): Proteger toda Información Confidencial técnica, comercial, bases de datos, precios, códigos fuente y estrategias compartidas entre las partes.
SEGUNDO (Protección de Datos - Ley 172-13): Todo tratamiento de datos personales deberá cumplir estrictamente con la Ley Orgánica sobre Protección de Datos de Carácter Personal No. 172-13 de la República Dominicana.
TERCERO (Vigencia): La obligación de confidencialidad permanecerá vigente durante el período de evaluación comercial y por tres (3) años adicionales tras su terminación.
CUARTO (Firma Electrónica - Ley 126-02): Las partes reconocen plena validez jurídica a la suscripción electrónica conforme a la Ley 126-02 sobre Comercio Electrónico, Documentos y Firmas Digitales.
QUINTO (Ley Aplicable y Jurisdicción): El presente acuerdo se rige por las leyes de la República Dominicana, sometiéndose las partes a los tribunales competentes del Distrito Nacional.`,
  },
  {
    id: 'iguala_servicios_rd',
    title: 'Contrato de Igualas / Servicios Profesionales B2B (Sin Vínculo Laboral)',
    category: 'Código Civil · Ley 16-92 · DGII NCF',
    content: `CONTRATO DE PRESTACIÓN DE SERVICIOS PROFESIONALES / IGUALA TÉCNICA

ENTRE: SALVATHORE GROUP, S.R.L. (RNC [RNC SALVATHORE]) y [RAZÓN SOCIAL CLIENTE] (RNC [RNC CLIENTE]), con domicilio en Santo Domingo, República Dominicana.

PRIMERO (Alcance): El Prestador ejecutará servicios técnicos/tecnológicos independientes descritos en el Anexo A, sin relación de subordinación laboral ni horario fijo, excluyendo expresamente la aplicación del Código de Trabajo (Ley 16-92) y aportes a la TSS.
SEGUNDO (Honorarios y Comprobantes Fiscales DGII): El Cliente pagará mensualmente la suma de USD $[MONTO] más el 18% de ITBIS contra entrega de Comprobante Fiscal válido (NCF B01 / e-CF E31) emitido por el Prestador. Si aplicaran retenciones de ISR o ITBIS según la Norma General DGII vigente, el Cliente entregará certificación oficial de retención dentro de los primeros diez (10) días del mes siguiente.
TERCERO (Propiedad Intelectual y Confidencialidad): Conforme a la Ley 65-00 y Ley 172-13, el entregable pagado se transfiere al Cliente salvo librerías o herramientas base preexistentes del Prestador.
CUARTO (Terminación): Cualquiera de las partes podrá dar por terminado el contrato con preaviso escrito de treinta (30) días calendario, sin renovación automática tácita no autorizada por escrito.
QUINTO (Jurisdicción): Tribunales del Distrito Nacional, República Dominicana.`,
  },
  {
    id: 'suministro_rd',
    title: 'Contrato Marco de Suministro y Compra-Venta de Equipos RD',
    category: 'Código Comercio · Ley 358-05 · Garantía',
    content: `CONTRATO MARCO DE SUMINISTRO Y COMPRA-VENTA MERCANTIL

ENTRE: SALVATHORE GROUP, S.R.L. (RNC [RNC SALVATHORE]) y [PROVEEDOR O CLIENTE] (RNC [RNC CONTRAPARTE]).

PRIMERO (Objeto): Suministro de equipos tecnológicos y hardware conforme a las Órdenes de Compra aprobadas por escrito.
SEGUNDO (Precios, ITBIS y NCF): Los precios se cotizan en [USD/DOP] desglosando el ITBIS (18%) y respaldados con factura con Valor Fiscal (NCF B01 / e-CF E31).
TERCERO (Plazo de Entrega y Penalidad por Retraso): El vendedor garantiza la entrega en [DÍAS] días hábiles en Santo Domingo. Toda recepción estará sujeta a inspección técnica dentro de cinco (5) días hábiles.
CUARTO (Garantía): Los equipos contarán con garantía mínima de [12] meses contra defectos de fabricación conforme a la Ley No. 358-05. La responsabilidad civil total queda limitada al monto efectivamente pagado en la Orden de Compra correspondiente.
QUINTO (Jurisdicción): Leyes de la República Dominicana y tribunales del Distrito Nacional.`,
  },
];

/**
 * Extractor ligero sin dependencias nativas para TXT, MD, DOCX (zip DEFLATE) y PDF (FlateDecode streams).
 */
export function extractDocumentText(buffer: Buffer, filename: string): { ok: boolean; text: string; format: string; error?: string } {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  try {
    if (ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'json') {
      return { ok: true, text: buffer.toString('utf8').trim(), format: ext };
    }

    if (ext === 'docx') {
      // Buscar entrada word/document.xml dentro del ZIP local file headers
      let offset = 0;
      while (offset + 30 < buffer.length) {
        const sig = buffer.readUInt32LE(offset);
        if (sig !== 0x04034b50) {
          offset += 1;
          continue;
        }
        const method = buffer.readUInt16LE(offset + 8);
        const compSize = buffer.readUInt32LE(offset + 18);
        const fnameLen = buffer.readUInt16LE(offset + 26);
        const extraLen = buffer.readUInt16LE(offset + 28);
        const dataStart = offset + 30 + fnameLen + extraLen;
        const entryName = buffer.toString('utf8', offset + 30, offset + 30 + fnameLen);

        if (entryName === 'word/document.xml') {
          const slice = buffer.subarray(dataStart, compSize > 0 ? dataStart + compSize : buffer.length);
          const xmlBuf = method === 8 ? zlib.inflateRawSync(slice) : slice;
          const xml = xmlBuf.toString('utf8');
          const cleanText = xml
            .replace(/<\/w:p>/g, '\n')
            .replace(/<w:tab\/>/g, '\t')
            .replace(/<[^>]+>/g, ' ')
            .replace(/[ \t]+/g, ' ')
            .replace(/\n\s+/g, '\n')
            .trim();
          return { ok: true, text: cleanText, format: 'docx' };
        }
        offset = dataStart + Math.max(0, compSize);
      }
      return { ok: false, text: '', format: 'docx', error: 'No se encontró word/document.xml dentro del archivo DOCX.' };
    }

    if (ext === 'pdf') {
      const latin = buffer.toString('latin1');
      const chunks: string[] = [];
      const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
      let match: RegExpExecArray | null;
      while ((match = streamRegex.exec(latin)) !== null) {
        const rawStream = Buffer.from(match[1], 'latin1');
        let decoded = '';
        try {
          decoded = zlib.inflateSync(rawStream).toString('latin1');
        } catch {
          decoded = match[1];
        }
        // Extraer literales PDF entre paréntesis (...) en operadores Tj / TJ
        const parenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
        let pm: RegExpExecArray | null;
        while ((pm = parenRegex.exec(decoded)) !== null) {
          chunks.push(
            pm[1]
              .replace(/\\n/g, '\n')
              .replace(/\\r/g, '')
              .replace(/\\([()\\])/g, '$1')
          );
        }
      }
      const extracted = chunks.join(' ').replace(/\s+/g, ' ').trim();
      if (extracted.length < 20) {
        return {
          ok: false,
          text: '',
          format: 'pdf',
          error: 'PDF escaneado o con fuente embebida comprimida; copia y pega el texto o súbelo en .docx/.txt.',
        };
      }
      return { ok: true, text: extracted, format: 'pdf' };
    }

    return { ok: false, text: '', format: ext || 'unknown', error: `Formato .${ext} no soportado. Usa .txt, .md, .docx o .pdf.` };
  } catch (err: any) {
    return { ok: false, text: '', format: ext, error: err?.message || 'Error leyendo archivo' };
  }
}

// ==================== 01. COMPRAS: RFQ DIRECTO A PROVEEDORES ====================

export async function sendProcurementRfqEmail(input: {
  supplier_email: string;
  supplier_name?: string;
  product_query: string;
  quantity: number;
  notes?: string;
  agent_profile?: string;
  actor?: string;
}) {
  const agent = input.agent_profile || 'marcos';
  const sig = getEmailSignature(agent);
  const subject = `Solicitud de Cotización (RFQ): ${input.product_query} (Cant: ${input.quantity}) — Salvathore Group`;
  const body = [
    `Estimado equipo de ${input.supplier_name || 'Ventas'},`,
    '',
    `Por medio de la presente solicitamos cotización formal para los siguientes artículos:`,
    `• Producto / Especificación: ${input.product_query}`,
    `• Cantidad requerida: ${input.quantity} unidad(es)`,
    input.notes ? `• Condiciones / Notas: ${input.notes}` : '',
    '',
    'Agradecemos indicar en su respuesta:',
    '1. Precio unitario y desglose de ITBIS (si aplica en RD).',
    '2. Disponibilidad inmediata y tiempo de entrega estimado.',
    '3. Condiciones de pago y validez de la oferta.',
    '',
    'Quedamos atentos a su respuesta por esta misma vía.',
  ]
    .filter((l) => l !== '')
    .join('\n');

  const res = await sendEmailViaResend(
    null,
    {
      from_email: sig?.email || 'compras@salvathore.lat',
      to_email: input.supplier_email,
      subject,
      body_text: body,
      agent_profile: agent,
      include_signature: true,
    },
    input.actor || 'admin'
  );
  return res;
}

// ==================== 04. SISTEMAS & APROBACIÓN RÁPIDA FIRMADA ====================

export function createQuickApprovalTokens(
  kind: 'workflow' | 'procurement' | 'quote',
  targetId: string,
  baseUrl = 'https://dashboard.salvathore.lat'
): { approveUrl: string; rejectUrl: string } {
  const rawDb = getDb();
  const now = new Date().toISOString();
  const exp = new Date(Date.now() + 72 * 3600_000).toISOString();

  const approveTok = `ap_${crypto.randomBytes(16).toString('hex')}`;
  const rejectTok = `rj_${crypto.randomBytes(16).toString('hex')}`;

  rawDb.run(
    `INSERT INTO approval_tokens (token, kind, target_id, action, expires_at, used_at, created_at) VALUES (?, ?, ?, 'approve', ?, '', ?)`,
    [approveTok, kind, targetId, exp, now]
  );
  rawDb.run(
    `INSERT INTO approval_tokens (token, kind, target_id, action, expires_at, used_at, created_at) VALUES (?, ?, ?, 'reject', ?, '', ?)`,
    [rejectTok, kind, targetId, exp, now]
  );
  db.persist();

  const cleanBase = baseUrl.replace(/\/+$/, '');
  return {
    approveUrl: `${cleanBase}/api/public/quick-approve?token=${approveTok}`,
    rejectUrl: `${cleanBase}/api/public/quick-approve?token=${rejectTok}`,
  };
}

export async function executeQuickApprovalToken(token: string): Promise<{ ok: boolean; html: string }> {
  const rawDb = getDb();
  const res = rawDb.exec(`SELECT token, kind, target_id, action, expires_at, used_at FROM approval_tokens WHERE token = ?`, [token]);
  const row = res[0]?.values[0];
  if (!row) {
    return {
      ok: false,
      html: `<html><body style="font-family:sans-serif;padding:40px;background:#f8fafc;"><h2>⚠️ Enlace inválido o inexistente</h2></body></html>`,
    };
  }

  const kind = String(row[1]);
  const targetId = String(row[2]);
  const action = String(row[3]);
  const expiresAt = String(row[4]);
  const usedAt = String(row[5] || '');

  if (usedAt) {
    return {
      ok: false,
      html: `<html><body style="font-family:sans-serif;padding:40px;background:#f8fafc;"><h2>ℹ️ Este enlace ya fue utilizado el ${usedAt}</h2><p><a href="https://dashboard.salvathore.lat">Ir al Dashboard</a></p></body></html>`,
    };
  }
  if (Date.now() > new Date(expiresAt).getTime()) {
    return {
      ok: false,
      html: `<html><body style="font-family:sans-serif;padding:40px;background:#f8fafc;"><h2>⏰ Enlace expirado (>72h)</h2><p>Aprueba directamente desde <a href="https://dashboard.salvathore.lat">dashboard.salvathore.lat</a>.</p></body></html>`,
    };
  }

  const now = new Date().toISOString();
  let resultLabel = '';

  if (kind === 'workflow') {
    const decision = action === 'approve' ? 'approved' : 'rejected';
    decideInterDeptWorkflow(targetId, decision, 'quick-link-email');
    resultLabel = `Flujo Inter-Departamental ${targetId}: ${decision === 'approved' ? 'AUTORIZADO ✅' : 'RECHAZADO ❌'}`;
  } else if (kind === 'procurement') {
    const decision = action === 'approve' ? 'approved' : 'rejected';
    await decideProcurementRequest(targetId, decision, 'quick-link-email');
    resultLabel = `Orden de Compra ${targetId}: ${decision === 'approved' ? 'AUTORIZADA ✅' : 'RECHAZADA ❌'}`;
  } else if (kind === 'quote') {
    if (action === 'approve') {
      await sendSalesQuoteViaResend(targetId, 'quick-link-email');
      resultLabel = `Cotización ${targetId} enviada al cliente por Resend ✅`;
    } else {
      updateSalesQuoteStatus(targetId, 'expired');
      resultLabel = `Cotización ${targetId} marcada como expirada ❌`;
    }
  }

  rawDb.run(`UPDATE approval_tokens SET used_at = ? WHERE target_id = ? AND kind = ?`, [now, targetId, kind]);
  db.persist();

  return {
    ok: true,
    html: `<!DOCTYPE html><html><body style="font-family:-apple-system,sans-serif;background:#0f172a;color:#fff;padding:48px;text-align:center;">
      <div style="max-width:480px;margin:0 auto;background:#1e293b;padding:32px;border-radius:16px;border:1px solid #334155;">
        <h2 style="margin-top:0;color:#10b981;">Acción Registrada</h2>
        <p style="font-size:15px;color:#e2e8f0;">${resultLabel}</p>
        <a href="https://dashboard.salvathore.lat" style="display:inline-block;margin-top:18px;padding:10px 20px;background:#10b981;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold;">Abrir Launchpad Dashboard</a>
      </div>
    </body></html>`,
  };
}

export async function getSystemsOverviewWithHealth() {
  const services = db.getServices();
  const sslWarnings = services.filter(
    (s) => typeof s.ssl_days_remaining === 'number' && s.ssl_days_remaining >= 0 && s.ssl_days_remaining <= 15
  );
  const offlineServices = services.filter((s) => s.status === 'offline' || s.status === 'degraded');
  const recentIncidents = db.getIncidents(15);

  return {
    totalServices: services.length,
    onlineCount: services.filter((s) => s.status === 'online').length,
    offlineServices,
    sslWarnings,
    recentIncidents,
  };
}
