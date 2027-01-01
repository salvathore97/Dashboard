import React, { useEffect, useState } from 'react';
import { Workflow, RefreshCw, ExternalLink, Play, Pause, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export const N8nView: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/n8n/overview');
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleToggle = async (id: string, nextActive: boolean) => {
    setTogglingId(id);
    try {
      const res = await apiFetch(`/api/n8n/workflows/${id}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ active: nextActive }),
      });
      if (res.ok) {
        await loadOverview();
      }
    } finally {
      setTogglingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-20 flex flex-col items-center justify-center text-slate-500 text-xs">
        <RefreshCw className="w-7 h-7 animate-spin text-emerald-600 mb-2" />
        <span>Cargando flujos de n8n...</span>
      </div>
    );
  }

  if (!data?.configured) {
    return (
      <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
        n8n aún no está configurado. Agrégalo en <strong>Bóveda & Conexiones</strong>.
      </div>
    );
  }

  const workflows = data.workflows || [];
  const executions = data.executions || [];

  return (
    <div className="space-y-6 pb-20 md:pb-0">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Workflow className="w-5 h-5 text-rose-600" />
            <span>Automatizaciones n8n</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Controla tus workflows activos en n8n y revisa las ejecuciones recientes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data.baseUrl && (
            <a
              href={data.baseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold"
            >
              <span>Abrir n8n</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            onClick={loadOverview}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Workflows */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {workflows.map((w: any) => (
          <div key={w.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    w.active ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                <h3 className="text-sm font-bold text-slate-900 truncate">{w.name}</h3>
              </div>
              <p className="text-[11px] font-mono text-slate-500 mt-1">
                ID: {w.id} · {w.nodesCount} nodos · {w.active ? 'Activo' : 'Pausado'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => handleToggle(w.id, !w.active)}
                disabled={togglingId === w.id}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 ${
                  w.active
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {w.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{w.active ? 'Pausar' : 'Activar'}</span>
              </button>
              {data.baseUrl && (
                <a
                  href={`${data.baseUrl}/workflow/${w.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
                  title="Editar en n8n"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Cloudflare Email Worker + Resend Integration Guide */}
      <details className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs text-xs">
        <summary className="cursor-pointer font-bold text-slate-900 flex items-center justify-between">
          <span>📧 Conectar Correo de tu Dominio (Cloudflare Email Routing + Resend) → Flujos A2A en n8n</span>
          <span className="text-[11px] text-emerald-700 font-mono">0 Costo Recepción</span>
        </summary>
        <div className="mt-3 space-y-2.5 text-slate-600">
          <p>
            1. En <strong>Cloudflare → salvathore.lat → Email → Email Routing → Email Workers</strong>, crea un Worker que envíe cada correo de{' '}
            <code>ventas@salvathore.lat</code>, <code>compras@salvathore.lat</code> o <code>legal@salvathore.lat</code> directo a tu webhook de n8n{' '}
            <code>https://n8n.salvathore.lat/webhook/inbound-email-a2a</code> (y además reenvíe copia a tu Gmail):
          </p>
          <pre className="p-3 rounded-xl bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-pre">
{`export default {
  async email(message, env, ctx) {
    const rawText = await new Response(message.raw).text();
    const subject = message.headers.get("subject") || "(Sin asunto)";
    await fetch("https://n8n.salvathore.lat/webhook/inbound-email-a2a", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        from: message.from,
        to: message.to,
        subject,
        text: rawText.slice(0, 6000)
      })
    });
    await message.forward("tu-correo@gmail.com");
  }
}`}
          </pre>
          <p>
            2. Para respuestas/alertas salientes de autorización humana, n8n usa tu API de <strong>Resend</strong> desde tu dominio verificado (<code>@salvathore.lat</code>).
          </p>
        </div>
      </details>

      {/* Recent Executions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Ejecuciones Recientes</h3>
        {executions.length === 0 ? (
          <p className="text-xs text-slate-500">Sin ejecuciones recientes registradas.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {executions.map((ex: any) => {
              const wfName = workflows.find((w: any) => w.id === ex.workflowId)?.name || ex.workflowId;
              const isOk = ex.status === 'success';
              const isErr = ex.status === 'error';
              return (
                <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isOk ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : isErr ? (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    ) : (
                      <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-900 truncate">{wfName}</span>
                    <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                      {ex.mode}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0">
                    {ex.startedAt ? new Date(ex.startedAt).toLocaleString() : '--'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
