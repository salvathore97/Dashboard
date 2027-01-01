import crypto from 'node:crypto';
import { db } from './db.js';
import { getDecryptedConnectionsByType } from './vault.js';
import { getOllamaConfig } from './ai.js';

export interface CrmRule {
  id: string;
  name: string;
  inbox_id: number;
  hermes_profile: string;
  system_prompt: string;
  auto_reply: number;
  private_note: number;
  enabled: number;
  created_at: string;
}

export function getChatwootConfig(): { baseUrl: string; token: string; accountId: number } | null {
  const vaultCw = getDecryptedConnectionsByType('chatwoot')[0];
  const baseUrl = (vaultCw?.base_url || process.env.CHATWOOT_URL || '').replace(/\/+$/, '');
  const token = vaultCw?.secret || process.env.CHATWOOT_TOKEN || '';
  const accountId = Number(vaultCw?.model || process.env.CHATWOOT_ACCOUNT_ID || 1) || 1;
  if (!baseUrl || !token) return null;
  return { baseUrl, token, accountId };
}

async function chatwootFetch(path: string, init: RequestInit = {}) {
  const cfg = getChatwootConfig();
  if (!cfg) throw new Error('Chatwoot no está configurado en Bóveda & Conexiones');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const headers = new Headers(init.headers || {});
    headers.set('api_access_token', cfg.token);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(`${cfg.baseUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Chatwoot HTTP ${res.status}: ${txt.slice(0, 150)}`);
    }
    return await res.json();
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

export async function listChatwootInboxes() {
  const cfg = getChatwootConfig();
  if (!cfg) return [];
  const data = await chatwootFetch(`/api/v1/accounts/${cfg.accountId}/inboxes`);
  return Array.isArray(data?.payload) ? data.payload : [];
}

export async function listChatwootConversations(status: 'open' | 'pending' | 'resolved' | 'all' = 'open') {
  const cfg = getChatwootConfig();
  if (!cfg) return [];
  const data = await chatwootFetch(`/api/v1/accounts/${cfg.accountId}/conversations?status=${status}`);
  return Array.isArray(data?.data?.payload) ? data.data.payload : [];
}

export async function getChatwootMessages(conversationId: number) {
  const cfg = getChatwootConfig();
  if (!cfg) return [];
  const data = await chatwootFetch(`/api/v1/accounts/${cfg.accountId}/conversations/${conversationId}/messages`);
  return Array.isArray(data?.payload) ? data.payload : [];
}

