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
    workflows: workflows.map((w: any) => ({
      id: w.id,
      name: w.name,
      active: Boolean(w.active),
      updatedAt: w.updatedAt,
      nodesCount: Array.isArray(w.nodes) ? w.nodes.length : 0,
    })),
    executions: executions.map((e: any) => ({
      id: e.id,
      workflowId: e.workflowId,
      status: e.status,
      mode: e.mode,
      startedAt: e.startedAt,
      stoppedAt: e.stoppedAt,
    })),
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
