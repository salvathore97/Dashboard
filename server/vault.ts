import crypto from 'node:crypto';
import { db } from './db.js';

export type ConnectionType =
  | 'ollama'
  | 'hermes'
  | 'deskrpg'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'coolify'
  | 'chatwoot'
  | 'apify'
  | 'erp_insforge'
  | 'erp_company_api'
  | 'n8n'
  | 'resend'
  | 'custom';

export interface SafeConnectionItem {
  id: string;
  name: string;
  type: ConnectionType;
  base_url: string;
  model: string;
  has_secret: boolean;
  secret_hint: string;
  enabled: boolean;
  last_status: string;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DecryptedConnection {
  id: string;
  name: string;
  type: ConnectionType;
  base_url: string;
  model: string;
  secret: string;
  enabled: boolean;
}

function getVaultKey(): Buffer {
  let master = process.env.VAULT_SECRET || process.env.SESSION_SECRET || db.getSetting('session_secret');
  if (!master) {
    master = crypto.randomBytes(32).toString('hex');
    db.setSetting('session_secret', master);
  }
  return crypto.scryptSync(master, 'launchpad-vault-salt-v1', 32);
}

function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(payload: string): string {
  if (!payload) return '';
  try {
    const parts = payload.split(':');
    if (parts.length !== 3) return '';
    const [ivHex, tagHex, dataHex] = parts;
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function makeSecretHint(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 6) return '••••••';
  return `••••${secret.slice(-4)}`;
}

export function listSafeConnections(): SafeConnectionItem[] {
  const rawDb = db.getRawDb();
  if (!rawDb) return [];
  const stmt = rawDb.prepare(
    `SELECT id, name, type, base_url, model, encrypted_secret, secret_hint, enabled, last_status, last_checked_at, created_at, updated_at
     FROM connections_vault ORDER BY created_at ASC`
  );
  const list: SafeConnectionItem[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as any;
    list.push({
      id: row.id,
      name: row.name,
      type: row.type,
      base_url: row.base_url || '',
      model: row.model || '',
      has_secret: Boolean(row.encrypted_secret),
      secret_hint: row.secret_hint || '',
      enabled: Boolean(row.enabled),
      last_status: row.last_status || 'unknown',
      last_checked_at: row.last_checked_at || null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    });
  }
  stmt.free();
  return list;
}

export function getDecryptedConnectionById(id: string): DecryptedConnection | null {
  const rawDb = db.getRawDb();
  if (!rawDb) return null;
  const stmt = rawDb.prepare(`SELECT * FROM connections_vault WHERE id = ?`);
  stmt.bind([id]);
  let res: DecryptedConnection | null = null;
  if (stmt.step()) {
    const row = stmt.getAsObject() as any;
    res = {
      id: row.id,
      name: row.name,
      type: row.type,
      base_url: (row.base_url || '').replace(/\/+$/, ''),
      model: row.model || '',
      secret: decryptSecret(row.encrypted_secret || ''),
      enabled: Boolean(row.enabled),
    };
  }
  stmt.free();
  return res;
}

export function getDecryptedConnectionsByType(type: ConnectionType): DecryptedConnection[] {
  const rawDb = db.getRawDb();
  if (!rawDb) return [];
  const stmt = rawDb.prepare(`SELECT * FROM connections_vault WHERE type = ? AND enabled = 1 ORDER BY created_at ASC`);
  stmt.bind([type]);
  const list: DecryptedConnection[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as any;
    list.push({
      id: row.id,
      name: row.name,
      type: row.type,
      base_url: (row.base_url || '').replace(/\/+$/, ''),
      model: row.model || '',
      secret: decryptSecret(row.encrypted_secret || ''),
      enabled: Boolean(row.enabled),
    });
  }
  stmt.free();
  return list;
}

export function createConnection(input: {
  name: string;
  type: ConnectionType;
  base_url?: string;
  model?: string;
  secret?: string;
  enabled?: boolean;
}): SafeConnectionItem {
  const rawDb = db.getRawDb();
  if (!rawDb) throw new Error('Database not initialized');
  const id = `conn-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const cleanSecret = (input.secret || '').trim();
  const encrypted = encryptSecret(cleanSecret);
  const hint = makeSecretHint(cleanSecret);
  const enabled = input.enabled === false ? 0 : 1;

  rawDb.run(
    `INSERT INTO connections_vault (
      id, name, type, base_url, model, encrypted_secret, secret_hint, enabled, last_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unknown', ?, ?)`,
    [
      id,
      input.name.trim(),
      input.type,
      (input.base_url || '').trim().replace(/\/+$/, ''),
      (input.model || '').trim(),
      encrypted,
      hint,
      enabled,
      now,
      now,
    ]
  );
  db.persist();
  return listSafeConnections().find((c) => c.id === id)!;
}

export function updateConnection(
  id: string,
  input: {
    name?: string;
    type?: ConnectionType;
    base_url?: string;
    model?: string;
    secret?: string;
    enabled?: boolean;
  }
): SafeConnectionItem | null {
  const rawDb = db.getRawDb();
  if (!rawDb) return null;
  const existing = getDecryptedConnectionById(id);
  if (!existing) return null;

  const fields: string[] = [];
  const values: any[] = [];
  const now = new Date().toISOString();

  if (input.name !== undefined) { fields.push('name = ?'); values.push(input.name.trim()); }
  if (input.type !== undefined) { fields.push('type = ?'); values.push(input.type); }
  if (input.base_url !== undefined) { fields.push('base_url = ?'); values.push(input.base_url.trim().replace(/\/+$/, '')); }
  if (input.model !== undefined) { fields.push('model = ?'); values.push(input.model.trim()); }
  if (input.enabled !== undefined) { fields.push('enabled = ?'); values.push(input.enabled ? 1 : 0); }

  if (input.secret !== undefined && input.secret.trim() !== '') {
    const clean = input.secret.trim();
    fields.push('encrypted_secret = ?');
    values.push(encryptSecret(clean));
    fields.push('secret_hint = ?');
    values.push(makeSecretHint(clean));
  }

  fields.push('updated_at = ?');
  values.push(now);
  values.push(id);

  rawDb.run(`UPDATE connections_vault SET ${fields.join(', ')} WHERE id = ?`, values);
  db.persist();
  return listSafeConnections().find((c) => c.id === id) || null;
}

export function deleteConnection(id: string): boolean {
  const rawDb = db.getRawDb();
  if (!rawDb) return false;
  rawDb.run(`DELETE FROM connections_vault WHERE id = ?`, [id]);
  db.persist();
  return true;
}

export async function testVaultConnection(id: string): Promise<{ ok: boolean; status: string; detail: string }> {
  const rawDb = db.getRawDb();
  const conn = getDecryptedConnectionById(id);
  if (!conn) return { ok: false, status: 'error', detail: 'Conexión no encontrada' };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);
  let ok = false;
  let detail = '';

  try {
    if (conn.type === 'ollama') {
      const res = await fetch(`${conn.base_url}/api/tags`, { signal: controller.signal });
      ok = res.ok;
      if (ok) {
        const d: any = await res.json().catch(() => ({}));
        detail = `Ollama OK (${Array.isArray(d?.models) ? d.models.length : 0} modelos)`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else if (conn.type === 'hermes') {
      const headers: Record<string, string> = {};
      if (conn.secret) headers['Authorization'] = `Bearer ${conn.secret}`;
      const res = await fetch(`${conn.base_url}/v1/models`, { headers, signal: controller.signal });
      ok = res.ok;
      detail = ok ? 'Hermes API Server conectado' : `HTTP ${res.status}`;
    } else if (conn.type === 'coolify') {
      const res = await fetch(`${conn.base_url}/api/v1/version`, {
        headers: { Authorization: `Bearer ${conn.secret}` },
        signal: controller.signal,
      });
      ok = res.ok;
      const ver = ok ? await res.text().catch(() => '') : '';
      detail = ok ? `Coolify v${ver.trim()}` : `HTTP ${res.status}`;
    } else if (conn.type === 'openrouter' || conn.type === 'openai') {
      const base = conn.base_url || (conn.type === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1');
      const res = await fetch(`${base}/models`, {
        headers: { Authorization: `Bearer ${conn.secret}` },
        signal: controller.signal,
      });
      ok = res.ok;
      detail = ok ? 'API Key válida' : `HTTP ${res.status}`;
    } else if (conn.type === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': conn.secret, 'anthropic-version': '2023-06-01' },
        signal: controller.signal,
      });
      ok = res.ok;
      detail = ok ? 'Anthropic API Key válida' : `HTTP ${res.status}`;
    } else if (conn.type === 'gemini') {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(conn.secret)}`,
        { signal: controller.signal }
      );
      ok = res.ok;
      if (ok) {
        const d: any = await res.json().catch(() => ({}));
        detail = `Gemini OK (${Array.isArray(d?.models) ? d.models.length : 0} modelos)`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else if (conn.type === 'chatwoot') {
      const res = await fetch(`${conn.base_url}/api/v1/profile`, {
        headers: { api_access_token: conn.secret },
        signal: controller.signal,
      });
      ok = res.ok;
      if (ok) {
        const p: any = await res.json().catch(() => ({}));
        detail = `Chatwoot OK (${p?.accounts?.[0]?.name || p?.name || 'Conectado'})`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else if (conn.type === 'apify') {
      const res = await fetch(`https://api.apify.com/v2/users/me?token=${encodeURIComponent(conn.secret)}`, {
        signal: controller.signal,
      });
      ok = res.ok;
      if (ok) {
        const u: any = await res.json().catch(() => ({}));
        detail = `Apify OK (${u?.data?.username || 'Conectado'})`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else if (conn.type === 'erp_insforge') {
      const res = await fetch(`${conn.base_url}/api/database/records/empresas?limit=1&select=idempresa,nombre`, {
        headers: {
          apikey: conn.secret,
          Authorization: `Bearer ${conn.secret}`,
          'Accept-Profile': 'salvathorefactos',
        },
        signal: controller.signal,
      });
      ok = res.ok;
      if (ok) {
        const list: any = await res.json().catch(() => []);
        detail = `ERP InsForge OK (${Array.isArray(list) ? list[0]?.nombre || 'Conectado' : 'Conectado'})`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else if (conn.type === 'erp_company_api') {
      const origin = (conn.base_url || 'https://ai.salvathore.lat').replace(/\/mcp\/?$/i, '').replace(/\/+$/, '');
      const res = await fetch(`${origin}/api/v1/erp/empresa`, {
        headers: {
          Authorization: `Bearer ${conn.secret}`,
        },
        signal: controller.signal,
      });
      ok = res.ok;
      if (ok) {
        const d: any = await res.json().catch(() => ({}));
        const emp = d?.empresa || {};
        detail = `Empresa #${emp.idempresa ?? '?'}: ${emp.nombre || 'Conectada'} (Solo Lectura)`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else if (conn.type === 'n8n') {
      const res = await fetch(`${conn.base_url}/api/v1/workflows?limit=5`, {
        headers: { 'X-N8N-API-KEY': conn.secret },
        signal: controller.signal,
      });
      ok = res.ok;
      if (ok) {
        const d: any = await res.json().catch(() => ({}));
        detail = `n8n OK (${Array.isArray(d?.data) ? d.data.length : 0} workflows)`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else if (conn.type === 'resend') {
      const base = (conn.base_url || 'https://api.resend.com').replace(/\/+$/, '');
      const res = await fetch(`${base}/domains`, {
        headers: { Authorization: `Bearer ${conn.secret}` },
        signal: controller.signal,
      });
      ok = res.ok;
      if (ok) {
        const d: any = await res.json().catch(() => ({}));
        const count = Array.isArray(d?.data) ? d.data.length : 0;
        detail = `Resend OK (${count} dominio${count === 1 ? '' : 's'})`;
      } else {
        detail = `HTTP ${res.status}`;
      }
    } else {
      const headers: Record<string, string> = {};
      if (conn.secret) headers['Authorization'] = `Bearer ${conn.secret}`;
      const res = await fetch(conn.base_url, { headers, signal: controller.signal });
      ok = res.ok || (res.status >= 200 && res.status < 400);
      detail = `HTTP ${res.status}`;
    }
  } catch (err: any) {
    ok = false;
    detail = err?.name === 'AbortError' ? 'Timeout (>7s)' : (err?.message || 'Error de conexión');
  } finally {
    clearTimeout(timeoutId);
  }

  const statusStr = ok ? 'connected' : 'error';
  if (rawDb) {
    rawDb.run(
      `UPDATE connections_vault SET last_status = ?, last_checked_at = ? WHERE id = ?`,
      [statusStr, new Date().toISOString(), id]
    );
    db.persist();
  }

  return { ok, status: statusStr, detail };
}

const FALLBACK_MODELS_BY_TYPE: Record<string, string[]> = {
  ollama: ['qwen3.5:9b', 'qwen2.5:3b', 'qwen2.5-coder:7b', 'qwen2.5-coder:14b', 'llama3.1'],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
  openrouter: [
    'openai/gpt-4o-mini',
    'google/gemini-2.5-flash',
    'anthropic/claude-sonnet-4',
    'deepseek/deepseek-chat-v3-0324',
    'meta-llama/llama-3.3-70b-instruct',
  ],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
  hermes: ['hermes-agent', 'default'],
};

export async function discoverModelsForConnection(input: {
  id?: string;
  type: string;
  base_url?: string;
  secret?: string;
}): Promise<{ models: string[]; live: boolean; note?: string }> {
  const saved = input.id ? getDecryptedConnectionById(input.id) : null;
  const type = String(input.type || saved?.type || '');
  const base = (input.base_url || saved?.base_url || '').replace(/\/+$/, '');
  const secret = (input.secret || '').trim() || saved?.secret || '';
  const defaults = FALLBACK_MODELS_BY_TYPE[type] || [];

  try {
    if (type === 'ollama') {
      const targetUrl = base || process.env.OLLAMA_BASE_URL || 'http://10.0.0.91:11434';
      const res = await fetch(`${targetUrl}/api/tags`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const d: any = await res.json().catch(() => ({}));
        const list = Array.isArray(d?.models) ? d.models.map((m: any) => String(m.name || m.model)).filter(Boolean) : [];
        if (list.length > 0) return { models: list, live: true };
      }
    } else if (type === 'gemini' && secret) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(secret)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (res.ok) {
        const d: any = await res.json().catch(() => ({}));
        const list = (Array.isArray(d?.models) ? d.models : [])
          .filter((m: any) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m: any) => String(m.name || '').replace(/^models\//, ''))
          .filter((name: string) => name.includes('gemini'));
        if (list.length > 0) return { models: Array.from(new Set([...defaults, ...list])).slice(0, 30), live: true };
      }
    } else if (type === 'openrouter') {
      const url = `${base || 'https://openrouter.ai/api/v1'}/models`;
      const headers: Record<string, string> = {};
      if (secret) headers['Authorization'] = `Bearer ${secret}`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const d: any = await res.json().catch(() => ({}));
        const list = (Array.isArray(d?.data) ? d.data : []).slice(0, 35).map((m: any) => String(m.id)).filter(Boolean);
        if (list.length > 0) return { models: Array.from(new Set([...defaults, ...list])), live: true };
      }
    } else if (type === 'openai' && secret) {
      const res = await fetch(`${base || 'https://api.openai.com/v1'}/models`, {
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const d: any = await res.json().catch(() => ({}));
        const list = (Array.isArray(d?.data) ? d.data : [])
          .map((m: any) => String(m.id))
          .filter((id: string) => /^(gpt-|o[1-9]|chatgpt-)/.test(id))
          .slice(0, 25);
        if (list.length > 0) return { models: Array.from(new Set([...defaults, ...list])), live: true };
      }
    } else if (type === 'hermes' && base) {
      const headers: Record<string, string> = {};
      if (secret) headers['Authorization'] = `Bearer ${secret}`;
      const res = await fetch(`${base}/v1/models`, { headers, signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const d: any = await res.json().catch(() => ({}));
        const list = (Array.isArray(d?.data) ? d.data : []).map((m: any) => String(m.id)).filter(Boolean);
        if (list.length > 0) return { models: Array.from(new Set([...defaults, ...list])), live: true };
      }
    }
  } catch {
    /* fallback below */
  }

  return {
    models: defaults,
    live: false,
    note: defaults.length > 0 ? 'Catálogo recomendado (guarda o prueba tu clave para listar en vivo)' : undefined,
  };
}
