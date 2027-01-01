import React, { useEffect, useState } from 'react';
import {
  Server,
  Cpu,
  HardDrive,
  Network,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Download,
  ExternalLink,
  Copy,
  Check,
  X,
  Rocket,
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

export const CoolifyView: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [validatingId, setValidatingId] = useState<string | null>(null);
  const [deployingUuid, setDeployingUuid] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [updatesModalInst, setUpdatesModalInst] = useState<any | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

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

  const handleValidateServer = async (instanceId: string) => {
    setValidatingId(instanceId);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/coolify/servers/${instanceId}/validate`, { method: 'POST' });
      if (res.ok) {
        setNotice('Validación iniciada en Coolify. Refresca en unos segundos.');
        setTimeout(fetchOverview, 3000);
      } else {
        setNotice('Solo administradores pueden validar servidores.');
      }
    } finally {
      setValidatingId(null);
    }
  };

  const handleDeployApp = async (instanceId: string, appUuid: string, appName: string) => {
    setDeployingUuid(appUuid);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/coolify/apps/${instanceId}/${appUuid}/deploy`, {
        method: 'POST',
      });
      if (res.ok) {
        setNotice(`Redeploy / actualización iniciada para "${appName}".`);
      } else {
        setNotice('Solo administradores pueden desplegar aplicaciones.');
      }
    } finally {
      setDeployingUuid(null);
    }
  };

  const handleSyncCoolify = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/coolify/sync', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice(`Sincronización completa: +${d.added ?? 0} apps nuevas agregadas (${d.skipped ?? 0} ya existían).`);
      } else {
        setNotice(d.error || 'Solo administradores pueden sincronizar Coolify.');
      }
    } finally {
      setSyncing(false);
    }
  };

  const copySshCommand = () => {
    navigator.clipboard.writeText('sudo apt update && sudo apt upgrade -y');
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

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
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Server className="w-5 h-5 text-emerald-600" />
            <span>Capacidad & Servidores Coolify</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Estado de tus instancias Coolify (Homelab y VPS), recursos de hardware, actualizaciones y deploys.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSyncCoolify}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Download className={`w-3.5 h-3.5 ${syncing ? 'animate-bounce' : ''}`} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar Apps'}</span>
          </button>
          <button
            onClick={fetchOverview}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-600 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
          {notice}
        </div>
      )}

      {!data?.configured ? (
        <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          No hay servidores Coolify configurados en las variables de entorno del backend.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {instances.map((inst: any) => {
              const srv = inst.server;
              const t = inst.telemetry;
              const pendingCount = srv?.pendingUpdates || 0;

              return (
                <div key={inst.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`p-2 rounded-xl border ${
                          inst.connected
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                      >
                        <Server className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {inst.label}
                          {srv?.coolifyVersion && (
                            <span className="ml-2 text-[10px] font-mono font-semibold text-slate-500">
                              v{srv.coolifyVersion}
                            </span>
                          )}
                        </h3>
                        <p className="text-[11px] font-mono text-slate-500">{srv?.ip || inst.baseUrl}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {pendingCount > 0 && (
                        <button
                          onClick={() => setUpdatesModalInst(inst)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-mono font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-xs cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Actualizar ({pendingCount})</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleValidateServer(inst.id)}
                        disabled={validatingId === inst.id}
                        title="Revalidar servidor en Coolify"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${validatingId === inst.id ? 'animate-spin' : ''}`} />
                      </button>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold ${
                          inst.connected
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {inst.connected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                        {inst.connected ? 'Conectado' : 'Sin conexión'}
                      </span>
                    </div>
                  </div>

                  {/* Server metadata */}
                  {srv && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Sistema / Docker</span>
                        <span className="font-bold text-slate-900 uppercase">
                          {srv.os} · {srv.dockerVersion || '--'}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Apps Activas</span>
                        <span className="font-bold text-emerald-700">
                          {inst.counts.runningApps} / {inst.counts.totalApps}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Servicios</span>
                        <span className="font-bold text-teal-700">
                          {inst.counts.runningServices} / {inst.counts.totalServices}
                        </span>
                      </div>
                      <div
                        onClick={() => pendingCount > 0 && setUpdatesModalInst(inst)}
                        className={`p-2.5 rounded-xl border ${
                          pendingCount > 0
                            ? 'bg-amber-50 border-amber-300 cursor-pointer hover:bg-amber-100'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <span className="text-[10px] text-slate-500 block">Updates OS</span>
                        <span className={`font-bold ${pendingCount > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
                          {pendingCount} pend.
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
                        <div className="text-[10px] text-slate-500">
                          {t.ramUsedMb}/{t.ramTotalMb} MB
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                        <div className="flex items-center gap-1 text-[10px] text-amber-800 font-bold mb-1">
                          <HardDrive className="w-3.5 h-3.5" />
                          <span>Disco</span>
                        </div>
                        <div className="text-base font-extrabold text-slate-900">{t.diskPercent}%</div>
                        <div className="text-[10px] text-slate-500">
                          {t.diskUsedGb}/{t.diskTotalGb} GB
                        </div>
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

          {/* Applications Redeploy / Update Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Rocket className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Aplicaciones en Coolify (Redeploy / Actualizar)
                </h3>
              </div>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-[11px] uppercase sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4">Servidor</th>
                    <th className="py-2.5 px-4">Aplicación</th>
                    <th className="py-2.5 px-4">Estado</th>
                    <th className="py-2.5 px-4">Rama</th>
                    <th className="py-2.5 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {instances.flatMap((inst: any) =>
                    (inst.apps || []).map((app: any) => (
                      <tr key={`${inst.id}-${app.uuid}`} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">{inst.label}</td>
                        <td className="py-2.5 px-4">
                          <span className="font-bold text-slate-900 block">{app.name}</span>
                          {app.fqdn && (
                            <span className="text-[11px] font-mono text-teal-700 truncate block max-w-xs">
                              {String(app.fqdn).split(',')[0]}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              String(app.status || '').startsWith('running')
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {app.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                          {app.gitBranch || '--'}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            onClick={() => handleDeployApp(inst.id, app.uuid, app.name)}
                            disabled={deployingUuid === app.uuid}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${deployingUuid === app.uuid ? 'animate-spin' : ''}`} />
                            <span>{deployingUuid === app.uuid ? 'Desplegando...' : 'Redeploy'}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* OS Updates Modal */}
      {updatesModalInst && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="relative w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 text-slate-900 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h3 className="text-base font-extrabold text-slate-950 flex items-center gap-2">
                  <Download className="w-4 h-4 text-amber-600" />
                  <span>Actualizaciones Pendientes — {updatesModalInst.label}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {updatesModalInst.server?.pendingUpdates || 0} paquetes listos para actualizar
                  {updatesModalInst.server?.rebootRequired ? ' · ⚠️ Requiere reinicio' : ''}
                </p>
              </div>
              <button
                onClick={() => setUpdatesModalInst(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 mb-4">
              {(updatesModalInst.server?.updatesList || []).map((u: any, idx: number) => (
                <div key={idx} className="p-2.5 flex items-center justify-between text-xs font-mono">
                  <span className="font-bold text-slate-900">{u.package}</span>
                  <span className="text-[11px] text-slate-600">
                    {u.current_version} → <span className="text-emerald-700 font-bold">{u.new_version}</span>
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2.5">
              <div className="p-3 rounded-xl bg-slate-900 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
                <span className="truncate">sudo apt update && sudo apt upgrade -y</span>
                <button
                  onClick={copySshCommand}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCmd ? 'Copiado' : 'Copiar SSH'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-500">
                  Coolify v4 no permite ejecutar `apt upgrade` por API REST; aplícalo desde Coolify UI o por SSH.
                </span>
                <a
                  href={`${updatesModalInst.baseUrl}/server/${updatesModalInst.server?.uuid}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0"
                >
                  <span>Abrir en Coolify</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
