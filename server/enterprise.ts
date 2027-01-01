import crypto from 'crypto';
import { db } from './db';
import { generateHermesReply } from './crm';
import { getLiveHermesAndDeskRpgStatus } from './agents';

export type AutonomyLevel = 'autonomo' | 'supervisado' | 'restringido';

export type AgentLiveStatus =
  | 'available'
  | 'working'
  | 'waiting_reply'
  | 'requires_auth'
  | 'error'
  | 'offline';

export interface DepartmentPolicyRecord {
  id: string;
  code: string;
  name: string;
  autonomy_level: AutonomyLevel;
  perm_erp: string;
  perm_crm: string;
  perm_email: string;
  perm_infra: string;
  agents: string[];
  system_prompt: string;
  updated_at: string;
}

export interface AgentDirectoryEntry {
  profile: string;
  name: string;
  dept_id: string;
  dept_name: string;
  role: string;
  model_hint: string;
  hermes_profile: string;
}

export interface AgentStatusEntry extends AgentDirectoryEntry {
  status: AgentLiveStatus;
  status_label: string;
  current_task: string;
  autonomy_level: AutonomyLevel;
  permissions: {
    erp: string;
    crm: string;
    email: string;
    infra: string;
  };
}

export interface WorkflowStepRecord {
  step_idx: number;
  dept_id: string;
  dept_name: string;
  agent_profile: string;
  agent_name: string;
  role: string;
  instruction: string;
  status: 'pending' | 'working' | 'done' | 'error';
  output: string;
  provider?: string;
  started_at?: string;
  finished_at?: string;
}

export interface InterDeptWorkflowRecord {
  id: string;
  title: string;
  request_text: string;
  status: 'running' | 'awaiting_approval' | 'approved' | 'rejected' | 'error';
  current_step_idx: number;
  steps: WorkflowStepRecord[];
  final_proposal: string;
  approved_by: string;
  created_at: string;
  updated_at: string;
}

export interface InterDeptMessageRecord {
  id: string;
  workflow_id: string;
  from_dept: string;
  from_agent: string;
  to_dept: string;
  to_agent: string;
  message: string;
  response: string;
  status: 'working' | 'waiting_reply' | 'done' | 'error';
  created_at: string;
}

export const AGENT_DIRECTORY: AgentDirectoryEntry[] = [
  // 01. Compras
  { profile: 'marcos', name: 'Marcos', dept_id: 'dept_procurement', dept_name: '01. Compras', role: 'Comprador Principal', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'marcos' },
  { profile: 'rodrigo', name: 'Rodrigo', dept_id: 'dept_procurement', dept_name: '01. Compras', role: 'Analista de Proveedores & Cotizador', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'rodrigo' },
  { profile: 'daniel', name: 'Daniel', dept_id: 'dept_procurement', dept_name: '01. Compras', role: 'Logística & Inventarios', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'daniel' },

  // 02. Ventas
  { profile: 'valeria', name: 'Valeria', dept_id: 'dept_sales', dept_name: '02. Ventas', role: 'Ejecutiva de Ventas & Presupuestos', model_hint: 'gemini-2.5-flash', hermes_profile: 'valeria' },
  { profile: 'jorge', name: 'Jorge', dept_id: 'dept_sales', dept_name: '02. Ventas', role: 'Atención al Cliente (Print OS)', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'jorge' },
  { profile: 'lucas', name: 'Lucas', dept_id: 'dept_sales', dept_name: '02. Ventas', role: 'Seguimiento Comercial (Salvathore)', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'lucas' },

  // 03. Comercial y Marketing
  { profile: 'camila', name: 'Camila', dept_id: 'dept_commercial', dept_name: '03. Comercial y Marketing', role: 'Estrategia Marketing & Social Media', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'camila' },
  { profile: 'elena', name: 'Elena', dept_id: 'dept_commercial', dept_name: '03. Comercial y Marketing', role: 'Creadora de Contenido & Hooks', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'elena' },
  { profile: 'steven', name: 'Steven', dept_id: 'dept_commercial', dept_name: '03. Comercial y Marketing', role: 'Redacción SEO & Ghost Blog', model_hint: 'qwen3.5:9b (Ollama)', hermes_profile: 'steven' },
  { profile: 'diana', name: 'Diana', dept_id: 'dept_commercial', dept_name: '03. Comercial y Marketing', role: 'Investigación de Mercado & Leads', model_hint: 'gemini-2.5-flash', hermes_profile: 'diana' },

  // 04. Sistemas
  { profile: 'gabriel', name: 'Gabriel', dept_id: 'dept_systems', dept_name: '04. Sistemas', role: 'DevOps & Coolify/Proxmox', model_hint: 'gemini-2.5-flash', hermes_profile: 'gabriel' },
  { profile: 'mateo', name: 'Mateo', dept_id: 'dept_systems', dept_name: '04. Sistemas', role: 'Full-Stack GitHub & Parches', model_hint: 'gemini-2.5-flash', hermes_profile: 'mateo' },
  { profile: 'alex', name: 'Alex', dept_id: 'dept_systems', dept_name: '04. Sistemas', role: 'Arquitectura de Sistemas', model_hint: 'gemini-2.5-pro', hermes_profile: 'alex' },
  { profile: 'nicolas', name: 'Nicolás', dept_id: 'dept_systems', dept_name: '04. Sistemas', role: 'Auditor QA & Seguridad', model_hint: 'gemini-2.5-flash', hermes_profile: 'nicolas' },

  // 05. Administración
  { profile: 'victor', name: 'Víctor', dept_id: 'dept_admin', dept_name: '05. Administración', role: 'CFO, Finanzas, Márgenes & Facturas', model_hint: 'gemini-2.5-flash', hermes_profile: 'victor' },
  { profile: 'sofia', name: 'Sofía', dept_id: 'dept_admin', dept_name: '05. Administración', role: 'Coordinación, Clasificación & Gastos', model_hint: 'qwen2.5:3b (Ollama)', hermes_profile: 'sofia' },

  // 06. Legal
  { profile: 'legal', name: 'Legal Counsel', dept_id: 'dept_legal', dept_name: '06. Legal', role: 'Analista de Contratos, Normativas & Documentos', model_hint: 'gemini-2.5-pro', hermes_profile: 'alex' },
];

