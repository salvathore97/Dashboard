import React, { useEffect, useState } from 'react';
import {
  X,
  Cpu,
  HardDrive,
  Network,
  Server,
  Lock,
  Activity,
  GitBranch,
  RefreshCw,
  ExternalLink,
  Bot,
} from 'lucide-react';
import { ServiceItem } from '../types';
import { apiFetch } from '../utils/api';

interface ProgramDetailModalProps {
  service: ServiceItem | null;
  onClose: () => void;
}

export const ProgramDetailModal: React.FC<ProgramDetailModalProps> = ({ service, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [telemetry, setTelemetry] = useState<any>(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagnosis, setDiagnosis] = useState<{ text: string; agent: string } | null>(null);

  useEffect(() => {
    if (!service) return;
    setLoading(true);
    setTelemetry(null);
    setDiagnosis(null);
    apiFetch(`/api/services/${service.id}/telemetry`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setTelemetry(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [service]);

  if (!service) return null;

  const handleDiagnose = async (agent: 'gabriel' | 'mateo') => {
    setDiagnosing(true);
    try {
      const res = await apiFetch(`/api/services/${service.id}/diagnose`, {
        method: 'POST',
        body: JSON.stringify({ agent }),
      });
      if (res.ok) {
        const d = await res.json();
        setDiagnosis({ text: d.diagnosis, agent });
      }
    } finally {
      setDiagnosing(false);
    }
  };

  const coolifyApp = telemetry?.coolifyApp;
  const host = coolifyApp?.hostTelemetry || telemetry?.localTelemetry;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 text-slate-900 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between pb-4 border-b border-slate-200 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold text-slate-950">{service.name}</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold uppercase">
                {service.category}
              </span>
            </div>
            <a
              href={service.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-mono text-teal-700 hover:underline flex items-center gap-1 mt-1"
            >
              <span>{service.url}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs">
            <RefreshCw className="w-6 h-6 animate-spin text-emerald-600 mb-2" />
            <span>Consultando Coolify, SSL y telemetría...</span>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Healthcheck & SSL Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-1">
                  <Activity className="w-4 h-4 text-emerald-600" />
                  <span>Chequeo HTTP</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-slate-500">Método / Ruta:</span>
                  <span className="font-bold">{service.check_method || 'GET'} {service.check_path || '/'}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-slate-500">Códigos Online:</span>
                  <span className="font-bold">{service.expected_status_codes || '200-399'}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-slate-500">Latencia / Uptime:</span>
                  <span className="font-bold">{service.last_response_time_ms}ms · {service.uptime_percentage}%</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-1">
                  <Lock className="w-4 h-4 text-teal-600" />
                  <span>Certificado SSL</span>
                </div>
                {service.ssl_days_remaining !== null && service.ssl_days_remaining !== undefined ? (
                  <>
                    <div className="flex justify-between font-mono">
                      <span className="text-slate-500">Días restantes:</span>
                      <span
                        className={`font-bold ${
                          service.ssl_days_remaining <= 15 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {service.ssl_days_remaining} días
                      </span>
                    </div>
                    <div className="flex justify-between font-mono">
                      <span className="text-slate-500">Expira el:</span>
                      <span className="font-bold">
                        {service.ssl_expires_at
                          ? new Date(service.ssl_expires_at).toLocaleDateString()
                          : '--'}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-slate-500">Sin datos SSL (URL HTTP o pendiente de ping).</p>
                )}
              </div>
            </div>

            {/* Coolify Application Info */}
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                  <Server className="w-4 h-4 text-purple-600" />
                  <span>Coolify & Recursos</span>
                </div>
                {coolifyApp ? (
                  <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-bold">
                    {coolifyApp.instanceLabel}
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-slate-500">
                    No vinculado a una app de Coolify
                  </span>
                )}
              </div>

              {coolifyApp && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500 block">Estado Coolify</span>
                    <span className="font-bold text-slate-900">{coolifyApp.status}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500 block">Límite RAM</span>
                    <span className="font-bold text-slate-900">
                      {coolifyApp.limitsMemory === '0' ? 'Sin límite' : coolifyApp.limitsMemory}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500 block">Límite CPU</span>
                    <span className="font-bold text-slate-900">
                      {coolifyApp.limitsCpus === '0' ? 'Sin límite' : `${coolifyApp.limitsCpus} vCPU`}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500 block">Rama / Pack</span>
                    <span className="font-bold text-slate-900 flex items-center gap-1 truncate">
                      <GitBranch className="w-3 h-3 shrink-0" />
                      {coolifyApp.gitBranch || coolifyApp.buildPack || '--'}
                    </span>
                  </div>
                </div>
              )}

              {/* Host Telemetry */}
              {host && (
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-mono text-slate-500 mb-2">
                    Capacidad del servidor anfitrión ({coolifyApp ? coolifyApp.instanceLabel : 'Host Local'}):
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                    <div className="p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-200">
                      <div className="flex items-center gap-1 text-[10px] text-emerald-700 font-bold">
                        <Cpu className="w-3 h-3" />
                        <span>CPU ({host.cpuCores}c)</span>
                      </div>
                      <span className="text-sm font-extrabold text-slate-900">{host.cpuPercent}%</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-sky-50/60 border border-sky-200">
                      <div className="flex items-center gap-1 text-[10px] text-sky-700 font-bold">
                        <Activity className="w-3 h-3" />
                        <span>RAM</span>
                      </div>
                      <span className="text-sm font-extrabold text-slate-900">
                        {host.ramUsedMb} / {host.ramTotalMb} MB ({host.ramPercent}%)
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200">
                      <div className="flex items-center gap-1 text-[10px] text-amber-700 font-bold">
                        <HardDrive className="w-3 h-3" />
                        <span>Disco</span>
                      </div>
                      <span className="text-sm font-extrabold text-slate-900">
                        {host.diskUsedGb} / {host.diskTotalGb} GB ({host.diskPercent}%)
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-purple-50/60 border border-purple-200">
                      <div className="flex items-center gap-1 text-[10px] text-purple-700 font-bold">
                        <Network className="w-3 h-3" />
                        <span>Red (RX/TX)</span>
                      </div>
                      <span className="text-xs font-extrabold text-slate-900">
                        ↓{host.netRxMb}MB ↑{host.netTxMb}MB
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Hermes DevOps / GitHub Diagnosis */}
            <div className="p-4 rounded-xl bg-purple-50/50 border border-purple-200 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-900">
                  <Bot className="w-4 h-4 text-purple-600" />
                  <span>Diagnóstico con Agentes Hermes</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleDiagnose('gabriel')}
                    disabled={diagnosing}
                    className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    {diagnosing ? 'Analizando...' : 'Diagnosticar (gabriel DevOps)'}
                  </button>
                  <button
                    onClick={() => handleDiagnose('mateo')}
                    disabled={diagnosing}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-purple-50 text-purple-800 border border-purple-300 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    Revisar Repo (mateo GitHub)
                  </button>
                </div>
              </div>
              {diagnosis && (
                <div className="p-3 rounded-xl bg-white border border-purple-200 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                  <span className="text-[10px] font-mono font-bold text-purple-700 block mb-1">
                    Respuesta de @{diagnosis.agent}:
                  </span>
                  {diagnosis.text}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
