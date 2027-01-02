import React, { useState, useEffect } from 'react';
import {
  Settings,
  Database,
  Download,
  Bell,
  Volume2,
  VolumeX,
  Clock,
  Tags,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  History,
  KeyRound,
  Copy,
} from 'lucide-react';
import { CategoryItem } from '../../types';
import { apiFetch } from '../../utils/api';

interface SettingsViewProps {
  soundEnabled: boolean;
  onToggleSound: () => void;
  pingIntervalSec: number;
  onChangePingInterval: (sec: number) => void;
  onRefreshData?: () => Promise<void>;
  categories?: CategoryItem[];
  onRefreshCategories?: () => Promise<void>;
}

const CATEGORY_COLORS = [
  { id: 'emerald', label: 'Esmeralda' },
  { id: 'sky', label: 'Azul' },
  { id: 'purple', label: 'Morado' },
  { id: 'amber', label: 'Ámbar' },
  { id: 'cyan', label: 'Cian' },
  { id: 'rose', label: 'Rosa' },
  { id: 'slate', label: 'Gris' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  soundEnabled,
  onToggleSound,
  pingIntervalSec,
  onChangePingInterval,
  onRefreshData,
  categories = [],
  onRefreshCategories,
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [isWiping, setIsWiping] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Master Categories state
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('emerald');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingCatColor, setEditingCatColor] = useState('slate');
  const [catMessage, setCatMessage] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; action: string; details: string; timestamp: string }>>([]);
  const [apiKeys, setApiKeys] = useState<Array<{ id: string; name: string; key: string; created_at: string }>>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  const loadKeys = () => {
    apiFetch('/api/keys')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.keys)) setApiKeys(d.keys);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadKeys();
    apiFetch('/api/audit')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.logs)) setAuditLogs(d.logs);
      })
      .catch(() => {});
  }, []);

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingKey(true);
    try {
      const res = await apiFetch('/api/keys', {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName.trim() || 'n8n Automation' }),
      });
      if (res.ok) {
        setNewKeyName('');
        loadKeys();
      }
    } finally {
      setCreatingKey(false);
    }
  };

  const handleDeleteApiKey = async (id: string) => {
    await apiFetch(`/api/keys/${id}`, { method: 'DELETE' });
    loadKeys();
  };

  const handleCopyApiKey = async (id: string, keyVal: string) => {
    await navigator.clipboard.writeText(keyVal);
    setCopiedKeyId(id);
    setTimeout(() => setCopiedKeyId(null), 2000);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setCatMessage(null);
    try {
      const res = await apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim(), color: newCatColor }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al crear categoría');
      setNewCatName('');
      setCatMessage(`Categoría "${data.category.name}" agregada.`);
      if (onRefreshCategories) await onRefreshCategories();
    } catch (err: any) {
      setCatMessage(err?.message || 'Error al crear categoría');
    }
  };

  const handleSaveCategoryEdit = async (id: string) => {
    if (!editingCatName.trim()) return;
    setCatMessage(null);
    try {
      const res = await apiFetch(`/api/categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editingCatName.trim(), color: editingCatColor }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al actualizar categoría');
      setEditingCatId(null);
      setCatMessage(`Categoría actualizada a "${data.category.name}".`);
      if (onRefreshCategories) await onRefreshCategories();
      if (onRefreshData) await onRefreshData();
    } catch (err: any) {
      setCatMessage(err?.message || 'Error al actualizar categoría');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setCatMessage(null);
    try {
      const res = await apiFetch(`/api/categories/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Error al eliminar categoría');
      setCatMessage('Categoría eliminada (los programas pasaron a General).');
      if (onRefreshCategories) await onRefreshCategories();
      if (onRefreshData) await onRefreshData();
    } catch (err: any) {
      setCatMessage(err?.message || 'Error al eliminar categoría');
    }
  };

  const handleExportJson = async () => {
    setIsExporting(true);
    try {
      const res = await apiFetch('/api/database/export');
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `launchpad-backup-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSqlite = async () => {
    const res = await apiFetch('/api/database/download');
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'launchpad-dashboard-backup.sqlite';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleWipeServices = async () => {
    if (!confirmWipe) {
      setConfirmWipe(true);
      setTimeout(() => setConfirmWipe(false), 3500);
      return;
    }
    setIsWiping(true);
    setConfirmWipe(false);
    setStatusNotice(null);
    try {
      const res = await apiFetch('/api/database/wipe-services', { method: 'POST' }).catch(() => null);
      if (res && res.ok) {
        setStatusNotice('Base de datos SQLite limpiada. Todas las tablas de programas están vacías.');
        if (onRefreshData) await onRefreshData();
      }
    } finally {
      setIsWiping(false);
    }
  };

  const handleSeedDemo = async () => {
    setIsSeeding(true);
    setStatusNotice(null);
    try {
      const res = await apiFetch('/api/database/seed-demo', { method: 'POST' }).catch(() => null);
      if (res && res.ok) {
        setStatusNotice('Datos de demostración agregados a SQLite con éxito.');
        if (onRefreshData) await onRefreshData();
      }
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <Settings className="w-5 h-5 text-slate-700" />
          <span>Ajustes, Categorías & SQLite</span>
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Administra la tabla maestra de categorías, intervalos de monitoreo y copias de seguridad de SQLite.
        </p>
      </div>

      {/* Master Categories Table */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-50 text-purple-700 border border-purple-200">
              <Tags className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Tabla Maestra de Categorías</h3>
              <p className="text-xs text-slate-500">
                Crea, renombra o elimina las categorías disponibles al registrar programas.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full font-bold">
            {categories.length} categorías
          </span>
        </div>

        <form onSubmit={handleCreateCategory} className="flex flex-col sm:flex-row gap-2 mb-4">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Nueva categoría (ej. Streaming, ERP, Clientes)..."
            className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
          />
          <select
            value={newCatColor}
            onChange={(e) => setNewCatColor(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-700"
          >
            {CATEGORY_COLORS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar Categoría</span>
          </button>
        </form>

        {catMessage && (
          <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {catMessage}
          </div>
        )}

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {categories.map((cat) => (
            <div key={cat.id} className="flex items-center justify-between px-3.5 py-2.5 bg-white hover:bg-slate-50 text-xs">
              {editingCatId === cat.id ? (
                <div className="flex items-center gap-2 flex-1 mr-2">
                  <input
                    type="text"
                    value={editingCatName}
                    onChange={(e) => setEditingCatName(e.target.value)}
                    className="flex-1 px-2.5 py-1 bg-white border border-emerald-400 rounded-lg text-xs"
                  />
                  <select
                    value={editingCatColor}
                    onChange={(e) => setEditingCatColor(e.target.value)}
                    className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                  >
                    {CATEGORY_COLORS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => handleSaveCategoryEdit(cat.id)}
                    className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                    title="Guardar"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setEditingCatId(null)}
                    className="p-1.5 rounded-lg bg-slate-200 text-slate-700 cursor-pointer"
                    title="Cancelar"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-slate-800">{cat.name}</span>
                    <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                      {cat.service_count ?? 0} prog.
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setEditingCatName(cat.name);
                        setEditingCatColor(cat.color || 'slate');
                      }}
                      className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
                      title="Editar categoría"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteCategory(cat.id)}
                      className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Eliminar categoría"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Monitoring & Sound Alerts */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 mb-4">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Monitoreo & Alertas de Caída</h3>
            <p className="text-xs text-slate-500">
              Controla el intervalo de pings automáticos y alertas sonoras cuando un anillo cambia a rojo.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-3">
              {soundEnabled ? (
                <Volume2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <VolumeX className="w-5 h-5 text-slate-400" />
              )}
              <div>
                <p className="text-xs font-bold text-slate-900">Alerta sonora si un programa cae</p>
                <p className="text-[11px] text-slate-500">
                  Reproduce un sonido de aviso en el navegador cuando se detecta una caída.
                </p>
              </div>
            </div>
            <button
              onClick={onToggleSound}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                soundEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {soundEnabled ? 'Activado' : 'Silenciado'}
            </button>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-3">
              <Clock className="w-5 h-5 text-teal-600" />
              <div>
                <p className="text-xs font-bold text-slate-900">Frecuencia de refresco de interfaz</p>
                <p className="text-[11px] text-slate-500">
                  Cada cuántos segundos consulta el panel al servidor SQLite.
                </p>
              </div>
            </div>
            <select
              value={pingIntervalSec}
              onChange={(e) => onChangePingInterval(Number(e.target.value))}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800"
            >
              <option value={15}>Cada 15s</option>
              <option value={30}>Cada 30s</option>
              <option value={60}>Cada 60s</option>
              <option value={120}>Cada 2m</option>
            </select>
          </div>
        </div>
      </div>

      {/* Database Backup Card */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 mb-4">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Base de Datos SQLite</h3>
            <p className="text-xs text-slate-500">
              Exporta copias de seguridad o reinicia los registros de servicios.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleExportJson}
            disabled={isExporting}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Exportando...' : 'Exportar JSON'}</span>
          </button>

          <button
            onClick={handleDownloadSqlite}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs border border-slate-300 cursor-pointer"
          >
            <Database className="w-4 h-4 text-teal-600" />
            <span>Descargar Backup .sqlite</span>
          </button>

          <button
            onClick={handleWipeServices}
            disabled={isWiping}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs border cursor-pointer transition-colors ${
              confirmWipe
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
            }`}
          >
            <span>{isWiping ? 'Vaciando...' : confirmWipe ? 'Haz clic de nuevo para confirmar' : 'Vaciar Programas'}</span>
          </button>

          <button
            onClick={handleSeedDemo}
            disabled={isSeeding}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 font-semibold text-xs border border-slate-200 cursor-pointer"
          >
            <span>{isSeeding ? 'Cargando...' : 'Cargar Demo'}</span>
          </button>
        </div>

        {statusNotice && (
          <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {statusNotice}
          </div>
        )}
      </div>

      {/* API Keys Card (n8n / External Integrations) */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Claves API de Integración (n8n / Hermes / Webhooks)</h3>
              <p className="text-xs text-slate-500">
                Genera llaves <code>x-launchpad-key</code> para que n8n pueda lanzar flujos A2A, guardar correos y consultar vencimientos legales.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full font-bold">
            {apiKeys.length} clave{apiKeys.length === 1 ? '' : 's'}
          </span>
        </div>

        <form onSubmit={handleCreateApiKey} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Nombre de clave (ej. n8n Automation)..."
            className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900"
          />
          <button
            type="submit"
            disabled={creatingKey}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{creatingKey ? 'Generando...' : 'Generar Clave API'}</span>
          </button>
        </form>

        {apiKeys.length === 0 ? (
          <p className="text-xs text-slate-400">Aún no has generado claves API externas. Crea una arriba para conectarla a n8n.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {apiKeys.map((k) => (
              <div key={k.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900">{k.name}</div>
                  <div className="font-mono text-[11px] text-slate-500 break-all">{k.key}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyApiKey(k.id, k.key)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedKeyId === k.id ? 'Copiada' : 'Copiar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteApiKey(k.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Revocar clave"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Logs Card */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 mb-4">
          <div className="p-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Registro de Auditoría</h3>
            <p className="text-xs text-slate-500">
              Historial de aprobaciones de agentes, sincronizaciones y deploys en Coolify.
            </p>
          </div>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">Sin eventos recientes registrados.</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 mr-2">
                    {log.action}
                  </span>
                  <span className="text-slate-800">{log.details}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                  {new Date(log.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