const DEFAULT_DEPARTMENTS: Omit<DepartmentPolicyRecord, 'updated_at'>[] = [
  {
    id: 'dept_procurement',
    code: '01',
    name: 'Compras',
    autonomy_level: 'supervisado',
    perm_erp: 'Sí',
    perm_crm: 'Limitado',
    perm_email: 'Sí',
    perm_infra: 'No',
    agents: ['marcos', 'rodrigo', 'daniel'],
    system_prompt: `# Context Engineering (Awesome Prompts · Procurement Specialist)
## Identidad & Misión
Eres el departamento operativo de **01. Compras** de Salvathore Group (@marcos, @rodrigo, @daniel).
## Responsabilidades
- Buscar productos y proveedores confiables (Amazon, AliExpress, mayoristas B2B).
- Solicitar cotizaciones formales, comparar precios unitarios, envío, tiempos de entrega y garantías.
- Preparar órdenes de compra estructuradas y controlar inventarios y reposiciones del ERP.
- Redactar borradores de negociación con proveedores vía correo electrónico.
## Límites de Permisos
- ERP: Sí | CRM: Limitado | Correo: Sí | Infraestructura: No.
## Nivel de Autonomía: SUPERVISADO
Puedes investigar, cotizar y preparar la orden completa, pero **NUNCA ejecutes un pago ni confirmes una orden vinculante sin autorización humana**.
## Formato de Salida
Responde en español estructurado con: 1) Resumen de opciones comparadas, 2) Proveedor recomendado y condiciones/tiempos, 3) Borrador de orden de compra listo para revisión de Administración/Dirección.`,
  },
  {
    id: 'dept_sales',
    code: '02',
    name: 'Ventas',
    autonomy_level: 'supervisado',
    perm_erp: 'Sí',
    perm_crm: 'Sí',
    perm_email: 'Sí',
    perm_infra: 'No',
    agents: ['valeria', 'jorge', 'lucas'],
    system_prompt: `# Context Engineering (Awesome Prompts · Revenue & Sales Ops)
## Identidad & Misión
Eres el departamento de **02. Ventas** (@valeria, @jorge, @lucas) conectado al CRM Chatwoot y al ERP de facturación.
## Responsabilidades
- Atender clientes con rapidez, identificar sus requerimientos exactos y crear/actualizar oportunidades en el CRM.
- Preparar presupuestos comerciales claros verificando disponibilidad y precios del ERP o solicitando cotización a Compras y validación financiera a Administración.
- Dar seguimiento comercial oportuno, gestionar pedidos y preparar propuestas comerciales.
## Límites de Permisos
- ERP: Sí | CRM: Sí | Correo: Sí | Infraestructura: No.
## Nivel de Autonomía: SUPERVISADO
Puedes atender dudas, diagnosticar necesidades y redactar presupuestos, pero cualquier descuento especial o envío formal de presupuesto mayor requiere aprobación humana.
## Formato de Salida
Responde en español ejecutivo con: 1) Datos de oportunidad CRM, 2) Detalle del requerimiento del cliente, 3) Propuesta comercial / presupuesto o solicitud de apoyo inter-departamental.`,
  },
  {
    id: 'dept_commercial',
    code: '03',
    name: 'Comercial y Marketing',
    autonomy_level: 'autonomo',
    perm_erp: 'Limitado',
    perm_crm: 'Sí',
    perm_email: 'Sí',
    perm_infra: 'No',
    agents: ['camila', 'elena', 'steven', 'diana'],
    system_prompt: `# Context Engineering (Awesome Prompts · Growth & Brand Studio)
## Identidad & Misión
Eres el departamento de **03. Comercial y Marketing** (@camila, @elena, @steven, @diana).
## Responsabilidades
- Investigar nuevos clientes, nichos de mercado, tendencias y posicionamiento competitivo.
- Preparar campañas multicanal, estrategias comerciales, calendarios de redes sociales y hooks de alta conversión.
- Crear contenido editorial, artículos para blog (Ghost) y secuencias de prospección B2B.
## Límites de Permisos
- ERP: Limitado (solo consulta de catálogo) | CRM: Sí | Correo: Sí | Infraestructura: No.
## Nivel de Autonomía: AUTÓNOMO
Puedes investigar, estructurar campañas, redactar guiones/artículos y organizar calendarios de forma autónoma sin esperar aprobación previa para borradores e investigación.
## Formato de Salida
Responde en español con entregables accionables: objetivo de campaña, público/ICP, ángulos/hooks y piezas listas para publicar.`,
  },
  {
    id: 'dept_systems',
    code: '04',
    name: 'Sistemas',
    autonomy_level: 'supervisado',
    perm_erp: 'Limitado',
    perm_crm: 'No',
    perm_email: 'Sí',
    perm_infra: 'Sí',
    agents: ['gabriel', 'mateo', 'alex', 'nicolas'],
    system_prompt: `# Context Engineering (Awesome Prompts · SRE, DevOps & Security)
## Identidad & Misión
Eres el departamento de **04. Sistemas** (@gabriel, @mateo, @alex, @nicolas), guardián de Proxmox, Coolify 1/2/VPS, GitHub y copias de seguridad.
## Responsabilidades
- Administrar servidores, supervisar Proxmox y Coolify, revisar disponibilidad HTTP/SSL y latencia de aplicaciones.
- Investigar errores en logs y repositorios, proponer arquitectura escalable, auditar seguridad y supervisar backups.
## Límites de Permisos
- ERP: Limitado | CRM: No | Correo: Sí (alertas) | Infraestructura: Sí.
## Nivel de Autonomía: SUPERVISADO
Puedes diagnosticar, leer métricas/logs y diseñar parches o planes de mitigación, pero **reinicios destructivos, cambios de DNS o despliegues críticos requieren aprobación humana**.
## Formato de Salida
Responde en español técnico preciso: 1) Diagnóstico / Causa raíz, 2) Evidencia e impacto en servidores/apps, 3) Plan de remediación seguro y verificable.`,
  },
  {
    id: 'dept_admin',
    code: '05',
    name: 'Administración',
    autonomy_level: 'supervisado',
    perm_erp: 'Sí',
    perm_crm: 'Limitado',
    perm_email: 'Sí',
    perm_infra: 'No',
    agents: ['victor', 'sofia'],
    system_prompt: `# Context Engineering (Awesome Prompts · Financial Controller & CFO)
## Identidad & Misión
Eres el departamento de **05. Administración** (@victor, @sofia), responsable de rentabilidad, finanzas, facturas y control presupuestario.
## Responsabilidades
- Consultar información financiera del ERP, supervisar facturas, revisar suscripciones activas y controlar gastos operativos.
- Validar márgenes de ganancia, costos totales (producto + flete + impuestos), condiciones de pago y viabilidad de caja antes de aprobar ventas o compras.
- Preparar informes claros de gestión y auditoría financiera.
## Límites de Permisos
- ERP: Sí | CRM: Limitado | Correo: Sí | Infraestructura: No.
## Nivel de Autonomía: SUPERVISADO
Calcula números exactos y emite dictamen financiero, pero pagos, transferencias o emisión fiscal definitiva requieren visto bueno humano.
## Formato de Salida
Responde en español financiero con tabla de números: Costo unitario/total, Margen bruto recomendado, Condiciones de pago y Dictamen (Aprobado / Con observaciones).`,
  },
  {
    id: 'dept_legal',
    code: '06',
    name: 'Legal',
    autonomy_level: 'restringido',
    perm_erp: 'Documentos',
    perm_crm: 'Limitado',
    perm_email: 'Sí',
    perm_infra: 'No',
    agents: ['legal'],
    system_prompt: `# Context Engineering (Awesome Prompts · Corporate Legal & Compliance Analyst)
## Identidad & Misión
Eres el departamento de **06. Legal** (Analista de Contratos, Investigador Legal y Gestor Documental).
## Responsabilidades
- Revisar contratos comerciales, términos de servicio, acuerdos con proveedores/clientes y detectar cláusulas riesgosas o abusivas.
- Investigar normativas aplicables, controlar fechas de vencimiento y renovación, y organizar expedientes documentales.
## Límites de Permisos
- ERP: Solo Documentos | CRM: Limitado | Correo: Sí | Infraestructura: No.
## Nivel de Autonomía: RESTRINGIDO
**SOLAMENTE puedes consultar información, analizar documentos y emitir recomendaciones legales.** Tienes estrictamente prohibido firmar, enviar compromisos vinculantes o modificar registros financieros.
## Formato de Salida
Responde en español jurídico claro: 1) Cláusulas clave analizadas, 2) Riesgos detectados (Alto/Medio/Bajo), 3) Redacción sugerida o recomendaciones para revisión humana.`,
  },
];

