import React, { useEffect, useState } from 'react';
import {
  Users,
  Bot,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  ExternalLink,
  Plus,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { ServiceItem } from '../../types';
import { apiFetch } from '../../utils/api';

interface AgentsViewProps {
  services: ServiceItem[];
}

const HERMES_PROFILES = [
  { id: 'jorge', label: 'jorge — Operador Chatwoot' },
  { id: 'sofia', label: 'sofia — Secretaría / Router' },
  { id: 'marcos', label: 'marcos — Compras y Proveedores' },
  { id: 'lucas', label: 'lucas — Soporte al Cliente' },
  { id: 'gabriel', label: 'gabriel — DevOps & Coolify' },
  { id: 'mateo', label: 'mateo — Full-Stack GitHub' },
  { id: 'alex', label: 'alex — Arquitectura & Seguridad' },
  { id: 'nicolas', label: 'nicolas — Auditor QA' },
  { id: 'steven', label: 'steven — Ghost CMS & Web' },
  { id: 'valeria', label: 'valeria — Estrategia & Ventas' },
  { id: 'victor', label: 'victor — Finanzas / Facturación' },
  { id: 'camila', label: 'camila — Social & Visuals' },
  { id: 'elena', label: 'elena — Contenido & Hooks' },
  { id: 'daniel', label: 'daniel — Logística' },
  { id: 'rodrigo', label: 'rodrigo — Benchmarking' },
  { id: 'diana', label: 'diana — Research' },
  { id: 'default', label: 'default — Principal' },
];

export const AgentsView: React.FC<AgentsViewProps> = ({ services }) => {
  const [live, setLive] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending_approval' | 'working' | 'history'>('all');

  // New task form
  const [title, setTitle] = useState('');
  const [agentProfile, setAgentProfile] = useState('gabriel');
  const [targetProgram, setTargetProgram] = useState('');
  const [prompt, setPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOverview = async () => {
    try {
      const res = await apiFetch('/api/agents/overview');
      if (res.ok) {
        const data = await res.json();
        setLive(data.live);
        setTasks(data.tasks || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  // Poll every 4s while any task is working
  useEffect(() => {
    const hasWorking = tasks.some((t) => t.status === 'working');
    if (!hasWorking) return;
    const timer = setInterval(loadOverview, 4000);
    return () => clearInterval(timer);
  }, [tasks]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !prompt.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/agents/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          agent_profile: agentProfile,
          target_program: targetProgram,
          prompt: prompt.trim(),
        }),
      });
      if (res.ok) {
        setTitle('');
        setPrompt('');
        await loadOverview();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecide = async (id: string, action: 'approve' | 'reject', executeAction = false) => {
    const res = await apiFetch(`/api/agents/tasks/${id}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ executeAction }),
    });
    if (res.ok) {
      const data = await res.json();
      setTasks((prev) => prev.map((t) => (t.id === id ? data.task : t)));
    }
  };

  const handleDelete = async (id: string) => {
    const res = await apiFetch(`/api/agents/tasks/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setTasks((prev) => prev.filter((t) => t.id !== id));
    }
  };

  const pendingCount = tasks.filter((t) => t.status === 'pending_approval').length;
  const workingCount = tasks.filter((t) => t.status === 'working').length;

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'pending_approval') return t.status === 'pending_approval';
    if (filter === 'working') return t.status === 'working';
    if (filter === 'history') return t.status === 'approved' || t.status === 'rejected' || t.status === 'failed';
    return true;
  });

  return (
    <div className="space-y-5 pb-16 md:pb-0">
      {/* Header + Live Hermes & DeskRPG Status */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600" />
              <span>Agentes Trabajando & Aprobaciones</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Combina <strong>Hermes</strong> + <strong>DeskRPG</strong>: asigna flujos a tus perfiles y aprueba desde aquí o desde el teléfono.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {live?.deskrpg?.url && (
              <a
                href={live.deskrpg.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs"
              >
                <span>Abrir DeskRPG</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {live?.hermes?.dashboardUrl && (
              <a
                href={live.hermes.dashboardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold"
              >
                <span>Panel Hermes</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              onClick={loadOverview}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              title="Actualizar"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Live Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] text-slate-500 block">Hermes Gateway</span>
            <span className={`font-bold ${live?.hermes?.gatewayRunning ? 'text-emerald-700' : 'text-amber-600'}`}>
              {live?.hermes?.gatewayRunning ? '● En línea' : '○ Verificando'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] text-slate-500 block">Perfiles Hermes</span>
            <span className="font-bold text-slate-900">
              {live?.hermes?.profiles?.length || 17} agentes
            </span>
          </div>
          <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200">
            <span className="text-[10px] text-purple-700 block">Trabajando ahora</span>
            <span className="font-bold text-purple-900">{workingCount} tareas</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
            <span className="text-[10px] text-amber-800 block">Por Aprobar</span>
            <span className="font-bold text-amber-900">{pendingCount} pendientes</span>
          </div>
        </div>
      </div>

      {/* Assign New Task to Agent */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-purple-600" />
          <span>Enviar Flujo / Tarea a un Agente</span>
        </h3>
        <form onSubmit={handleCreateTask} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título (ej. Revisar caída o redactar respuesta)"
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            />
            <select
              value={agentProfile}
              onChange={(e) => setAgentProfile(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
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
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            >
              <option value="">Programa: General</option>
              {services.map((s) => (
                <option key={s.id} value={`${s.name} (${s.url})`}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Instrucción para el agente (ej. Analiza qué pasa y prepara el plan para aprobar)..."
              className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>{submitting ? 'Enviando...' : 'Ejecutar Flujo'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        {[
          { id: 'all', label: `Todas (${tasks.length})` },
          { id: 'pending_approval', label: `Por Aprobar (${pendingCount})` },
          { id: 'working', label: `Trabajando (${workingCount})` },
          { id: 'history', label: 'Historial' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id as any)}
            className={`px-3.5 py-2 rounded-xl font-bold shrink-0 cursor-pointer transition-colors ${
              filter === tab.id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tasks & Approvals List */}
      <div className="space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="p-10 text-center bg-white rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500">
            No hay flujos en esta vista. Envía una tarea arriba para ver al agente trabajar y aprobar su resultado.
          </div>
        ) : (
          filteredTasks.map((t) => {
            const isWorking = t.status === 'working';
            const isPending = t.status === 'pending_approval';
            const isApproved = t.status === 'approved';
            const isRejected = t.status === 'rejected';

            return (
              <div
                key={t.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs space-y-3 ${
                  isPending
                    ? 'border-amber-400 ring-2 ring-amber-400/20'
                    : isWorking
                    ? 'border-purple-300 ring-2 ring-purple-300/20'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-purple-50 text-purple-800 border border-purple-200">
                        <Bot className="w-3 h-3" />@{t.agent_profile}
                      </span>
                      <h4 className="font-bold text-sm text-slate-900">{t.title}</h4>
                    </div>
                    {t.target_program && (
                      <p className="text-[11px] font-mono text-teal-700 mt-1">{t.target_program}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold ${
                        isWorking
                          ? 'bg-purple-100 text-purple-800 animate-pulse'
                          : isPending
                          ? 'bg-amber-100 text-amber-800'
                          : isApproved
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {isWorking && <RefreshCw className="w-3 h-3 animate-spin" />}
                      {isPending && <Clock className="w-3 h-3" />}
                      {isApproved && <CheckCircle2 className="w-3 h-3" />}
                      {isRejected && <XCircle className="w-3 h-3" />}
                      <span>
                        {isWorking
                          ? 'Trabajando...'
                          : isPending
                          ? 'Esperando Aprobación'
                          : isApproved
                          ? `Aprobado (${t.approved_by})`
                          : isRejected
                          ? `Rechazado (${t.approved_by})`
                          : 'Error'}
                      </span>
                    </span>
                    <button
                      onClick={() => handleDelete(t.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Eliminar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <strong>Instrucción:</strong> {t.prompt}
                </p>

                {t.agent_output && (
                  <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                    {t.agent_output}
                  </div>
                )}

                {isPending && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={() => handleDecide(t.id, 'approve', false)}
                      className="flex-1 min-w-[130px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Aprobar Flujo</span>
                    </button>
                    {t.target_program && (
                      <button
                        onClick={() => handleDecide(t.id, 'approve', true)}
                        className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Aprobar & Redeploy</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleDecide(t.id, 'reject')}
                      className="py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Rechazar</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
