import crypto from 'node:crypto';
import { db } from './db.js';
import { getDecryptedConnectionsByType, listSafeConnections } from './vault.js';
import { generateHermesReply } from './crm.js';
import { getCoolifyAppDetailsByUrl, deployCoolifyApp } from './coolify.js';
import { buildCombinedAgentPrompt } from './enterprise.js';

export type AgentTaskStatus =
  | 'working'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'failed';

export interface AgentTaskRecord {
  id: string;
  title: string;
  agent_profile: string;
  target_program: string;
  prompt: string;
  status: AgentTaskStatus;
  agent_output: string;
  approved_by: string;
  created_at: string;
  updated_at: string;
}

export function listAgentTasks(): AgentTaskRecord[] {
  const rawDb = db.getRawDb();
  if (!rawDb) return [];
  const stmt = rawDb.prepare(`SELECT * FROM agent_tasks ORDER BY created_at DESC LIMIT 60`);
  const list: AgentTaskRecord[] = [];
  while (stmt.step()) {
    list.push(stmt.getAsObject() as unknown as AgentTaskRecord);
  }
  stmt.free();
  return list;
}

export function getAgentTask(id: string): AgentTaskRecord | null {
  const rawDb = db.getRawDb();
  if (!rawDb) return null;
  const stmt = rawDb.prepare(`SELECT * FROM agent_tasks WHERE id = ?`);
  stmt.bind([id]);
  let row: AgentTaskRecord | null = null;
  if (stmt.step()) {
    row = stmt.getAsObject() as unknown as AgentTaskRecord;
  }
  stmt.free();
  return row;
}

export function createAgentTask(input: {
  title: string;
  agent_profile: string;
  target_program?: string;
  prompt: string;
}): AgentTaskRecord {
  const rawDb = db.getRawDb();
  if (!rawDb) throw new Error('Database not initialized');
  const id = `tsk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();

  rawDb.run(
    `INSERT INTO agent_tasks (id, title, agent_profile, target_program, prompt, status, agent_output, approved_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'working', '', '', ?, ?)`,
    [
      id,
      input.title.trim(),
      input.agent_profile.trim() || 'default',
      (input.target_program || '').trim(),
      input.prompt.trim(),
      now,
      now,
    ]
  );
  db.persist();

  // Execute in background via Hermes and move to pending_approval
  void runAgentTaskInBackground(id);

  return getAgentTask(id)!;
}

async function runAgentTaskInBackground(taskId: string) {
  const rawDb = db.getRawDb();
  if (!rawDb) return;
  const task = getAgentTask(taskId);
  if (!task) return;

  try {
    const contextPrefix = task.target_program
      ? `Programa/Servicio objetivo: ${task.target_program}\n`
      : '';
    const fullPrompt = `${contextPrefix}Tarea asignada: ${task.title}\nInstrucciones: ${task.prompt}\n\nGenera un plan concreto o borrador listo para aprobación humana.`;

    const { hermesProfile, combinedSystemPrompt } = buildCombinedAgentPrompt(task.agent_profile);
    const { reply } = await generateHermesReply([], fullPrompt, hermesProfile, combinedSystemPrompt);
    const now = new Date().toISOString();
    rawDb.run(
      `UPDATE agent_tasks SET status = 'pending_approval', agent_output = ?, updated_at = ? WHERE id = ?`,
      [reply, now, taskId]
    );
    db.persist();
  } catch (err: any) {
    const now = new Date().toISOString();
    rawDb.run(
      `UPDATE agent_tasks SET status = 'failed', agent_output = ?, updated_at = ? WHERE id = ?`,
      [err?.message || 'Error ejecutando agente', now, taskId]
    );
    db.persist();
  }
}

export async function decideAgentTask(
  id: string,
  decision: 'approved' | 'rejected',
  username: string,
  executeAction = false
): Promise<AgentTaskRecord | null> {
  const rawDb = db.getRawDb();
  if (!rawDb) return null;
  const existing = getAgentTask(id);
  if (!existing) return null;

  let finalOutput = existing.agent_output || '';
  if (decision === 'approved' && executeAction && existing.target_program) {
    const urlMatch = existing.target_program.match(/https?:\/\/[^\s)]+/i);
    if (urlMatch) {
      try {
        const app = await getCoolifyAppDetailsByUrl(urlMatch[0]);
        if (app?.uuid && app?.instanceId) {
          await deployCoolifyApp(app.instanceId, app.uuid);
          finalOutput += `\n\n[Ejecución automática] Redeploy lanzado en ${app.instanceLabel} para "${app.name}".`;
        }
      } catch (err: any) {
        finalOutput += `\n\n[Ejecución automática] Error al desplegar: ${err?.message || 'Error'}`;
      }
    }
  }

  const now = new Date().toISOString();
  rawDb.run(
    `UPDATE agent_tasks SET status = ?, approved_by = ?, agent_output = ?, updated_at = ? WHERE id = ?`,
    [decision, username, finalOutput, now, id]
  );
  db.persist();
  db.logAudit(
    decision === 'approved' ? 'AGENT_TASK_APPROVED' : 'AGENT_TASK_REJECTED',
    `${username} ${decision === 'approved' ? 'aprobó' : 'rechazó'} "${existing.title}" (@${existing.agent_profile})`
  );
  return getAgentTask(id);
}

export function deleteAgentTask(id: string): boolean {
  const rawDb = db.getRawDb();
  if (!rawDb) return false;
  rawDb.run(`DELETE FROM agent_tasks WHERE id = ?`, [id]);
  db.persist();
  return true;
}

export async function getLiveHermesAndDeskRpgStatus() {
  const safeConns = listSafeConnections();
  const deskrpgConn = safeConns.find((c) => c.type === 'deskrpg' && c.enabled);
  const hermesConn = getDecryptedConnectionsByType('hermes')[0];

  // Try public /api/status on Hermes Dashboard if HERMES_DASHBOARD_URL or derived from api-hermes
  let hermesStatus: any = null;
  const hermesDashUrl =
    process.env.HERMES_DASHBOARD_URL ||
    (hermesConn?.base_url ? hermesConn.base_url.replace('api-hermes.', 'hermes.') : '');

  if (hermesDashUrl) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3500);
      const r = await fetch(`${hermesDashUrl.replace(/\/+$/, '')}/api/status`, {
        signal: t ? controller.signal : undefined,
      });
      clearTimeout(t);
      if (r.ok) {
        hermesStatus = await r.json();
      }
    } catch {
      // ignore
    }
  }

  return {
    hermes: {
      configured: Boolean(hermesConn),
      gatewayRunning: Boolean(hermesStatus?.gateway_running ?? hermesConn),
      activeAgents: hermesStatus?.active_agents ?? 0,
      activeSessions: hermesStatus?.active_sessions ?? 0,
      busy: Boolean(hermesStatus?.gateway_busy),
      profiles: Array.isArray(hermesStatus?.profiles) ? hermesStatus.profiles : [],
      version: hermesStatus?.version || null,
      dashboardUrl: hermesDashUrl || null,
    },
    deskrpg: {
      configured: Boolean(deskrpgConn),
      url: deskrpgConn?.base_url || null,
      name: deskrpgConn?.name || 'DeskRPG',
    },
  };
}