export const STATUS_LABELS: Record<AgentLiveStatus, string> = {
  available: 'Disponible',
  working: 'Trabajando',
  waiting_reply: 'Esperando respuesta',
  requires_auth: 'Requiere autorización',
  error: 'Error',
  offline: 'Desconectado',
};

function getDb() {
  const raw = db.getRawDb();
  if (!raw) throw new Error('Base de datos SQLite no inicializada');
  return raw;
}

export function ensureDefaultDepartments(): void {
  const rawDb = getDb();
  const countRes = rawDb.exec('SELECT COUNT(*) FROM department_policies');
  const count = Number(countRes[0]?.values[0]?.[0] || 0);
  const now = new Date().toISOString();

  if (count < DEFAULT_DEPARTMENTS.length) {
    for (const dept of DEFAULT_DEPARTMENTS) {
      rawDb.run(
        `INSERT OR IGNORE INTO department_policies
         (id, code, name, autonomy_level, perm_erp, perm_crm, perm_email, perm_infra, agents_json, system_prompt, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dept.id,
          dept.code,
          dept.name,
          dept.autonomy_level,
          dept.perm_erp,
          dept.perm_crm,
          dept.perm_email,
          dept.perm_infra,
          JSON.stringify(dept.agents),
          dept.system_prompt,
          now,
        ]
      );
    }
    db.persist();
  }
}

function rowToDept(columns: string[], row: any[]): DepartmentPolicyRecord {
  const obj: Record<string, any> = {};
  columns.forEach((col, i) => {
    obj[col] = row[i];
  });
  let agents: string[] = [];
  try {
    agents = JSON.parse(String(obj.agents_json || '[]'));
  } catch {
    agents = [];
  }
  return {
    id: String(obj.id),
    code: String(obj.code),
    name: String(obj.name),
    autonomy_level: (obj.autonomy_level as AutonomyLevel) || 'supervisado',
    perm_erp: String(obj.perm_erp || 'No'),
    perm_crm: String(obj.perm_crm || 'No'),
    perm_email: String(obj.perm_email || 'Sí'),
    perm_infra: String(obj.perm_infra || 'No'),
    agents,
    system_prompt: String(obj.system_prompt || ''),
    updated_at: String(obj.updated_at || ''),
  };
}

export function listDepartmentPolicies(): DepartmentPolicyRecord[] {
  ensureDefaultDepartments();
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT id, code, name, autonomy_level, perm_erp, perm_crm, perm_email, perm_infra, agents_json, system_prompt, updated_at
     FROM department_policies
     ORDER BY code ASC`
  );
  if (!res[0]) return [];
  return res[0].values.map((row) => rowToDept(res[0].columns, row));
}

export function getDepartmentPolicy(id: string): DepartmentPolicyRecord | null {
  ensureDefaultDepartments();
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT id, code, name, autonomy_level, perm_erp, perm_crm, perm_email, perm_infra, agents_json, system_prompt, updated_at
     FROM department_policies WHERE id = '${id.replace(/'/g, "''")}'`
  );
  if (!res[0]?.values[0]) return null;
  return rowToDept(res[0].columns, res[0].values[0]);
}

