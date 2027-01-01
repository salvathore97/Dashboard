import React, { useState } from 'react';
import { Bot, Sparkles, ExternalLink, CheckCircle2, ArrowRight } from 'lucide-react';
import { ServiceItem, SidebarTab } from '../../types';
import { apiFetch } from '../../utils/api';

interface DepartmentViewProps {
  department: 'dept_sales' | 'dept_admin' | 'dept_commercial' | 'dept_marketing';
  services: ServiceItem[];
  onNavigateTab: (tab: SidebarTab) => void;
}

const DEPT_CONFIG: Record<
  DepartmentViewProps['department'],
  {
    title: string;
    description: string;
    agents: Array<{ id: string; role: string }>;
    quickPrompts: Array<{ title: string; prompt: string; agent: string }>;
    keywords: string[];
  }
> = {
  dept_sales: {
    title: 'Ventas & Embudos',
    description: 'Estrategia comercial, seguimiento de prospectos, conversiones y metas de ventas.',
    agents: [
      { id: 'valeria', role: 'Estrategia y Conversiones' },
      { id: 'jorge', role: 'Operador Chatwoot' },
    ],
    quickPrompts: [
      {
        title: 'Diseñar embudo de ventas semanal',
        prompt: 'Propón un embudo de ventas concreto para captar clientes esta semana usando Chatwoot y nuestras webs.',
        agent: 'valeria',
      },
      {
        title: 'Guion de seguimiento para prospectos',
        prompt: 'Redacta 3 mensajes cortos de seguimiento por WhatsApp/Chatwoot para cerrar cotizaciones pendientes.',
        agent: 'valeria',
      },
    ],
    keywords: ['fact', 'sales', 'web', 'chatwoot', 'tienda'],
  },
  dept_admin: {
    title: 'Administración & Finanzas (CFO)',
    description: 'Control de presupuestos, facturación electrónica, reportes e InsForge.',
    agents: [
      { id: 'victor', role: 'Director de Finanzas (CFO)' },
      { id: 'marcos', role: 'Compras y Cotizaciones' },
    ],
    quickPrompts: [
      {
        title: 'Resumen financiero y control de gastos',
        prompt: 'Genera una lista de verificación financiera mensual para controlar costos de infraestructura, compras y facturación.',
        agent: 'victor',
      },
      {
        title: 'Auditoría de facturación y NCF',
        prompt: 'Revisa los puntos críticos de control para secuencias NCF y reportes fiscales en Salvathore Fact OS.',
        agent: 'victor',
      },
    ],
    keywords: ['fact', 'admin', 'deud', 'reports', 'dgii', 'insforge'],
  },
  dept_commercial: {
    title: 'Comercial & Operaciones',
    description: 'Coordinación departamental, agenda, logística 3-Way y recepción de pedidos.',
    agents: [
      { id: 'sofia', role: 'Secretaría Ejecutiva & Router' },
      { id: 'daniel', role: 'Logística & Control 3-Way' },
    ],
    quickPrompts: [
      {
        title: 'Briefing diario de operaciones',
        prompt: 'Prepara una agenda operativa diaria coordinando Compras (@marcos), Ventas (@valeria) y Soporte (@jorge).',
        agent: 'sofia',
      },
      {
        title: 'Checklist de recepción de mercancía',
        prompt: 'Genera el protocolo de control de calidad 3-Way para validar órdenes de compra recibidas.',
        agent: 'daniel',
      },
    ],
    keywords: ['print', 'fact', 'office', 'salvathore'],
  },
  dept_marketing: {
    title: 'Marketing, Redes & Blog',
    description: 'Contenido social, hooks, diseño visual y publicación en Ghost CMS.',
    agents: [
      { id: 'camila', role: 'Social Content & Visuals' },
      { id: 'elena', role: 'Creativa & Tendencias' },
      { id: 'steven', role: 'Ghost CMS & Editor Web' },
    ],
    quickPrompts: [
      {
        title: 'Borrador de artículo para Ghost CMS',
        prompt: 'Redacta un artículo SEO de 500 palabras para publicar en nuestro blog Ghost destacando nuestros servicios.',
        agent: 'steven',
      },
      {
        title: '5 hooks para redes sociales',
        prompt: 'Crea 5 ganchos (hooks) virales y directos para reels/posts promocionando nuestros productos.',
        agent: 'elena',
      },
    ],
    keywords: ['ghost', 'page', 'studio', 'kavita', 'tv'],
  },
};