export async function sendChatwootMessage(conversationId: number, content: string, isPrivate = false) {
  const cfg = getChatwootConfig();
  if (!cfg) throw new Error('Chatwoot no configurado');
  return chatwootFetch(`/api/v1/accounts/${cfg.accountId}/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      content,
      message_type: 'outgoing',
      private: isPrivate,
    }),
  });
}

export async function generateHermesReply(
  messagesHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
  userPrompt: string,
  hermesProfile = 'default',
  customSystemPrompt = ''
): Promise<{ reply: string; provider: string }> {
  const hermesConn = getDecryptedConnectionsByType('hermes')[0];
  const systemText =
    customSystemPrompt.trim() ||
    `Eres el agente "${hermesProfile}" de Hermes atendiendo un CRM en Chatwoot. Responde en español de forma clara, amable, útil y directa para el cliente.`;

  if (hermesConn && hermesConn.base_url && hermesConn.secret) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 35000);
      const res = await fetch(`${hermesConn.base_url}/v1/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${hermesConn.secret}`,
          'X-Hermes-Profile': hermesProfile,
        },
        body: JSON.stringify({
          model: hermesConn.model || 'hermes-agent',
          messages: [
            { role: 'system', content: systemText },
            ...messagesHistory.slice(-8),
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data: any = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) {
          return { reply: content, provider: `hermes:${hermesProfile}` };
        }
      }
    } catch {
      // fallback to Ollama via processAiChat
    }
  }

  // Fallback 1: Direct Ollama /api/chat (without Launchpad URL tools so it answers any prompt)
  try {
    const { baseUrl, model } = getOllamaConfig();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: 'system', content: systemText },
          ...messagesHistory.slice(-6),
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    clearTimeout(timeoutId);
    if (res.ok) {
      const d: any = await res.json();
      if (d?.message?.content) {
        return { reply: d.message.content, provider: `ollama:${model}` };
      }
    }
  } catch {
    // ignore
  }

  return {
    reply: `No se pudo obtener respuesta de Hermes ni de Ollama en este momento.`,
    provider: 'deterministic-fallback',
  };
}

// ==================== CRM RULES CRUD ====================
export function listCrmRules(): CrmRule[] {
  const rawDb = db.getRawDb();
  if (!rawDb) return [];
  const stmt = rawDb.prepare(`SELECT * FROM crm_rules ORDER BY created_at DESC`);
  const list: CrmRule[] = [];
  while (stmt.step()) {
    list.push(stmt.getAsObject() as unknown as CrmRule);
  }
  stmt.free();
  return list;
}

export function createCrmRule(input: {
  name: string;
  inbox_id?: number;
  hermes_profile?: string;
  system_prompt?: string;
  auto_reply?: boolean;
  private_note?: boolean;
}): CrmRule {
  const rawDb = db.getRawDb();
  if (!rawDb) throw new Error('Database not initialized');
  const id = `crm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  rawDb.run(
    `INSERT INTO crm_rules (id, name, inbox_id, hermes_profile, system_prompt, auto_reply, private_note, enabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    [
      id,
      input.name.trim(),
      Number(input.inbox_id) || 0,
      (input.hermes_profile || 'default').trim(),
      (input.system_prompt || '').trim(),
      input.auto_reply ? 1 : 0,
      input.private_note === false ? 0 : 1,
      now,
    ]
  );
  db.persist();
  return listCrmRules().find((r) => r.id === id)!;
}

export function toggleCrmRule(id: string, updates: Partial<CrmRule>): boolean {
  const rawDb = db.getRawDb();
  if (!rawDb) return false;
  const fields: string[] = [];
  const values: any[] = [];
  if (updates.enabled !== undefined) { fields.push('enabled = ?'); values.push(updates.enabled ? 1 : 0); }
  if (updates.auto_reply !== undefined) { fields.push('auto_reply = ?'); values.push(updates.auto_reply ? 1 : 0); }
  if (updates.private_note !== undefined) { fields.push('private_note = ?'); values.push(updates.private_note ? 1 : 0); }
  if (fields.length === 0) return true;
  values.push(id);
  rawDb.run(`UPDATE crm_rules SET ${fields.join(', ')} WHERE id = ?`, values);
  db.persist();
  return true;
}

export function deleteCrmRule(id: string): boolean {
  const rawDb = db.getRawDb();
  if (!rawDb) return false;
  rawDb.run(`DELETE FROM crm_rules WHERE id = ?`, [id]);
  db.persist();
  return true;
}

export async function handleChatwootWebhook(payload: any): Promise<{ handled: boolean; reason?: string }> {
  // Only process incoming customer messages
  if (payload?.event !== 'message_created' || payload?.message_type !== 'incoming') {
    return { handled: false, reason: 'ignored_event' };
  }
  const conversationId = payload?.conversation?.id;
  const inboxId = payload?.inbox?.id || payload?.conversation?.inbox_id || 0;
  const content = String(payload?.content || '').trim();
  if (!conversationId || !content) {
    return { handled: false, reason: 'missing_content' };
  }

  const rules = listCrmRules().filter((r) => r.enabled && r.auto_reply);
  const matchedRule = rules.find((r) => r.inbox_id === 0 || r.inbox_id === inboxId);
  if (!matchedRule) {
    return { handled: false, reason: 'no_matching_auto_rule' };
  }

  const { reply } = await generateHermesReply(
    [],
    content,
    matchedRule.hermes_profile,
    matchedRule.system_prompt
  );
  await sendChatwootMessage(conversationId, reply, Boolean(matchedRule.private_note));
  return { handled: true };
}