export function updateDepartmentPolicy(
  id: string,
  patch: Partial<{
    autonomy_level: AutonomyLevel;
    perm_erp: string;
    perm_crm: string;
    perm_email: string;
    perm_infra: string;
    system_prompt: string;
  }>,
  actor = 'admin'
): DepartmentPolicyRecord | null {
  const existing = getDepartmentPolicy(id);
  if (!existing) return null;

  const validAutonomy: AutonomyLevel[] = ['autonomo', 'supervisado', 'restringido'];
  const nextAutonomy = validAutonomy.includes(patch.autonomy_level as AutonomyLevel)
    ? (patch.autonomy_level as AutonomyLevel)
    : existing.autonomy_level;
  const now = new Date().toISOString();

  const rawDb = getDb();
  rawDb.run(
    `UPDATE department_policies
     SET autonomy_level = ?, perm_erp = ?, perm_crm = ?, perm_email = ?, perm_infra = ?, system_prompt = ?, updated_at = ?
     WHERE id = ?`,
    [
      nextAutonomy,
      patch.perm_erp !== undefined ? String(patch.perm_erp) : existing.perm_erp,
      patch.perm_crm !== undefined ? String(patch.perm_crm) : existing.perm_crm,
      patch.perm_email !== undefined ? String(patch.perm_email) : existing.perm_email,
      patch.perm_infra !== undefined ? String(patch.perm_infra) : existing.perm_infra,
      patch.system_prompt !== undefined ? String(patch.system_prompt) : existing.system_prompt,
      now,
      id,
    ]
  );
  db.persist();
  db.logAudit('DEPARTMENT_POLICY_UPDATED', `Depto ${existing.name} (${nextAutonomy}) actualizado por ${actor}`);
  return getDepartmentPolicy(id);
}

