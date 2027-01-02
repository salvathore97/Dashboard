import crypto from 'node:crypto';
import { db } from './db.js';
import { getDecryptedConnectionsByType } from './vault.js';
import { generateHermesReply } from './crm.js';
import { buildCombinedAgentPrompt } from './enterprise.js';

export interface EmailMessageRecord {
  id: string;
  direction: 'inbound' | 'outbound';
  from_email: string;
  to_email: string;
  subject: string;
  body_text: string;
  dept_id: string;
  agent_profile: string;
  ai_draft: string;
  status: 'unread' | 'drafting' | 'draft_ready' | 'sent' | 'error';
  resend_id: string;
  approved_by: string;
  created_at: string;
  updated_at: string;
}

export interface EmailSignatureRecord {
  profile: string;
  full_name: string;
  title: string;
  email: string;
  phone: string;
  website: string;
  company_note: string;
  dept_id: string;
  updated_at: string;
}

const DEFAULT_SIGNATURES: Omit<EmailSignatureRecord, 'updated_at'>[] = [
  { profile: 'sofia', full_name: 'Sofía Rodríguez', title: 'Secretaría Ejecutiva & Orquestadora Central', email: 'contacto@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_admin' },
  { profile: 'victor', full_name: 'Víctor Méndez', title: 'Director Financiero (CFO) & Contabilidad', email: 'admin@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_admin' },
  { profile: 'marcos', full_name: 'Marcos Peña', title: 'Director de Compras & Sourcing', email: 'compras@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_procurement' },
  { profile: 'rodrigo', full_name: 'Rodrigo Santana', title: 'Analista de Proveedores & Cotizador', email: 'compras@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_procurement' },
  { profile: 'daniel', full_name: 'Daniel Castro', title: 'Coordinador de Logística & Inventarios', email: 'compras@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_procurement' },
  { profile: 'valeria', full_name: 'Valeria Morales', title: 'Ejecutiva de Ventas & Presupuestos', email: 'ventas@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_sales' },
  { profile: 'jorge', full_name: 'Jorge Guzmán', title: 'Especialista de Atención al Cliente (Print OS)', email: 'ventas@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_sales' },
  { profile: 'lucas', full_name: 'Lucas Vargas', title: 'Ejecutivo de Seguimiento Comercial', email: 'ventas@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_sales' },
  { profile: 'camila', full_name: 'Camila Herrera', title: 'Directora de Marketing & Estrategia Comercial', email: 'marketing@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_commercial' },
  { profile: 'elena', full_name: 'Elena Ruiz', title: 'Creadora de Contenido & Copywriting', email: 'marketing@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_commercial' },
  { profile: 'steven', full_name: 'Steven Núñez', title: 'Editor SEO & Publicación Digital', email: 'marketing@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_commercial' },
  { profile: 'diana', full_name: 'Diana Cruz', title: 'Investigadora de Mercado & Inteligencia', email: 'marketing@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_commercial' },
  { profile: 'gabriel', full_name: 'Gabriel Torres', title: 'Ingeniero DevOps & Infraestructura Cloud', email: 'sistemas@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_systems' },
  { profile: 'mateo', full_name: 'Mateo Reyes', title: 'Ingeniero Full-Stack & Mantenimiento', email: 'sistemas@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_systems' },
  { profile: 'alex', full_name: 'Alex Paredes', title: 'Arquitecto de Sistemas & Soluciones', email: 'sistemas@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_systems' },
  { profile: 'nicolas', full_name: 'Nicolás Jiménez', title: 'Auditor QA & Seguridad Informática', email: 'sistemas@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_systems' },
  { profile: 'legal', full_name: 'Dirección Legal Corporativa', title: 'Analista de Contratos & Cumplimiento (República Dominicana)', email: 'legal@salvathore.lat', phone: '+1 (809) 555-0100', website: 'https://salvathore.site/', company_note: 'Este mensaje y sus archivos adjuntos son confidenciales y para uso exclusivo de Salvathore Group, S.R.L.', dept_id: 'dept_legal' },
];

