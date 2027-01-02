import React, { useEffect, useState } from 'react';
import {
  Bot,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Send,
  Save,
  Lock,
  Unlock,
  AlertTriangle,
  MessageSquareShare,
  RefreshCw,
  CalendarClock,
  FileSearch,
  Trash2,
} from 'lucide-react';
import { ServiceItem, SidebarTab } from '../../types';
import { apiFetch } from '../../utils/api';
import { DepartmentOpsPanel } from './DepartmentOpsPanel';

type DeptTabKey =
  | 'dept_sales'
  | 'dept_admin'
  | 'dept_commercial'
  | 'dept_marketing'
  | 'dept_systems'
  | 'dept_legal';

interface DepartmentViewProps {
  department: DeptTabKey;
  services: ServiceItem[];
  onNavigateTab: (tab: SidebarTab) => void;
}

interface DepartmentPolicy {
  id: string;
  code: string;
  name: string;
  autonomy_level: 'autonomo' | 'supervisado' | 'restringido';
  perm_erp: string;
  perm_crm: string;
  perm_email: string;
  perm_infra: string;
  agents: string[];
  system_prompt: string;
  updated_at: string;
}

interface AgentLiveInfo {
  profile: string;
  name: string;
  dept_id: string;
  dept_name: string;
  role: string;
  model_hint: string;
  status: 'available' | 'working' | 'waiting_reply' | 'requires_auth' | 'error' | 'offline';
  status_label: string;
  current_task: string;
}

interface InterDeptMessage {
  id: string;
  from_dept: string;
  from_agent: string;
  to_dept: string;
  to_agent: string;
  message: string;
  response: string;
  status: string;
  created_at: string;
}

const DEPT_CONFIG: Record<
  DeptTabKey,
  {
    policyId: string;
    title: string;
    subtitle: string;
    responsibilities: string[];
    gradient: string;
    agents: Array<{ id: string; role: string }>;
    quickPrompts: string[];
    keywords: string[];
    linkedTabs: Array<{ label: string; tab: SidebarTab }>;
  }