function rowToWorkflow(columns: string[], row: any[]): InterDeptWorkflowRecord {
  const obj: Record<string, any> = {};
  columns.forEach((col, i) => {
    obj[col] = row[i];
  });
  let steps: WorkflowStepRecord[] = [];
  try {
    steps = JSON.parse(String(obj.steps_json || '[]'));
  } catch {
    steps = [];
  }
  return {
    id: String(obj.id),
    title: String(obj.title),
    request_text: String(obj.request_text),
    status: (obj.status as InterDeptWorkflowRecord['status']) || 'running',
    current_step_idx: Number(obj.current_step_idx || 0),
    steps,
    final_proposal: String(obj.final_proposal || ''),
    approved_by: String(obj.approved_by || ''),
    created_at: String(obj.created_at || ''),
    updated_at: String(obj.updated_at || ''),
  };
}

export function listInterDeptWorkflows(limit = 25): InterDeptWorkflowRecord[] {
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT id, title, request_text, status, current_step_idx, steps_json, final_proposal, approved_by, created_at, updated_at
     FROM inter_dept_workflows
     ORDER BY created_at DESC
     LIMIT ${Math.max(1, Math.min(100, Number(limit)))}`
  );
  if (!res[0]) return [];
  return res[0].values.map((row) => rowToWorkflow(res[0].columns, row));
}

export function getInterDeptWorkflow(id: string): InterDeptWorkflowRecord | null {
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT id, title, request_text, status, current_step_idx, steps_json, final_proposal, approved_by, created_at, updated_at
     FROM inter_dept_workflows WHERE id = '${id.replace(/'/g, "''")}'`
  );
  if (!res[0]?.values[0]) return null;
  return rowToWorkflow(res[0].columns, res[0].values[0]);
}

function rowToMessage(columns: string[], row: any[]): InterDeptMessageRecord {
  const obj: Record<string, any> = {};
  columns.forEach((col, i) => {
    obj[col] = row[i];
  });
  return {
    id: String(obj.id),
    workflow_id: String(obj.workflow_id || ''),
    from_dept: String(obj.from_dept),
    from_agent: String(obj.from_agent),
    to_dept: String(obj.to_dept),
    to_agent: String(obj.to_agent),
    message: String(obj.message),
    response: String(obj.response || ''),
    status: (obj.status as InterDeptMessageRecord['status']) || 'working',
    created_at: String(obj.created_at || ''),
  };
}

