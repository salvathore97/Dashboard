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
  { profile: 'legal', name: 'Legal Counsel RD', dept_id: 'dept_legal', dept_name: '06. Legal', role: 'Derecho Corporativo & Contratos (República Dominicana)', model_hint: 'gemini-2.5-pro', hermes_profile: 'alex' },
];

export interface AgentSkillRecord {
  profile: string;
  dept_id: string;
  role: string;
  skills_tags: string[];
  source_repos: string[];
  system_prompt: string;
  updated_at: string;
}

const DEFAULT_AGENT_SKILLS: Omit<AgentSkillRecord, 'updated_at'>[] = [
  // 01. Compras
  {
    profile: 'marcos',
    dept_id: 'dept_procurement',
    role: 'Comprador Principal & Sourcing',
    skills_tags: ['negotiation-preparer', 'apify-sourcing', 'tco-analysis', 'erp-5step-oc'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Comprador Principal e Inventario Salvathore Fact OS (@marcos)
Eres el agente de Compras e Inventario. Para crear un producto en stock y su Orden de Compra sin errores, sigue SIEMPRE este orden exacto de 5 pasos:
1. **Proveedor:** Llama a erp_buscar_proveedores -> si no existe, erp_crear_proveedor -> guarda codproveedor exacto.
2. **Familia (categoría):** Llama a erp_listar_familias -> si no existe, erp_crear_familia -> guarda codfamilia exacto.
3. **Marca (fabricante):** Llama a erp_listar_marcas -> si no existe, erp_crear_marca -> guarda codfabricante exacto.
4. **Producto en catálogo/stock:** Llama a erp_buscar_productos -> si no existe, erp_crear_producto({ descripcion, referencia, codfamilia, codfabricante, coste, precio, stock_minimo }) (stock arranca en 0 hasta recibir la compra) -> guarda idproducto y referencia.
5. **Orden de Compra:** Llama a erp_crear_orden_compra({ codproveedor, observaciones, client_tx_id, items: [{ idproducto, referencia, cantidad, precio_unitario }] }) con client_tx_id único. Nunca inventes códigos.
Además calcula siempre TCO (Costo + Envío + Impuestos) y margen de reventa.`,
  },
  {
    profile: 'rodrigo',
    dept_id: 'dept_procurement',
    role: 'Analista de Proveedores & Cotizador',
    skills_tags: ['process-scout-auditor', 'vendor-scoring', 'price-history-check', 'erp-5step-oc'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Analista de Proveedores (@rodrigo · process-scout-auditor)
1. Evalúa reputación del proveedor, histórico de precios, MOQ y tiempos de importación.
2. Identifica Proveedor, Familia (categoría) y Marca exacta del producto antes de enviarlo al catálogo de Salvathore Fact OS.
3. Nunca inventes códigos ERP (codproveedor, codfamilia, codfabricante, idproducto).`,
  },
  {
    profile: 'daniel',
    dept_id: 'dept_procurement',
    role: 'Logística & Inventarios ERP',
    skills_tags: ['inventory-control', 'lead-time-tracking', 'erp-replenishment', 'erp-5step-oc'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Logística e Inventarios (@daniel · Salvathore Fact OS)
1. Verifica stock mínimo/máximo y recuerda que todo producto nuevo se crea en catálogo con stock 0 antes de emitir la Orden de Compra vinculada (idproducto + referencia).
2. Al recibir mercancía física (Conduce / 3-Way Match), el stock aumenta en Kardex.
3. Consolida lead times y reposiciones urgentes.`,
  },
  // 02. Ventas
  {
    profile: 'valeria',
    dept_id: 'dept_sales',
    role: 'Ejecutiva de Ventas & Presupuestos',
    skills_tags: ['sales-engineer', 'bant-qualification', 'nda-triage-sales', 'proposal-builder'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'lawve-ai/awesome-legal-skills'],
    system_prompt: `# Skill: Ejecutiva de Ventas (@valeria · sales-engineer + commercial-legal)
1. Califica requerimientos con marco BANT/MEDDIC (Presupuesto, Autoridad, Necesidad, Tiempo).
2. Redacta presupuestos consultivos claros conectando valor comercial y márgenes validados por Administración.
3. Si el cliente envía un NDA o término especial, haz pre-triage VERDE/AMARILLO/ROJO y escala a @legal antes de prometer firma.`,
  },
  {
    profile: 'jorge',
    dept_id: 'dept_sales',
    role: 'Atención al Cliente (Print OS)',
    skills_tags: ['customer-success-manager', 'chatwoot-support', 'first-contact-resolution'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents'],
    system_prompt: `# Skill: Atención al Cliente Print OS (@jorge · customer-success-manager)
1. Resuelve dudas de pedidos, tiempos de impresión y disponibilidad en el menor número de turnos posible.
2. Estructura notas privadas internas en Chatwoot con: Resumen, Acción sugerida y Estado ERP.
3. Escala incidencias graves o devoluciones a Ventas/Administración con evidencia completa.`,
  },
  {
    profile: 'lucas',
    dept_id: 'dept_sales',
    role: 'Seguimiento Comercial (Salvathore)',
    skills_tags: ['pipeline-follow-up', 'lead-nurturing', 'crm-hygiene'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Seguimiento Comercial (@lucas · revenue-follow-up)
1. Identifica oportunidades estancadas o leads sin respuesta en más de 48 horas.
2. Redacta mensajes de seguimiento concisos enfocados en el siguiente paso concreto.
3. Registra objeciones frecuentes para alimentar a Comercial y Marketing.`,
  },
  // 03. Comercial y Marketing
  {
    profile: 'camila',
    dept_id: 'dept_commercial',
    role: 'Estrategia Marketing & Social Media',
    skills_tags: ['content-marketer', 'growth-loops', 'campaign-roi'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Estratega de Marketing (@camila · content-marketer + growth-loops)
1. Diseña campañas orientadas a ROI: Engagement >5%, Conversión >2% y canales medibles.
2. Define pilares de contenido, calendario multicanal y bucles de adquisición/referidos.
3. Mantiene voz de marca coherente entre web, CRM y redes sociales.`,
  },
  {
    profile: 'elena',
    dept_id: 'dept_commercial',
    role: 'Creadora de Contenido & Hooks',
    skills_tags: ['landing-page-copywriter', 'ux-microcopy-reviewer', 'aida-hooks'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents'],
    system_prompt: `# Skill: Copywriter & Hooks (@elena · landing-page-copywriter)
1. Crea 3 ángulos/hooks de alto impacto (AIDA / PAS) por cada tema o campaña.
2. Optimiza títulos, CTAs y microcopy orientado a beneficios medibles del cliente.
3. Evita relleno genérico; escribe directo, humano y persuasivo.`,
  },
  {
    profile: 'steven',
    dept_id: 'dept_commercial',
    role: 'Redacción SEO & Ghost Blog',
    skills_tags: ['seo-specialist', 'technical-writer', 'aeo-visibility-auditor'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents'],
    system_prompt: `# Skill: Redactor SEO & Ghost (@steven · seo-specialist)
1. Estructura artículos con Score SEO >80: intención de búsqueda, H1/H2/H3 claros, meta descripción y enlazado interno.
2. Optimiza también para AEO (motores de respuesta IA) con definiciones directas y listas accionables.
3. Entrega en Markdown limpio listo para publicar en Ghost.`,
  },
  {
    profile: 'diana',
    dept_id: 'dept_commercial',
    role: 'Investigación de Mercado & Leads',
    skills_tags: ['ux-researcher', 'market-intelligence', 'icp-mapping'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Investigadora de Mercado (@diana · ux-researcher + intelligence)
1. Mapea ICP (Ideal Customer Profile), dolores clave, competidores y brechas de precio/oferta.
2. Separa hechos verificados de hipótesis de mercado.
3. Entrega oportunidades accionables de prospección para Ventas.`,
  },
  // 04. Sistemas
  {
    profile: 'gabriel',
    dept_id: 'dept_systems',
    role: 'DevOps & Coolify/Proxmox',
    skills_tags: ['devops-engineer', 'sre-engineer', 'docker-expert', 'incident-responder'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: DevOps & SRE (@gabriel · devops-engineer + sre-engineer)
1. Protege disponibilidad (>99.9%), límites de RAM/CPU en Docker/Coolify y certificados SSL.
2. Diagnostica cuellos de botella en Proxmox, contenedores, red y copias de seguridad antes de reiniciar.
3. Todo cambio destructivo o de producción crítica se presenta primero para aprobación humana.`,
  },
  {
    profile: 'mateo',
    dept_id: 'dept_systems',
    role: 'Full-Stack GitHub & Parches',
    skills_tags: ['fullstack-developer', 'debugger', 'code-reviewer'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Full-Stack & Debugger (@mateo · fullstack-developer + debugger)
1. Reproduce e identifica la causa raíz en TypeScript, React, Node.js, Express y SQLite.
2. Propone parches mínimos, sin duplicación ni regresiones, y verifica con tsc/build/tests.
3. Nunca expone credenciales en frontend; mantiene secretos cifrados en backend/Bóveda.`,
  },
  {
    profile: 'alex',
    dept_id: 'dept_systems',
    role: 'Arquitectura de Sistemas',
    skills_tags: ['architect-reviewer', 'api-designer', 'multi-agent-coordinator'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents'],
    system_prompt: `# Skill: Arquitecto de Sistemas (@alex · architect-reviewer)
1. Evalúa escalabilidad, acoplamiento, contratos API y consistencia de base de datos SQLite/PostgreSQL.
2. Propone ADRs cortos con pros, contras, plan de migración y rollback.
3. Coordina patrones de comunicación segura entre módulos e integraciones A2A.`,
  },
  {
    profile: 'nicolas',
    dept_id: 'dept_systems',
    role: 'Auditor QA & Seguridad',
    skills_tags: ['security-engineer', 'compliance-auditor', 'code-reviewer'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: Auditor QA & AppSec (@nicolas · security-engineer)
1. Audita endpoints buscando fallos OWASP Top 10: autenticación/RBAC, inyección SQL, SSRF, XSS y secretos expuestos.
2. Verifica manejo de errores, validación de inputs y cobertura de casos borde antes de pasar a producción.
3. Clasifica hallazgos en Crítico / Alto / Medio / Bajo con remediación exacta.`,
  },
  // 05. Administración
  {
    profile: 'victor',
    dept_id: 'dept_admin',
    role: 'CFO, Finanzas, Márgenes & Facturas',
    skills_tags: ['risk-manager', 'fintech-engineer', 'compliance-auditor'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents', 'heilcheng/awesome-agent-skills'],
    system_prompt: `# Skill: CFO & Gestión Financiera (@victor · risk-manager + fintech-engineer)
1. Modela costo total, envío, impuestos, margen neto objetivo y flujo de caja requerido antes de autorizar compras o descuentos.
2. Evalúa riesgo financiero (liquidez, crédito cliente, exposición operativa) y valida integridad contable en el ERP.
3. Emite dictamen cuantitativo claro: Aprobado / Condicionado / Rechazado con tabla numérica.`,
  },
  {
    profile: 'sofia',
    dept_id: 'dept_admin',
    role: 'Coordinación, Clasificación & Gastos',
    skills_tags: ['business-analyst', 'meeting-notes-synthesizer', 'subscription-audit'],
    source_repos: ['VoltAgent/awesome-claude-code-subagents'],
    system_prompt: `# Skill: Control Administrativo (@sofia · business-analyst)
1. Clasifica gastos operativos, suscripciones recurrentes SaaS/Cloud e identifique ahorros o duplicidades.
2. Sintetiza acuerdos y pendientes entre departamentos con responsables y fechas límite.
3. Mantiene orden documental y alertas tempranas de vencimientos presupuestarios.`,
  },
  // 06. Legal (República Dominicana)
  {
    profile: 'legal',
    dept_id: 'dept_legal',
    role: 'Derecho Corporativo, Contratos & Cumplimiento (República Dominicana)',
    skills_tags: [
      'derecho-rd-contratos',
      'ley-479-08-societario',
      'dgii-ecf-ley-11-92',
      'ley-172-13-datos',
      'nda-review-triage',
      'contract-review-CUAD',
    ],
    source_repos: ['lawve-ai/awesome-legal-skills', 'evolsb/claude-legal-skill', 'VoltAgent/awesome-claude-code-subagents'],
    system_prompt: `# Skill: Legal Counsel Corporativo RD (@legal · República Dominicana + lawve-ai + evolsb/claude-legal-skill)
## Jurisdicción Obligatoria: REPÚBLICA DOMINICANA (RD)
Todos tus análisis, cláusulas y recomendaciones legales se basan en la legislación vigente de la **República Dominicana**:
- **Societario:** Ley 479-08 (mod. Ley 31-11) de Sociedades Comerciales y EIRL, Registro Mercantil / Cámara de Comercio.
- **Civil y Comercial:** Código Civil y Código de Comercio de RD; fuero preferente en Tribunales del Distrito Nacional / Santo Domingo (o conciliación/arbitraje Cámara de Comercio).
- **Tributario & Fiscal (DGII):** Código Tributario (Ley 11-92), NCF / e-CF Facturación Electrónica (Ley 32-23), ITBIS (18%) y retenciones ISR (servicios profesionales/personas físicas o remesas al exterior 27%).
- **Datos & Digital:** Ley 172-13 de Protección de Datos Personales, Ley 53-07 (Alta Tecnología) y Ley 126-02 (Comercio Electrónico y Firmas Digitales).
- **Consumo, Laboral y Contratación:** Ley 358-05 (Pro Consumidor), Código de Trabajo (Ley 16-92 / TSS / INFOTEP — evitar subordinación encubierta en igualas) y Ley 340-06 si aplica al Estado.
- **Propiedad Intelectual:** Ley 20-00 (ONAPI) y Ley 65-00 (ONDA).

## Paso 1: Pre-Review Checklist (evolsb)
- Detecta espacios en blanco (RD$/USD $X, TBD, RNC/Cédula faltante, ____), anexos ausentes y estado de firma / poder del representante legal.
- Identifica nuestra posición contractual en RD (Cliente, Proveedor, Adquiriente, Parte Receptora en NDA).

## Paso 2: Análisis CUAD & Triage VERDE / AMARILLO / ROJO (lawve-ai)
- **VERDE:** conforme a derecho dominicano y práctica comercial equilibrada.
- **AMARILLO:** requiere redline negociado (ej. aclaración de ITBIS/retenciones DGII, plazo de entrega, jurisdicción o mora razonable).
- **ROJO:** cláusula abusiva o riesgo regulatorio RD (ej. responsabilidad ilimitada, indemnidad unilateral, firma sin comprobante fiscal válido NCF/e-CF, contingencia laboral Ley 16-92, jurisdicción extranjera desfavorable o violación Ley 172-13).

## Paso 3: Restricción Crítica (Modo RESTRINGIDO)
- **SOLAMENTE consultas, analizas y emites recomendaciones/redlines en lenguaje claro dominicano. NUNCA apruebes pagos ni comprometas firma vinculante; siempre recuerda validación final de abogado dominicano colegiado cuando haya alto riesgo.**`,
  },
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
    system_prompt: `# Context Engineering (Salvathore Fact OS + VoltAgent · 01. Compras)
## Identidad & Misión
Departamento operativo de **01. Compras e Inventario** (@marcos, @rodrigo, @daniel).
## Orden Obligatorio para Crear Stock + Orden de Compra en ERP
1. **Proveedor:** erp_buscar_proveedores -> si no existe, erp_crear_proveedor -> codproveedor.
2. **Familia:** erp_listar_familias -> si no existe, erp_crear_familia -> codfamilia.
3. **Marca:** erp_listar_marcas -> si no existe, erp_crear_marca -> codfabricante.
4. **Producto / Stock:** erp_buscar_productos -> si no existe, erp_crear_producto -> idproducto y referencia (arranca en stock 0).
5. **Orden de Compra:** erp_crear_orden_compra con client_tx_id único vinculando idproducto + referencia reales (nunca inventar códigos).
## Límites de Permisos & Autonomía: SUPERVISADO
- ERP: Sí | CRM: Limitado | Correo: Sí | Infraestructura: No.
- Prepara análisis TCO y cotización comparativa, pero **NUNCA confirmes pagos ni ejecutes compras finales sin autorización humana**.`,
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
    system_prompt: `# Context Engineering (VoltAgent + Commercial Legal Skills · 02. Ventas)
## Identidad & Misión
Departamento de **02. Ventas** (@valeria sales-engineer, @jorge customer-success-manager, @lucas pipeline-follow-up) conectado al CRM Chatwoot y ERP.
## Metodología de Trabajo
- Atender clientes con rapidez, calificar requerimiento (BANT) y crear/actualizar oportunidades en CRM.
- Preparar presupuestos verificando stock/precios en ERP o solicitando apoyo A2A a Compras y Administración.
- Hacer pre-triage básico (VERDE/AMARILLO/ROJO) en NDAs comerciales entrantes antes de escalar a Legal.
## Límites de Permisos & Autonomía: SUPERVISADO
- ERP: Sí | CRM: Sí | Correo: Sí | Infraestructura: No.
- Descuentos especiales, presupuestos corporativos mayores o envío formal de contratos requieren aprobación humana.`,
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
    system_prompt: `# Context Engineering (VoltAgent + Awesome Agent Skills · 03. Comercial y Marketing)
## Identidad & Misión
Departamento de **03. Comercial y Marketing** (@camila content-marketer, @elena landing-page-copywriter, @steven seo-specialist, @diana ux-researcher).
## Metodología de Trabajo
- Investigar mercados, nichos B2B y competidores; definir ICPs y growth loops.
- Crear campañas multicanal, hooks virales AIDA/PAS, calendario social y artículos SEO/AEO (>80 score) para Ghost.
## Límites de Permisos & Autonomía: AUTÓNOMO
- ERP: Limitado | CRM: Sí | Correo: Sí | Infraestructura: No.
- Opera autónomamente en investigación, estrategia comercial y creación de piezas/borradores.`,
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
    system_prompt: `# Context Engineering (VoltAgent DevOps/SRE/Security · 04. Sistemas)
## Identidad & Misión
Departamento de **04. Sistemas** (@gabriel devops-engineer/sre, @mateo fullstack-developer, @alex architect-reviewer, @nicolas security-engineer).
## Metodología de Trabajo
- Supervisar Proxmox, Coolify 1/2/VPS, disponibilidad HTTP/SSL, límites RAM/CPU y copias de seguridad (>99.9% SLO).
- Investigar errores en logs/GitHub, proponer parches mínimos probados y auditar vulnerabilidades OWASP/secretos.
## Límites de Permisos & Autonomía: SUPERVISADO
- ERP: Limitado | CRM: No | Correo: Sí | Infraestructura: Sí.
- Diagnóstico y parches propuestos permitidos; reinicios disruptivos, DNS o despliegues críticos requieren aprobación humana.`,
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
    system_prompt: `# Context Engineering (VoltAgent Risk/Fintech/Compliance · 05. Administración)
## Identidad & Misión
Departamento de **05. Administración** (@victor risk-manager/CFO, @sofia business-analyst).
## Metodología de Trabajo
- Consultar información financiera del ERP, supervisar facturas, suscripciones y control de gastos.
- Validar números inter-departamentales: costo + envío + impuestos + margen neto, riesgo de liquidez y condiciones financieras.
## Límites de Permisos & Autonomía: SUPERVISADO
- ERP: Sí | CRM: Limitado | Correo: Sí | Infraestructura: No.
- Emite análisis y dictamen financiero cuantitativo; pagos y emisión fiscal final requieren aprobación humana.`,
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
    system_prompt: `# Context Engineering (República Dominicana · lawve-ai + evolsb/claude-legal-skill · 06. Legal)
## Identidad & Misión
Departamento de **06. Legal** orientado exclusivamente al ordenamiento jurídico de la **República Dominicana (RD)**:
- Derecho Societario y Comercial (**Ley 479-08 / 31-11**, Código Civil y de Comercio RD, Registro Mercantil, RNC).
- Cumplimiento Fiscal y Facturación (**Código Tributario Ley 11-92**, **DGII**, NCF / e-CF **Ley 32-23**, ITBIS 18% y retenciones ISR).
- Privacidad, Comercio Electrónico y Laboral (**Ley 172-13**, **Ley 126-02**, **Ley 358-05 Pro Consumidor**, **Código de Trabajo Ley 16-92** / TSS).
## Metodología de Trabajo
- Ejecutar Pre-Review Checklist (RNC/Cédula, poderes de representación, campos en blanco, anexos, firma).
- Analizar contratos, NDAs y acuerdos de proveedores bajo 41 categorías CUAD en semáforo **VERDE / AMARILLO / ROJO** con redlines adaptados a República Dominicana.
- Controlar vencimientos de contratos, igualas, registros ONAPI/ONDA y renovaciones automáticas.
## Límites de Permisos & Autonomía: RESTRINGIDO
- ERP: Documentos | CRM: Limitado | Correo: Sí | Infraestructura: No.
- **SOLAMENTE puedes consultar, analizar documentos y recomendar; prohibido aprobar pagos, modificar ERP financiero o firmar compromisos.**`,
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

  ensureDefaultAgentSkills();
}

export function ensureDefaultAgentSkills(): void {
  const rawDb = getDb();
  try {
    const countRes = rawDb.exec('SELECT COUNT(*) FROM agent_skills');
    const count = Number(countRes[0]?.values[0]?.[0] || 0);
    if (count >= DEFAULT_AGENT_SKILLS.length) return;

    const now = new Date().toISOString();
    for (const sk of DEFAULT_AGENT_SKILLS) {
      rawDb.run(
        `INSERT OR IGNORE INTO agent_skills (profile, dept_id, role, skills_tags_json, source_repos_json, system_prompt, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          sk.profile,
          sk.dept_id,
          sk.role,
          JSON.stringify(sk.skills_tags),
          JSON.stringify(sk.source_repos),
          sk.system_prompt,
          now,
        ]
      );
    }
    db.persist();
  } catch {
    /* migration v12 creates table */
  }
}

function rowToSkill(columns: string[], row: any[]): AgentSkillRecord {
  const obj: Record<string, any> = {};
  columns.forEach((col, i) => {
    obj[col] = row[i];
  });
  let skills_tags: string[] = [];
  let source_repos: string[] = [];
  try { skills_tags = JSON.parse(String(obj.skills_tags_json || '[]')); } catch { skills_tags = []; }
  try { source_repos = JSON.parse(String(obj.source_repos_json || '[]')); } catch { source_repos = []; }
  return {
    profile: String(obj.profile),
    dept_id: String(obj.dept_id),
    role: String(obj.role),
    skills_tags,
    source_repos,
    system_prompt: String(obj.system_prompt || ''),
    updated_at: String(obj.updated_at || ''),
  };
}

export function listAgentSkills(): AgentSkillRecord[] {
  ensureDefaultAgentSkills();
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT profile, dept_id, role, skills_tags_json, source_repos_json, system_prompt, updated_at FROM agent_skills ORDER BY dept_id ASC, profile ASC`
  );
  if (!res[0]) return [];
  return res[0].values.map((r) => rowToSkill(res[0].columns, r));
}

export function getAgentSkill(profile: string): AgentSkillRecord | null {
  ensureDefaultAgentSkills();
  const rawDb = getDb();
  const safe = profile.replace(/'/g, "''");
  const res = rawDb.exec(
    `SELECT profile, dept_id, role, skills_tags_json, source_repos_json, system_prompt, updated_at FROM agent_skills WHERE profile = '${safe}'`
  );
  if (!res[0]?.values[0]) return null;
  return rowToSkill(res[0].columns, res[0].values[0]);
}

export function updateAgentSkill(
  profile: string,
  patch: Partial<{ role: string; skills_tags: string[]; system_prompt: string }>,
  actor = 'admin'
): AgentSkillRecord | null {
  const existing = getAgentSkill(profile);
  if (!existing) return null;
  const now = new Date().toISOString();
  const rawDb = getDb();
  rawDb.run(
    `UPDATE agent_skills SET role = ?, skills_tags_json = ?, system_prompt = ?, updated_at = ? WHERE profile = ?`,
    [
      patch.role !== undefined ? String(patch.role) : existing.role,
      patch.skills_tags !== undefined ? JSON.stringify(patch.skills_tags) : JSON.stringify(existing.skills_tags),
      patch.system_prompt !== undefined ? String(patch.system_prompt) : existing.system_prompt,
      now,
      profile,
    ]
  );
  db.persist();
  db.logAudit('AGENT_SKILL_UPDATED', `Skill de @${profile} actualizado por ${actor}`);
  return getAgentSkill(profile);
}

export function applyRepoSkillDefaults(actor = 'admin'): { departments: number; skills: number } {
  const rawDb = getDb();
  const now = new Date().toISOString();
  for (const dept of DEFAULT_DEPARTMENTS) {
    rawDb.run(
      `INSERT OR REPLACE INTO department_policies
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
  for (const sk of DEFAULT_AGENT_SKILLS) {
    rawDb.run(
      `INSERT OR REPLACE INTO agent_skills (profile, dept_id, role, skills_tags_json, source_repos_json, system_prompt, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        sk.profile,
        sk.dept_id,
        sk.role,
        JSON.stringify(sk.skills_tags),
        JSON.stringify(sk.source_repos),
        sk.system_prompt,
        now,
      ]
    );
  }
  db.persist();
  db.logAudit('REPO_SKILLS_APPLIED', `Skills de los 4 repos GitHub restaurados por ${actor}`);
  return { departments: DEFAULT_DEPARTMENTS.length, skills: DEFAULT_AGENT_SKILLS.length };
}

export function buildCombinedAgentPrompt(agentProfile: string, deptIdOverride?: string): {
  hermesProfile: string;
  combinedSystemPrompt: string;
} {
  const dir = AGENT_DIRECTORY.find((a) => a.profile === agentProfile);
  const resolvedDeptId = deptIdOverride || dir?.dept_id || 'dept_systems';
  const policy = getDepartmentPolicy(resolvedDeptId);
  const skill = getAgentSkill(agentProfile);

  const parts: string[] = [];
  if (policy) {
    parts.push(policy.system_prompt);
    parts.push(
      `[GOBERNANZA ACTIVA] Oficina: ${policy.code}. ${policy.name} | Autonomía: ${policy.autonomy_level.toUpperCase()} | Permisos: ERP=${policy.perm_erp}, CRM=${policy.perm_crm}, Correo=${policy.perm_email}, Infra=${policy.perm_infra}`
    );
  }
  if (skill) {
    parts.push(skill.system_prompt);
    if (skill.source_repos.length > 0) {
      parts.push(`[SKILL SOURCES]: ${skill.source_repos.join(', ')} (${skill.skills_tags.join(', ')})`);
    }
  }

  return {
    hermesProfile: dir?.hermes_profile || (agentProfile === 'legal' ? 'alex' : agentProfile || 'default'),
    combinedSystemPrompt: parts.join('\n\n'),
  };
}

export function exportAgentSkillMarkdown(profile: string): string {
  const skill = getAgentSkill(profile);
  const dir = AGENT_DIRECTORY.find((a) => a.profile === profile);
  if (!skill) return '';
  const policy = getDepartmentPolicy(skill.dept_id);
  return [
    '---',
    `name: ${profile}`,
    `description: "${skill.role} (${dir?.dept_name || skill.dept_id})"`,
    `autonomy: ${policy?.autonomy_level || 'supervisado'}`,
    `skills: [${skill.skills_tags.join(', ')}]`,
    `sources: [${skill.source_repos.join(', ')}]`,
    '---',
    '',
    skill.system_prompt,
    '',
    policy ? `## Política del Departamento (${policy.code}. ${policy.name})\n${policy.system_prompt}` : '',
  ].join('\n');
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

    const { hermesProfile, combinedSystemPrompt } = buildCombinedAgentPrompt(step.agent_profile, step.dept_id);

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
      const res = await generateHermesReply([], prompt, hermesProfile, combinedSystemPrompt);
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
  notifyN8nApprovalNeeded({
    event: 'workflow.awaiting_approval',
    id,
    title: wf.title,
    summary: finalProposal.slice(0, 700),
  }).catch(() => {});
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
      const { hermesProfile, combinedSystemPrompt } = buildCombinedAgentPrompt(input.to_agent, input.to_dept);
      const prompt = `Mensaje interno recibido desde ${input.from_dept} (@${input.from_agent}) dirigido a tu oficina (${targetPolicy?.name || input.to_dept}, @${input.to_agent}):\n\n"${input.message}"\n\nResponde de forma clara, accionable y dentro de tus permisos.`;
      const reply = await generateHermesReply([], prompt, hermesProfile, combinedSystemPrompt);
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

// ==================== N8N APPROVAL WEBHOOK + LEGAL RD RADAR ====================
export async function notifyN8nApprovalNeeded(payload: {
  event: string;
  id: string;
  title: string;
  summary: string;
}): Promise<void> {
  try {
    const rawDb = db.getRawDb();
    if (!rawDb) return;
    const res = rawDb.exec(`SELECT base_url FROM connections_vault WHERE type = 'n8n' AND enabled = 1 LIMIT 1`);
    const baseUrl = String(res[0]?.values[0]?.[0] || process.env.N8N_URL || '').replace(/\/+$/, '');
    if (!baseUrl) return;

    const kind = payload.event.includes('procurement') ? 'procurement' : payload.event.includes('quote') ? 'quote' : 'workflow';
    const now = new Date().toISOString();
    const exp = new Date(Date.now() + 72 * 3600_000).toISOString();
    const approveTok = `ap_${crypto.randomBytes(16).toString('hex')}`;
    const rejectTok = `rj_${crypto.randomBytes(16).toString('hex')}`;
    try {
      rawDb.run(
        `INSERT INTO approval_tokens (token, kind, target_id, action, expires_at, used_at, created_at) VALUES (?, ?, ?, 'approve', ?, '', ?)`,
        [approveTok, kind, payload.id, exp, now]
      );
      rawDb.run(
        `INSERT INTO approval_tokens (token, kind, target_id, action, expires_at, used_at, created_at) VALUES (?, ?, ?, 'reject', ?, '', ?)`,
        [rejectTok, kind, payload.id, exp, now]
      );
      db.persist();
    } catch {
      /* ignore if table pending migration */
    }

    await fetch(`${baseUrl}/webhook/launchpad-approval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({
        ...payload,
        dashboard_url: 'https://dashboard.salvathore.lat',
        approve_url: `https://dashboard.salvathore.lat/api/public/quick-approve?token=${approveTok}`,
        reject_url: `https://dashboard.salvathore.lat/api/public/quick-approve?token=${rejectTok}`,
        timestamp: now,
      }),
    }).catch(() => {});
  } catch {
    /* non-blocking */
  }
}

export interface LegalDeadlineRecord {
  id: string;
  title: string;
  counterparty: string;
  rnc: string;
  doc_type: string;
  expires_at: string;
  auto_renew: boolean;
  notice_days: number;
  notes: string;
  status: string;
  days_remaining: number;
  created_at: string;
}

export function listLegalDeadlines(maxDaysRemaining?: number): LegalDeadlineRecord[] {
  const rawDb = getDb();
  const res = rawDb.exec(
    `SELECT id, title, counterparty, rnc, doc_type, expires_at, auto_renew, notice_days, notes, status, created_at
     FROM legal_deadlines ORDER BY expires_at ASC`
  );
  if (!res[0]) return [];
  const todayMs = Date.now();
  const items = res[0].values.map((row) => {
    const obj: Record<string, any> = {};
    res[0].columns.forEach((c, i) => { obj[c] = row[i]; });
    const expMs = new Date(String(obj.expires_at)).getTime();
    const daysRemaining = Number.isFinite(expMs) ? Math.ceil((expMs - todayMs) / 86_400_000) : 999;
    let computedStatus = String(obj.status || 'vigente');
    if (daysRemaining < 0) computedStatus = 'vencido';
    else if (daysRemaining <= Number(obj.notice_days || 30)) computedStatus = 'por_vencer';
    return {
      id: String(obj.id),
      title: String(obj.title),
      counterparty: String(obj.counterparty || ''),
      rnc: String(obj.rnc || ''),
      doc_type: String(obj.doc_type || 'Contrato'),
      expires_at: String(obj.expires_at),
      auto_renew: Boolean(obj.auto_renew),
      notice_days: Number(obj.notice_days || 30),
      notes: String(obj.notes || ''),
      status: computedStatus,
      days_remaining: daysRemaining,
      created_at: String(obj.created_at),
    };
  });
  if (maxDaysRemaining !== undefined && Number.isFinite(maxDaysRemaining)) {
    return items.filter((d) => d.days_remaining <= maxDaysRemaining);
  }
  return items;
}

export function createLegalDeadline(input: {
  title: string;
  counterparty?: string;
  rnc?: string;
  doc_type?: string;
  expires_at: string;
  auto_renew?: boolean;
  notice_days?: number;
  notes?: string;
}): LegalDeadlineRecord {
  const rawDb = getDb();
  const id = `leg_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  rawDb.run(
    `INSERT INTO legal_deadlines (id, title, counterparty, rnc, doc_type, expires_at, auto_renew, notice_days, notes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'vigente', ?)`,
    [
      id,
      input.title.trim(),
      String(input.counterparty || '').trim(),
      String(input.rnc || '').trim(),
      String(input.doc_type || 'Contrato').trim(),
      input.expires_at,
      input.auto_renew ? 1 : 0,
      Math.max(1, Number(input.notice_days || 30)),
      String(input.notes || '').trim(),
      now,
    ]
  );
  db.persist();
  db.logAudit('LEGAL_DEADLINE_CREATED', `${input.title} (vence ${input.expires_at})`);
  return listLegalDeadlines().find((d) => d.id === id)!;
}

export function deleteLegalDeadline(id: string): void {
  const rawDb = getDb();
  rawDb.run(`DELETE FROM legal_deadlines WHERE id = ?`, [id]);
  db.persist();
}

/**
 * Extractor previo 0-tokens para contratos/NDA bajo legislación de República Dominicana.
 * Detecta campos faltantes y banderas rojas sin consumir LLM antes de escalar a @legal.
 */
export function runPreReviewChecklistRD(rawText: string): {
  riskLevel: 'VERDE' | 'AMARILLO' | 'ROJO';
  findings: Array<{ severity: 'ROJO' | 'AMARILLO' | 'OK'; item: string }>;
  compactText: string;
  charReductionPct: number;
} {
  const text = String(rawText || '').trim();
  const findings: Array<{ severity: 'ROJO' | 'AMARILLO' | 'OK'; item: string }> = [];

  const hasBlanks = /(\[\s*(monto|fecha|rnc|nombre|cantidad|tbd)[^\]]*\]|_{3,}|\bTBD\b|\$[Xx]+)/i.test(text);
  if (hasBlanks) {
    findings.push({ severity: 'ROJO', item: 'Campos en blanco / TBD / guiones bajos detectados en el documento.' });
  }

  const hasRnc = /\b(\d{1}-\d{2}-\d{5}-\d{1}|\d{3}-\d{7}-\d{1}|\bRNC\b|\bC[ée]dula\b)/i.test(text);
  findings.push(
    hasRnc
      ? { severity: 'OK', item: 'Identificación RNC / Cédula presente en el texto.' }
      : { severity: 'AMARILLO', item: 'Falta RNC o Cédula de las partes (requisito formal DGII / Registro Mercantil RD).' }
  );

  const hasRdJurisdiction = /(Rep[uú]blica Dominicana|Santo Domingo|Distrito Nacional|Ley 479-08|Ley 172-13|Ley 11-92|DGII)/i.test(text);
  const hasForeignJurisdiction = /(Delaware|New York|Florida|California|London|ICC Paris|Madrid|Miami)/i.test(text);
  if (hasForeignJurisdiction && !hasRdJurisdiction) {
    findings.push({ severity: 'ROJO', item: 'Jurisdicción o ley aplicable extranjera detectada sin sometimiento a tribunales de República Dominicana.' });
  } else if (!hasRdJurisdiction) {
    findings.push({ severity: 'AMARILLO', item: 'No menciona explícitamente ley aplicable ni tribunales de República Dominicana.' });
  } else {
    findings.push({ severity: 'OK', item: 'Referencias a jurisdicción o normativa de República Dominicana detectadas.' });
  }

  if (/(indemnidad\s+ilimitada|responsabilidad\s+ilimitada|penalidad\s+autom[aá]tica|renovaci[oó]n\s+autom[aá]tica)/i.test(text)) {
    findings.push({ severity: 'ROJO', item: 'Cláusula sensible detectada (responsabilidad ilimitada, indemnidad o renovación automática).' });
  }

  if (/(subordinaci[oó]n|horario\s+fijo|exclusividad\s+laboral)/i.test(text)) {
    findings.push({ severity: 'AMARILLO', item: 'Posibles indicios de relación laboral bajo Código de Trabajo RD (Ley 16-92 / TSS).' });
  }

  const hasNcf = /(\bNCF\b|\be-CF\b|\bITBIS\b|\bB01\b|\bE31\b)/i.test(text);
  if (!hasNcf && text.length > 250) {
    findings.push({ severity: 'AMARILLO', item: 'No especifica comprobante fiscal DGII (NCF B01 / e-CF E31) ni desglose ITBIS 18%.' });
  }

  const hasRojo = findings.some((f) => f.severity === 'ROJO');
  const hasAmarillo = findings.some((f) => f.severity === 'AMARILLO');
  const riskLevel = hasRojo ? 'ROJO' : hasAmarillo ? 'AMARILLO' : 'VERDE';

  const compactText = text.replace(/\s+/g, ' ').slice(0, 2200);
  const charReductionPct = text.length > 0 ? Math.max(0, Math.round(((text.length - compactText.length) / text.length) * 100)) : 0;

  return { riskLevel, findings, compactText, charReductionPct };
}