> = {
  dept_sales: {
    policyId: 'dept_sales',
    title: '02. Ventas',
    subtitle: 'Atención a clientes, presupuestos, seguimiento CRM, pedidos y consultas al ERP.',
    responsibilities: [
      'Atender clientes y crear oportunidades en CRM',
      'Preparar presupuestos y propuestas comerciales',
      'Dar seguimiento comercial y gestionar pedidos',
      'Consultar disponibilidad y precios en el ERP',
    ],
    gradient: 'from-rose-500 to-pink-600',
    agents: [
      { id: 'valeria', role: 'Ejecutiva de Ventas & Presupuestos' },
      { id: 'jorge', role: 'Atención al Cliente (Print OS)' },
      { id: 'lucas', role: 'Seguimiento Comercial (Salvathore)' },
    ],
    quickPrompts: [
      'Un cliente pide 50 computadoras: interpreta el requerimiento, estructura la oportunidad CRM y solicita cotización a Compras.',
      'Prepara una propuesta comercial ejecutiva con 3 niveles de paquete para imprimir gran formato.',
      'Resume el estado de los leads en Chatwoot y sugiere seguimiento comercial para hoy.',
    ],
    keywords: ['crm', 'chatwoot', 'print', 'facturacion', 'erp'],
    linkedTabs: [
      { label: 'Abrir CRM Chatwoot', tab: 'crm' },
      { label: 'Solicitar a Compras', tab: 'procurement' },
      { label: 'Flujos A2A', tab: 'agents' },
    ],
  },
  dept_commercial: {
    policyId: 'dept_commercial',
    title: '03. Comercial y Marketing',
    subtitle: 'Investigación de clientes y mercados, campañas, contenido, Ghost blog y redes sociales.',
    responsibilities: [
      'Investigar nuevos clientes y oportunidades de mercado',
      'Preparar campañas y estrategias comerciales',
      'Crear contenido, hooks y artículos SEO en Ghost',
      'Gestionar calendario y presencia en redes sociales',
    ],
    gradient: 'from-fuchsia-500 to-purple-600',
    agents: [
      { id: 'camila', role: 'Estrategia Marketing & Social Media' },
      { id: 'elena', role: 'Creadora de Contenido & Hooks' },
      { id: 'steven', role: 'Redacción SEO & Ghost Blog' },
      { id: 'diana', role: 'Investigadora de Mercado & Leads' },
    ],
    quickPrompts: [
      'Investiga 5 nichos B2B rentables en Panamá para servicios de impresión y tecnología y diseña campaña.',
      'Escribe 3 hooks virales y calendario semanal para redes sociales sobre automatización empresarial con IA.',
      'Redacta un artículo SEO para Ghost explicando cómo optimizamos pedidos y presupuestos.',
    ],
    keywords: ['ghost', 'marketing', 'blog', 'n8n', 'social'],
    linkedTabs: [
      { label: 'Automatizaciones n8n', tab: 'n8n' },
      { label: 'Centro de Agentes', tab: 'agents' },
    ],
  },
  dept_marketing: {
    policyId: 'dept_commercial',
    title: '03. Comercial y Marketing',
    subtitle: 'Investigación de clientes y mercados, campañas, contenido, Ghost blog y redes sociales.',
    responsibilities: [
      'Investigar nuevos clientes y oportunidades de mercado',
      'Preparar campañas y estrategias comerciales',
      'Crear contenido, hooks y artículos SEO en Ghost',
      'Gestionar calendario y presencia en redes sociales',
    ],
    gradient: 'from-fuchsia-500 to-purple-600',
    agents: [
      { id: 'camila', role: 'Estrategia Marketing & Social Media' },
      { id: 'elena', role: 'Creadora de Contenido & Hooks' },
      { id: 'steven', role: 'Redacción SEO & Ghost Blog' },
      { id: 'diana', role: 'Investigadora de Mercado & Leads' },
    ],
    quickPrompts: [
      'Escribe 3 hooks para Instagram/TikTok presentando nuestros servicios.',
      'Redacta un artículo para Ghost sobre productividad empresarial con IA local.',
      'Propón campaña de lanzamiento para nuevos clientes corporativos.',
    ],
    keywords: ['ghost', 'blog', 'n8n', 'social'],
    linkedTabs: [
      { label: 'Automatizaciones n8n', tab: 'n8n' },
      { label: 'Centro de Agentes', tab: 'agents' },
    ],
  },
  dept_systems: {
    policyId: 'dept_systems',
    title: '04. Sistemas',
    subtitle: 'Servidores Proxmox y Coolify, disponibilidad de apps, errores, seguridad y copias de seguridad.',
    responsibilities: [
      'Supervisar servidores Proxmox y clústeres Coolify',
      'Revisar disponibilidad HTTP, SSL y latencia',
      'Investigar errores en código GitHub y contenedores',
      'Supervisar seguridad QA y copias de seguridad',
    ],
    gradient: 'from-cyan-500 to-blue-700',
    agents: [
      { id: 'gabriel', role: 'DevOps & Coolify/Proxmox' },
      { id: 'mateo', role: 'Full-Stack GitHub & Parches' },
      { id: 'alex', role: 'Arquitectura de Sistemas' },
      { id: 'nicolas', role: 'Auditor QA & Seguridad' },
    ],
    quickPrompts: [
      'Audita el estado general de mis servicios Coolify/Proxmox y señala riesgos de RAM o latencia.',
      'Propón una política de backups 3-2-1 para SQLite, Ghost y Chatwoot sin afectar producción.',
      'Revisa posibles vulnerabilidades de seguridad y checklist QA antes de desplegar un cambio crítico.',
    ],
    keywords: ['coolify', 'proxmox', 'hermes', 'ollama', 'deskrpg'],
    linkedTabs: [
      { label: 'Capacidad Coolify', tab: 'coolify' },
      { label: 'Registro de Caídas', tab: 'incidents' },
      { label: 'Mis Programas', tab: 'home' },
    ],
  },
  dept_admin: {
    policyId: 'dept_admin',
    title: '05. Administración',
    subtitle: 'Finanzas, reportes de gestión, supervisión de facturas, gastos, suscripciones y auditoría.',
    responsibilities: [
      'Consultar información financiera del ERP',
      'Supervisar facturas, suscripciones y control de gastos',
      'Validar márgenes de ganancia y flujo de caja',
      'Preparar informes ejecutivos de gestión y auditoría',
    ],
    gradient: 'from-teal-500 to-emerald-700',
    agents: [
      { id: 'victor', role: 'CFO, Finanzas, Márgenes & Facturas' },
      { id: 'sofia', role: 'Coordinación, Clasificación & Gastos' },
    ],
    quickPrompts: [
      'Prepara un informe ejecutivo financiero evaluando márgenes mínimos recomendados para hardware y servicios.',
      'Auditoría de suscripciones recurrentes (Apify, Gemini, OpenRouter, VPS) y propuesta de ahorro mensual.',
      'Genera matriz de verificación antes de autorizar una compra superior a $1,000.',
    ],
    keywords: ['erp', 'factur', 'insforge', 'db', 'banco'],
    linkedTabs: [
      { label: 'Compras & ERP', tab: 'procurement' },
      { label: 'Bóveda & Conexiones', tab: 'connections' },
    ],
  },
  dept_legal: {
    policyId: 'dept_legal',
    title: '06. Legal (República Dominicana)',
    subtitle: 'Contratos comerciales, cumplimiento DGII/Ley 479-08, Ley 172-13, Ley 126-02, Pro Consumidor y control de vencimientos en RD.',
    responsibilities: [
      'Revisar contratos comerciales bajo Código Civil/Comercio RD y Ley 479-08',
      'Verificar requisitos fiscales DGII (RNC, NCF/e-CF Ley 32-23, ITBIS y retenciones ISR)',
      'Preparar NDAs y acuerdos de servicio con Ley 172-13 (Datos) y Ley 126-02 (Firma Digital)',
      'Auditar contratos de iguala/servicios para prevenir contingencias laborales (Ley 16-92 / TSS)',
    ],
    gradient: 'from-amber-600 to-orange-700',
    agents: [{ id: 'legal', role: 'Analista Legal Corporativo (Leyes República Dominicana)' }],
    quickPrompts: [
      'Revisa los puntos críticos bajo leyes de República Dominicana para un contrato de suministro de 50 computadoras (NCF/e-CF DGII, garantía Ley 358-05, mora y jurisdicción Santo Domingo).',
      'Redacta un borrador de Acuerdo de Confidencialidad (NDA) bilateral adaptado a la Ley 172-13 y Tribunales de República Dominicana.',
      '¿Qué cláusulas debo exigir en un contrato de iguala o servicios freelance en RD para evitar que se reclasifique como relación laboral bajo la Ley 16-92 y TSS?',
    ],
    keywords: ['doc', 'legal', 'erp'],
    linkedTabs: [
      { label: 'Centro de Agentes A2A', tab: 'agents' },
      { label: 'Compras & ERP', tab: 'procurement' },
    ],
  },
};