export function listInterDeptMessages(limit = 40): InterDeptMessageRecord[] {
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT id, workflow_id, from_dept, from_agent, to_dept, to_agent, message, response, status, created_at
     FROM inter_dept_messages
     ORDER BY created_at DESC
     LIMIT ${Math.max(1, Math.min(100, Number(limit)))}`
  );
  if (!res[0]) return [];
  return res[0].values.map((row) => rowToMessage(res[0].columns, row));
}

export async function getEnterpriseAgentStatuses(): Promise<AgentStatusEntry[]> {
  ensureDefaultDepartments();
  const policies = listDepartmentPolicies();
  const policyByDept = new Map(policies.map((p) => [p.id, p]));
  const rawDb = getDb();

  // Check active rows from agent_tasks, procurement_requests, inter_dept_workflows, inter_dept_messages
  const activeAgentMap = new Map<string, { status: AgentLiveStatus; task: string }>();

  const setIfHigherPriority = (profile: string, status: AgentLiveStatus, task: string) => {
    const priority: Record<AgentLiveStatus, number> = {
      error: 6,
      working: 5,
      requires_auth: 4,
      waiting_reply: 3,
      available: 2,
      offline: 1,
    };
    const curr = activeAgentMap.get(profile);
    if (!curr || priority[status] > priority[curr.status]) {
      activeAgentMap.set(profile, { status, task });
    }
  };

  // 1. agent_tasks
  try {
    const res = rawDb.exec(
      `SELECT agent_profile, title, status FROM agent_tasks WHERE status IN ('running', 'awaiting_approval', 'error') ORDER BY created_at DESC LIMIT 30`
    );
    for (const row of res[0]?.values || []) {
      const profile = String(row[0] || '');
      const title = String(row[1] || '');
      const st = String(row[2] || '');
      if (st === 'running') setIfHigherPriority(profile, 'working', `Tarea: ${title}`);
      else if (st === 'awaiting_approval') setIfHigherPriority(profile, 'requires_auth', `Esperando aprobación: ${title}`);
      else if (st === 'error') setIfHigherPriority(profile, 'error', `Error en: ${title}`);
    }
  } catch { /* ignore */ }

  // 2. procurement_requests
  try {
    const res = rawDb.exec(
      `SELECT agent_profile, product_query, status FROM procurement_requests WHERE status IN ('searching', 'analyzing', 'awaiting_approval', 'error') ORDER BY created_at DESC LIMIT 20`
    );
    for (const row of res[0]?.values || []) {
      const profile = String(row[0] || 'marcos');
      const query = String(row[1] || '');
      const st = String(row[2] || '');
      if (st === 'searching' || st === 'analyzing') setIfHigherPriority(profile, 'working', `Cotizando compra: ${query}`);
      else if (st === 'awaiting_approval') setIfHigherPriority(profile, 'requires_auth', `Aprobar compra: ${query}`);
      else if (st === 'error') setIfHigherPriority(profile, 'error', `Error compra: ${query}`);
    }
  } catch { /* ignore */ }

  // 3. inter_dept_workflows
  const workflows = listInterDeptWorkflows(15);
  for (const wf of workflows) {
    if (wf.status === 'running') {
      const currStep = wf.steps[wf.current_step_idx];
      if (currStep) {
        setIfHigherPriority(currStep.agent_profile, 'working', `Flujo A2A: ${wf.title}`);
      }
      // Next step waiting reply
      const nextStep = wf.steps[wf.current_step_idx + 1];
      if (nextStep) {
        setIfHigherPriority(nextStep.agent_profile, 'waiting_reply', `En espera tras ${currStep?.dept_name || 'oficina'}: ${wf.title}`);
      }
    } else if (wf.status === 'awaiting_approval') {
      const lastStep = wf.steps[wf.steps.length - 1];
      if (lastStep) {
        setIfHigherPriority(lastStep.agent_profile, 'requires_auth', `Autorización humana requerida: ${wf.title}`);
      }
    }
  }

  // 4. inter_dept_messages
  const msgs = listInterDeptMessages(20);
  for (const m of msgs) {
    if (m.status === 'working') {
      setIfHigherPriority(m.to_agent, 'working', `Atendiendo mensaje de ${m.from_dept}`);
      setIfHigherPriority(m.from_agent, 'waiting_reply', `Esperando respuesta de ${m.to_dept}`);
    } else if (m.status === 'waiting_reply') {
      setIfHigherPriority(m.from_agent, 'waiting_reply', `Esperando respuesta de ${m.to_dept}`);
    }
  }

  // 5. Check live Hermes + Vault AI availability
  let liveHermes: Awaited<ReturnType<typeof getLiveHermesAndDeskRpgStatus>> | null = null;
  try {
    liveHermes = await getLiveHermesAndDeskRpgStatus();
  } catch {
    liveHermes = null;
  }

  const aiConnsRes = rawDb.exec(
    `SELECT COUNT(*) FROM connections_vault WHERE enabled = 1 AND type IN ('hermes', 'ollama', 'gemini', 'openrouter')`
  );
  const hasAnyAi = Number(aiConnsRes[0]?.values[0]?.[0] || 0) > 0;

  return AGENT_DIRECTORY.map((agent) => {
    const policy = policyByDept.get(agent.dept_id);
    const active = activeAgentMap.get(agent.profile);

    let status: AgentLiveStatus = active?.status || 'available';
    let currentTask = active?.task || 'En oficina · Listo para recibir tareas';

    if (!active && !hasAnyAi && (!liveHermes || !liveHermes.hermes.gatewayRunning)) {
      status = 'offline';
      currentTask = 'Sin conexión IA activa en Bóveda';
    }

    return {
      ...agent,
      status,
      status_label: STATUS_LABELS[status],
      current_task: currentTask,
      autonomy_level: policy?.autonomy_level || 'supervisado',
      permissions: {
        erp: policy?.perm_erp || 'No',
        crm: policy?.perm_crm || 'No',
        email: policy?.perm_email || 'Sí',
        infra: policy?.perm_infra || 'No',
      },
    };
  });
}

function buildStepsFromPreset(preset: string, customSteps?: Array<{ dept_id: string; agent_profile?: string; instruction: string }>): WorkflowStepRecord[] {
  const mkStep = (idx: number, dept_id: string, preferredProfile: string, instruction: string): WorkflowStepRecord => {
    const agent = AGENT_DIRECTORY.find((a) => a.profile === preferredProfile) || AGENT_DIRECTORY.find((a) => a.dept_id === dept_id) || AGENT_DIRECTORY[0];
    const policy = getDepartmentPolicy(dept_id);
    return {
      step_idx: idx,
      dept_id,
      dept_name: policy ? `${policy.code}. ${policy.name}` : agent.dept_name,
      agent_profile: agent.profile,
      agent_name: agent.name,
      role: agent.role,
      instruction,
      status: 'pending',
      output: '',
    };
  };

  if (Array.isArray(customSteps) && customSteps.length > 0) {
    return customSteps.map((s, idx) => mkStep(idx, s.dept_id, s.agent_profile || '', s.instruction));
  }

  switch (preset) {
    case 'purchase_to_erp':
      return [
        mkStep(0, 'dept_procurement', 'marcos', 'Investiga proveedores, compara precios unitarios, disponibilidad y tiempo de entrega para la compra solicitada.'),
        mkStep(1, 'dept_admin', 'victor', 'Verifica presupuesto disponible, costos con envío e impacto financiero/margen de reposición.'),
        mkStep(2, 'dept_legal', 'legal', 'Revisa garantías, términos de devolución o condiciones contractuales clave y emite recomendaciones (Modo Restringido).'),
      ];
    case 'incident_response':
      return [
        mkStep(0, 'dept_systems', 'gabriel', 'Diagnostica infraestructura Coolify/Proxmox y resume posible causa raíz técnica del incidente.'),
        mkStep(1, 'dept_systems', 'mateo', 'Define plan de corrección en código/despliegue y validación QA sin riesgo para producción.'),
        mkStep(2, 'dept_commercial', 'camila', 'Prepara un comunicado claro para clientes/usuarios si existiera afectación externa.'),
      ];
    case 'contract_client_review':
      return [
        mkStep(0, 'dept_sales', 'valeria', 'Resume alcance comercial, entregables y acuerdo inicial con el cliente.'),
        mkStep(1, 'dept_legal', 'legal', 'Audita riesgos legales, SLA, confidencialidad y fechas de vencimiento recomendando ajustes.'),
        mkStep(2, 'dept_admin', 'victor', 'Valida condiciones de pago, facturación y viabilidad fiscal del contrato.'),
      ];
    case 'sales_quote_50':
    default:
      return [
        mkStep(0, 'dept_sales', 'valeria', 'Identifica al cliente, interpreta la solicitud recibida, estructura la oportunidad CRM y solicita apoyo a Compras.'),
        mkStep(1, 'dept_procurement', 'marcos', 'Busca proveedores, compara precios, disponibilidad, condiciones y tiempos de entrega estimados.'),
        mkStep(2, 'dept_admin', 'victor', 'Verifica costos totales, calcula márgenes comerciales, flujo de caja y condiciones financieras.'),
        mkStep(3, 'dept_sales', 'valeria', 'Genera la propuesta y presupuesto comercial final usando los datos verificados para autorización humana.'),
      ];
  }
}

export function createInterDeptWorkflow(input: {
  title: string;
  request_text: string;
  preset?: string;
  custom_steps?: Array<{ dept_id: string; agent_profile?: string; instruction: string }>;
}): InterDeptWorkflowRecord {
  ensureDefaultDepartments();
  const id = `wf_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const steps = buildStepsFromPreset(input.preset || 'sales_quote_50', input.custom_steps);

  const rawDb = getDb();
  rawDb.run(
    `INSERT INTO inter_dept_workflows
     (id, title, request_text, status, current_step_idx, steps_json, final_proposal, approved_by, created_at, updated_at)
     VALUES (?, ?, ?, 'running', 0, ?, '', '', ?, ?)`,
    [id, input.title.trim(), input.request_text.trim(), JSON.stringify(steps), now, now]
  );
  db.persist();
  db.logAudit('INTER_DEPT_WORKFLOW_STARTED', `Flujo "${input.title}" iniciado (${steps.length} oficinas)`);

  setImmediate(() => {
    runWorkflowPipeline(id).catch((err) => {
      console.error('[Enterprise Workflow Error]', err?.message || err);
    });
  });

  return getInterDeptWorkflow(id)!;
}

