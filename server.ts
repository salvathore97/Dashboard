import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { db, hashPassword, verifyPassword } from './server/db.js';
import { pingService, pingAllServices, startBackgroundMonitor } from './server/pinger.js';
import { processAiChat, getExternalToolSchema, getOllamaConfig, getAvailableAgents } from './server/ai.js';
import {
  listSafeConnections,
  createConnection,
  updateConnection,
  deleteConnection,
  testVaultConnection,
  discoverModelsForConnection,
} from './server/vault.js';
import {
  getChatwootConfig,
  listChatwootInboxes,
  listChatwootConversations,
  getChatwootMessages,
  sendChatwootMessage,
  generateHermesReply,
  listCrmRules,
  createCrmRule,
  toggleCrmRule,
  deleteCrmRule,
  handleChatwootWebhook,
} from './server/crm.js';
import {
  listAgentTasks,
  createAgentTask,
  decideAgentTask,
  deleteAgentTask,
  getLiveHermesAndDeskRpgStatus,
} from './server/agents.js';
import {
  listProcurementRequests,
  createProcurementRequest,
  decideProcurementRequest,
  deleteProcurementRequest,
  fetchErpLowStockProducts,
} from './server/procurement.js';
import { getN8nOverview, toggleN8nWorkflow, triggerN8nWebhook } from './server/n8n.js';
import {
  listSalesQuotes,
  createSalesQuote,
  sendSalesQuoteViaResend,
  updateSalesQuoteStatus,
  getFollowUpDueQuotes,
  markQuoteFollowUp,
  deleteSalesQuote,
  listMarketingContent,
  createMarketingContent,
  updateMarketingContent,
  generateMarketingPack,
  deleteMarketingContent,
  listSubscriptions,
  upsertSubscription,
  deleteSubscription,
  getUpcomingSubscriptions,
  getAdminFinancialSummary,
  LEGAL_RD_TEMPLATES,
  extractDocumentText,
  sendProcurementRfqEmail,
  executeQuickApprovalToken,
  getSystemsOverviewWithHealth,
} from './server/departments-ops.js';
import {
  listDepartmentPolicies,
  updateDepartmentPolicy,
  getEnterpriseAgentStatuses,
  listInterDeptWorkflows,
  createInterDeptWorkflow,
  decideInterDeptWorkflow,
  deleteInterDeptWorkflow,
  listInterDeptMessages,
  createInterDeptDirectMessage,
  listAgentSkills,
  updateAgentSkill,
  applyRepoSkillDefaults,
  buildCombinedAgentPrompt,
  exportAgentSkillMarkdown,
  listLegalDeadlines,
  createLegalDeadline,
  deleteLegalDeadline,
  runPreReviewChecklistRD,
} from './server/enterprise.js';
import {
  listEmailMessages,
  createInboundEmailMessage,
  generateEmailAiDraft,
  sendEmailViaResend,
  deleteEmailMessage,
  getResendMeta,
  listEmailSignatures,
  getEmailSignature,
  updateEmailSignature,
  renderEmailSignatureHtml,
} from './server/email.js';
import {
  getCoolifyOverview,
  getCoolifyAppDetailsByUrl,
  getLocalHostTelemetry,
  validateCoolifyServer,
  deployCoolifyApp,
  syncCoolifyAppsToDashboard,
} from './server/coolify.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(express.json({ limit: '8mb' }));

// Initialize SQLite database
await db.init();

// Persistent HMAC secret for session tokens
function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  let stored = db.getSetting('session_secret');
  if (!stored) {
    stored = crypto.randomBytes(32).toString('hex');
    db.setSetting('session_secret', stored);
  }
  return stored;
}
const SESSION_SECRET = getSessionSecret();

interface AuthUser {
  id: string;
  username: string;
  role: 'admin' | 'demo' | 'user';
  isDemo: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

function createSessionToken(user: AuthUser): string {
  const payload = {
    ...user,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return {
      id: payload.id,
      username: payload.username,
      role: payload.role,
      isDemo: Boolean(payload.isDemo),
    };
  } catch {
    return null;
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  let token = '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    res.status(401).json({ error: 'Sesión requerida. Inicia sesión para continuar.' });
    return;
  }
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Se requieren permisos de administrador.' });
    return;
  }
  next();
}

// Start background health checking monitor (every 60s)
startBackgroundMonitor(60000);

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const ALLOW_DEMO = process.env.ALLOW_DEMO !== 'false';

function getAdditionalUsers(): Record<string, string> {
  const usersEnv = process.env.ADDITIONAL_USERS || '';
  const result: Record<string, string> = {};
  if (!usersEnv) return result;
  try {
    if (usersEnv.trim().startsWith('{')) {
      return JSON.parse(usersEnv);
    }
    usersEnv.split(',').forEach((pair) => {
      const [u, p] = pair.split(':');
      if (u && p) result[u.trim()] = p.trim();
    });
  } catch {
    // ignore parse errors
  }
  return result;
}

// ==================== PUBLIC HEALTH & AUTH ROUTES ====================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
});

