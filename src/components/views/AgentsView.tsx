import React, { useEffect, useState } from 'react';
import {
  Bot,
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  RefreshCw,
  Trash2,
  Sparkles,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  Building2,
  Send,
  X,
  MessageSquareShare,
  ShieldCheck,
  Laptop,
  BookOpen,
  Copy,
  Save,
} from 'lucide-react';
import { ServiceItem } from '../../types';
import { apiFetch } from '../../utils/api';

interface AgentTask {
  id: string;
  title: string;
  agent_profile: string;
  target_program: string;
  prompt: string;
  status: 'running' | 'awaiting_approval' | 'approved' | 'rejected' | 'error';
  plan_output: string;
  execution_output: string;
  approved_by: string;
  created_at: string;
  updated_at: string;
}

interface LiveStatus {
  hermes: {
    configured: boolean;
    gatewayRunning: boolean;
    activeAgents: number;
    activeSessions: number;
    busy: boolean;
    profiles: string[];
    version: string | null;
    dashboardUrl: string | null;
  };
  deskrpg: {
    configured: boolean;
    url: string | null;
    name: string;
  };
}

interface AgentStatusEntry {
  profile: string;
  name: string;
  dept_id: string;
  dept_name: string;
  role: string;
  model_hint: string;
  hermes_profile: string;
  status: 'available' | 'working' | 'waiting_reply' | 'requires_auth' | 'error' | 'offline';
  status_label: string;
  current_task: string;
  autonomy_level: 'autonomo' | 'supervisado' | 'restringido';
  permissions: {
    erp: string;
    crm: string;
    email: string;
    infra: string;
  };
}

interface WorkflowStepRecord {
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
}

interface InterDeptWorkflow {
  id: string;
  title: string;
  request_text: string;
  status: 'running' | 'awaiting_approval' | 'approved' | 'rejected' | 'error';
  current_step_idx: number;
  steps: WorkflowStepRecord[];
  final_proposal: string;
  approved_by: string;
  created_at: string;
}

interface InterDeptMessage {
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
}

interface AgentSkillProfile {
  profile: string;
  dept_id: string;
  role: string;
  skills_tags: string[];
  source_repos: string[];
  system_prompt: string;
  updated_at: string;
}

const HERMES_PROFILES = [
  { id: 'mateo', label: '@mateo — Código Full-Stack GitHub' },
  { id: 'gabriel', label: '@gabriel — DevOps & Coolify' },
  { id: 'nicolas', label: '@nicolas — Auditor QA & Seguridad' },
  { id: 'jorge', label: '@jorge — Soporte CRM Print OS' },
  { id: 'lucas', label: '@lucas — Soporte CRM Salvathore' },
  { id: 'camila', label: '@camila — Marketing & Redes' },
  { id: 'elena', label: '@elena — Contenido & Hooks' },
  { id: 'steven', label: '@steven — Redacción Ghost Blog' },
  { id: 'marcos', label: '@marcos — Compras & Proveedores' },
  { id: 'rodrigo', label: '@rodrigo — Analista de Proveedores' },
  { id: 'daniel', label: '@daniel — Logística & Pedidos' },
  { id: 'victor', label: '@victor — CFO & Finanzas' },
  { id: 'valeria', label: '@valeria — Ventas & Presupuestos' },
  { id: 'sofia', label: '@sofia — Secretaria & Rutinas' },
  { id: 'alex', label: '@alex — Arquitectura de Sistemas' },
  { id: 'diana', label: '@diana — Research & Inteligencia' },
  { id: 'legal', label: '@legal — Analista de Contratos & Legal' },
];

const DEPT_FILTER_TABS = [
  { id: 'all', label: 'Toda la Empresa' },
  { id: 'dept_procurement', label: '01. Compras' },
  { id: 'dept_sales', label: '02. Ventas' },
  { id: 'dept_commercial', label: '03. Comercial & Mkt' },
  { id: 'dept_systems', label: '04. Sistemas' },
  { id: 'dept_admin', label: '05. Administración' },
  { id: 'dept_legal', label: '06. Legal' },
];