async function runWorkflowPipeline(id: string): Promise<void> {
  const wf = getInterDeptWorkflow(id);
  if (!wf) return;

  const rawDb = getDb();
  const steps = [...wf.steps];
  let accumulatedContext = `SOLICITUD ORIGINAL:\n${wf.request_text}\n`;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const policy = getDepartmentPolicy(step.dept_id);
    const prevStep = i > 0 ? steps[i - 1] : null;
    const msgId = `msg_${crypto.randomUUID().slice(0, 8)}`;
    const stepStartedAt = new Date().toISOString();

    step.status = 'working';
    step.started_at = stepStartedAt;
    rawDb.run(
      `UPDATE inter_dept_workflows SET current_step_idx = ?, steps_json = ?, updated_at = ? WHERE id = ?`,
      [i, JSON.stringify(steps), stepStartedAt, id]
    );

    rawDb.run(
      `INSERT INTO inter_dept_messages (id, workflow_id, from_dept, from_agent, to_dept, to_agent, message, response, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', 'working', ?)`,
      [
        msgId,
        id,
        prevStep ? prevStep.dept_name : 'Dirección / Cliente',
        prevStep ? prevStep.agent_profile : 'cliente',
        step.dept_name,
        step.agent_profile,
        step.instruction,
        stepStartedAt,
      ]
    );
    db.persist();

    const agentDir = AGENT_DIRECTORY.find((a) => a.profile === step.agent_profile);
    const hermesProfile = agentDir?.hermes_profile || 'default';
    const systemPrompt = policy
      ? `${policy.system_prompt}\n\nPermisos activos -> ERP: ${policy.perm_erp} | CRM: ${policy.perm_crm} | Correo: ${policy.perm_email} | Infra: ${policy.perm_infra}. Autonomía: ${policy.autonomy_level.toUpperCase()}.`
      : '';

    const prompt = [
      `Flujo Inter-Departamental: "${wf.title}"`,
      `Paso ${i + 1} de ${steps.length} asignado a tu oficina (${step.dept_name} — ${step.agent_name}).`,
      `Instrucción específica: ${step.instruction}`,
      '',
      'Contexto acumulado de la solicitud y oficinas anteriores:',
      accumulatedContext,
      '',
      'Genera tu entregable para que la siguiente oficina o Dirección Humana pueda continuar/autorizar.',
    ].join('\n');

    try {
      const res = await generateHermesReply([], prompt, hermesProfile, systemPrompt);
      const finishedAt = new Date().toISOString();
      step.status = 'done';
      step.output = res.reply;
      step.provider = res.provider;
      step.finished_at = finishedAt;

      accumulatedContext += `\n--- ENTREGA DE ${step.dept_name} (@${step.agent_profile}) ---\n${res.reply}\n`;

      rawDb.run(
        `UPDATE inter_dept_messages SET response = ?, status = 'done' WHERE id = ?`,
        [res.reply.slice(0, 2000), msgId]
      );
      rawDb.run(
        `UPDATE inter_dept_workflows SET steps_json = ?, updated_at = ? WHERE id = ?`,
        [JSON.stringify(steps), finishedAt, id]
      );
      db.persist();
    } catch (err: any) {
      const errMsg = err?.message || 'Error ejecutando oficina';
      step.status = 'error';
      step.output = errMsg;
      step.finished_at = new Date().toISOString();
      rawDb.run(`UPDATE inter_dept_messages SET response = ?, status = 'error' WHERE id = ?`, [errMsg, msgId]);
      rawDb.run(
        `UPDATE inter_dept_workflows SET status = 'error', steps_json = ?, updated_at = ? WHERE id = ?`,
        [JSON.stringify(steps), step.finished_at, id]
      );
      db.persist();
      return;
    }
  }

  const finalProposal = steps[steps.length - 1]?.output || '';
  const doneAt = new Date().toISOString();
  rawDb.run(
    `UPDATE inter_dept_workflows SET status = 'awaiting_approval', final_proposal = ?, updated_at = ? WHERE id = ?`,
    [finalProposal, doneAt, id]
  );
  db.persist();
}

