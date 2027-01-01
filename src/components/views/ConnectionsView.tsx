import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  Plus,
  ShieldCheck,
  RefreshCw,
  Trash2,
  Pencil,
  CheckCircle2,
  AlertTriangle,
  Bot,
  Server,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

interface SafeConnection {
  id: string;
  name: string;
  type: string;
  base_url: string;
  model: string;
  has_secret: boolean;
  secret_hint: string;
  enabled: boolean;
  last_status: string;
  last_checked_at: string | null;
}

const CONNECTION_TYPES = [
  { id: 'ollama', label: 'Ollama (Local / Homelab)', defaultUrl: 'http://localhost:11434', defaultModel: 'llama3.1' },
  { id: 'hermes', label: 'Hermes Agent (API Server)', defaultUrl: 'https://api-hermes.salvathore.lat', defaultModel: 'hermes-agent' },
  { id: 'deskrpg', label: 'DeskRPG (Oficina Agentes)', defaultUrl: 'https://office.salvathore.lat', defaultModel: '' },
  { id: 'openrouter', label: 'OpenRouter API', defaultUrl: 'https://openrouter.ai/api/v1', defaultModel: 'openai/gpt-4o-mini' },
  { id: 'openai', label: 'OpenAI API', defaultUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o-mini' },
  { id: 'anthropic', label: 'Anthropic Claude', defaultUrl: 'https://api.anthropic.com', defaultModel: 'claude-3-5-sonnet-latest' },
  { id: 'gemini', label: 'Google Gemini API', defaultUrl: 'https://generativelanguage.googleapis.com', defaultModel: 'gemini-2.5-flash' },
  { id: 'chatwoot', label: 'Chatwoot CRM', defaultUrl: 'https://chatwoot.salvathore.lat', defaultModel: '1' },
  { id: 'apify', label: 'Apify (Amazon / AliExpress)', defaultUrl: 'https://api.apify.com', defaultModel: 'junglee~free-amazon-product-scraper|epctex~aliexpress-scraper' },
  { id: 'erp_company_api', label: 'ERP Empresa (API/MCP Solo Lectura sg_live_*)', defaultUrl: 'https://ai.salvathore.lat/mcp', defaultModel: 'read-only' },
  { id: 'erp_insforge', label: 'ERP Facturación Admin (InsForge)', defaultUrl: 'https://bdai.salvathore.lat', defaultModel: '1' },
  { id: 'n8n', label: 'n8n Automatizaciones', defaultUrl: 'https://n8n.salvathore.lat', defaultModel: '' },
  { id: 'resend', label: 'Resend Email API', defaultUrl: 'https://api.resend.com', defaultModel: 'compras@salvathore.lat' },
  { id: 'coolify', label: 'Servidor Coolify', defaultUrl: 'https://coolify2.salvathore.lat', defaultModel: '' },
  { id: 'custom', label: 'API / Servicio Personalizado', defaultUrl: '', defaultModel: '' },
];

export const ConnectionsView: React.FC = () => {
  const [connections, setConnections] = useState<SafeConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<SafeConnection | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('ollama');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [secret, setSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [customModelMode, setCustomModelMode] = useState(false);

  const fetchModelsForModal = async (targetType: string, targetUrl: string, connId?: string, targetSecret?: string) => {
    if (!['ollama', 'hermes', 'openrouter', 'openai', 'anthropic', 'gemini'].includes(targetType)) {
      setDiscoveredModels([]);
      return;
    }
    setLoadingModels(true);
    try {
      const res = await apiFetch('/api/vault/discover-models', {
        method: 'POST',
        body: JSON.stringify({
          id: connId,
          type: targetType,
          base_url: targetUrl,
          secret: targetSecret || undefined,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setDiscoveredModels(Array.isArray(data.models) ? data.models : []);
      }
    } catch {
      /* ignore */
    } finally {
      setLoadingModels(false);
    }
  };

  const loadConnections = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/vault/connections');
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setConnections(data.connections || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConnections();
  }, []);

  const openCreateModal = (presetType = 'ollama') => {
    const preset = CONNECTION_TYPES.find((t) => t.id === presetType) || CONNECTION_TYPES[0];
    setEditing(null);
    setName('');
    setType(preset.id);
    setBaseUrl(preset.defaultUrl);
    setModel(preset.defaultModel);
    setSecret('');
    setCustomModelMode(false);
    setIsModalOpen(true);
    fetchModelsForModal(preset.id, preset.defaultUrl);
  };

  const openEditModal = (c: SafeConnection) => {
    setEditing(c);
    setName(c.name);
    setType(c.type);
    setBaseUrl(c.base_url);
    setModel(c.model);
    setSecret(''); // Never pre-fill encrypted secret
    setCustomModelMode(false);
    setIsModalOpen(true);
    fetchModelsForModal(c.type, c.base_url, c.id);
  };

  const handleTypeChange = (nextType: string) => {
    setType(nextType);
    setCustomModelMode(false);
    if (!editing) {
      const preset = CONNECTION_TYPES.find((t) => t.id === nextType);
      if (preset) {
        setBaseUrl(preset.defaultUrl);
        setModel(preset.defaultModel);
        fetchModelsForModal(nextType, preset.defaultUrl);
        return;
      }
    }
    fetchModelsForModal(nextType, baseUrl, editing?.id, secret);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const endpoint = editing ? `/api/vault/connections/${editing.id}` : '/api/vault/connections';
      const method = editing ? 'PUT' : 'POST';
      const payload: any = {
        name: name.trim(),
        type,
        base_url: baseUrl.trim(),
        model: model.trim(),
      };
      if (secret.trim()) {
        payload.secret = secret.trim();
      }
      const res = await apiFetch(endpoint, { method, body: JSON.stringify(payload) });
      if (res.ok) {
        setIsModalOpen(false);
        setNotice(editing ? 'Conexión actualizada en bóveda cifrada.' : 'Conexión guardada y cifrada con AES-256-GCM.');
        await loadConnections();
      } else {
        const d = await res.json().catch(() => ({}));
        setNotice(d.error || 'Error al guardar conexión');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/vault/connections/${id}/test`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      setNotice(data.ok ? `✅ Conexión exitosa: ${data.detail}` : `❌ Error: ${data.detail || 'No responde'}`);
      await loadConnections();
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await apiFetch(`/api/vault/connections/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setConnections((prev) => prev.filter((c) => c.id !== id));
      setNotice('Conexión eliminada de la bóveda.');
    }
  };

  if (forbidden) {
    return (
      <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
        Solo los usuarios con rol <strong>admin</strong> pueden administrar la Bóveda de Conexiones y API Keys.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-emerald-600" />
            <span>Bóveda Cifrada & Conexiones IA</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              Todas las API keys se cifran con AES-256-GCM en el backend y nunca se devuelven al navegador.
            </span>
          </p>
        </div>

        <button
          onClick={() => openCreateModal('ollama')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Nueva Conexión</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center text-slate-500 text-xs">
          <RefreshCw className="w-6 h-6 animate-spin text-emerald-600 mb-2" />
          <span>Cargando bóveda...</span>
        </div>
      ) : connections.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white border border-dashed border-slate-300 text-center space-y-3">
          <Sparkles className="w-10 h-10 text-emerald-600 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900">Tu Bóveda Central está lista</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Agrega tus conexiones de Ollama, Hermes Agent, DeskRPG, OpenRouter o Coolify para controlar todo desde un solo lugar.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              onClick={() => openCreateModal('ollama')}
              className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-semibold cursor-pointer"
            >
              + Ollama
            </button>
            <button
              onClick={() => openCreateModal('hermes')}
              className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold cursor-pointer"
            >
              + Hermes Agent
            </button>
            <button
              onClick={() => openCreateModal('deskrpg')}
              className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-semibold cursor-pointer"
            >
              + DeskRPG
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {connections.map((c) => {
            const isConnected = c.last_status === 'connected';
            const isErr = c.last_status === 'error';
            return (
              <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-slate-100 text-slate-700">
                        {c.type === 'coolify' ? <Server className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{c.name}</h3>
                        <span className="text-[10px] font-mono uppercase font-bold text-slate-500">
                          {c.type}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        isConnected
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : isErr
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isConnected ? <CheckCircle2 className="w-3 h-3" /> : isErr ? <AlertTriangle className="w-3 h-3" /> : null}
                      {isConnected ? 'Conectado' : isErr ? 'Error' : 'Sin probar'}
                    </span>
                  </div>

                  <div className="space-y-1 text-[11px] font-mono text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    {c.base_url && <div className="truncate">URL: {c.base_url}</div>}
                    {c.model && <div className="truncate">Modelo: {c.model}</div>}
                    <div>
                      Clave:{' '}
                      {c.has_secret ? (
                        <span className="text-emerald-700 font-bold">{c.secret_hint} (cifrada)</span>
                      ) : (
                        <span className="text-slate-400">Sin clave</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => handleTest(c.id)}
                    disabled={testingId === c.id}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-emerald-600 text-slate-700 hover:text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingId === c.id ? 'animate-spin' : ''}`} />
                    <span>Probar</span>
                  </button>
                  <button
                    onClick={() => openEditModal(c)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                    title="Editar"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(c.id)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                    title="Eliminar"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Add / Edit Connection */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h3 className="text-base font-extrabold text-slate-950">
                {editing ? 'Editar Conexión' : 'Nueva Conexión en Bóveda'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipo *</label>
                <select
                  value={type}
                  onChange={(e) => handleTypeChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                >
                  {CONNECTION_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Hermes Office, Ollama Homelab, OpenRouter..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">URL Base</label>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              {['ollama', 'hermes', 'openrouter', 'openai', 'anthropic', 'gemini', 'resend'].includes(type) && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">
                      {type === 'resend' ? 'Correo Remitente (opcional)' : 'Modelo'}
                    </label>
                    {type !== 'resend' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fetchModelsForModal(type, baseUrl, editing?.id, secret)}
                          disabled={loadingModels}
                          className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1"
                        >
                          <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                          {loadingModels ? 'Cargando...' : 'Cargar modelos'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomModelMode(!customModelMode)}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline"
                        >
                          {customModelMode ? 'Usar lista' : 'Escribir manual'}
                        </button>
                      </div>
                    )}
                  </div>
                  {type !== 'resend' && !customModelMode && (discoveredModels.length > 0 || model) ? (
                    <select
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                    >
                      <option value="">-- Selecciona un modelo --</option>
                      {Array.from(new Set([...(model ? [model] : []), ...discoveredModels])).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={type === 'resend' ? 'compras@salvathore.lat' : 'llama3.1, gemini-2.5-flash...'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                    />
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  API Key / Token {editing?.has_secret ? '(dejar vacío para mantener la actual)' : ''}
                </label>
                <input
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={editing?.has_secret ? '••••••••••••' : 'Pega tu clave aquí (se cifrará)'}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Cifrando...' : 'Guardar en Bóveda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
