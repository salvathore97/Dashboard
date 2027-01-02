import { db } from './db.js';
import { getDecryptedConnectionsByType } from './vault.js';

export function getN8nConfig(): { baseUrl: string; apiKey: string } | null {
  const conn = getDecryptedConnectionsByType('n8n')[0];
  const baseUrl = (conn?.base_url || process.env.N8N_URL || '').replace(/\/+$/, '');
  const apiKey = conn?.secret || process.env.N8N_API_KEY || '';
  if (!baseUrl || !apiKey) return null;
  return { baseUrl, apiKey };
}

async function n8nFetch(path: string, init: RequestInit = {}) {
  const cfg = getN8nConfig();
  if (!cfg) throw new Error('n8n no configurado en Bóveda & Conexiones');

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 10000);
  try {
    const headers = new Headers(init.headers || {});
    headers.set('X-N8N-API-KEY', cfg.apiKey);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(`${cfg.baseUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    clearTimeout(t);
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`n8n HTTP ${res.status}: ${txt.slice(0, 120)}`);
    }
    return await res.json();
  } catch (err) {
    clearTimeout(t);
    throw err;
  }
}

export async function getN8nOverview() {
  const cfg = getN8nConfig();
  if (!cfg) {
    return { configured: false, baseUrl: null, workflows: [], executions: [] };
  }

  const [wfRes, exRes] = await Promise.all([
    n8nFetch('/api/v1/workflows?limit=50').catch(() => ({ data: [] })),
    n8nFetch('/api/v1/executions?limit=20').catch(() => ({ data: [] })),
  ]);

  const workflows = Array.isArray(wfRes?.data) ? wfRes.data : [];
  const executions = Array.isArray(exRes?.data) ? exRes.data : [];

  return {
    configured: true,
    baseUrl: cfg.baseUrl,
    workflows: workflows.map((w: any) => {
      const nodes = Array.isArray(w.nodes) ? w.nodes : [];
      const webhookNode = nodes.find((n: any) => String(n?.type || '').toLowerCase().includes('webhook'));
      const webhookPath = webhookNode?.parameters?.path ? String(webhookNode.parameters.path).replace(/^\/+/, '') : null;
      return {
        id: w.id,
        name: w.name,
        active: Boolean(w.active),
        updatedAt: w.updatedAt,
        nodesCount: nodes.length,
        webhookPath,
      };
    }),
    executions: executions.map((e: any) => {
      const wf = workflows.find((w: any) => w.id === e.workflowId);
      return {
        id: e.id,
        workflowId: e.workflowId,
        workflowName: wf?.name || e.workflowId,
        status: e.status,
        mode: e.mode,
        startedAt: e.startedAt,
        stoppedAt: e.stoppedAt,
      };
    }),
  };
}

export async function toggleN8nWorkflow(id: string, active: boolean, username: string) {
  const action = active ? 'activate' : 'deactivate';
  const result = await n8nFetch(`/api/v1/workflows/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
  });
  db.logAudit('N8N_WORKFLOW_TOGGLE', `${username} ${active ? 'activó' : 'pausó'} workflow n8n ${id}`);
  return result;
}

export async function triggerN8nWebhook(webhookPath: string, payload: Record<string, any> = {}, username = 'admin') {
  const cfg = getN8nConfig();
  if (!cfg) throw new Error('n8n no configurado en Bóveda & Conexiones');
  const cleanPath = webhookPath.replace(/^\/+/, '');
  const res = await fetch(`${cfg.baseUrl}/webhook/${cleanPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      triggered_by: username,
      source: 'launchpad_dashboard',
      timestamp: new Date().toISOString(),
      ...payload,
    }),
  });
  const text = await res.text().catch(() => '');
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* keep text */
  }
  db.logAudit('N8N_WEBHOOK_TRIGGERED', `${username} disparó webhook /webhook/${cleanPath} (HTTP ${res.status})`);
  if (!res.ok) {
    throw new Error(`Webhook HTTP ${res.status}: ${String(text).slice(0, 140)}`);
  }
  return { ok: true, status: res.status, response: data };
}