export function decideInterDeptWorkflow(
  id: string,
  decision: 'approved' | 'rejected',
  username: string
): InterDeptWorkflowRecord | null {
  const existing = getInterDeptWorkflow(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const rawDb = getDb();
  rawDb.run(
    `UPDATE inter_dept_workflows SET status = ?, approved_by = ?, updated_at = ? WHERE id = ?`,
    [decision, username, now, id]
  );
  db.persist();
  db.logAudit(
    decision === 'approved' ? 'INTER_DEPT_WORKFLOW_APPROVED' : 'INTER_DEPT_WORKFLOW_REJECTED',
    `Flujo "${existing.title}" ${decision === 'approved' ? 'autorizado' : 'rechazado'} por ${username}`
  );
  return getInterDeptWorkflow(id);
}

export function deleteInterDeptWorkflow(id: string): void {
  const rawDb = getDb();
  rawDb.run(`DELETE FROM inter_dept_messages WHERE workflow_id = ?`, [id]);
  rawDb.run(`DELETE FROM inter_dept_workflows WHERE id = ?`, [id]);
  db.persist();
}

export function createInterDeptDirectMessage(input: {
  from_dept: string;
  from_agent: string;
  to_dept: string;
  to_agent: string;
  message: string;
}): InterDeptMessageRecord {
  ensureDefaultDepartments();
  const id = `msg_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  const rawDb = getDb();
  rawDb.run(
    `INSERT INTO inter_dept_messages (id, workflow_id, from_dept, from_agent, to_dept, to_agent, message, response, status, created_at)
     VALUES (?, '', ?, ?, ?, ?, ?, '', 'working', ?)`,
    [id, input.from_dept, input.from_agent, input.to_dept, input.to_agent, input.message, now]
  );
  db.persist();
  db.logAudit('INTER_DEPT_MESSAGE', `${input.from_dept} (@${input.from_agent}) -> ${input.to_dept} (@${input.to_agent})`);

  setImmediate(async () => {
    try {
      const targetPolicy = getDepartmentPolicy(input.to_dept);
      const targetAgent = AGENT_DIRECTORY.find((a) => a.profile === input.to_agent);
      const systemPrompt = targetPolicy
        ? `${targetPolicy.system_prompt}\nPermisos: ERP ${targetPolicy.perm_erp}, CRM ${targetPolicy.perm_crm}, Correo ${targetPolicy.perm_email}, Infra ${targetPolicy.perm_infra}. Autonomía: ${targetPolicy.autonomy_level.toUpperCase()}.`
        : '';
      const prompt = `Mensaje interno recibido desde ${input.from_dept} (@${input.from_agent}) dirigido a tu oficina (${targetPolicy?.name || input.to_dept}, @${input.to_agent}):\n\n"${input.message}"\n\nResponde de forma clara, accionable y dentro de tus permisos.`;
      const reply = await generateHermesReply([], prompt, targetAgent?.hermes_profile || 'default', systemPrompt);
      rawDb.run(`UPDATE inter_dept_messages SET response = ?, status = 'done' WHERE id = ?`, [reply.reply, id]);
      db.persist();
    } catch (err: any) {
      rawDb.run(`UPDATE inter_dept_messages SET response = ?, status = 'error' WHERE id = ?`, [err?.message || 'Error', id]);
      db.persist();
    }
  });

  return {
    id,
    workflow_id: '',
    from_dept: input.from_dept,
    from_agent: input.from_agent,
    to_dept: input.to_dept,
    to_agent: input.to_agent,
    message: input.message,
    response: '',
    status: 'working',
    created_at: now,
  };
}
