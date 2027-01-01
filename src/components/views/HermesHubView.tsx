import React, { useState, useRef, useEffect } from 'react';
import { Bot, Send, Terminal, Sparkles, CheckCircle2, ExternalLink } from 'lucide-react';
import { AiChatMessage, ServiceItem } from '../../types';
import { apiFetch } from '../../utils/api';

interface HermesHubViewProps {
  services: ServiceItem[];
  onRefreshServices: () => Promise<void>;
}

export const HermesHubView: React.FC<HermesHubViewProps> = ({ services, onRefreshServices }) => {
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'hub-msg-1',
      role: 'assistant',
      content: `¡Bienvenido al centro de mando de Launchpad AI (Ollama)!
Aquí puedo ayudarte con:
1. Auditorías de estabilidad en vivo.
2. Añadir y verificar URLs directamente en tu base de datos SQLite.
3. Consultar el estado y latencia de tus programas.`,
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [ollamaConnected, setOllamaConnected] = useState<boolean>(false);
  const [ollamaModel, setOllamaModel] = useState<string>('Ollama');
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [agents, setAgents] = useState<Array<{ id: string; name: string; type: string; model?: string; url?: string }>>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('ollama-default');
  const [discoveredHubModels, setDiscoveredHubModels] = useState<string[]>([]);
  const [modelOverride, setModelOverride] = useState<string>('');
  const [temperature, setTemperature] = useState<number>(0.7);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    apiFetch('/api/ai/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setOllamaConnected(Boolean(data.connected));
          if (data.model) setOllamaModel(data.model);
        }
      })
      .catch(() => {});

    apiFetch('/api/ai/ollama-models')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.models)) setOllamaModels(data.models);
      })
      .catch(() => {});

    apiFetch('/api/ai/agents')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.agents)) {
          setAgents(data.agents);
          const firstOllama = data.agents.find((a: any) => a.type === 'ollama');
          const firstChat = firstOllama || data.agents.find((a: any) => a.type !== 'deskrpg');
          if (firstChat) {
            setSelectedAgentId(firstChat.id);
            setModelOverride(firstChat.model || '');
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const active = agents.find((a) => a.id === selectedAgentId);
    if (!active) return;
    apiFetch('/api/vault/discover-models', {
      method: 'POST',
      body: JSON.stringify({
        id: active.id !== 'ollama-default' ? active.id : undefined,
        type: active.type,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.models)) setDiscoveredHubModels(d.models);
      })
      .catch(() => {});
  }, [selectedAgentId, agents]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text || loading) return;

    const userMsg: AiChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const historyForApi = messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await apiFetch('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          history: historyForApi,
          targetId: selectedAgentId,
          modelOverride: modelOverride.trim() || undefined,
          temperature,
        }),
      }).catch(() => null);

      if (!res || !res.ok) {
        throw new Error('Servidor temporalmente no disponible');
      }

      const data = await res.json().catch(() => ({ reply: 'No se pudo leer la respuesta' }));

      const botMsg: AiChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        timestamp: new Date().toLocaleTimeString(),
        provider: data.provider,
        toolResults: data.toolResults || [],
      };

      setMessages((prev) => [...prev, botMsg]);
      if (data.toolResults && data.toolResults.length > 0) {
        await onRefreshServices();
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-err-${Date.now()}`,
          role: 'assistant',
          content: `Error al comunicar con Launchpad AI: ${err?.message || 'Error de conexión'}.`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Bot className="w-5 h-5 text-purple-600" />
            <span>Launchpad AI Hub // Multi-Agente</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Conversa con Ollama, Hermes Agent u otros motores configurados en tu Bóveda Cifrada.
          </p>
        </div>

        {/* Agent Selector + DeskRPG Shortcut */}
        <div className="flex items-center gap-2 flex-wrap">
          {agents.filter((a) => a.type !== 'deskrpg').length > 0 && (
            <select
              value={selectedAgentId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedAgentId(nextId);
                const found = agents.find((a) => a.id === nextId);
                setModelOverride(found?.model || '');
              }}
              className="px-3 py-2 bg-white border border-purple-200 rounded-xl text-xs font-bold text-purple-900 shadow-2xs"
            >
              {agents
                .filter((a) => a.type !== 'deskrpg')
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    🤖 {a.name} {a.model ? `(${a.model})` : ''}
                  </option>
                ))}
            </select>
          )}
          {agents
            .filter((a) => a.type === 'deskrpg' && a.url)
            .map((d) => (
              <a
                key={d.id}
                href={d.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold"
              >
                <span>Abrir {d.name}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chat Interface (2 Columns) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col h-[580px] overflow-hidden">
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1 shrink-0">
              <Sparkles className="w-3 h-3 text-purple-600" />
              Acciones Rápidas:
            </span>
            <button
              onClick={() => handleSendMessage('Haz una auditoría completa de todos mis servicios y dime si alguno falla')}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-purple-50 text-purple-700 border border-purple-200 text-xs font-medium shrink-0 cursor-pointer"
            >
              Auditoría General
            </button>
            <button
              onClick={() => handleSendMessage('¿Cuál es la latencia promedio y qué servicio es más lento?')}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium shrink-0 cursor-pointer"
            >
              Reporte de Latencia
            </button>
            <button
              onClick={() => handleSendMessage('Ejecuta un ping de verificación a todos los servicios ahora')}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium shrink-0 cursor-pointer"
            >
              Ping a Todos
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-emerald-600 text-white font-medium rounded-tr-sm shadow-xs'
                      : 'bg-slate-50 text-slate-800 border border-slate-200 rounded-tl-sm shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-1 text-[10px] opacity-70 font-mono">
                    {m.role === 'assistant' ? (
                      <>
                        <Bot className="w-3 h-3 text-purple-600" />
                        <span className="font-semibold text-slate-700">Launchpad AI</span>
                      </>
                    ) : (
                      <span>Tú</span>
                    )}
                    <span>·</span>
                    <span>{m.timestamp}</span>
                  </div>
                  <div className="whitespace-pre-wrap">{m.content}</div>
                </div>

                {m.toolResults && m.toolResults.length > 0 && (
                  <div className="mt-2 max-w-[85%] w-full space-y-1.5">
                    {m.toolResults.map((tr, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-slate-50 border border-purple-200 text-[11px] font-mono text-slate-700 flex items-start gap-2 shadow-2xs"
                      >
                        <Terminal className="w-3.5 h-3.5 text-purple-600 mt-0.5 shrink-0" />
                        <div className="overflow-hidden w-full">
                          <span className="font-bold text-purple-700 block">
                            Tool: {tr.tool}()
                          </span>
                          <span className="text-slate-500 text-[10px] block truncate">
                            {JSON.stringify(tr.result)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-purple-600 font-mono">
                <Bot className="w-4 h-4 animate-bounce" />
                <span>Launchpad AI ejecutando herramientas sobre SQLite...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="p-3 bg-slate-50 border-t border-slate-200">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Pídele a Launchpad AI: 'Agrega https://...' o '¿Qué páginas están lentas?'"
                className="flex-1 px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 shadow-2xs"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="p-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-medium transition-all shadow-xs cursor-pointer disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Status & Parameters Column (1 Column) */}
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Parámetros del Chat</h3>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Modelo activo
                </label>
                {(() => {
                  const activeAgent = agents.find((a) => a.id === selectedAgentId);
                  const list =
                    activeAgent?.type === 'ollama' && ollamaModels.length > 0
                      ? Array.from(new Set([...ollamaModels, ...discoveredHubModels]))
                      : discoveredHubModels;
                  if (list.length > 0) {
                    const current = modelOverride || activeAgent?.model || list[0];
                    const merged = Array.from(new Set([...(current ? [current] : []), ...list]));
                    return (
                      <select
                        value={current}
                        onChange={(e) => setModelOverride(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                      >
                        {merged.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    );
                  }
                  return (
                    <input
                      type="text"
                      value={modelOverride}
                      onChange={(e) => setModelOverride(e.target.value)}
                      placeholder={activeAgent?.model || ollamaModel}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                    />
                  );
                })()}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Temperatura ({temperature})
                </label>
                <select
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                >
                  <option value={0.2}>0.2 — Preciso / Técnico</option>
                  <option value={0.7}>0.7 — Balanceado</option>
                  <option value={1.0}>1.0 — Creativo</option>
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Estado del Agente</span>
              </h3>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                  ollamaConnected
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                {ollamaConnected ? 'Ollama Conectado' : 'Modo Local'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              Las credenciales se gestionan cifradas en la Bóveda del backend.
            </p>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between p-2 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-slate-500">Motor:</span>
                <span className="font-bold text-slate-800 truncate max-w-[140px]">
                  {agents.find((a) => a.id === selectedAgentId)?.name || 'Ollama'}
                </span>
              </div>
              <div className="flex justify-between p-2 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-slate-500">Modelo:</span>
                <span className="font-bold text-slate-800">{modelOverride || ollamaModel}</span>
              </div>
              <div className="flex justify-between p-2 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-slate-500">Programas:</span>
                <span className="font-bold text-emerald-700">{services.length} registrados</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