const ALL_DEPARTMENTS_OPTIONS = [
  { id: 'dept_procurement', name: '01. Compras', defaultAgent: 'marcos' },
  { id: 'dept_sales', name: '02. Ventas', defaultAgent: 'valeria' },
  { id: 'dept_commercial', name: '03. Comercial y Marketing', defaultAgent: 'camila' },
  { id: 'dept_systems', name: '04. Sistemas', defaultAgent: 'gabriel' },
  { id: 'dept_admin', name: '05. Administración', defaultAgent: 'victor' },
  { id: 'dept_legal', name: '06. Legal', defaultAgent: 'legal' },
];

function getStatusBadgeStyle(status: AgentLiveInfo['status']) {
  switch (status) {
    case 'working':
      return { dot: 'bg-sky-500 animate-ping', solidDot: 'bg-sky-500', pill: 'bg-sky-50 text-sky-700 border-sky-200' };
    case 'waiting_reply':
      return { dot: 'bg-amber-500', solidDot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'requires_auth':
      return { dot: 'bg-orange-500 animate-pulse', solidDot: 'bg-orange-500', pill: 'bg-orange-50 text-orange-700 border-orange-300' };
    case 'error':
      return { dot: 'bg-rose-500', solidDot: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'offline':
      return { dot: 'bg-slate-400', solidDot: 'bg-slate-400', pill: 'bg-slate-100 text-slate-600 border-slate-200' };
    case 'available':
    default:
      return { dot: 'bg-emerald-500', solidDot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
}

export const DepartmentView: React.FC<DepartmentViewProps> = ({ department, services, onNavigateTab }) => {
  const cfg = DEPT_CONFIG[department] || DEPT_CONFIG.dept_sales;
  const [selectedAgent, setSelectedAgent] = useState(cfg.agents[0]?.id || 'valeria');
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [providerUsed, setProviderUsed] = useState<string | null>(null);

  const [policy, setPolicy] = useState<DepartmentPolicy | null>(null);
  const [agentStatuses, setAgentStatuses] = useState<AgentLiveInfo[]>([]);
  const [agentSkills, setAgentSkills] = useState<Array<{ profile: string; skills_tags: string[]; source_repos: string[] }>>([]);
  const [a2aMessages, setA2aMessages] = useState<InterDeptMessage[]>([]);

  // Policy edit state
  const [editingPolicy, setEditingPolicy] = useState(false);
  const [draftAutonomy, setDraftAutonomy] = useState<'autonomo' | 'supervisado' | 'restringido'>('supervisado');
  const [draftErp, setDraftErp] = useState('Sí');
  const [draftCrm, setDraftCrm] = useState('No');
  const [draftEmail, setDraftEmail] = useState('Sí');
  const [draftInfra, setDraftInfra] = useState('No');
  const [draftPrompt, setDraftPrompt] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policySavedNotice, setPolicySavedNotice] = useState(false);

  // Inter-department request
  const [targetDept, setTargetDept] = useState(
    cfg.policyId === 'dept_procurement' ? 'dept_admin' : 'dept_procurement'
  );
  const [a2aText, setA2aText] = useState('');
  const [sendingA2a, setSendingA2a] = useState(false);

  // Legal RD: Radar Vencimientos & Pre-Review Checklist (0 Tokens)
  const [legalDeadlines, setLegalDeadlines] = useState<any[]>([]);
  const [dlTitle, setDlTitle] = useState('');
  const [dlCounterparty, setDlCounterparty] = useState('');
  const [dlRnc, setDlRnc] = useState('');
  const [dlType, setDlType] = useState('Contrato');
  const [dlExpires, setDlExpires] = useState('');
  const [precheckText, setPrecheckText] = useState('');
  const [precheckRes, setPrecheckRes] = useState<any>(null);

  const loadEnterpriseContext = async () => {
    try {
      const [statusRes, msgRes, skillsRes] = await Promise.all([
        apiFetch('/api/enterprise/agents-status'),
        apiFetch('/api/enterprise/messages'),
        apiFetch('/api/enterprise/skills'),
      ]);
      const statusData = await statusRes.json();
      const msgData = await msgRes.json();
      const skillsData = await skillsRes.json();

      if (statusRes.ok) {
        const policies: DepartmentPolicy[] = statusData.departments || [];
        const mine = policies.find((p) => p.id === cfg.policyId) || null;
        setPolicy(mine);
        if (mine && !editingPolicy) {
          setDraftAutonomy(mine.autonomy_level);
          setDraftErp(mine.perm_erp);
          setDraftCrm(mine.perm_crm);
          setDraftEmail(mine.perm_email);
          setDraftInfra(mine.perm_infra);
          setDraftPrompt(mine.system_prompt);
        }
        setAgentStatuses(
          (statusData.agents || []).filter((a: AgentLiveInfo) => a.dept_id === cfg.policyId)
        );
      }
      if (skillsRes.ok) {
        setAgentSkills(skillsData.skills || []);
      }
      if (msgRes.ok) {
        const msgs: InterDeptMessage[] = msgData.messages || [];
        setA2aMessages(
          msgs.filter(
            (m) =>
              m.from_dept.includes(cfg.title) ||
              m.to_dept.includes(cfg.title) ||
              m.from_dept === cfg.policyId ||
              m.to_dept === cfg.policyId
          )
        );
      }
      if (cfg.policyId === 'dept_legal') {
        const dlRes = await apiFetch('/api/enterprise/legal/deadlines');
        if (dlRes.ok) {
          const dlData = await dlRes.json();
          setLegalDeadlines(dlData.deadlines || []);
        }
      }
    } catch {
      /* ignore polling error */
    }
  };

  useEffect(() => {
    setSelectedAgent(cfg.agents[0]?.id || 'valeria');
    setReply(null);
    setEditingPolicy(false);
    loadEnterpriseContext();
    const timer = setInterval(loadEnterpriseContext, 7000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [department]);

  const relatedApps = services.filter((s) =>
    cfg.keywords.some(
      (kw) => s.name.toLowerCase().includes(kw) || s.category.toLowerCase().includes(kw) || s.url.toLowerCase().includes(kw)
    )
  );

  const handleRunAgent = async (textOverride?: string) => {
    const query = (textOverride ?? prompt).trim();
    if (!query) return;
    setRunning(true);
    setReply(null);
    try {
      const govPrefix = policy
        ? `[OFICINA: ${policy.code}. ${policy.name} | AUTONOMÍA: ${policy.autonomy_level.toUpperCase()} | PERMISOS: ERP=${policy.perm_erp}, CRM=${policy.perm_crm}, Correo=${policy.perm_email}, Infra=${policy.perm_infra}]\n`
        : '';
      const res = await apiFetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `${govPrefix}[Agente: @${selectedAgent}] ${query}`,
          agentProfile: selectedAgent === 'legal' ? 'alex' : selectedAgent,
          provider: 'hermes',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error ejecutando agente');
      setReply(data.reply || data.message || JSON.stringify(data));
      setProviderUsed(data.provider || 'Hermes');
      if (!textOverride) setPrompt('');
    } catch (err: any) {
      setReply(`⚠️ Error: ${err?.message || 'No se pudo consultar al agente'}`);
    } finally {
      setRunning(false);
    }
  };

  const handleSavePolicy = async () => {
    if (!policy) return;
    setSavingPolicy(true);
    try {
      const res = await apiFetch(`/api/enterprise/departments/${policy.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autonomy_level: draftAutonomy,
          perm_erp: draftErp,
          perm_crm: draftCrm,
          perm_email: draftEmail,
          perm_infra: draftInfra,
          system_prompt: draftPrompt,
        }),
      });
      const data = await res.json();
      if (res.ok && data.department) {
        setPolicy(data.department);
        setEditingPolicy(false);
        setPolicySavedNotice(true);
        setTimeout(() => setPolicySavedNotice(false), 3000);
      }
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSendA2A = async () => {
    if (!a2aText.trim()) return;
    setSendingA2a(true);
    try {
      const targetOpt = ALL_DEPARTMENTS_OPTIONS.find((d) => d.id === targetDept);
      await apiFetch('/api/enterprise/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_dept: cfg.title,
          from_agent: selectedAgent,
          to_dept: targetDept,
          to_agent: targetOpt?.defaultAgent || 'default',
          message: a2aText.trim(),
        }),
      });
      setA2aText('');
      await loadEnterpriseContext();
    } finally {
      setSendingA2a(false);
    }
  };

  const autonomyMeta = {
    autonomo: {
      label: '1. Autónomo',
      desc: 'Puede investigar, consultar, organizar y preparar información libremente.',
      badge: 'bg-emerald-500/20 text-white border-emerald-200/40',
    },
    supervisado: {
      label: '2. Supervisado',
      desc: 'Prepara operaciones, pero necesita aprobación humana para ejecutarlas.',
      badge: 'bg-amber-400/25 text-white border-amber-200/40',
    },
    restringido: {
      label: '3. Restringido',
      desc: 'Solamente consulta información y genera recomendaciones sin ejecutar cambios.',
      badge: 'bg-rose-500/25 text-white border-rose-200/40',
    },
  }[policy?.autonomy_level || 'supervisado'];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className={`rounded-2xl bg-gradient-to-r ${cfg.gradient} p-6 text-white shadow-lg`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider font-bold mb-1">
              <span className="bg-white/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Oficina Empresarial
              </span>
              <span className={`px-2.5 py-0.5 rounded-full border ${autonomyMeta.badge}`}>
                {autonomyMeta.label}
              </span>
            </div>
            <h2 className="text-2xl font-extrabold">{cfg.title}</h2>
            <p className="text-white/90 text-sm mt-1 max-w-2xl">{cfg.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {cfg.linkedTabs.map((t) => (
              <button
                key={t.tab + t.label}
                onClick={() => onNavigateTab(t.tab)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-xs font-bold border border-white/20 transition-all"
              >
                {t.label}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>

        {/* Permissions & Responsibilities strip */}
        {policy && (
          <div className="mt-4 pt-4 border-t border-white/20 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-white/80 mr-1">Permisos de Oficina:</span>
            <span className="px-2.5 py-1 rounded-lg bg-black/20 font-semibold">ERP: {policy.perm_erp}</span>
            <span className="px-2.5 py-1 rounded-lg bg-black/20 font-semibold">CRM: {policy.perm_crm}</span>
            <span className="px-2.5 py-1 rounded-lg bg-black/20 font-semibold">Correo: {policy.perm_email}</span>
            <span className="px-2.5 py-1 rounded-lg bg-black/20 font-semibold">Infra: {policy.perm_infra}</span>
            <span className="ml-auto text-white/85 hidden sm:inline">{autonomyMeta.desc}</span>
          </div>
        )}
      </div>

      {/* Live Office Agents + Functions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Agentes de {cfg.title} (Estado en Vivo)</h3>
            <button
              onClick={loadEnterpriseContext}
              className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Actualizar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cfg.agents.map((ag) => {
              const live = agentStatuses.find((s) => s.profile === ag.id);
              const badgeStyle = getStatusBadgeStyle(live?.status || 'available');
              const isSelected = selectedAgent === ag.id;
              return (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => setSelectedAgent(ag.id)}
                  className={`text-left p-3.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bot className="w-4 h-4 text-emerald-600" />
                      <span className="font-bold text-sm text-slate-900">@{ag.id}</span>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold border ${badgeStyle.pill}`}>
                      <span className="relative flex h-2 w-2">
                        <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${badgeStyle.dot}`} />
                        <span className={`relative inline-flex rounded-full h-2 w-2 ${badgeStyle.solidDot}`} />
                      </span>
                      {live?.status_label || 'Disponible'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1 font-medium">{ag.role}</div>
                  {(() => {
                    const sk = agentSkills.find((s) => s.profile === ag.id);
                    if (!sk?.skills_tags?.length) return null;
                    return (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {sk.skills_tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-mono font-semibold">
                            {tag}
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                  {live?.current_task && (
                    <div className="text-[11px] text-slate-400 mt-1 truncate">{live.current_task}</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Funciones del Departamento</h3>
          <ul className="space-y-2">
            {cfg.responsibilities.map((r) => (
              <li key={r} className="flex items-start gap-2 text-xs text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Interactive Agent Console */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Bot className="w-4 h-4 text-emerald-600" />
            Consola de @{selectedAgent} · Con Contexto Awesome Prompts
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            Autonomía aplicada: {autonomyMeta.label}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {cfg.quickPrompts.map((qp) => (
            <button
              key={qp}
              onClick={() => handleRunAgent(qp)}
              disabled={running}
              className="text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 font-medium border border-slate-200 transition-colors text-left"
            >
              {qp}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRunAgent()}
            placeholder={`Pídele una tarea a @${selectedAgent} (${cfg.title})...`}
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
          <button
            onClick={() => handleRunAgent()}
            disabled={running || !prompt.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50"
          >
            {running ? 'Procesando...' : 'Ejecutar'}
          </button>
        </div>

        {reply && (
          <div className="rounded-xl bg-slate-950 text-slate-100 p-4 text-sm whitespace-pre-wrap leading-relaxed border border-slate-800">
            <div className="flex items-center justify-between text-xs text-emerald-400 font-bold mb-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Respuesta de @{selectedAgent}
              </span>
              {providerUsed && <span className="text-slate-400 font-mono">{providerUsed}</span>}
            </div>
            {reply}
          </div>
        )}
      </div>

      {/* Inter-Department Request (A2A) + Governance Policy Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* A2A Handoff Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageSquareShare className="w-4 h-4 text-indigo-600" />
              Enviar Solicitud a Otra Oficina (A2A)
            </h3>
            <button
              onClick={() => onNavigateTab('agents')}
              className="text-xs font-bold text-indigo-600 hover:underline"
            >
              Ver flujos completos →
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Ejemplo: {cfg.title} solicita cotización, validación financiera o revisión contractual a otro departamento.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={targetDept}
              onChange={(e) => setTargetDept(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
            >
              {ALL_DEPARTMENTS_OPTIONS.filter((d) => d.id !== cfg.policyId).map((d) => (
                <option key={d.id} value={d.id}>
                  Para: {d.name} (@{d.defaultAgent})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={a2aText}
              onChange={(e) => setA2aText(e.target.value)}
              placeholder="Ej: Validar margen y disponibilidad para 50 laptops..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <button
              onClick={handleSendA2A}
              disabled={sendingA2a || !a2aText.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingA2a ? 'Enviando...' : 'Enviar'}
            </button>
          </div>

          {a2aMessages.length > 0 && (
            <div className="space-y-2 max-h-60 overflow-y-auto pt-2">
              {a2aMessages.slice(0, 5).map((m) => (
                <div key={m.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span>
                      {m.from_dept} (@{m.from_agent}) → {m.to_dept} (@{m.to_agent})
                    </span>
                    <span className={m.status === 'done' ? 'text-emerald-600' : 'text-sky-600'}>
                      {m.status === 'done' ? 'Respondido' : 'Trabajando...'}
                    </span>
                  </div>
                  <p className="text-slate-600">{m.message}</p>
                  {m.response && (
                    <div className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 whitespace-pre-wrap">
                      {m.response}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Governance & Awesome Prompts Context Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Reglas de Acceso, Autonomía & Prompt Context
            </h3>
            <div className="flex items-center gap-2">
              {policySavedNotice && (
                <span className="text-xs font-bold text-emerald-600">¡Guardado!</span>
              )}
              <button
                onClick={() => setEditingPolicy(!editingPolicy)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
              >
                {editingPolicy ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                {editingPolicy ? 'Cancelar' : 'Configurar'}
              </button>
            </div>
          </div>

          {!editingPolicy && policy && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-400 font-semibold">ERP</div>
                  <div className="font-bold text-slate-800">{policy.perm_erp}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-400 font-semibold">CRM</div>
                  <div className="font-bold text-slate-800">{policy.perm_crm}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-400 font-semibold">Correo</div>
                  <div className="font-bold text-slate-800">{policy.perm_email}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-400 font-semibold">Infraestructura</div>
                  <div className="font-bold text-slate-800">{policy.perm_infra}</div>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 text-slate-200 font-mono text-[11px] max-h-44 overflow-y-auto whitespace-pre-wrap">
                {policy.system_prompt}
              </div>
            </div>
          )}

          {editingPolicy && policy && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Autonomía</label>
                  <select
                    value={draftAutonomy}
                    onChange={(e) => setDraftAutonomy(e.target.value as any)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    <option value="autonomo">1. Autónomo</option>
                    <option value="supervisado">2. Supervisado</option>
                    <option value="restringido">3. Restringido</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">ERP</label>
                  <select value={draftErp} onChange={(e) => setDraftErp(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white">
                    <option value="Sí">Sí</option>
                    <option value="Limitado">Limitado</option>
                    <option value="Documentos">Documentos</option>
                    <option value="No">No</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">CRM</label>
                  <select value={draftCrm} onChange={(e) => setDraftCrm(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white">
                    <option value="Sí">Sí</option>
                    <option value="Limitado">Limitado</option>
                    <option value="No">No</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Correo</label>
                  <select value={draftEmail} onChange={(e) => setDraftEmail(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white">
                    <option value="Sí">Sí</option>
                    <option value="Limitado">Limitado</option>
                    <option value="No">No</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Infra</label>
                  <select value={draftInfra} onChange={(e) => setDraftInfra(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white">
                    <option value="Sí">Sí</option>
                    <option value="Limitado">Limitado</option>
                    <option value="No">No</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">
                  Prompt de Contexto (Awesome Prompts Architecture)
                </label>
                <textarea
                  rows={5}
                  value={draftPrompt}
                  onChange={(e) => setDraftPrompt(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 font-mono text-[11px]"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-amber-600 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Solo administradores pueden modificar políticas.
                </span>
                <button
                  onClick={handleSavePolicy}
                  disabled={savingPolicy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingPolicy ? 'Guardando...' : 'Guardar Política'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Operational Tools per Department */}
      <DepartmentOpsPanel
        policyId={cfg.policyId}
        onSendToAgentChat={(prompt) => handleRunAgent(prompt)}
        onNavigateTab={onNavigateTab}
      />

      {/* Legal RD Specific Tools: 0-Token Pre-Review + Radar Vencimientos */}
      {cfg.policyId === 'dept_legal' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Pre-Review 0-Tokens */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-amber-600" />
              Pre-Filtro Contratos RD (0 Tokens antes de @legal)
            </h3>
            <p className="text-xs text-slate-500">
              Detecta campos TBD, RNC/Cédula faltantes, jurisdicción extranjera, NCF/e-CF y riesgos Ley 16-92 sin gastar tokens de IA.
            </p>
            <textarea
              rows={4}
              value={precheckText}
              onChange={(e) => setPrecheckText(e.target.value)}
              placeholder="Pega aquí el texto o borrador del contrato / NDA..."
              className="w-full p-3 rounded-xl border border-slate-200 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!precheckText.trim()}
                onClick={async () => {
                  const res = await apiFetch('/api/enterprise/legal/precheck', {
                    method: 'POST',
                    body: JSON.stringify({ text: precheckText }),
                  });
                  if (res.ok) setPrecheckRes(await res.json());
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
              >
                Ejecutar Pre-Check (0 Tokens)
              </button>
              {precheckRes && (
                <button
                  type="button"
                  onClick={() =>
                    handleRunAgent(
                      `Analiza este contrato bajo leyes de República Dominicana (Semáforo previo: ${precheckRes.riskLevel}). Hallazgos 0-tokens: ${precheckRes.findings
                        .map((f: any) => `[${f.severity}] ${f.item}`)
                        .join('; ')}.\n\nTexto resumido:\n${precheckRes.compactText}`
                    )
                  }
                  disabled={running}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                >
                  Enviar Resumen a @legal ({precheckRes.charReductionPct}% comprimido)
                </button>
              )}
            </div>
            {precheckRes && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="font-bold">
                  Semáforo Previo:{' '}
                  <span
                    className={
                      precheckRes.riskLevel === 'ROJO'
                        ? 'text-rose-600'
                        : precheckRes.riskLevel === 'AMARILLO'
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                    }
                  >
                    {precheckRes.riskLevel}
                  </span>
                </div>
                {precheckRes.findings.map((f: any, idx: number) => (
                  <div key={idx} className="text-[11px] text-slate-700">
                    <strong>[{f.severity}]</strong> {f.item}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Radar de Vencimientos RD */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-rose-600" />
              Radar de Vencimientos RD (Contratos, Igualas, ONAPI, Registro Mercantil)
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!dlTitle.trim() || !dlExpires) return;
                const res = await apiFetch('/api/enterprise/legal/deadlines', {
                  method: 'POST',
                  body: JSON.stringify({
                    title: dlTitle.trim(),
                    counterparty: dlCounterparty.trim(),
                    rnc: dlRnc.trim(),
                    doc_type: dlType,
                    expires_at: dlExpires,
                  }),
                });
                if (res.ok) {
                  setDlTitle('');
                  setDlCounterparty('');
                  setDlRnc('');
                  await loadEnterpriseContext();
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs"
            >
              <input
                type="text"
                required
                value={dlTitle}
                onChange={(e) => setDlTitle(e.target.value)}
                placeholder="Título (ej. Alquiler Local / Registro Mercantil)"
                className="px-3 py-2 rounded-xl border border-slate-200"
              />
              <select
                value={dlType}
                onChange={(e) => setDlType(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="Contrato">Contrato Comercial</option>
                <option value="Iguala">Iguala / Servicios</option>
                <option value="Alquiler">Alquiler Inmueble</option>
                <option value="Registro Mercantil">Registro Mercantil (Cámara)</option>
                <option value="ONAPI / Marca">ONAPI / Marca / ONDA</option>
                <option value="DGII / Fiscal">DGII / Certificación</option>
              </select>
              <input
                type="text"
                value={dlCounterparty}
                onChange={(e) => setDlCounterparty(e.target.value)}
                placeholder="Contraparte / Institución"
                className="px-3 py-2 rounded-xl border border-slate-200"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={dlRnc}
                  onChange={(e) => setDlRnc(e.target.value)}
                  placeholder="RNC"
                  className="w-28 px-2.5 py-2 rounded-xl border border-slate-200"
                />
                <input
                  type="date"
                  required
                  value={dlExpires}
                  onChange={(e) => setDlExpires(e.target.value)}
                  className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <button
                type="submit"
                className="sm:col-span-2 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
              >
                Registrar Vencimiento (Monitoreo Semanal n8n)
              </button>
            </form>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {legalDeadlines.length === 0 ? (
                <p className="text-xs text-slate-400">Sin vencimientos registrados todavía.</p>
              ) : (
                legalDeadlines.map((d) => (
                  <div key={d.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {d.title} <span className="text-[10px] font-mono text-slate-500">({d.doc_type})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Vence: {d.expires_at} ·{' '}
                        <strong className={d.days_remaining <= 30 ? 'text-rose-600' : 'text-emerald-700'}>
                          {d.days_remaining < 0 ? `Vencido hace ${Math.abs(d.days_remaining)}d` : `Faltan ${d.days_remaining}d`}
                        </strong>
                        {d.counterparty ? ` · ${d.counterparty}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/enterprise/legal/deadlines/${d.id}`, { method: 'DELETE' });
                        await loadEnterpriseContext();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Related Services */}
      {relatedApps.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-slate-700 mb-3">Sistemas vinculados en tu red</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {relatedApps.map((app) => (
              <a
                key={app.id}
                href={app.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-4 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 transition-all group"
              >
                <div>
                  <div className="font-bold text-slate-900 text-sm group-hover:text-emerald-700">{app.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{app.category}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-emerald-600" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
