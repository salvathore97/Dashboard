import React, { useEffect, useState } from 'react';
import {
  MessageSquare,
  RefreshCw,
  Bot,
  Send,
  Plus,
  Trash2,
  Copy,
  Check,
  Sparkles,
  Lock,
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

export const CrmView: React.FC = () => {
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'open' | 'pending' | 'resolved'>('open');
  const [inboxes, setInboxes] = useState<any[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [selectedConv, setSelectedConv] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Reply & AI controls
  const [replyText, setReplyText] = useState('');
  const [hermesProfile, setHermesProfile] = useState('jorge');
  const [isPrivateNote, setIsPrivateNote] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // New Rule form
  const [ruleName, setRuleName] = useState('');
  const [ruleInboxId, setRuleInboxId] = useState(0);
  const [ruleProfile, setRuleProfile] = useState('default');
  const [rulePrompt, setRulePrompt] = useState('');
  const [rulePrivate, setRulePrivate] = useState(true);

  const loadOverview = async (status = statusFilter) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/crm/chatwoot/overview?status=${status}`);
      if (res.ok) {
        const data = await res.json();
        setConfigured(Boolean(data.configured));
        setInboxes(data.inboxes || []);
        setConversations(data.conversations || []);
        setRules(data.rules || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview(statusFilter);
  }, [statusFilter]);

  const selectConversation = async (conv: any) => {
    setSelectedConv(conv);
    setLoadingMessages(true);
    try {
      const res = await apiFetch(`/api/crm/chatwoot/conversations/${conv.id}/messages`);
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages || []);
      }
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleGenerateWithHermes = async () => {
    if (!selectedConv) return;
    setGeneratingAi(true);
    try {
      const res = await apiFetch(`/api/crm/chatwoot/conversations/${selectedConv.id}/ai-reply`, {
        method: 'POST',
        body: JSON.stringify({
          hermesProfile,
          sendImmediately: false,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.reply) setReplyText(data.reply);
      }
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConv || !replyText.trim()) return;
    setSending(true);
    try {
      const res = await apiFetch(`/api/crm/chatwoot/conversations/${selectedConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: replyText.trim(), isPrivate: isPrivateNote }),
      });
      if (res.ok) {
        setReplyText('');
        await selectConversation(selectedConv);
      }
    } finally {
      setSending(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    const res = await apiFetch('/api/crm/rules', {
      method: 'POST',
      body: JSON.stringify({
        name: ruleName.trim(),
        inbox_id: ruleInboxId,
        hermes_profile: ruleProfile.trim() || 'default',
        system_prompt: rulePrompt.trim(),
        auto_reply: true,
        private_note: rulePrivate,
      }),
    });
    if (res.ok) {
      setRuleName('');
      setRulePrompt('');
      await loadOverview();
    }
  };

  const handleToggleRule = async (rule: any, field: 'enabled' | 'auto_reply' | 'private_note') => {
    const res = await apiFetch(`/api/crm/rules/${rule.id}`, {
      method: 'PUT',
      body: JSON.stringify({ [field]: !rule[field] }),
    });
    if (res.ok) {
      const d = await res.json();
      setRules(d.rules || []);
    }
  };

  const handleDeleteRule = async (id: string) => {
    const res = await apiFetch(`/api/crm/rules/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setRules((prev) => prev.filter((r) => r.id !== id));
    }
  };

  const webhookUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://dashboard.salvathore.lat'}/api/crm/chatwoot/webhook`;

  const copyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  if (!configured && !loading) {
    return (
      <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
        Chatwoot aún no está configurado. Agrégalo en <strong>Bóveda & Conexiones</strong> para activar el CRM.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Webhook Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-600" />
            <span>CRM Chatwoot & Agentes Hermes</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Atiende conversaciones de Chatwoot con tus agentes de Hermes (`default`, `marcos`, `sofia`) o automatiza respuestas por Webhook.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-[11px] font-mono">
          <span className="text-slate-500">Webhook:</span>
          <span className="text-teal-700 font-bold truncate max-w-[220px]">{webhookUrl}</span>
          <button onClick={copyWebhook} className="p-1 rounded hover:bg-slate-100 cursor-pointer" title="Copiar Webhook para Chatwoot">
            {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
          </button>
        </div>
      </div>

      {/* Main Split: Conversations List + Thread */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Conversations List */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col h-[520px] overflow-hidden">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
            <div className="flex items-center gap-1 text-xs">
              {(['open', 'pending', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    statusFilter === st
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'open' ? 'Abiertas' : st === 'pending' ? 'Pendientes' : 'Resueltas'}
                </button>
              ))}
            </div>
            <button onClick={() => loadOverview()} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No hay conversaciones en estado "{statusFilter}".
              </div>
            ) : (
              conversations.map((c) => {
                const contact = c.meta?.sender?.name || `Contacto #${c.id}`;
                const lastMsg = c.messages?.[c.messages.length - 1]?.content || 'Sin mensajes recientes';
                const isSelected = selectedConv?.id === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => selectConversation(c)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors cursor-pointer ${
                      isSelected ? 'bg-emerald-50/70 border-l-4 border-emerald-600' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-bold text-xs text-slate-900 truncate">{contact}</span>
                      <span className="text-[10px] font-mono text-slate-400">#{c.id}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{lastMsg}</p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Conversation Thread & Hermes Assistant */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col h-[520px] overflow-hidden">
          {!selectedConv ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs p-6">
              <MessageSquare className="w-10 h-10 mb-2 opacity-40" />
              <span>Selecciona una conversación de Chatwoot para ver los mensajes y responder con Hermes.</span>
            </div>
          ) : (
            <>
              <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {selectedConv.meta?.sender?.name || `Conversación #${selectedConv.id}`}
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    Inbox #{selectedConv.inbox_id} · Conversación #{selectedConv.id}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={hermesProfile}
                    onChange={(e) => setHermesProfile(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-purple-200 rounded-lg text-xs font-bold text-purple-800"
                  >
                    <option value="jorge">jorge — Operador Chatwoot (Ollama)</option>
                    <option value="lucas">lucas — Soporte al Cliente</option>
                    <option value="sofia">sofia — Secretaría / Router (Ollama)</option>
                    <option value="marcos">marcos — Compras y Cotizaciones (Ollama)</option>
                    <option value="valeria">valeria — Estrategia y Ventas</option>
                    <option value="victor">victor — Finanzas / Facturación</option>
                    <option value="gabriel">gabriel — DevOps & Coolify</option>
                    <option value="alex">alex — Arquitectura & Seguridad</option>
                    <option value="mateo">mateo — Full-Stack GitHub</option>
                    <option value="nicolas">nicolas — Auditor QA</option>
                    <option value="camila">camila — Social & Visuals</option>
                    <option value="elena">elena — Contenido & Hooks</option>
                    <option value="steven">steven — Ghost CMS & Web</option>
                    <option value="daniel">daniel — Logística</option>
                    <option value="rodrigo">rodrigo — Benchmarking</option>
                    <option value="diana">diana — Research</option>
                    <option value="default">default — Principal (Ollama)</option>
                  </select>
                  <button
                    onClick={handleGenerateWithHermes}
                    disabled={generatingAi}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{generatingAi ? 'Pensando...' : 'Sugerir con Hermes'}</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {loadingMessages ? (
                  <div className="py-10 text-center text-xs text-slate-500">Cargando mensajes...</div>
                ) : (
                  messages
                    .filter((m) => m.content)
                    .map((m) => {
                      const isIncoming = m.message_type === 0;
                      return (
                        <div key={m.id} className={`flex flex-col ${isIncoming ? 'items-start' : 'items-end'}`}>
                          <div
                            className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs ${
                              m.private
                                ? 'bg-amber-50 border border-amber-300 text-amber-900'
                                : isIncoming
                                ? 'bg-slate-100 text-slate-900'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {m.private && (
                              <span className="text-[10px] font-mono font-bold uppercase flex items-center gap-1 mb-1 text-amber-700">
                                <Lock className="w-2.5 h-2.5" /> Nota Privada
                              </span>
                            )}
                            <div className="whitespace-pre-wrap">{m.content}</div>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>

              <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Escribe una respuesta o haz clic en 'Sugerir con Hermes'..."
                    className="flex-1 px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isPrivateNote ? 'Guardar Nota' : 'Enviar'}</span>
                  </button>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrivateNote}
                    onChange={(e) => setIsPrivateNote(e.target.checked)}
                    className="rounded"
                  />
                  <span>Enviar como Nota Privada (solo equipo interno)</span>
                </label>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Automation Rules Section */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-purple-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Reglas de Automatización (Webhook Chatwoot → Hermes)</h3>
            <p className="text-xs text-slate-500">
              Cuando Chatwoot envíe un mensaje entrante al Webhook, el agente asignado responderá automáticamente o dejará un borrador como nota privada.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateRule} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
          <input
            type="text"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Nombre regla (ej. Soporte Ventas)"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
          />
          <select
            value={ruleInboxId}
            onChange={(e) => setRuleInboxId(Number(e.target.value))}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
          >
            <option value={0}>Todos los Inboxes</option>
            {inboxes.map((ib) => (
              <option key={ib.id} value={ib.id}>
                {ib.name} (#{ib.id})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={ruleProfile}
            onChange={(e) => setRuleProfile(e.target.value)}
            placeholder="Perfil Hermes (default, marcos, sofia)"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
          />
          <input
            type="text"
            value={rulePrompt}
            onChange={(e) => setRulePrompt(e.target.value)}
            placeholder="Instrucción del agente (opcional)"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
          />
          <button
            type="submit"
            className="flex items-center justify-center gap-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Crear Regla</span>
          </button>
        </form>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={rulePrivate}
            onChange={(e) => setRulePrivate(e.target.checked)}
            className="rounded"
          />
          <span>Por seguridad, publicar respuesta automática como Nota Privada (borrador)</span>
        </label>

        {rules.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
            {rules.map((r) => (
              <div key={r.id} className="p-3 flex items-center justify-between gap-3 flex-wrap bg-white">
                <div>
                  <span className="font-bold text-slate-900">{r.name}</span>
                  <span className="ml-2 text-[11px] font-mono text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full">
                    @{r.hermes_profile}
                  </span>
                  <span className="ml-2 text-[11px] font-mono text-slate-500">
                    {r.inbox_id === 0 ? 'Todos los inboxes' : `Inbox #${r.inbox_id}`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleRule(r, 'private_note')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      r.private_note ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {r.private_note ? 'Nota Privada' : 'Respuesta Pública'}
                  </button>
                  <button
                    onClick={() => handleToggleRule(r, 'enabled')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      r.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {r.enabled ? 'Activa' : 'Pausada'}
                  </button>
                  <button
                    onClick={() => handleDeleteRule(r.id)}
                    className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
