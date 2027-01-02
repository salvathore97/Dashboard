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
    agent_profile?: string;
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

  const fromEmail = (payload.from_email || defaultFrom).trim();
  const formattedFrom = fromEmail.includes('<') ? fromEmail : `Salvathore Group <${fromEmail}>`;
  const toEmail = payload.to_email.trim();
  const subject = payload.subject.trim();
  const textBody = payload.body_text.trim();

  if (!toEmail || !subject || !textBody) {
    return { ok: false, error: 'Destinatario, asunto y contenido son obligatorios.' };
  }

  try {
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a;max-width:640px">${textBody
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/\n/g, '<br/>')}</div>`;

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
        text: textBody,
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
