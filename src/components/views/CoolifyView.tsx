import React, { useEffect, useState } from 'react';
import { Server, Cpu, HardDrive, Network, RefreshCw, CheckCircle2, AlertTriangle, Activity } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export const CoolifyView: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/coolify/overview');
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="py-20 flex flex-col items-center justify-center text-slate-500 text-sm">
        <RefreshCw className="w-8 h-8 animate-spin text-emerald-600 mb-3" />
        <span>Consultando capacidad de tus servidores Coolify...</span>
      </div>
    );
  }

  const instances = data?.instances || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Server className="w-5 h-5 text-emerald-600" />
            <span>Capacidad & Servidores Coolify</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Estado de tus instancias Coolify (Homelab y VPS), recursos de hardware y aplicaciones desplegadas.
          </p>
        </div>
        <button
          onClick={fetchOverview}
          disabled={loading}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-emerald-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {!data?.configured ? (
        <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          No hay servidores Coolify configurados en las variables de entorno del backend (`COOLIFY_HOMELAB_URL`, `COOLIFY_HOMELAB_TOKEN`, `COOLIFY_VPS_URL`, `COOLIFY_VPS_TOKEN`).
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {instances.map((inst: any) => {
            const srv = inst.server;
            const t = inst.telemetry;
            return (
              <div key={inst.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className={`p-2 rounded-xl border ${inst.connected ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                      <Server className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">{inst.label}</h3>
                      <p className="text-[11px] font-mono text-slate-500">{srv?.ip || inst.baseUrl}</p>
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold ${inst.connected ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                    {inst.connected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                    {inst.connected ? 'Conectado' : 'Sin conexión'}
                  </span>
                </div>

                {/* Server metadata */}
                {srv && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Sistema / Docker</span>
                      <span className="font-bold text-slate-900 uppercase">{srv.os} · {srv.dockerVersion || '--'}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Apps Activas</span>
                      <span className="font-bold text-emerald-700">{inst.counts.runningApps} / {inst.counts.totalApps}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Servicios</span>
                      <span className="font-bold text-teal-700">{inst.counts.runningServices} / {inst.counts.totalServices}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Updates OS</span>
                      <span className={`font-bold ${srv.pendingUpdates > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
                        {srv.pendingUpdates} pend.
                      </span>
                    </div>
                  </div>
                )}

                {/* Hardware Telemetry */}
                {t ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                      <div className="flex items-center gap-1 text-[10px] text-emerald-800 font-bold mb-1">
                        <Cpu className="w-3.5 h-3.5" />
                        <span>CPU ({t.cpuCores}c)</span>
                      </div>
                      <div className="text-base font-extrabold text-slate-900">{t.cpuPercent}%</div>
                      <div className="text-[10px] text-slate-500">Load: {t.loadAvg1m}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200">
                      <div className="flex items-center gap-1 text-[10px] text-sky-800 font-bold mb-1">
                        <Activity className="w-3.5 h-3.5" />
                        <span>RAM</span>
                      </div>
                      <div className="text-base font-extrabold text-slate-900">{t.ramPercent}%</div>
                      <div className="text-[10px] text-slate-500">{t.ramUsedMb}/{t.ramTotalMb} MB</div>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                      <div className="flex items-center gap-1 text-[10px] text-amber-800 font-bold mb-1">
                        <HardDrive className="w-3.5 h-3.5" />
                        <span>Disco</span>
                      </div>
                      <div className="text-base font-extrabold text-slate-900">{t.diskPercent}%</div>
                      <div className="text-[10px] text-slate-500">{t.diskUsedGb}/{t.diskTotalGb} GB</div>
                    </div>
                    <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200">
                      <div className="flex items-center gap-1 text-[10px] text-purple-800 font-bold mb-1">
                        <Network className="w-3.5 h-3.5" />
                        <span>Red</span>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 mt-1">↓{t.netRxMb} MB</div>
                      <div className="text-[10px] text-slate-500">↑{t.netTxMb} MB</div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500">
                    La API pública de Coolify v4 no expone métricas en vivo de CPU/RAM/Disco para servidores remotos (Sentinel las guarda internamente).
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