function getAgentStatusBadge(status: AgentStatusEntry['status']) {
  switch (status) {
    case 'working':
      return {
        ping: 'bg-sky-400 animate-ping',
        dot: 'bg-sky-500',
        pill: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'waiting_reply':
      return {
        ping: 'bg-amber-400',
        dot: 'bg-amber-500',
        pill: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    case 'requires_auth':
      return {
        ping: 'bg-orange-400 animate-ping',
        dot: 'bg-orange-500',
        pill: 'bg-orange-50 text-orange-700 border-orange-300',
      };
    case 'error':
      return {
        ping: 'bg-rose-400',
        dot: 'bg-rose-500',
        pill: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'offline':
      return {
        ping: 'bg-slate-300',
        dot: 'bg-slate-400',
        pill: 'bg-slate-100 text-slate-600 border-slate-200',
      };
    case 'available':
    default:
      return {
        ping: 'bg-emerald-400',
        dot: 'bg-emerald-500',
        pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
  }
}

export const AgentsView: React.FC<{ services: ServiceItem[] }> = ({ services }) => {
  const [activeSection, setActiveSection] = useState<'a2a' | 'office' | 'tasks' | 'governance'>('a2a');
  const [live, setLive] = useState<LiveStatus | null>(null);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [agentsStatus, setAgentsStatus] = useState<AgentStatusEntry[]>([]);
  const [departments, setDepartments] = useState<DepartmentPolicy[]>([]);
  const [agentSkills, setAgentSkills] = useState<AgentSkillProfile[]>([]);
  const [editingSkill, setEditingSkill] = useState<AgentSkillProfile | null>(null);
  const [draftSkillPrompt, setDraftSkillPrompt] = useState('');
  const [savingSkill, setSavingSkill] = useState(false);
  const [syncingRepoSkills, setSyncingRepoSkills] = useState(false);
  const [copiedProfile, setCopiedProfile] = useState<string | null>(null);
  const [workflows, setWorkflows] = useState<InterDeptWorkflow[]>([]);
  const [messages, setMessages] = useState<InterDeptMessage[]>([]);

  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState('all');
  const [selectedAgentModal, setSelectedAgentModal] = useState<AgentStatusEntry | null>(null);

  // Inter-Dept Workflow Creator
  const [wfTitle, setWfTitle] = useState('');
  const [wfRequest, setWfRequest] = useState('');
  const [wfPreset, setWfPreset] = useState<'sales_quote_50' | 'purchase_to_erp' | 'incident_response' | 'contract_client_review'>('sales_quote_50');
  const [creatingWf, setCreatingWf] = useState(false);

  // Direct A2A Message
  const [msgFromDept, setMsgFromDept] = useState('02. Ventas');
  const [msgToDept, setMsgToDept] = useState('dept_procurement');
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Single agent task form
  const [title, setTitle] = useState('');
  const [agentProfile, setAgentProfile] = useState('mateo');
  const [targetProgram, setTargetProgram] = useState('');
  const [prompt, setPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [overviewRes, entStatusRes, wfRes, skillsRes] = await Promise.all([
        apiFetch('/api/agents/overview'),
        apiFetch('/api/enterprise/agents-status'),
        apiFetch('/api/enterprise/workflows'),
        apiFetch('/api/enterprise/skills'),
      ]);
      const overviewData = await overviewRes.json();
      const entData = await entStatusRes.json();
      const wfData = await wfRes.json();
      const skillsData = await skillsRes.json();

      if (overviewRes.ok) {
        setLive(overviewData.live);
        setTasks(overviewData.tasks || []);
      }
      if (entStatusRes.ok) {
        setAgentsStatus(entData.agents || []);
        setDepartments(entData.departments || []);
      }
      if (wfRes.ok) {
        setWorkflows(wfData.workflows || []);
        setMessages(wfData.messages || []);
      }
      if (skillsRes.ok) {
        setAgentSkills(skillsData.skills || []);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleApplyRepoSkills = async () => {
    setSyncingRepoSkills(true);
    try {
      const res = await apiFetch('/api/enterprise/skills/apply-repo-defaults', { method: 'POST' });
      if (res.ok) {
        await loadAll();
      }
    } finally {
      setSyncingRepoSkills(false);
    }
  };

  const handleSaveSkill = async () => {
    if (!editingSkill) return;
    setSavingSkill(true);
    try {
      const res = await apiFetch(`/api/enterprise/skills/${editingSkill.profile}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ system_prompt: draftSkillPrompt }),
      });
      if (res.ok) {
        setEditingSkill(null);
        await loadAll();
      }
    } finally {
      setSavingSkill(false);
    }
  };

  const handleCopySkillMd = async (profile: string) => {
    const res = await apiFetch(`/api/enterprise/skills/${profile}/markdown`);
    const data = await res.json();
    if (res.ok && data.markdown) {
      await navigator.clipboard.writeText(data.markdown);
      setCopiedProfile(profile);
      setTimeout(() => setCopiedProfile(null), 2500);
    }
  };

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleStartWorkflow = async (overridePreset?: typeof wfPreset, overrideTitle?: string, overrideText?: string) => {
    const presetToUse = overridePreset || wfPreset;
    const finalTitle = (overrideTitle || wfTitle).trim();
    const finalText = (overrideText || wfRequest).trim();
    if (!finalTitle || !finalText) return;

    setCreatingWf(true);
    try {
      const res = await apiFetch('/api/enterprise/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: finalTitle,
          request_text: finalText,
          preset: presetToUse,
        }),
      });
      if (res.ok) {
        if (!overrideTitle) {
          setWfTitle('');
          setWfRequest('');
        }
        await loadAll();
      }
    } finally {
      setCreatingWf(false);
    }
  };

  const handleRun50ComputersDemo = () => {
    handleStartWorkflow(
      'sales_quote_50',
      'Solicitud Cliente: 50 Computadoras Corporativas',
      'Llega un correo de cliente corporativo solicitando cotización formal por 50 computadoras portátiles empresariales (16GB RAM, SSD 512GB) con entrega estimada y condiciones comerciales.'
    );
  };

  const handleDecideWorkflow = async (id: string, action: 'approve' | 'reject') => {
    setDecidingId(id);
    try {
      await apiFetch(`/api/enterprise/workflows/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      await loadAll();
    } finally {
      setDecidingId(null);
    }
  };

  const handleDeleteWorkflow = async (id: string) => {
    await apiFetch(`/api/enterprise/workflows/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim()) return;
    setSendingMsg(true);
    try {
      const targetAgent = agentsStatus.find((a) => a.dept_id === msgToDept)?.profile || 'default';
      await apiFetch('/api/enterprise/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_dept: msgFromDept,
          from_agent: 'coordinador',
          to_dept: msgToDept,
          to_agent: targetAgent,
          message: msgText.trim(),
        }),
      });
      setMsgText('');
      await loadAll();
    } finally {
      setSendingMsg(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !prompt.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/agents/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, agent_profile: agentProfile, target_program: targetProgram, prompt }),
      });
      if (res.ok) {
        setTitle('');
        setPrompt('');
        await loadAll();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (id: string, action: 'approve' | 'reject') => {
    setDecidingId(id);
    try {
      await apiFetch(`/api/agents/tasks/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ executeAction: action === 'approve' }),
      });
      await loadAll();
    } finally {
      setDecidingId(null);
    }
  };

  const handleDeleteTask = async (id: string) => {
    await apiFetch(`/api/agents/tasks/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const filteredAgents =
    deptFilter === 'all' ? agentsStatus : agentsStatus.filter((a) => a.dept_id === deptFilter);

  const statusCounts = {
    working: agentsStatus.filter((a) => a.status === 'working').length,
    waiting: agentsStatus.filter((a) => a.status === 'waiting_reply').length,
    auth: agentsStatus.filter((a) => a.status === 'requires_auth').length + workflows.filter((w) => w.status === 'awaiting_approval').length,
    available: agentsStatus.filter((a) => a.status === 'available').length,
  };

  return (
    <div className="space-y-6">
      {/* Live Status Banner (Hermes + DeskRPG) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-extrabold text-slate-900">Centro Operativo de Agentes (A2A · Hermes + DeskRPG)</h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                live?.hermes?.gatewayRunning
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  live?.hermes?.gatewayRunning ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              {live?.hermes?.gatewayRunning
                ? `Hermes Activo (${live.hermes.activeSessions} sesión)`
                : live?.hermes?.configured
                  ? 'Hermes + Ollama Listos'
                  : 'Configura Hermes en Bóveda'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
              {statusCounts.available} Disponibles
            </span>
            <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700">
              {statusCounts.working} Trabajando
            </span>
            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">
              {statusCounts.waiting} Esperando respuesta
            </span>
            <span className="px-2 py-0.5 rounded-md bg-orange-50 text-orange-700">
              {statusCounts.auth} Requieren autorización
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {live?.deskrpg?.url && (
            <a
              href={live.deskrpg.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors shadow-sm"
            >
              <Building2 className="w-3.5 h-3.5 text-emerald-400" /> Abrir Oficina DeskRPG <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {live?.hermes?.dashboardUrl && (
            <a
              href={live.hermes.dashboardUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold border border-indigo-200 transition-colors"
            >
              Hermes UI <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Actualizar
          </button>
        </div>
      </div>

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        {[
          { id: 'a2a', label: '1. Flujos Inter-Departamentales (A2A)' },
          { id: 'office', label: '2. Oficina de Agentes en Vivo (6 Estados)' },
          { id: 'tasks', label: '3. Tareas Individuales & Aprobaciones' },
          { id: 'governance', label: '4. Permisos & Skills de Agentes' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveSection(tab.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeSection === tab.id
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SECTION 1: INTER-DEPARTMENT A2A WORKFLOWS */}
      {activeSection === 'a2a' && (
        <div className="space-y-6">
          {/* Quick Showcase + Builder */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  Flujo Automático entre Departamentos (Ventas → Compras → Admin → Ventas → Tú)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Las oficinas colaboran pasándose resultados estructurados hasta requerir tu autorización humana.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRun50ComputersDemo}
                disabled={creatingWf}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                <Laptop className="w-4 h-4" />
                {creatingWf ? 'Iniciando...' : 'Probar Flujo: 50 Computadoras'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={wfTitle}
                onChange={(e) => setWfTitle(e.target.value)}
                placeholder="Título de la solicitud (ej. Presupuesto 20 impresoras térmicas)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <select
                value={wfPreset}
                onChange={(e) => setWfPreset(e.target.value as any)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-medium"
              >
                <option value="sales_quote_50">Ventas → Compras → Administración → Ventas</option>
                <option value="purchase_to_erp">Compras → Administración → Legal (Restringido)</option>
                <option value="incident_response">Sistemas (DevOps → Código) → Comercial (Comunicado)</option>
                <option value="contract_client_review">Ventas → Legal → Administración (Contrato)</option>
              </select>
              <button
                type="button"
                onClick={() => handleStartWorkflow()}
                disabled={creatingWf || !wfTitle.trim() || !wfRequest.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                Iniciar Cadena de Oficinas
              </button>
            </div>
            <textarea
              rows={2}
              value={wfRequest}
              onChange={(e) => setWfRequest(e.target.value)}
              placeholder="Describe el caso o correo entrante del cliente/servidor..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          {/* Active & Historical A2A Workflows */}
          <div className="space-y-4">
            {workflows.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-sm text-slate-500">
                Aún no hay flujos inter-departamentales activos. Haz clic en <strong>Probar Flujo: 50 Computadoras</strong> arriba para ver a Ventas, Compras y Administración trabajar juntos en tiempo real.
              </div>
            ) : (
              workflows.map((wf) => (
                <div
                  key={wf.id}
                  className={`bg-white rounded-2xl p-5 shadow-sm border space-y-4 ${
                    wf.status === 'awaiting_approval'
                      ? 'border-amber-300 ring-2 ring-amber-50'
                      : wf.status === 'running'
                        ? 'border-sky-300'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 text-base">{wf.title}</h4>
                      <p className="text-xs text-slate-500 mt-0.5">{wf.request_text}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {wf.status === 'running' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> En progreso (Paso {wf.current_step_idx + 1}/{wf.steps.length})
                        </span>
                      )}
                      {wf.status === 'awaiting_approval' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300">
                          <Clock className="w-3.5 h-3.5" /> Requiere Autorización Humana
                        </span>
                      )}
                      {wf.status === 'approved' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Autorizado ({wf.approved_by})
                        </span>
                      )}
                      {wf.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          <XCircle className="w-3.5 h-3.5" /> Rechazado
                        </span>
                      )}
                      <button
                        onClick={() => handleDeleteWorkflow(wf.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        title="Eliminar flujo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Stepper Pipeline */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    {wf.steps.map((st, idx) => (
                      <div
                        key={st.step_idx}
                        className={`p-3 rounded-xl border text-xs relative ${
                          st.status === 'working'
                            ? 'bg-sky-50 border-sky-300 shadow-sm'
                            : st.status === 'done'
                              ? 'bg-emerald-50/50 border-emerald-200'
                              : st.status === 'error'
                                ? 'bg-rose-50 border-rose-200'
                                : 'bg-slate-50 border-slate-200 opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold text-slate-900">
                          <span>{idx + 1}. {st.dept_name}</span>
                          {st.status === 'working' && <RefreshCw className="w-3.5 h-3.5 text-sky-600 animate-spin" />}
                          {st.status === 'done' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                          {st.status === 'pending' && <Clock className="w-3.5 h-3.5 text-slate-400" />}
                        </div>
                        <div className="text-[11px] font-semibold text-indigo-700 mt-0.5">@{st.agent_profile}</div>
                        <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{st.instruction}</p>
                        {st.output && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-[11px] font-bold text-emerald-700">
                              Ver entrega ({st.provider || 'Hermes'})
                            </summary>
                            <div className="mt-1.5 p-2 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto">
                              {st.output}
                            </div>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>

                  {wf.final_proposal && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-800 whitespace-pre-wrap max-h-64 overflow-y-auto">
                      <div className="font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        Propuesta Consolidada Lista para Dirección
                      </div>
                      {wf.final_proposal}
                    </div>
                  )}

                  {wf.status === 'awaiting_approval' && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <button
                        onClick={() => handleDecideWorkflow(wf.id, 'approve')}
                        disabled={decidingId === wf.id}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Autorizar y Enviar al Cliente / ERP
                      </button>
                      <button
                        onClick={() => handleDecideWorkflow(wf.id, 'reject')}
                        disabled={decidingId === wf.id}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" /> Rechazar / Corregir
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Direct A2A Inter-Office Messaging */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageSquareShare className="w-4 h-4 text-indigo-600" />
              Mensajería Directa entre Oficinas (Buzón A2A)
            </h3>
            <form onSubmit={handleSendDirectMessage} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
              <select
                value={msgFromDept}
                onChange={(e) => setMsgFromDept(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
              >
                <option value="02. Ventas">De: 02. Ventas</option>
                <option value="01. Compras">De: 01. Compras</option>
                <option value="03. Comercial y Marketing">De: 03. Comercial y Marketing</option>
                <option value="04. Sistemas">De: 04. Sistemas</option>
                <option value="05. Administración">De: 05. Administración</option>
                <option value="06. Legal">De: 06. Legal</option>
              </select>
              <select
                value={msgToDept}
                onChange={(e) => setMsgToDept(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
              >
                <option value="dept_procurement">Para: 01. Compras (@marcos)</option>
                <option value="dept_sales">Para: 02. Ventas (@valeria)</option>
                <option value="dept_commercial">Para: 03. Comercial y Mkt (@camila)</option>
                <option value="dept_systems">Para: 04. Sistemas (@gabriel)</option>
                <option value="dept_admin">Para: 05. Administración (@victor)</option>
                <option value="dept_legal">Para: 06. Legal (@legal)</option>
              </select>
              <input
                type="text"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Ej: Por favor valida márgenes y stock para cliente..."
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                type="submit"
                disabled={sendingMsg || !msgText.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingMsg ? 'Enviando...' : 'Enviar entre Oficinas'}
              </button>
            </form>

            {messages.length > 0 && (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {messages.slice(0, 12).map((m) => (
                  <div key={m.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-slate-800">
                      <span className="flex items-center gap-1.5">
                        {m.from_dept} <ArrowRight className="w-3 h-3 text-slate-400" /> {m.to_dept} (@{m.to_agent})
                      </span>
                      <span className={m.status === 'done' ? 'text-emerald-600' : 'text-sky-600'}>
                        {m.status === 'done' ? 'Completado' : 'Trabajando...'}
                      </span>
                    </div>
                    <div className="text-slate-600">{m.message}</div>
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
        </div>
      )}

      {/* SECTION 2: LIVE AGENT OFFICE (17 AGENTS, 6 LIVE STATES) */}
      {activeSection === 'office' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {DEPT_FILTER_TABS.map((d) => (
              <button
                key={d.id}
                onClick={() => setDeptFilter(d.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  deptFilter === d.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredAgents.map((agent) => {
              const badge = getAgentStatusBadge(agent.status);
              return (
                <button
                  key={agent.profile}
                  type="button"
                  onClick={() => setSelectedAgentModal(agent)}
                  className="text-left bg-white border border-slate-200 hover:border-emerald-400 rounded-2xl p-4 shadow-sm transition-all space-y-2.5 group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase">{agent.dept_name}</div>
                      <div className="font-extrabold text-slate-900 text-sm group-hover:text-emerald-700">
                        {agent.name} <span className="font-mono text-xs text-slate-500">@{agent.profile}</span>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${badge.pill}`}>
                      <span className="relative flex h-2 w-2">
                        <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${badge.ping}`} />
                        <span className={`relative inline-flex rounded-full h-2 w-2 ${badge.dot}`} />
                      </span>
                      {agent.status_label}
                    </span>
                  </div>

                  <div className="text-xs font-medium text-slate-700">{agent.role}</div>
                  <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 truncate">
                    {agent.current_task}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span className="font-mono">{agent.model_hint}</span>
                    <span className="uppercase font-bold text-slate-600">{agent.autonomy_level}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 3: INDIVIDUAL AGENT TASKS & APPROVALS */}
      {activeSection === 'tasks' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateTask} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Sparkles className="w-4 h-4 text-emerald-600" /> Nueva Misión Individual para Agente
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Título (ej. Revisar latencia en ERP)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <select
                value={agentProfile}
                onChange={(e) => setAgentProfile(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                {HERMES_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <select
                value={targetProgram}
                onChange={(e) => setTargetProgram(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                <option value="">Programa objetivo (opcional)</option>
                {services.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name} ({s.url})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe qué debe investigar o preparar el agente. Antes de aplicar cambios críticos pedirá tu aprobación aquí."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <button
                type="submit"
                disabled={submitting || !title.trim() || !prompt.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50 transition-colors shrink-0"
              >
                <Play className="w-4 h-4" />
                {submitting ? 'Enviando...' : 'Ejecutar con Hermes'}
              </button>
            </div>
          </form>

          <div className="space-y-4">
            {loading && tasks.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">Cargando flujos...</div>
            ) : tasks.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center text-slate-500 text-sm">
                Aún no hay tareas individuales. Crea una arriba para que @mateo, @gabriel, @nicolas o @marcos generen un plan de acción y te pidan aprobación.
              </div>
            ) : (
              tasks.map((task) => (
                <div
                  key={task.id}
                  className={`bg-white rounded-2xl p-5 shadow-sm border space-y-3 ${
                    task.status === 'awaiting_approval' ? 'border-amber-300 ring-2 ring-amber-50' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-mono font-bold">
                          <Bot className="w-3.5 h-3.5 text-emerald-600" /> @{task.agent_profile}
                        </span>
                        {task.target_program && (
                          <span className="text-xs px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-medium">
                            {task.target_program}
                          </span>
                        )}
                        <span className="text-xs text-slate-400">{new Date(task.created_at).toLocaleString()}</span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1">{task.title}</h3>
                    </div>

                    <div className="flex items-center gap-2">
                      {task.status === 'running' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Trabajando...
                        </span>
                      )}
                      {task.status === 'awaiting_approval' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300">
                          <Clock className="w-3.5 h-3.5" /> Esperando tu aprobación
                        </span>
                      )}
                      {task.status === 'approved' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Aprobado ({task.approved_by})
                        </span>
                      )}
                      {task.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          <XCircle className="w-3.5 h-3.5" /> Rechazado
                        </span>
                      )}
                      {task.status === 'error' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          <AlertTriangle className="w-3.5 h-3.5" /> Error
                        </span>
                      )}
                      <button
                        onClick={() => handleDeleteTask(task.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        title="Eliminar"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <span className="font-bold text-slate-700">Instrucción:</span> {task.prompt}
                  </div>

                  {task.plan_output && (
                    <div className="text-xs text-slate-800 bg-white rounded-xl p-3.5 border border-slate-200 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto">
                      <div className="font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Propuesta de @{task.agent_profile}
                      </div>
                      {task.plan_output}
                    </div>
                  )}

                  {task.status === 'awaiting_approval' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        onClick={() => handleDecision(task.id, 'approve')}
                        disabled={decidingId === task.id}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 shadow-sm"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Aprobar y Ejecutar
                      </button>
                      <button
                        onClick={() => handleDecision(task.id, 'reject')}
                        disabled={decidingId === task.id}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 disabled:opacity-50"
                      >
                        <ShieldAlert className="w-4 h-4" /> Rechazar
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: GOVERNANCE, PERMISSIONS MATRIX & AGENT SKILLS REPOS */}
      {activeSection === 'governance' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Matriz de Permisos por Departamento & Niveles de Autonomía
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  1. Autónomo (investiga y prepara sin esperar) · 2. Supervisado (prepara y requiere aprobación) · 3. Restringido (solo consulta y recomienda).
                </p>
              </div>
              <button
                onClick={handleApplyRepoSkills}
                disabled={syncingRepoSkills}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingRepoSkills ? 'animate-spin' : ''}`} />
                {syncingRepoSkills ? 'Aplicando Skills...' : 'Aplicar Playbooks de Repos GitHub'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 pr-4">Departamento</th>
                    <th className="py-2.5 px-3">ERP</th>
                    <th className="py-2.5 px-3">CRM</th>
                    <th className="py-2.5 px-3">Correo</th>
                    <th className="py-2.5 px-3">Infraestructura</th>
                    <th className="py-2.5 px-3">Autonomía</th>
                    <th className="py-2.5 pl-3">Agentes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {departments.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-bold text-slate-900">
                        {d.code}. {d.name}
                      </td>
                      <td className="py-3 px-3 font-semibold">{d.perm_erp}</td>
                      <td className="py-3 px-3 font-semibold">{d.perm_crm}</td>
                      <td className="py-3 px-3 font-semibold">{d.perm_email}</td>
                      <td className="py-3 px-3 font-semibold">{d.perm_infra}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                            d.autonomy_level === 'autonomo'
                              ? 'bg-emerald-50 text-emerald-700'
                              : d.autonomy_level === 'supervisado'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {d.autonomy_level}
                        </span>
                      </td>
                      <td className="py-3 pl-3 font-mono text-slate-600">
                        {d.agents.map((a) => `@${a}`).join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Agent Specialized Skills Catalog */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-600" />
                Skills Especializados por Agente (Cargados desde tus Repositorios GitHub)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Fuentes activas: <span className="font-mono">lawve-ai/awesome-legal-skills</span>, <span className="font-mono">evolsb/claude-legal-skill</span>, <span className="font-mono">VoltAgent/awesome-claude-code-subagents</span> y <span className="font-mono">heilcheng/awesome-agent-skills</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {agentSkills.map((sk) => {
                const isEditingThis = editingSkill?.profile === sk.profile;
                return (
                  <div key={sk.profile} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-sm text-slate-900">
                          @{sk.profile} <span className="font-normal text-slate-500">· {sk.role}</span>
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {sk.skills_tags.map((tag) => (
                            <span key={tag} className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-mono font-bold">
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handleCopySkillMd(sk.profile)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
                          title="Copiar SKILL.md para Claude Code / Hermes"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedProfile === sk.profile ? 'Copiado' : 'SKILL.md'}
                        </button>
                        <button
                          onClick={() => {
                            if (isEditingThis) {
                              setEditingSkill(null);
                            } else {
                              setEditingSkill(sk);
                              setDraftSkillPrompt(sk.system_prompt);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold"
                        >
                          {isEditingThis ? 'Cerrar' : 'Editar'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {sk.source_repos.map((repo) => (
                        <span key={repo} className="text-[10px] font-mono text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                          {repo}
                        </span>
                      ))}
                    </div>

                    {isEditingThis ? (
                      <div className="space-y-2 pt-1">
                        <textarea
                          rows={6}
                          value={draftSkillPrompt}
                          onChange={(e) => setDraftSkillPrompt(e.target.value)}
                          className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-mono text-[11px]"
                        />
                        <div className="flex justify-end">
                          <button
                            onClick={handleSaveSkill}
                            disabled={savingSkill}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            <Save className="w-3.5 h-3.5" />
                            {savingSkill ? 'Guardando...' : 'Guardar Skill'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <pre className="p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] font-mono text-slate-700 whitespace-pre-wrap max-h-32 overflow-y-auto">
                        {sk.system_prompt}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Agent Inspection Modal (Click on any agent in DeskRPG / Office View) */}
      {selectedAgentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-bold text-emerald-600 uppercase">{selectedAgentModal.dept_name}</div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  {selectedAgentModal.name} (@{selectedAgentModal.profile})
                </h3>
                <p className="text-xs text-slate-500">{selectedAgentModal.role}</p>
              </div>
              <button
                onClick={() => setSelectedAgentModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-bold text-slate-700">Estado Actual: {selectedAgentModal.status_label}</div>
              <div className="text-slate-600">{selectedAgentModal.current_task}</div>
              <div className="text-slate-400 font-mono">Motor IA: {selectedAgentModal.model_hint}</div>
            </div>

            {(() => {
              const sk = agentSkills.find((s) => s.profile === selectedAgentModal.profile);
              if (!sk) return null;
              return (
                <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200 text-xs space-y-1.5">
                  <div className="font-bold text-indigo-900">Skills Activos ({sk.source_repos.join(', ')})</div>
                  <div className="flex flex-wrap gap-1">
                    {sk.skills_tags.map((tag) => (
                      <span key={tag} className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-[10px] font-mono text-indigo-700 font-bold">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-4 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-center">
                <div className="text-[10px] text-slate-400 font-bold">ERP</div>
                <div className="font-bold text-slate-800">{selectedAgentModal.permissions.erp}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-center">
                <div className="text-[10px] text-slate-400 font-bold">CRM</div>
                <div className="font-bold text-slate-800">{selectedAgentModal.permissions.crm}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-center">
                <div className="text-[10px] text-slate-400 font-bold">Correo</div>
                <div className="font-bold text-slate-800">{selectedAgentModal.permissions.email}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-center">
                <div className="text-[10px] text-slate-400 font-bold">Infra</div>
                <div className="font-bold text-slate-800">{selectedAgentModal.permissions.infra}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                onClick={() => {
                  setAgentProfile(selectedAgentModal.hermes_profile);
                  setActiveSection('tasks');
                  setSelectedAgentModal(null);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <Play className="w-3.5 h-3.5" /> Asignar Tarea Directa
              </button>
              {live?.deskrpg?.url && (
                <a
                  href={live.deskrpg.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                >
                  Ver en DeskRPG <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