export const DepartmentView: React.FC<DepartmentViewProps> = ({
  department,
  services,
  onNavigateTab,
}) => {
  const cfg = DEPT_CONFIG[department];
  const [selectedAgent, setSelectedAgent] = useState(cfg.agents[0].id);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const sendToAgent = async (title: string, prompt: string, agent: string) => {
    setSending(true);
    setSentNotice(null);
    try {
      const res = await apiFetch('/api/agents/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title,
          agent_profile: agent,
          target_program: cfg.title,
          prompt,
        }),
      });
      if (res.ok) {
        setTaskTitle('');
        setTaskPrompt('');
        setSentNotice(`Flujo enviado a @${agent}. Revisa y aprueba en "Agentes & Flujos".`);
      }
    } finally {
      setSending(false);
    }
  };

  const relatedServices = services.filter((s) =>
    cfg.keywords.some((kw) => s.name.toLowerCase().includes(kw) || s.url.toLowerCase().includes(kw))
  );

  return (
    <div className="space-y-6 pb-20 md:pb-0 max-w-5xl mx-auto">
      {/* Department Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">{cfg.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{cfg.description}</p>
          </div>
          <button
            onClick={() => onNavigateTab('agents')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold cursor-pointer self-start"
          >
            <span>Ir a Aprobaciones</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {cfg.agents.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-800 text-xs font-mono font-bold"
            >
              <Bot className="w-3.5 h-3.5 text-purple-600" />@{a.id} · {a.role}
            </span>
          ))}
        </div>
      </div>

      {sentNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{sentNotice}</span>
          </div>
          <button
            onClick={() => onNavigateTab('agents')}
            className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
          >
            Ver en Agentes
          </button>
        </div>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {cfg.quickPrompts.map((qp, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between space-y-3">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase text-purple-700 bg-purple-50 px-2 py-0.5 rounded">
                @{qp.agent}
              </span>
              <h3 className="text-sm font-bold text-slate-900 mt-1.5">{qp.title}</h3>
              <p className="text-xs text-slate-500 mt-1">{qp.prompt}</p>
            </div>
            <button
              onClick={() => sendToAgent(qp.title, qp.prompt, qp.agent)}
              disabled={sending}
              className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ejecutar con @{qp.agent}</span>
            </button>
          </div>
        ))}
      </div>

      {/* Custom Task Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Asignar Tarea Personalizada al Departamento</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (taskTitle.trim() && taskPrompt.trim()) {
              sendToAgent(taskTitle.trim(), taskPrompt.trim(), selectedAgent);
            }
          }}
          className="space-y-2.5 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Título de la tarea..."
              className="sm:col-span-2 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            />
            <select
              value={selectedAgent}
              onChange={(e) => setSelectedAgent(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              {cfg.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  @{a.id} — {a.role}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              required
              value={taskPrompt}
              onChange={(e) => setTaskPrompt(e.target.value)}
              placeholder="Describe qué necesita hacer el agente..."
              className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {sending ? 'Enviando...' : 'Enviar Flujo'}
            </button>
          </div>
        </form>
      </div>

      {/* Related Programs */}
      {relatedServices.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Programas Vinculados</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {relatedServices.map((s) => (
              <a
                key={s.id}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 flex items-center justify-between gap-2 text-xs"
              >
                <div className="truncate">
                  <span className="font-bold text-slate-900 block truncate">{s.name}</span>
                  <span className="text-[11px] font-mono text-teal-700 truncate block">{s.url}</span>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