app.get('/api/auth/config', (_req: Request, res: Response) => {
  res.json({
    allowDemo: ALLOW_DEMO,
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { username, password } = req.body;
  if (!username || !password) {
    res.status(400).json({ error: 'Usuario y contraseña requeridos' });
    return;
  }

  const cleanUser = String(username).trim();
  const cleanPass = String(password).trim();

  // 1. Check primary environment admin
  if (cleanUser === ADMIN_USERNAME && cleanPass === ADMIN_PASSWORD) {
    const user: AuthUser = {
      id: 'usr-admin',
      username: ADMIN_USERNAME,
      role: 'admin',
      isDemo: false,
    };
    res.json({ success: true, user, token: createSessionToken(user) });
    return;
  }

  // 2. Check additional environment users
  const additionalUsers = getAdditionalUsers();
  if (additionalUsers[cleanUser] && additionalUsers[cleanUser] === cleanPass) {
    const user: AuthUser = {
      id: `usr-${cleanUser}`,
      username: cleanUser,
      role: 'user',
      isDemo: false,
    };
    res.json({ success: true, user, token: createSessionToken(user) });
    return;
  }

  // 3. Check SQLite stored user with scrypt verification
  const dbUser = db.getUserByUsername(cleanUser);
  if (dbUser && verifyPassword(cleanPass, dbUser.password_hash)) {
    // Upgrade legacy plaintext hash automatically
    if (!dbUser.password_hash.startsWith('scrypt:')) {
      db.upsertUser(dbUser.username, hashPassword(cleanPass), dbUser.role);
    }
    const user: AuthUser = {
      id: dbUser.id,
      username: dbUser.username,
      role: dbUser.role,
      isDemo: false,
    };
    res.json({ success: true, user, token: createSessionToken(user) });
    return;
  }

  // 4. Check Demo mode if enabled
  if (ALLOW_DEMO && (cleanUser.toLowerCase() === 'demo' || cleanPass === 'demo')) {
    const user: AuthUser = {
      id: 'usr-demo',
      username: cleanUser || 'demo_user',
      role: 'demo',
      isDemo: true,
    };
    res.json({ success: true, user, token: createSessionToken(user) });
    return;
  }

  res.status(401).json({ error: 'Credenciales inválidas. Verifica tu usuario y contraseña.' });
});

app.post('/api/auth/demo', (_req: Request, res: Response) => {
  if (!ALLOW_DEMO) {
    res.status(403).json({ error: 'El modo demo está deshabilitado en este entorno de producción.' });
    return;
  }
  const user: AuthUser = {
    id: 'usr-demo-instant',
    username: 'Invitado Demo',
    role: 'demo',
    isDemo: true,
  };
  res.json({
    success: true,
    user,
    token: createSessionToken(user),
  });
});

// ==================== USER MANAGEMENT (ADMIN ONLY) ====================
app.get('/api/users', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  res.json({
    success: true,
    users: db.getUsers(),
    defaultAdmin: ADMIN_USERNAME,
  });
});

app.post('/api/users', requireAuth, requireAdmin, (req: Request, res: Response) => {
  const { username, password, role } = req.body;
  if (!username || !password) {
    res.status(400).json({ error: 'Username y password requeridos' });
    return;
  }
  const cleanU = String(username).trim();
  const cleanP = String(password).trim();
  const newUser = db.upsertUser(cleanU, hashPassword(cleanP), role === 'admin' ? 'admin' : 'user');
  res.status(201).json({
    success: true,
    user: { id: newUser.id, username: newUser.username, role: newUser.role, created_at: newUser.created_at },
  });
});

// ==================== CATEGORIES MASTER ROUTES ====================
app.get('/api/categories', requireAuth, (_req: Request, res: Response) => {
  try {
    const categories = db.getCategories();
    res.json({ success: true, categories });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener categorías' });
  }
});

app.post('/api/categories', requireAuth, (req: Request, res: Response) => {
  try {
    const { name, color } = req.body;
    if (!name || !String(name).trim()) {
      res.status(400).json({ error: 'El nombre de la categoría es obligatorio' });
      return;
    }
    const category = db.addCategory(String(name).trim(), color || 'slate');
    res.status(201).json({ success: true, category });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Error al crear categoría (puede que ya exista)' });
  }
});

app.put('/api/categories/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, color } = req.body;
    if (!name || !String(name).trim()) {
      res.status(400).json({ error: 'El nombre de la categoría es obligatorio' });
      return;
    }
    const updated = db.updateCategory(id, String(name).trim(), color);
    if (!updated) {
      res.status(404).json({ error: 'Categoría no encontrada' });
      return;
    }
    res.json({ success: true, category: updated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Error al actualizar categoría' });
  }
});

app.delete('/api/categories/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const ok = db.deleteCategory(id);
    if (!ok) {
      res.status(404).json({ error: 'Categoría no encontrada' });
      return;
    }
    res.json({ success: true, message: 'Categoría eliminada' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// ==================== FOLDERS ROUTES ====================
app.get('/api/folders', requireAuth, (_req: Request, res: Response) => {
  try {
    const folders = db.getFolders();
    res.json({ success: true, folders });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener carpetas' });
  }
});

app.post('/api/folders', requireAuth, (req: Request, res: Response) => {
  try {
    const { name, color, icon, description } = req.body;
    if (!name || !String(name).trim()) {
      res.status(400).json({ error: 'El nombre de la carpeta es obligatorio' });
      return;
    }
    const folder = db.addFolder({
      name: String(name).trim(),
      color: color || 'emerald',
      icon: icon || 'folder',
      description: description || '',
    });
    res.status(201).json({ success: true, folder });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al crear carpeta' });
  }
});

app.put('/api/folders/reorder', requireAuth, (req: Request, res: Response) => {
  try {
    const { orderedIds } = req.body;
    if (!Array.isArray(orderedIds)) {
      res.status(400).json({ error: 'orderedIds debe ser un arreglo' });
      return;
    }
    db.reorderFolders(orderedIds);
    res.json({ success: true, folders: db.getFolders() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.put('/api/folders/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const ok = db.updateFolder(id, req.body);
    if (!ok) {
      res.status(404).json({ error: 'Carpeta no encontrada' });
      return;
    }
    res.json({ success: true, folder: db.getFolder(id) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.delete('/api/folders/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const ok = db.deleteFolder(id);
    if (!ok) {
      res.status(404).json({ error: 'Carpeta no encontrada' });
      return;
    }
    res.json({ success: true, message: 'Carpeta eliminada. Los programas se movieron a la vista principal.' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// ==================== SERVICES & STATUS ROUTES ====================
app.get('/api/services', requireAuth, (_req: Request, res: Response) => {
  try {
    const services = db.getServices();
    res.json({ success: true, services });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener servicios' });
  }
});

app.post('/api/services', requireAuth, async (req: Request, res: Response) => {
  try {
    const {
      name,
      url,
      category,
      description,
      icon,
      tags,
      folder_id,
      check_path,
      check_method,
      expected_status_codes,
      latency_threshold_ms,
      is_pinned,
    } = req.body;
    if (!name || !url) {
      res.status(400).json({ error: 'Nombre y URL son campos obligatorios' });
      return;
    }

    const newService = db.addService({
      name,
      url,
      category,
      description,
      icon,
      tags: Array.isArray(tags) ? tags : [],
      folder_id: folder_id || null,
      check_path,
      check_method,
      expected_status_codes,
      latency_threshold_ms,
      is_pinned,
    });

    const pingResult = await pingService(newService);
    const updated = db.getService(newService.id);

    res.status(201).json({
      success: true,
      service: updated,
      initialPing: pingResult,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al guardar en SQLite' });
  }
});

app.put('/api/services/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const ok = db.updateService(id, req.body);
    if (!ok) {
      res.status(404).json({ error: 'Servicio no encontrado' });
      return;
    }
    const updated = db.getService(id);
    res.json({ success: true, service: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.delete('/api/services/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const ok = db.deleteService(id);
    if (!ok) {
      res.status(404).json({ error: 'Servicio no encontrado' });
      return;
    }
    res.json({ success: true, message: 'Servicio eliminado de SQLite' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.post('/api/services/:id/check', requireAuth, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const service = db.getService(id);
    if (!service) {
      res.status(404).json({ error: 'Servicio no encontrado' });
      return;
    }
    const result = await pingService(service);
    const updated = db.getService(id);
    res.json({ success: true, ping: result, service: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.post('/api/services/check-all', requireAuth, async (_req: Request, res: Response) => {
  try {
    const results = await pingAllServices();
    const services = db.getServices();
    const stats = db.getStats();
    res.json({ success: true, results, services, stats });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.get('/api/services/:id/telemetry', requireAuth, async (req: Request, res: Response) => {
  try {
    const service = db.getService(req.params.id);
    if (!service) {
      res.status(404).json({ error: 'Servicio no encontrado' });
      return;
    }
    const coolifyApp = await getCoolifyAppDetailsByUrl(service.url);
    const localTelemetry = getLocalHostTelemetry();
    res.json({
      success: true,
      service,
      coolifyApp,
      localTelemetry,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener telemetría' });
  }
});

app.post('/api/services/:id/diagnose', requireAuth, async (req: Request, res: Response) => {
  try {
    const service = db.getService(req.params.id);
    if (!service) {
      res.status(404).json({ error: 'Servicio no encontrado' });
      return;
    }
    const agent = req.body?.agent === 'mateo' ? 'mateo' : 'gabriel';
    const coolifyApp = await getCoolifyAppDetailsByUrl(service.url);
    const prompt = `Analiza este servicio de mi infraestructura:
- Nombre: ${service.name}
- URL: ${service.url}
- Estado actual: ${service.status} (HTTP ${service.last_status_code}, latencia ${service.last_response_time_ms}ms, uptime ${service.uptime_percentage}%)
- SSL restante: ${service.ssl_days_remaining ?? 'N/A'} días
- Coolify: ${coolifyApp ? `${coolifyApp.instanceLabel}, estado ${coolifyApp.status}, repo ${coolifyApp.gitRepository} (${coolifyApp.gitBranch}), límites RAM=${coolifyApp.limitsMemory} CPU=${coolifyApp.limitsCpus}` : 'No vinculado'}

Indica: 1) Posible causa si está caído o degradado, 2) Qué revisar en Coolify/GitHub, 3) Acción concreta recomendada.`;

    const { reply, provider } = await generateHermesReply([], prompt, agent);
    res.json({ success: true, diagnosis: reply, provider, agent });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al diagnosticar con Hermes' });
  }
});

// ==================== COOLIFY CAPACITY & TELEMETRY ====================
app.get('/api/coolify/overview', requireAuth, async (_req: Request, res: Response) => {
  try {
    const overview = await getCoolifyOverview();
    res.json({ success: true, ...overview });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al consultar Coolify' });
  }
});

app.post('/api/coolify/servers/:instanceId/validate', requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const result = await validateCoolifyServer(req.params.instanceId);
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al validar servidor' });
  }
});

app.post('/api/coolify/apps/:instanceId/:appUuid/deploy', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await deployCoolifyApp(req.params.instanceId, req.params.appUuid);
    db.logAudit('COOLIFY_DEPLOY', `${req.authUser?.username} desplegó app ${req.params.appUuid} en ${req.params.instanceId}`);
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al desplegar aplicación' });
  }
});

app.post('/api/coolify/sync', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const summary = await syncCoolifyAppsToDashboard();
    db.logAudit('COOLIFY_SYNC', `${req.authUser?.username} sincronizó Coolify (+${summary.added} nuevas, ${summary.skipped} existentes)`);
    res.json({ success: true, ...summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al sincronizar Coolify' });
  }
});

app.get('/api/audit', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, logs: db.getAuditLogs(50) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener auditoría' });
  }
});

// Keep /api/stats available for Docker healthcheck & authenticated dashboard
app.get('/api/stats', (_req: Request, res: Response) => {
  try {
    const stats = db.getStats();
    res.json({ success: true, stats });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// Incidents history endpoint
app.get('/api/incidents', requireAuth, (_req: Request, res: Response) => {
  try {
    const incidents = db.getIncidents(50);
    res.json({ success: true, count: incidents.length, incidents });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener incidentes' });
  }
});

// Block cloud metadata endpoints against SSRF
function isBlockedMetadataHost(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host.endsWith('.internal')
    );
  } catch {
    return true;
  }
}

// HTTP Deep Inspector tool endpoint
app.post('/api/inspector/ping', requireAuth, async (req: Request, res: Response) => {
  const { url, method = 'GET' } = req.body;
  if (!url) {
    res.status(400).json({ error: 'URL es requerida' });
    return;
  }

  let targetUrl = String(url).trim();
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    targetUrl = 'https://' + targetUrl;
  }

  if (isBlockedMetadataHost(targetUrl)) {
    res.status(400).json({ error: 'URL no permitida por política de seguridad' });
    return;
  }

  const startTime = performance.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(targetUrl, {
      method: method === 'HEAD' ? 'HEAD' : 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Launchpad-Inspector-Tool/2.0',
        'Accept': '*/*',
      },
    });
    await response.body?.cancel().catch(() => {});

    clearTimeout(timeoutId);
    const totalTime = Math.round(performance.now() - startTime);

    const headersObj: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headersObj[key] = value;
    });

    const isSecure = targetUrl.startsWith('https://');

    res.json({
      success: true,
      url: targetUrl,
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      durationMs: totalTime,
      protocol: isSecure ? 'HTTPS (TLS 1.3/1.2)' : 'HTTP (Sin cifrar)',
      sslValid: isSecure,
      server: headersObj['server'] || 'No especificado',
      contentType: headersObj['content-type'] || 'No especificado',
      headers: headersObj,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    const totalTime = Math.round(performance.now() - startTime);
    const isTimeout = err?.name === 'AbortError';

    res.json({
      success: false,
      url: targetUrl,
      status: isTimeout ? 504 : 0,
      statusText: isTimeout ? 'Gateway Timeout' : 'Connection Failed',
      ok: false,
      durationMs: totalTime,
      protocol: targetUrl.startsWith('https://') ? 'HTTPS' : 'HTTP',
      sslValid: false,
      error: isTimeout ? 'Tiempo de espera agotado (> 8s)' : (err?.message || 'Error de conexión'),
      headers: {},
      timestamp: new Date().toISOString(),
    });
  }
});

// Database Export & Download (Admin only)
app.get('/api/database/export', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  try {
    const data = db.getDatabaseExport();
    res.json({ success: true, ...data });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.get('/api/database/download', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  try {
    const dbFilePath = process.env.DATABASE_PATH || path.resolve(process.cwd(), 'data/dashboard.sqlite');
    if (fs.existsSync(dbFilePath)) {
      res.download(dbFilePath, 'launchpad-dashboard-backup.sqlite');
    } else {
      res.status(404).json({ error: 'Archivo de base de datos no encontrado' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.post('/api/database/wipe-services', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  try {
    db.clearAllServices();
    res.json({
      success: true,
      message: 'Base de datos SQLite limpiada con éxito. Las tablas están vacías.',
      services: [],
      stats: db.getStats(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.post('/api/database/seed-demo', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  try {
    db.seedDemoServices();
    res.json({
      success: true,
      message: 'Datos de demostración cargados en SQLite.',
      services: db.getServices(),
      stats: db.getStats(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// ==================== N8N WORKFLOWS & AUTOMATIONS ====================
app.get('/api/n8n/overview', requireAuth, async (_req: Request, res: Response) => {
  try {
    const overview = await getN8nOverview();
    res.json({ success: true, ...overview });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al consultar n8n' });
  }
});

app.post('/api/n8n/workflows/:id/toggle', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const active = Boolean(req.body?.active);
    const result = await toggleN8nWorkflow(req.params.id, active, req.authUser?.username || 'admin');
    res.json({ success: true, workflow: result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al cambiar estado del workflow' });
  }
});

app.post('/api/n8n/trigger', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const webhookPath = String(req.body?.webhookPath || '').trim();
    if (!webhookPath) {
      res.status(400).json({ error: 'webhookPath es obligatorio' });
      return;
    }
    const result = await triggerN8nWebhook(webhookPath, req.body?.payload || {}, req.authUser?.username || 'admin');
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al disparar webhook n8n' });
  }
});

// ==================== DEPARTAMENTOS OPERATIVOS ====================
app.post('/api/procurement/rfq', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { supplier_email, supplier_name, product_query, quantity, notes, agent_profile } = req.body || {};
    if (!supplier_email || !product_query) {
      res.status(400).json({ error: 'Correo del proveedor y producto son obligatorios' });
      return;
    }
    const result = await sendProcurementRfqEmail({
      supplier_email: String(supplier_email),
      supplier_name: supplier_name ? String(supplier_name) : undefined,
      product_query: String(product_query),
      quantity: Math.max(1, Number(quantity || 1)),
      notes: notes ? String(notes) : undefined,
      agent_profile: agent_profile ? String(agent_profile) : 'marcos',
      actor: req.authUser?.username || 'admin',
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error enviando RFQ' });
  }
});

// 02. Ventas (Cotizador ERP + Resend)
app.get('/api/sales/overview', requireAuth, async (req: Request, res: Response) => {
  try {
    const idempresa = req.query.idempresa ? Number(req.query.idempresa) : undefined;
    const erp = await fetchErpLowStockProducts(idempresa).catch(() => ({ configured: false, products: [], empresas: [] }));
    res.json({
      success: true,
      quotes: listSalesQuotes(35),
      erp,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error cargando módulo de Ventas' });
  }
});

app.post('/api/sales/quotes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { client_name, client_email, client_rnc, items, margin_pct, apply_itbis, notes, agent_profile } = req.body || {};
    if (!client_name || !client_email || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Cliente, correo y al menos 1 ítem son obligatorios' });
      return;
    }
    const quote = createSalesQuote(
      { client_name, client_email, client_rnc, items, margin_pct, apply_itbis, notes, agent_profile },
      req.authUser?.username || 'admin'
    );
    res.status(201).json({ success: true, quote });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error creando cotización' });
  }
});

app.post('/api/sales/quotes/:id/send', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await sendSalesQuoteViaResend(req.params.id, req.authUser?.username || 'admin');
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error enviando cotización' });
  }
});

app.put('/api/sales/quotes/:id/status', requireAuth, (req: Request, res: Response) => {
  const status = req.body?.status;
  if (!['draft', 'sent', 'accepted', 'expired'].includes(status)) {
    res.status(400).json({ error: 'Estado inválido' });
    return;
  }
  const updated = updateSalesQuoteStatus(req.params.id, status);
  res.json({ success: true, quote: updated });
});

app.delete('/api/sales/quotes/:id', requireAuth, (req: Request, res: Response) => {
  deleteSalesQuote(req.params.id);
  res.json({ success: true });
});

// 03. Comercial y Marketing
app.get('/api/marketing/content', requireAuth, (_req: Request, res: Response) => {
  res.json({ success: true, items: listMarketingContent(40) });
});

app.post('/api/marketing/content', requireAuth, (req: Request, res: Response) => {
  try {
    const { title, channel, status, content_body, hooks, agent_profile, scheduled_for } = req.body || {};
    if (!title || !content_body) {
      res.status(400).json({ error: 'Título y contenido son obligatorios' });
      return;
    }
    const item = createMarketingContent({ title, channel, status, content_body, hooks, agent_profile, scheduled_for });
    res.status(201).json({ success: true, item });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error guardando contenido' });
  }
});

app.post('/api/marketing/generate', requireAuth, async (req: Request, res: Response) => {
  try {
    const { topic, channel, agent_profile } = req.body || {};
    if (!topic) {
      res.status(400).json({ error: 'Indica el tema o campaña a generar' });
      return;
    }
    const item = await generateMarketingPack(String(topic), channel || 'ghost', agent_profile || 'steven');
    res.status(201).json({ success: true, item });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error generando paquete editorial' });
  }
});

app.put('/api/marketing/content/:id', requireAuth, (req: Request, res: Response) => {
  const updated = updateMarketingContent(req.params.id, req.body || {});
  res.json({ success: true, item: updated });
});

app.delete('/api/marketing/content/:id', requireAuth, (req: Request, res: Response) => {
  deleteMarketingContent(req.params.id);
  res.json({ success: true });
});

// 04. Sistemas
app.get('/api/systems/health-overview', requireAuth, async (_req: Request, res: Response) => {
  try {
    const overview = await getSystemsOverviewWithHealth();
    res.json({ success: true, ...overview });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error consultando salud de sistemas' });
  }
});

// 05. Administración (SaaS + Finanzas ERP)
app.get('/api/admin/financial-overview', requireAuth, async (req: Request, res: Response) => {
  try {
    const idempresa = req.query.idempresa ? Number(req.query.idempresa) : undefined;
    const summary = await getAdminFinancialSummary(idempresa);
    res.json({ success: true, ...summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error cargando finanzas administrativas' });
  }
});

app.post('/api/admin/subscriptions', requireAuth, requireAdmin, (req: Request, res: Response) => {
  try {
    const { id, name, provider, category, billing_cycle, amount_usd, renewal_date, auto_renew, notes, active } = req.body || {};
    if (!name || !provider || !renewal_date) {
      res.status(400).json({ error: 'Nombre, proveedor y fecha de renovación son obligatorios' });
      return;
    }
    const sub = upsertSubscription({ id, name, provider, category, billing_cycle, amount_usd, renewal_date, auto_renew, notes, active });
    res.json({ success: true, subscription: sub });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error guardando suscripción' });
  }
});

app.delete('/api/admin/subscriptions/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
  deleteSubscription(req.params.id);
  res.json({ success: true });
});

// Aprobación rápida firmada desde alertas n8n (sin sesión previa, validada por token único de 72h)
app.get('/api/public/quick-approve', async (req: Request, res: Response) => {
  const token = String(req.query.token || '').trim();
  const out = await executeQuickApprovalToken(token);
  res.status(out.ok ? 200 : 400).setHeader('Content-Type', 'text/html; charset=utf-8').send(out.html);
});

// ==================== PROCUREMENT (APIFY + HERMES + ERP) ====================
app.get('/api/procurement/overview', requireAuth, async (req: Request, res: Response) => {
  try {
    const requestedEmp = req.query.idempresa ? Number(req.query.idempresa) : undefined;
    const [requests, erp, live] = await Promise.all([
      Promise.resolve(listProcurementRequests()),
      fetchErpLowStockProducts(Number.isFinite(requestedEmp) ? requestedEmp : undefined),
      getLiveHermesAndDeskRpgStatus(),
    ]);
    const safeConns = listSafeConnections();
    const apifyConfigured = safeConns.some((c) => c.type === 'apify' && c.enabled);
    res.json({ success: true, requests, erp, apifyConfigured, live });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error en Compras' });
  }
});

app.post('/api/procurement/requests', requireAuth, (req: Request, res: Response) => {
  try {
    const { product_query, quantity, target_budget, shipping_cost, margin_pct, idempresa, source, agent_profile } = req.body;
    if (!product_query || !String(product_query).trim()) {
      res.status(400).json({ error: 'El producto a buscar es obligatorio' });
      return;
    }
    const created = createProcurementRequest({
      product_query,
      quantity,
      target_budget,
      shipping_cost,
      margin_pct,
      idempresa,
      source,
      agent_profile,
    });
    res.status(201).json({ success: true, request: created });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al crear solicitud de compra' });
  }
});

app.post('/api/procurement/requests/:id/approve', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const updated = await decideProcurementRequest(
    req.params.id,
    'approved',
    req.authUser?.username || 'admin',
    {
      selected_product_url: String(req.body?.selected_product_url || ''),
      shipping_cost: req.body?.shipping_cost !== undefined ? Number(req.body.shipping_cost) : undefined,
      margin_pct: req.body?.margin_pct !== undefined ? Number(req.body.margin_pct) : undefined,
      idempresa: req.body?.idempresa !== undefined ? Number(req.body.idempresa) : undefined,
      codproveedor: req.body?.codproveedor ? String(req.body.codproveedor) : undefined,
      familia: req.body?.familia ? String(req.body.familia) : undefined,
      marca: req.body?.marca ? String(req.body.marca) : undefined,
      send_to_erp: Boolean(req.body?.send_to_erp),
    }
  );
  if (!updated) {
    res.status(404).json({ error: 'Solicitud no encontrada' });
    return;
  }
  res.json({ success: true, request: updated });
});

app.post('/api/procurement/requests/:id/reject', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const updated = await decideProcurementRequest(req.params.id, 'rejected', req.authUser?.username || 'admin');
  if (!updated) {
    res.status(404).json({ error: 'Solicitud no encontrada' });
    return;
  }
  res.json({ success: true, request: updated });
});

app.delete('/api/procurement/requests/:id', requireAuth, (req: Request, res: Response) => {
  deleteProcurementRequest(req.params.id);
  res.json({ success: true });
});

// ==================== ENTERPRISE DEPARTMENTS, PERMISSIONS & A2A WORKFLOWS ====================
app.get('/api/enterprise/departments', requireAuth, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, departments: listDepartmentPolicies() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al cargar departamentos' });
  }
});

app.put('/api/enterprise/departments/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = updateDepartmentPolicy(
      req.params.id,
      {
        autonomy_level: req.body?.autonomy_level,
        perm_erp: req.body?.perm_erp,
        perm_crm: req.body?.perm_crm,
        perm_email: req.body?.perm_email,
        perm_infra: req.body?.perm_infra,
        system_prompt: req.body?.system_prompt,
      },
      req.authUser?.username || 'admin'
    );
    if (!updated) {
      res.status(404).json({ error: 'Departamento no encontrado' });
      return;
    }
    res.json({ success: true, department: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al actualizar política del departamento' });
  }
});

app.get('/api/enterprise/agents-status', requireAuth, async (_req: Request, res: Response) => {
  try {
    const [agents, departments] = await Promise.all([
      getEnterpriseAgentStatuses(),
      Promise.resolve(listDepartmentPolicies()),
    ]);
    res.json({ success: true, agents, departments });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al consultar estado de agentes' });
  }
});

app.get('/api/enterprise/workflows', requireAuth, (_req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      workflows: listInterDeptWorkflows(),
      messages: listInterDeptMessages(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al listar flujos inter-departamentales' });
  }
});

app.post('/api/enterprise/workflows', requireAuth, (req: Request, res: Response) => {
  try {
    const { title, request_text, preset, custom_steps } = req.body || {};
    if (!title || !String(title).trim() || !request_text || !String(request_text).trim()) {
      res.status(400).json({ error: 'Título y descripción de la solicitud son obligatorios' });
      return;
    }
    const workflow = createInterDeptWorkflow({
      title: String(title),
      request_text: String(request_text),
      preset: preset ? String(preset) : 'sales_quote_50',
      custom_steps: Array.isArray(custom_steps) ? custom_steps : undefined,
    });
    res.status(201).json({ success: true, workflow });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al iniciar flujo inter-departamental' });
  }
});

app.post('/api/enterprise/workflows/:id/approve', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const updated = decideInterDeptWorkflow(req.params.id, 'approved', req.authUser?.username || 'admin');
  if (!updated) {
    res.status(404).json({ error: 'Flujo no encontrado' });
    return;
  }
  res.json({ success: true, workflow: updated });
});

app.post('/api/enterprise/workflows/:id/reject', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const updated = decideInterDeptWorkflow(req.params.id, 'rejected', req.authUser?.username || 'admin');
  if (!updated) {
    res.status(404).json({ error: 'Flujo no encontrado' });
    return;
  }
  res.json({ success: true, workflow: updated });
});

app.delete('/api/enterprise/workflows/:id', requireAuth, (req: Request, res: Response) => {
  deleteInterDeptWorkflow(req.params.id);
  res.json({ success: true });
});

app.get('/api/enterprise/messages', requireAuth, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, messages: listInterDeptMessages() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al listar mensajes A2A' });
  }
});

app.post('/api/enterprise/messages', requireAuth, (req: Request, res: Response) => {
  try {
    const { from_dept, from_agent, to_dept, to_agent, message } = req.body || {};
    if (!from_dept || !to_dept || !message || !String(message).trim()) {
      res.status(400).json({ error: 'Oficina origen, destino y mensaje son obligatorios' });
      return;
    }
    const created = createInterDeptDirectMessage({
      from_dept: String(from_dept),
      from_agent: String(from_agent || 'coordinador'),
      to_dept: String(to_dept),
      to_agent: String(to_agent || 'default'),
      message: String(message).trim(),
    });
    res.status(201).json({ success: true, message: created });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al enviar mensaje entre oficinas' });
  }
});

app.get('/api/enterprise/skills', requireAuth, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, skills: listAgentSkills() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al listar skills de agentes' });
  }
});

app.put('/api/enterprise/skills/:profile', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = updateAgentSkill(
      req.params.profile,
      {
        role: req.body?.role,
        skills_tags: Array.isArray(req.body?.skills_tags) ? req.body.skills_tags : undefined,
        system_prompt: req.body?.system_prompt,
      },
      req.authUser?.username || 'admin'
    );
    if (!updated) {
      res.status(404).json({ error: 'Perfil de agente no encontrado' });
      return;
    }
    res.json({ success: true, skill: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al actualizar skill del agente' });
  }
});

app.post('/api/enterprise/skills/apply-repo-defaults', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = applyRepoSkillDefaults(req.authUser?.username || 'admin');
    res.json({
      success: true,
      ...result,
      departments: listDepartmentPolicies(),
      skills: listAgentSkills(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al restaurar skills de repositorios' });
  }
});

app.get('/api/enterprise/skills/:profile/markdown', requireAuth, (req: Request, res: Response) => {
  const markdown = exportAgentSkillMarkdown(req.params.profile);
  if (!markdown) {
    res.status(404).json({ error: 'Perfil no encontrado' });
    return;
  }
  res.json({ success: true, profile: req.params.profile, markdown });
});

// Legal RD: Radar de Vencimientos & Pre-Review Checklist 0-Tokens
app.get('/api/enterprise/legal/deadlines', requireAuth, (req: Request, res: Response) => {
  try {
    const days = req.query.days ? Number(req.query.days) : undefined;
    res.json({ success: true, deadlines: listLegalDeadlines(days) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al cargar vencimientos legales' });
  }
});

app.post('/api/enterprise/legal/deadlines', requireAuth, (req: Request, res: Response) => {
  try {
    const { title, counterparty, rnc, doc_type, expires_at, auto_renew, notice_days, notes } = req.body || {};
    if (!title || !expires_at) {
      res.status(400).json({ error: 'Título y fecha de vencimiento son obligatorios' });
      return;
    }
    const created = createLegalDeadline({
      title: String(title),
      counterparty,
      rnc,
      doc_type,
      expires_at: String(expires_at),
      auto_renew: Boolean(auto_renew),
      notice_days: notice_days ? Number(notice_days) : 30,
      notes,
    });
    res.status(201).json({ success: true, deadline: created });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al registrar vencimiento legal' });
  }
});

app.delete('/api/enterprise/legal/deadlines/:id', requireAuth, (req: Request, res: Response) => {
  deleteLegalDeadline(req.params.id);
  res.json({ success: true });
});

app.post('/api/enterprise/legal/precheck', requireAuth, (req: Request, res: Response) => {
  const text = String(req.body?.text || '');
  if (!text.trim()) {
    res.status(400).json({ error: 'Pega el texto del contrato o NDA para analizar' });
    return;
  }
  res.json({ success: true, ...runPreReviewChecklistRD(text) });
});

app.get('/api/enterprise/legal/templates', requireAuth, (_req: Request, res: Response) => {
  res.json({ success: true, templates: LEGAL_RD_TEMPLATES });
});

app.post('/api/enterprise/legal/extract-file', requireAuth, (req: Request, res: Response) => {
  try {
    const { filename, dataBase64 } = req.body || {};
    if (!filename || !dataBase64) {
      res.status(400).json({ error: 'Archivo o contenido vacío' });
      return;
    }
    const buffer = Buffer.from(String(dataBase64), 'base64');
    const extracted = extractDocumentText(buffer, String(filename));
    if (!extracted.ok) {
      res.status(400).json({ error: extracted.error || 'No se pudo extraer texto del documento' });
      return;
    }
    res.json({
      success: true,
      format: extracted.format,
      text: extracted.text,
      precheck: runPreReviewChecklistRD(extracted.text),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error procesando archivo legal' });
  }
});

// ==================== CORREO & BORRADORES (RESEND + AGENTES) ====================
app.get('/api/email/messages', requireAuth, (_req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      emails: listEmailMessages(60),
      signatures: listEmailSignatures(),
      ...getResendMeta(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error cargando correos' });
  }
});

app.get('/api/email/signatures', requireAuth, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, signatures: listEmailSignatures() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error cargando firmas' });
  }
});

app.put('/api/email/signatures/:profile', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = updateEmailSignature(req.params.profile, req.body || {}, req.authUser?.username || 'admin');
    if (!updated) {
      res.status(404).json({ error: 'Firma no encontrada' });
      return;
    }
    res.json({ success: true, signature: updated, html: renderEmailSignatureHtml(updated) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error actualizando firma' });
  }
});

app.post('/api/email/messages', requireAuth, (req: Request, res: Response) => {
  try {
    const { from_email, to_email, subject, body_text, direction, agent_profile, autoDraft } = req.body || {};
    if (!to_email || !subject || !body_text) {
      res.status(400).json({ error: 'Destinatario, asunto y contenido son obligatorios' });
      return;
    }
    const created = createInboundEmailMessage({
      from_email: String(from_email || getResendMeta().senderDefault),
      to_email: String(to_email),
      subject: String(subject),
      body_text: String(body_text),
      direction: direction === 'outbound' ? 'outbound' : 'inbound',
      agent_profile: agent_profile ? String(agent_profile) : undefined,
      autoDraft: Boolean(autoDraft),
    });
    res.status(201).json({ success: true, email: created });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error registrando correo' });
  }
});

app.post('/api/email/messages/:id/draft', requireAuth, async (req: Request, res: Response) => {
  try {
    const updated = await generateEmailAiDraft(req.params.id, req.body?.agent_profile);
    if (!updated) {
      res.status(404).json({ error: 'Correo no encontrado' });
      return;
    }
    res.json({ success: true, email: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error generando borrador' });
  }
});

app.post('/api/email/messages/:id/send', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const targetId = id === 'direct' ? null : id;
  const result = await sendEmailViaResend(
    targetId,
    {
      from_email: req.body?.from_email,
      to_email: String(req.body?.to_email || ''),
      subject: String(req.body?.subject || ''),
      body_text: String(req.body?.body_text || ''),
      agent_profile: req.body?.agent_profile,
      include_signature: req.body?.include_signature !== false,
    },
    req.authUser?.username || 'admin'
  );
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ success: true, ...result });
});

app.delete('/api/email/messages/:id', requireAuth, (req: Request, res: Response) => {
  deleteEmailMessage(req.params.id);
  res.json({ success: true });
});

// ==================== AGENTS WORKFLOW & APPROVALS (HERMES + DESKRPG) ====================
app.get('/api/agents/overview', requireAuth, async (_req: Request, res: Response) => {
  try {
    const [live, tasks] = await Promise.all([
      getLiveHermesAndDeskRpgStatus(),
      Promise.resolve(listAgentTasks()),
    ]);
    res.json({ success: true, live, tasks });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener estado de agentes' });
  }
});

app.post('/api/agents/tasks', requireAuth, (req: Request, res: Response) => {
  try {
    const { title, agent_profile, target_program, prompt } = req.body;
    if (!title || !prompt) {
      res.status(400).json({ error: 'Título e instrucciones son obligatorios' });
      return;
    }
    const task = createAgentTask({
      title,
      agent_profile: agent_profile || 'default',
      target_program: target_program || '',
      prompt,
    });
    res.status(201).json({ success: true, task });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al crear tarea' });
  }
});

app.post('/api/agents/tasks/:id/approve', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const updated = await decideAgentTask(
    req.params.id,
    'approved',
    req.authUser?.username || 'admin',
    Boolean(req.body?.executeAction)
  );
  if (!updated) {
    res.status(404).json({ error: 'Tarea no encontrada' });
    return;
  }
  res.json({ success: true, task: updated });
});

app.post('/api/agents/tasks/:id/reject', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const updated = await decideAgentTask(req.params.id, 'rejected', req.authUser?.username || 'admin');
  if (!updated) {
    res.status(404).json({ error: 'Tarea no encontrada' });
    return;
  }
  res.json({ success: true, task: updated });
});

app.delete('/api/agents/tasks/:id', requireAuth, (req: Request, res: Response) => {
  deleteAgentTask(req.params.id);
  res.json({ success: true });
});

// ==================== CRM CHATWOOT <-> HERMES BRIDGE ====================
app.get('/api/crm/chatwoot/overview', requireAuth, async (req: Request, res: Response) => {
  try {
    const cfg = getChatwootConfig();
    const rules = listCrmRules();
    if (!cfg) {
      res.json({ success: true, configured: false, inboxes: [], conversations: [], rules });
      return;
    }
    const statusParam = (req.query.status as any) || 'open';
    const [inboxes, conversations] = await Promise.all([
      listChatwootInboxes().catch(() => []),
      listChatwootConversations(statusParam).catch(() => []),
    ]);
    res.json({ success: true, configured: true, inboxes, conversations, rules });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al consultar Chatwoot' });
  }
});

app.get('/api/crm/chatwoot/conversations/:id/messages', requireAuth, async (req: Request, res: Response) => {
  try {
    const messages = await getChatwootMessages(Number(req.params.id));
    res.json({ success: true, messages });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al obtener mensajes' });
  }
});

app.post('/api/crm/chatwoot/conversations/:id/messages', requireAuth, async (req: Request, res: Response) => {
  try {
    const { content, isPrivate } = req.body;
    if (!content || !String(content).trim()) {
      res.status(400).json({ error: 'El mensaje es requerido' });
      return;
    }
    const sent = await sendChatwootMessage(Number(req.params.id), String(content).trim(), Boolean(isPrivate));
    res.json({ success: true, message: sent });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al enviar mensaje a Chatwoot' });
  }
});

app.post('/api/crm/chatwoot/conversations/:id/ai-reply', requireAuth, async (req: Request, res: Response) => {
  try {
    const convId = Number(req.params.id);
    const { hermesProfile = 'default', systemPrompt = '', sendImmediately = false, isPrivate = true } = req.body;
    const rawMessages = await getChatwootMessages(convId);
    const formatted = rawMessages
      .filter((m: any) => m.content && (m.message_type === 0 || m.message_type === 1))
      .map((m: any) => ({
        role: m.message_type === 0 ? ('user' as const) : ('assistant' as const),
        content: String(m.content),
      }));

    const lastIncoming = [...formatted].reverse().find((m) => m.role === 'user')?.content || 'Hola';
    const { reply, provider } = await generateHermesReply(
      formatted.slice(0, -1),
      lastIncoming,
      hermesProfile,
      systemPrompt
    );

    if (sendImmediately) {
      await sendChatwootMessage(convId, reply, Boolean(isPrivate));
    }

    res.json({ success: true, reply, provider, sent: Boolean(sendImmediately) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al generar respuesta con Hermes' });
  }
});

app.post('/api/crm/rules', requireAuth, requireAdmin, (req: Request, res: Response) => {
  try {
    const { name, inbox_id, hermes_profile, system_prompt, auto_reply, private_note } = req.body;
    if (!name) {
      res.status(400).json({ error: 'Nombre de regla requerido' });
      return;
    }
    const rule = createCrmRule({ name, inbox_id, hermes_profile, system_prompt, auto_reply, private_note });
    res.status(201).json({ success: true, rule });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

app.put('/api/crm/rules/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
  toggleCrmRule(req.params.id, req.body);
  res.json({ success: true, rules: listCrmRules() });
});

app.delete('/api/crm/rules/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
  deleteCrmRule(req.params.id);
  res.json({ success: true });
});

// Public Webhook for Chatwoot
app.post('/api/crm/chatwoot/webhook', async (req: Request, res: Response) => {
  try {
    const result = await handleChatwootWebhook(req.body);
    res.json({ ok: true, ...result });
  } catch (err: any) {
    console.error('Chatwoot webhook error:', err);
    res.status(200).json({ ok: false, error: err?.message });
  }
});

// ==================== ENCRYPTED CONNECTIONS VAULT (ADMIN ONLY) ====================
app.get('/api/vault/connections', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, connections: listSafeConnections() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al leer bóveda' });
  }
});

app.post('/api/vault/connections', requireAuth, requireAdmin, (req: Request, res: Response) => {
  try {
    const { name, type, base_url, model, secret, enabled } = req.body;
    if (!name || !type) {
      res.status(400).json({ error: 'Nombre y tipo son obligatorios' });
      return;
    }
    const connection = createConnection({ name, type, base_url, model, secret, enabled });
    res.status(201).json({ success: true, connection });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al guardar conexión' });
  }
});

app.put('/api/vault/connections/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
  try {
    const updated = updateConnection(req.params.id, req.body);
    if (!updated) {
      res.status(404).json({ error: 'Conexión no encontrada' });
      return;
    }
    res.json({ success: true, connection: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al actualizar conexión' });
  }
});

app.delete('/api/vault/connections/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
  try {
    deleteConnection(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al eliminar conexión' });
  }
});

app.post('/api/vault/discover-models', requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id, type, base_url, secret } = req.body || {};
    const result = await discoverModelsForConnection({ id, type, base_url, secret });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error consultando modelos' });
  }
});

app.post('/api/vault/connections/:id/test', requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const result = await testVaultConnection(req.params.id);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Error al probar conexión' });
  }
});

// ==================== LAUNCHPAD AI (OLLAMA & AGENTS) ROUTES ====================
app.get('/api/ai/agents', requireAuth, (_req: Request, res: Response) => {
  res.json({ success: true, agents: getAvailableAgents() });
});

app.get('/api/ai/ollama-models', requireAuth, async (_req: Request, res: Response) => {
  const { baseUrl } = getOllamaConfig();
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 4000);
    const r = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d: any = await r.json();
    const models = Array.isArray(d?.models) ? d.models.map((m: any) => m.name) : [];
    res.json({ success: true, models });
  } catch {
    res.json({ success: true, models: [] });
  }
});

app.get('/api/ai/status', requireAuth, async (_req: Request, res: Response) => {
  const { baseUrl, model } = getOllamaConfig();
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    const r = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timeoutId);
    res.json({ success: true, connected: r.ok, model });
  } catch {
    res.json({ success: true, connected: false, model });
  }
});

const handleAiChat = async (req: Request, res: Response) => {
  try {
    const { message, history, targetId, modelOverride, temperature, agentProfile } = req.body;
    if (!message) {
      res.status(400).json({ error: 'El mensaje para Launchpad AI es requerido' });
      return;
    }

    if (agentProfile && typeof agentProfile === 'string') {
      const { hermesProfile, combinedSystemPrompt } = buildCombinedAgentPrompt(agentProfile.trim());
      const { reply, provider } = await generateHermesReply(
        Array.isArray(history) ? history : [],
        String(message),
        hermesProfile,
        combinedSystemPrompt
      );
      res.json({
        success: true,
        reply,
        toolResults: [],
        provider: `${provider} (@${agentProfile})`,
        services: db.getServices(),
        stats: db.getStats(),
      });
      return;
    }

    const { reply, toolResults, provider } = await processAiChat(message, history || [], targetId, {
      modelOverride,
      temperature: temperature !== undefined ? Number(temperature) : undefined,
    });
    const updatedServices = db.getServices();
    const stats = db.getStats();

    res.json({
      success: true,
      reply,
      toolResults,
      provider,
      services: updatedServices,
      stats,
    });
  } catch (err: any) {
    console.error('Launchpad AI chat error:', err);
    res.status(500).json({ error: err?.message || 'Error en Launchpad AI' });
  }
};

app.post('/api/ai/chat', requireAuth, handleAiChat);
app.post('/api/hermes/chat', requireAuth, handleAiChat); // Legacy alias

app.get('/api/ai/tools', (_req: Request, res: Response) => {
  res.json(getExternalToolSchema());
});
app.get('/api/hermes/tools', (_req: Request, res: Response) => {
  res.json(getExternalToolSchema());
});

// External API with API Key auth (no hardcoded fallback)
function requireApiKey(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'] || req.headers['x-launchpad-key'] || req.headers['x-hermes-key'];
  let key = '';
  if (typeof authHeader === 'string') {
    key = authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  if (!key || !db.validateApiKey(key)) {
    res.status(401).json({ error: 'Clave de API Launchpad inválida o no proporcionada' });
    return;
  }
  next();
}

const registerExternalRoutes = (prefix: string) => {
  app.get(`${prefix}/services`, requireApiKey, (_req: Request, res: Response) => {
    const services = db.getServices();
    res.json({ success: true, count: services.length, services });
  });

  app.post(`${prefix}/services`, requireApiKey, async (req: Request, res: Response) => {
    const { name, url, category, description, folder_id } = req.body;
    if (!name || !url) {
      res.status(400).json({ error: 'name y url requeridos' });
      return;
    }
    const s = db.addService({ name, url, category, description, folder_id });
    const ping = await pingService(s);
    res.status(201).json({ success: true, service: db.getService(s.id), ping });
  });

  app.get(`${prefix}/status`, requireApiKey, (_req: Request, res: Response) => {
    res.json({ success: true, ...db.getStats() });
  });

  app.post(`${prefix}/procurement`, requireApiKey, (req: Request, res: Response) => {
    const { product_query, quantity, target_budget, source, agent_profile, idempresa } = req.body;
    if (!product_query) {
      res.status(400).json({ error: 'product_query requerido' });
      return;
    }
    const created = createProcurementRequest({
      product_query,
      quantity,
      target_budget,
      source,
      agent_profile: agent_profile || 'marcos',
      idempresa: idempresa ? Number(idempresa) : 5,
    });
    res.status(201).json({ success: true, request: created });
  });

  app.post(`${prefix}/workflows`, requireApiKey, (req: Request, res: Response) => {
    const { title, request_text, preset, custom_steps } = req.body || {};
    if (!title || !request_text) {
      res.status(400).json({ error: 'title y request_text requeridos' });
      return;
    }
    const wf = createInterDeptWorkflow({
      title: String(title),
      request_text: String(request_text),
      preset: preset ? String(preset) : 'sales_quote_50',
      custom_steps: Array.isArray(custom_steps) ? custom_steps : undefined,
    });
    res.status(201).json({ success: true, workflow: wf });
  });

  app.post(`${prefix}/agents/tasks`, requireApiKey, (req: Request, res: Response) => {
    const { title, agent_profile, target_program, prompt } = req.body || {};
    if (!title || !prompt) {
      res.status(400).json({ error: 'title y prompt requeridos' });
      return;
    }
    const task = createAgentTask({
      title: String(title),
      agent_profile: String(agent_profile || 'default'),
      target_program: String(target_program || ''),
      prompt: String(prompt),
    });
    res.status(201).json({ success: true, task });
  });

  app.get(`${prefix}/legal/deadlines`, requireApiKey, (req: Request, res: Response) => {
    const days = req.query.days ? Number(req.query.days) : 30;
    const list = listLegalDeadlines(days);
    res.json({ success: true, count: list.length, deadlines: list });
  });

  app.post(`${prefix}/legal/precheck`, requireApiKey, (req: Request, res: Response) => {
    const text = String(req.body?.text || '');
    res.json({ success: true, ...runPreReviewChecklistRD(text) });
  });

  app.get(`${prefix}/pending-approvals`, requireApiKey, (_req: Request, res: Response) => {
    const workflows = listInterDeptWorkflows(20).filter((w) => w.status === 'awaiting_approval');
    const tasks = listAgentTasks().filter((t) => t.status === 'pending_approval');
    const procurement = listProcurementRequests().filter((p) => p.status === 'pending_approval');
    res.json({
      success: true,
      total: workflows.length + tasks.length + procurement.length,
      workflows: workflows.map((w) => ({ id: w.id, title: w.title, summary: w.final_proposal.slice(0, 300) })),
      tasks: tasks.map((t) => ({ id: t.id, title: t.title, agent_profile: t.agent_profile })),
      procurement: procurement.map((p) => ({ id: p.id, product_query: p.product_query, quantity: p.quantity })),
    });
  });

  app.post(`${prefix}/email/inbound`, requireApiKey, (req: Request, res: Response) => {
    const { from, to, subject, text } = req.body || {};
    if (!from || !text) {
      res.status(400).json({ error: 'from y text son obligatorios' });
      return;
    }
    const created = createInboundEmailMessage({
      from_email: String(from),
      to_email: String(to || 'ventas@salvathore.lat'),
      subject: String(subject || '(Sin asunto)'),
      body_text: String(text),
      direction: 'inbound',
      autoDraft: true,
    });
    res.status(201).json({ success: true, email: created });
  });

  app.get(`${prefix}/email/signatures/:profile/html`, requireApiKey, (req: Request, res: Response) => {
    const sig = getEmailSignature(req.params.profile) || getEmailSignature('sofia');
    if (!sig) {
      res.status(404).json({ error: 'Firma no encontrada' });
      return;
    }
    res.json({ success: true, signature: sig, html: renderEmailSignatureHtml(sig) });
  });

  app.get(`${prefix}/database/download`, requireApiKey, (_req: Request, res: Response) => {
    db.persist();
    const raw = db.getRawDb();
    if (!raw) {
      res.status(500).json({ error: 'Base de datos no disponible' });
      return;
    }
    const bytes = raw.export();
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="launchpad-backup-${stamp}.sqlite"`);
    res.send(Buffer.from(bytes));
  });

  app.get(`${prefix}/sales/quotes/followups`, requireApiKey, (req: Request, res: Response) => {
    const minDays = req.query.days ? Number(req.query.days) : 3;
    const due = getFollowUpDueQuotes(minDays);
    res.json({ success: true, count: due.length, quotes: due });
  });

  app.post(`${prefix}/sales/quotes/:id/followup-sent`, requireApiKey, (req: Request, res: Response) => {
    const updated = markQuoteFollowUp(req.params.id);
    res.json({ success: true, quote: updated });
  });

  app.get(`${prefix}/admin/subscriptions/upcoming`, requireApiKey, (req: Request, res: Response) => {
    const days = req.query.days ? Number(req.query.days) : 7;
    const upcoming = getUpcomingSubscriptions(days);
    res.json({ success: true, count: upcoming.length, subscriptions: upcoming });
  });

  app.post(`${prefix}/marketing/content`, requireApiKey, (req: Request, res: Response) => {
    const { title, channel, status, content_body, hooks, agent_profile, ghost_post_url } = req.body || {};
    if (!title || !content_body) {
      res.status(400).json({ error: 'title y content_body son obligatorios' });
      return;
    }
    const item = createMarketingContent({ title, channel, status, content_body, hooks, agent_profile, ghost_post_url });
    res.status(201).json({ success: true, item });
  });

  app.post(`${prefix}/leads/inbound`, requireApiKey, (req: Request, res: Response) => {
    const { name, email, phone, company, message, source } = req.body || {};
    if (!email && !message) {
      res.status(400).json({ error: 'email o message son obligatorios' });
      return;
    }
    const emailRecord = createInboundEmailMessage({
      from_email: String(email || 'lead@salvathore.site'),
      to_email: 'ventas@salvathore.lat',
      subject: `Nuevo Lead Web (${source || 'salvathore.site'}): ${name || company || email}`,
      body_text: `Nombre: ${name || 'N/A'}\nEmpresa: ${company || 'N/A'}\nTeléfono: ${phone || 'N/A'}\nEmail: ${email || 'N/A'}\n\nMensaje:\n${message || ''}`,
      direction: 'inbound',
      agent_profile: 'valeria',
      autoDraft: true,
    });
    res.status(201).json({ success: true, email: emailRecord });
  });
};

registerExternalRoutes('/api/launchpad/v1');
registerExternalRoutes('/api/hermes/v1');

app.get('/api/keys', requireAuth, requireAdmin, (_req: Request, res: Response) => {
  res.json({ success: true, keys: db.getApiKeys() });
});

app.post('/api/keys', requireAuth, requireAdmin, (req: Request, res: Response) => {
  const { name } = req.body;
  const newKey = db.createApiKey(name || 'Launchpad Integration Key');
  res.status(201).json({ success: true, key: newKey });
});

app.delete('/api/keys/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
  db.deleteApiKey(req.params.id);
  res.json({ success: true });
});

// ==================== FRONTEND SERVING (VITE / STATIC) ====================
const isProduction = process.env.NODE_ENV === 'production';
const distPath = path.resolve(process.cwd(), 'dist');

if (!isProduction) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  if (fs.existsSync(path.join(distPath, 'index.html'))) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Launchpad Status & URL Dashboard server running on port ${PORT}`);
});