export function ensureDefaultSignatures(): void {
  const rawDb = getDb();
  try {
    const countRes = rawDb.exec('SELECT COUNT(*) FROM email_signatures');
    const count = Number(countRes[0]?.values[0]?.[0] || 0);
    if (count >= DEFAULT_SIGNATURES.length) return;
    const now = new Date().toISOString();
    for (const s of DEFAULT_SIGNATURES) {
      rawDb.run(
        `INSERT OR IGNORE INTO email_signatures (profile, full_name, title, email, phone, website, company_note, dept_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [s.profile, s.full_name, s.title, s.email, s.phone, s.website, s.company_note, s.dept_id, now]
      );
    }
    db.persist();
  } catch {
    /* migration v17 creates table */
  }
}

function rowToSignature(columns: string[], row: any[]): EmailSignatureRecord {
  const obj: Record<string, any> = {};
  columns.forEach((c, i) => { obj[c] = row[i]; });
  return {
    profile: String(obj.profile),
    full_name: String(obj.full_name),
    title: String(obj.title),
    email: String(obj.email),
    phone: String(obj.phone),
    website: String(obj.website),
    company_note: String(obj.company_note),
    dept_id: String(obj.dept_id),
    updated_at: String(obj.updated_at || ''),
  };
}

export function listEmailSignatures(): EmailSignatureRecord[] {
  ensureDefaultSignatures();
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT profile, full_name, title, email, phone, website, company_note, dept_id, updated_at
     FROM email_signatures ORDER BY dept_id ASC, full_name ASC`
  );
  if (!res[0]) return [];
  return res[0].values.map((r) => rowToSignature(res[0].columns, r));
}

export function getEmailSignature(profile: string): EmailSignatureRecord | null {
  ensureDefaultSignatures();
  const rawDb = getDb();
  const safe = profile.replace(/'/g, "''");
  const res = rawDb.exec(
    `SELECT profile, full_name, title, email, phone, website, company_note, dept_id, updated_at
     FROM email_signatures WHERE profile = '${safe}'`
  );
  if (!res[0]?.values[0]) return null;
  return rowToSignature(res[0].columns, res[0].values[0]);
}

export function updateEmailSignature(
  profile: string,
  patch: Partial<Omit<EmailSignatureRecord, 'profile' | 'dept_id' | 'updated_at'>>,
  actor = 'admin'
): EmailSignatureRecord | null {
  const existing = getEmailSignature(profile);
  if (!existing) return null;
  const now = new Date().toISOString();
  const rawDb = getDb();
  rawDb.run(
    `UPDATE email_signatures SET full_name = ?, title = ?, email = ?, phone = ?, website = ?, company_note = ?, updated_at = ? WHERE profile = ?`,
    [
      patch.full_name !== undefined ? String(patch.full_name).trim() : existing.full_name,
      patch.title !== undefined ? String(patch.title).trim() : existing.title,
      patch.email !== undefined ? String(patch.email).trim() : existing.email,
      patch.phone !== undefined ? String(patch.phone).trim() : existing.phone,
      patch.website !== undefined ? String(patch.website).trim() : existing.website,
      patch.company_note !== undefined ? String(patch.company_note).trim() : existing.company_note,
      now,
      profile,
    ]
  );
  db.persist();
  db.logAudit('EMAIL_SIGNATURE_UPDATED', `Firma de @${profile} actualizada por ${actor}`);
  return getEmailSignature(profile);
}

export function renderEmailSignatureHtml(sig: EmailSignatureRecord): string {
  const esc = (v: string) =>
    String(v || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const cleanWeb = sig.website.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const hrefWeb = /^https?:\/\//i.test(sig.website) ? sig.website : `https://${sig.website}`;
  return `<table cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;max-width:600px;width:100%;">
  <tr>
    <td style="vertical-align:middle;width:78px;padding-right:16px;">
      <img src="https://dashboard.salvathore.lat/sg-logo.png" alt="SG" width="66" height="66" style="display:block;border-radius:50%;background:#f1f5f9;border:1px solid #e2e8f0;" />
    </td>
    <td style="border-left:2px solid #c25e00;padding-left:16px;vertical-align:top;">
      <div style="font-size:16px;font-weight:700;color:#0f172a;line-height:1.25;">${esc(sig.full_name)}</div>
      <div style="font-size:12px;font-weight:700;color:#b45309;margin-top:2px;margin-bottom:8px;">${esc(sig.title)}</div>
      <div style="font-size:12px;color:#475569;line-height:1.55;">
        <div>&#9993;&#65039; E-mail: <a href="mailto:${esc(sig.email)}" style="color:#0369a1;text-decoration:none;font-weight:600;">${esc(sig.email)}</a></div>
        <div>&#128222; Tel: <a href="tel:${esc(sig.phone.replace(/[^+\d]/g, ''))}" style="color:#0369a1;text-decoration:none;font-weight:600;">${esc(sig.phone)}</a></div>
        <div>&#127760; Web: <a href="${esc(hrefWeb)}" target="_blank" style="color:#0369a1;text-decoration:none;font-weight:600;">${esc(cleanWeb)}</a></div>
      </div>
      <div style="margin-top:8px;font-size:11px;font-style:italic;color:#64748b;">&#128274; ${esc(sig.company_note)}</div>
    </td>
  </tr>
</table>`;
}

function getDb() {
  const raw = db.getRawDb();
  if (!raw) throw new Error('Base de datos SQLite no inicializada');
  return raw;
}

function rowToEmail(columns: string[], row: any[]): EmailMessageRecord {
  const obj: Record<string, any> = {};
  columns.forEach((c, i) => { obj[c] = row[i]; });
  return {
    id: String(obj.id),
    direction: (obj.direction as 'inbound' | 'outbound') || 'inbound',
    from_email: String(obj.from_email || ''),
    to_email: String(obj.to_email || ''),
    subject: String(obj.subject || ''),
    body_text: String(obj.body_text || ''),
    dept_id: String(obj.dept_id || 'dept_sales'),
    agent_profile: String(obj.agent_profile || 'valeria'),
    ai_draft: String(obj.ai_draft || ''),
    status: (obj.status as EmailMessageRecord['status']) || 'unread',
    resend_id: String(obj.resend_id || ''),
    approved_by: String(obj.approved_by || ''),
    created_at: String(obj.created_at || ''),
    updated_at: String(obj.updated_at || ''),
  };
}

export function detectRouteFromEmail(toEmail: string, subject: string, body: string): {
  dept_id: string;
  agent_profile: string;
} {
  const combined = `${toEmail} ${subject} ${body}`.toLowerCase();
  if (toEmail.toLowerCase().includes('legal@') || /contrato|nda|cl[aá]usula|acuerdo|notari|legal/.test(combined)) {
    return { dept_id: 'dept_legal', agent_profile: 'legal' };
  }
  if (toEmail.toLowerCase().includes('compras@') || /suplidor|orden de compra|reposici[oó]n|proveedor|amazon|aliexpress/.test(combined)) {
    return { dept_id: 'dept_procurement', agent_profile: 'marcos' };
  }
  if (toEmail.toLowerCase().includes('sistemas@') || /servidor|coolify|error|ca[ií]da|ssl|bug/.test(combined)) {
    return { dept_id: 'dept_systems', agent_profile: 'gabriel' };
  }
  if (toEmail.toLowerCase().includes('admin@') || /factura|dgii|ncf|e-cf|pago|presupuesto/.test(combined)) {
    return { dept_id: 'dept_admin', agent_profile: 'victor' };
  }
  if (toEmail.toLowerCase().includes('marketing@') || /campa[nñ]a|blog|redes|publicidad/.test(combined)) {
    return { dept_id: 'dept_commercial', agent_profile: 'camila' };
  }
  return { dept_id: 'dept_sales', agent_profile: 'valeria' };
}

export function getResendMeta(): { configured: boolean; senderDefault: string } {
  const conn = getDecryptedConnectionsByType('resend')[0];
  if (conn && conn.secret) {
    return {
      configured: true,
      senderDefault: conn.model || 'compras@salvathore.lat',
    };
  }
  const envKey = process.env.RESEND_API_KEY || '';
  return {
    configured: Boolean(envKey),
    senderDefault: 'compras@salvathore.lat',
  };
}

export function listEmailMessages(limit = 50): EmailMessageRecord[] {
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT id, direction, from_email, to_email, subject, body_text, dept_id, agent_profile, ai_draft, status, resend_id, approved_by, created_at, updated_at
     FROM email_messages ORDER BY created_at DESC LIMIT ${Math.max(1, Math.min(200, Number(limit)))}`
  );
  if (!res[0]) return [];
  return res[0].values.map((r) => rowToEmail(res[0].columns, r));
}

export function getEmailMessage(id: string): EmailMessageRecord | null {
  const rawDb = getDb();
  const safe = id.replace(/'/g, "''");
  const res = rawDb.exec(
    `SELECT id, direction, from_email, to_email, subject, body_text, dept_id, agent_profile, ai_draft, status, resend_id, approved_by, created_at, updated_at
     FROM email_messages WHERE id = '${safe}'`
  );
  if (!res[0]?.values[0]) return null;
  return rowToEmail(res[0].columns, res[0].values[0]);
}

export function createInboundEmailMessage(
  input: {
    from_email: string;
    to_email: string;
    subject: string;
    body_text: string;
    direction?: 'inbound' | 'outbound';
    agent_profile?: string;
    autoDraft?: boolean;
  }
): EmailMessageRecord {
  const rawDb = getDb();
  const id = `eml_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const route = detectRouteFromEmail(input.to_email, input.subject, input.body_text);
  const chosenAgent = input.agent_profile || route.agent_profile;
  const dir = input.direction || 'inbound';

  rawDb.run(
    `INSERT INTO email_messages
     (id, direction, from_email, to_email, subject, body_text, dept_id, agent_profile, ai_draft, status, resend_id, approved_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, '', '', ?, ?)`,
    [
      id,
      dir,
      String(input.from_email || '').trim(),
      String(input.to_email || '').trim(),
      String(input.subject || '(Sin asunto)').trim(),
      String(input.body_text || '').trim().slice(0, 12000),
      route.dept_id,
      chosenAgent,
      input.autoDraft ? 'drafting' : 'unread',
      now,
      now,
    ]
  );
  db.persist();
  db.logAudit('EMAIL_RECEIVED', `${dir === 'inbound' ? 'Recibido' : 'Borrador'} "${input.subject}" (${input.from_email} -> ${input.to_email})`);

  if (input.autoDraft) {
    setImmediate(() => {
      generateEmailAiDraft(id, chosenAgent).catch(() => {});
    });
  }

  return getEmailMessage(id)!;
}

export async function generateEmailAiDraft(id: string, agentOverride?: string): Promise<EmailMessageRecord | null> {
  const existing = getEmailMessage(id);
  if (!existing) return null;

  const rawDb = getDb();
  const profile = (agentOverride || existing.agent_profile || 'valeria').trim();
  rawDb.run(`UPDATE email_messages SET status = 'drafting', agent_profile = ?, updated_at = ? WHERE id = ?`, [
    profile,
    new Date().toISOString(),
    id,
  ]);
  db.persist();

  const { hermesProfile, combinedSystemPrompt } = buildCombinedAgentPrompt(profile);
  const prompt = [
    `Redacta un borrador profesional de respuesta para este correo recibido en Salvathore Group.`,
    `De: ${existing.from_email}`,
    `Para: ${existing.to_email}`,
    `Asunto: ${existing.subject}`,
    `Contenido del correo:`,
    existing.body_text.slice(0, 4000),
    '',
    'Instrucciones: Redacta únicamente el cuerpo del correo de respuesta en español claro, cortés y profesional, respetando tus permisos y políticas del departamento.',
  ].join('\n');

  try {
    const { reply, provider } = await generateHermesReply([], prompt, hermesProfile, combinedSystemPrompt);
    const now = new Date().toISOString();
    const nextStatus = provider === 'deterministic-fallback' ? 'error' : 'draft_ready';
    rawDb.run(
      `UPDATE email_messages SET ai_draft = ?, status = ?, updated_at = ? WHERE id = ?`,
      [reply, nextStatus, now, id]
    );
    db.persist();
    return getEmailMessage(id);
  } catch (err: any) {
    rawDb.run(`UPDATE email_messages SET status = 'error', ai_draft = ?, updated_at = ? WHERE id = ?`, [
      err?.message || 'Error generando borrador',
      new Date().toISOString(),
      id,
    ]);
    db.persist();
    return getEmailMessage(id);
  }
}

export async function sendEmailViaResend(
  id: string | null,
  payload: {
    from_email?: string;
    to_email: string;
    subject: string;
    body_text: string;
    html_body?: string;
    agent_profile?: string;
    include_signature?: boolean;
  },
  actor = 'admin'
): Promise<{ ok: boolean; resend_id?: string; error?: string; email?: EmailMessageRecord | null }> {
  const conn = getDecryptedConnectionsByType('resend')[0];
  const apiKey = conn?.secret || process.env.RESEND_API_KEY || '';
  const apiBase = (conn?.base_url || 'https://api.resend.com').replace(/\/+$/, '');
  const defaultFrom = conn?.model || 'compras@salvathore.lat';

  if (!apiKey) {
    return { ok: false, error: 'Resend API Key no configurada en Bóveda & Conexiones.' };
  }

  const sig = payload.agent_profile ? getEmailSignature(payload.agent_profile) : null;
  const fromEmail = (payload.from_email || sig?.email || defaultFrom).trim();
  const displayName = sig?.full_name || 'Salvathore Group';
  const formattedFrom = fromEmail.includes('<') ? fromEmail : `${displayName} <${fromEmail}>`;
  const toEmail = payload.to_email.trim();
  const subject = payload.subject.trim();
  const textBody = payload.body_text.trim();

  if (!toEmail || !subject || !textBody) {
    return { ok: false, error: 'Destinatario, asunto y contenido son obligatorios.' };
  }

  try {
    const useSig = payload.include_signature !== false && sig !== null;
    const sigHtml = useSig && sig ? renderEmailSignatureHtml(sig) : '';
    const sigText = useSig && sig ? `\n\n--\n${sig.full_name}\n${sig.title}\nE-mail: ${sig.email} | Tel: ${sig.phone} | Web: ${sig.website}\n${sig.company_note}` : '';

    const html = payload.html_body
      ? `${payload.html_body}${sigHtml}`
      : `<div style="font-family:Arial,Helvetica,sans-serif;line-height:1.6;color:#0f172a;max-width:640px">${textBody
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/\n/g, '<br/>')}${sigHtml}</div>`;

    const res = await fetch(`${apiBase}/emails`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        from: formattedFrom,
        to: [toEmail],
        subject,
        text: `${textBody}${sigText}`,
        html,
      }),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.message || `Resend HTTP ${res.status}` };
    }

    const resendId = String(data?.id || 'sent');
    const rawDb = getDb();
    const now = new Date().toISOString();

    if (id && getEmailMessage(id)) {
      rawDb.run(
        `UPDATE email_messages SET ai_draft = ?, status = 'sent', resend_id = ?, approved_by = ?, updated_at = ? WHERE id = ?`,
        [textBody, resendId, actor, now, id]
      );
      db.persist();
      db.logAudit('EMAIL_SENT_RESEND', `${actor} envió respuesta via Resend (${resendId}) a ${toEmail}`);
      return { ok: true, resend_id: resendId, email: getEmailMessage(id) };
    } else {
      const newId = `eml_${crypto.randomUUID().slice(0, 8)}`;
      rawDb.run(
        `INSERT INTO email_messages
         (id, direction, from_email, to_email, subject, body_text, dept_id, agent_profile, ai_draft, status, resend_id, approved_by, created_at, updated_at)
         VALUES (?, 'outbound', ?, ?, ?, ?, 'dept_sales', ?, ?, 'sent', ?, ?, ?, ?)`,
        [
          newId,
          fromEmail,
          toEmail,
          subject,
          textBody,
          payload.agent_profile || 'valeria',
          textBody,
          resendId,
          actor,
          now,
          now,
        ]
      );
      db.persist();
      db.logAudit('EMAIL_SENT_RESEND', `${actor} envió correo via Resend (${resendId}) a ${toEmail}`);
      return { ok: true, resend_id: resendId, email: getEmailMessage(newId) };
    }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error enviando con Resend' };
  }
}

export function deleteEmailMessage(id: string): void {
  const rawDb = getDb();
  rawDb.run(`DELETE FROM email_messages WHERE id = ?`, [id]);
  db.persist();
}
