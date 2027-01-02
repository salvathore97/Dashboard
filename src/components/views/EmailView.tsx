import React, { useEffect, useState } from 'react';
import {
  Mail,
  Send,
  Sparkles,
  RefreshCw,
  Trash2,
  Plus,
  Bot,
  CheckCircle2,
  Inbox,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

interface EmailItem {
  id: string;
  direction: 'inbound' | 'outbound';
  from_email: string;
  to_email: string;
  subject: string;
  body_text: string;
  dept_id: string;
  agent_profile: string;
  ai_draft: string;
  status: 'unread' | 'drafting' | 'draft_ready' | 'sent' | 'error';
  resend_id: string;
  approved_by: string;
  created_at: string;
}

const AGENT_OPTIONS = [
  { id: 'valeria', label: '@valeria (02. Ventas)' },
  { id: 'marcos', label: '@marcos (01. Compras)' },
  { id: 'legal', label: '@legal (06. Legal RD)' },
  { id: 'victor', label: '@victor (05. Administración)' },
  { id: 'camila', label: '@camila (03. Marketing)' },
  { id: 'gabriel', label: '@gabriel (04. Sistemas)' },
  { id: 'jorge', label: '@jorge (Soporte Print OS)' },
];

const SENDER_OPTIONS = [
  'ventas@salvathore.lat',
  'compras@salvathore.lat',
  'legal@salvathore.lat',
  'admin@salvathore.lat',
  'info@salvathore.lat',
];

export const EmailView: React.FC<{ onOpenConnections?: () => void }> = ({ onOpenConnections }) => {
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [resendConfigured, setResendConfigured] = useState(false);
  const [senderDefault, setSenderDefault] = useState('compras@salvathore.lat');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [draftAgent, setDraftAgent] = useState('valeria');
  const [draftText, setDraftText] = useState('');
  const [replyFrom, setReplyFrom] = useState('ventas@salvathore.lat');
  const [replySubject, setReplySubject] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Compose modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [compMode, setCompMode] = useState<'outbound' | 'inbound_test'>('outbound');
  const [compFrom, setCompFrom] = useState('ventas@salvathore.lat');
  const [compTo, setCompTo] = useState('');
  const [compSubject, setCompSubject] = useState('');
  const [compBody, setCompBody] = useState('');

  const loadEmails = async () => {
    try {
      const res = await apiFetch('/api/email/messages');
      if (res.ok) {
        const data = await res.json();
        const list: EmailItem[] = data.emails || [];
        setEmails(list);
        setResendConfigured(Boolean(data.resendConfigured));
        if (data.senderDefault) setSenderDefault(data.senderDefault);
        if (!selectedId && list.length > 0) {
          selectEmail(list[0]);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const selectEmail = (em: EmailItem) => {
    setSelectedId(em.id);
    setDraftAgent(em.agent_profile || 'valeria');
    setDraftText(em.ai_draft || '');
    setReplySubject(em.subject.startsWith('Re:') ? em.subject : `Re: ${em.subject}`);
    if (em.to_email && em.to_email.includes('@salvathore.lat')) {
      setReplyFrom(em.to_email);
    } else {
      setReplyFrom(senderDefault);
    }
    setNotice(null);
  };

  useEffect(() => {
    loadEmails();
    const t = setInterval(loadEmails, 7000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = emails.find((e) => e.id === selectedId) || null;

  const handleGenerateDraft = async () => {
    if (!selected) return;
    setDrafting(true);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/email/messages/${selected.id}/draft`, {
        method: 'POST',
        body: JSON.stringify({ agent_profile: draftAgent }),
      });
      const data = await res.json();
      if (res.ok && data.email) {
        setDraftText(data.email.ai_draft || '');
        setEmails((prev) => prev.map((x) => (x.id === selected.id ? data.email : x)));
      } else {
        setNotice(`⚠️ ${data.error || 'Error redactando borrador'}`);
      }
    } finally {
      setDrafting(false);
    }
  };

  const handleSendReply = async () => {
    if (!selected || !draftText.trim()) return;
    setSending(true);
    setNotice(null);
    try {
      const targetTo = selected.direction === 'inbound' ? selected.from_email : selected.to_email;
      const res = await apiFetch(`/api/email/messages/${selected.id}/send`, {
        method: 'POST',
        body: JSON.stringify({
          from_email: replyFrom,
          to_email: targetTo,
          subject: replySubject || `Re: ${selected.subject}`,
          body_text: draftText,
          agent_profile: draftAgent,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setNotice(`✅ Enviado por Resend (ID: ${data.resend_id})`);
        await loadEmails();
      } else {
        setNotice(`⚠️ ${data.error || 'Error enviando con Resend'}`);
      }
    } finally {
      setSending(false);
    }
  };

  const handleComposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compTo.trim() || !compSubject.trim() || !compBody.trim()) return;
    setSending(true);
    try {
      if (compMode === 'outbound') {
        const res = await apiFetch('/api/email/messages/direct/send', {
          method: 'POST',
          body: JSON.stringify({
            from_email: compFrom,
            to_email: compTo.trim(),
            subject: compSubject.trim(),
            body_text: compBody.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setNotice(`⚠️ ${data.error || 'Error enviando correo'}`);
          return;
        }
        setNotice(`✅ Correo enviado via Resend (${data.resend_id})`);
      } else {
        await apiFetch('/api/email/messages', {
          method: 'POST',
          body: JSON.stringify({
            from_email: compFrom,
            to_email: compTo.trim(),
            subject: compSubject.trim(),
            body_text: compBody.trim(),
            direction: 'inbound',
            autoDraft: true,
          }),
        });
      }
      setComposeOpen(false);
      setCompTo('');
      setCompSubject('');
      setCompBody('');
      await loadEmails();
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/email/messages/${id}`, { method: 'DELETE' });
    if (selectedId === id) setSelectedId(null);
    await loadEmails();
  };

  return (
    <div className="space-y-5 pb-20 md:pb-0">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Mail className="w-5 h-5 text-sky-600" />
            <span>Correo & Borradores con Agentes (Cloudflare + Resend)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lee correos recibidos en tu dominio, deja que tus agentes redacten borradores y aprueba el envío oficial desde <code>@salvathore.lat</code>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {resendConfigured ? (
            <span className="px-3 py-1 rounded-full text-xs font-mono font-bold border bg-emerald-50 text-emerald-700 border-emerald-200">
              Resend Envío: ● Activo
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenConnections}
              className="px-3 py-1 rounded-full text-xs font-mono font-bold border bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300 cursor-pointer"
            >
              Resend Envío: ○ Configurar en Bóveda →
            </button>
          )}
          <button
            onClick={() => {
              setCompMode('outbound');
              setCompFrom(senderDefault);
              setComposeOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Redactar
          </button>
          <button
            onClick={loadEmails}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Actualizar"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium">
          {notice}
        </div>
      )}

      {/* Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs space-y-2 max-h-[650px] overflow-y-auto">
          {emails.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400 space-y-2">
              <Inbox className="w-8 h-8 mx-auto text-slate-300" />
              <p>Aún no hay correos en esta bandeja.</p>
              <button
                onClick={() => {
                  setCompMode('inbound_test');
                  setCompFrom('cliente@empresa.do');
                  setCompTo('ventas@salvathore.lat');
                  setCompSubject('Cotización 50 computadoras');
                  setCompBody('Hola, necesitamos cotización formal de 50 laptops con entrega en Santo Domingo.');
                  setComposeOpen(true);
                }}
                className="text-indigo-600 font-bold hover:underline"
              >
                + Simular correo entrante para probar agente
              </button>
            </div>
          ) : (
            emails.map((em) => (
              <button
                key={em.id}
                onClick={() => selectEmail(em)}
                className={`w-full text-left p-3 rounded-xl border transition-all space-y-1 ${
                  selectedId === em.id
                    ? 'border-sky-500 bg-sky-50/50 ring-2 ring-sky-500/15'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-900 truncate">
                    {em.direction === 'inbound' ? em.from_email : `Para: ${em.to_email}`}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                      em.status === 'sent'
                        ? 'bg-emerald-50 text-emerald-700'
                        : em.status === 'draft_ready'
                          ? 'bg-indigo-50 text-indigo-700'
                          : em.status === 'drafting'
                            ? 'bg-sky-50 text-sky-700'
                            : em.status === 'error'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {em.status === 'sent'
                      ? 'Enviado'
                      : em.status === 'draft_ready'
                        ? 'Borrador IA'
                        : em.status === 'drafting'
                          ? 'Redactando...'
                          : em.status === 'error'
                            ? 'Error IA'
                            : 'Nuevo'}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-800 truncate">{em.subject}</div>
                <div className="text-[11px] text-slate-500 truncate">{em.body_text}</div>
              </button>
            ))
          )}
        </div>

        {/* Right Detail & AI Drafter */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          {!selected ? (
            <div className="py-20 text-center text-xs text-slate-400">
              Selecciona un correo de la izquierda para leerlo y redactar respuesta con un agente.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">{selected.subject}</h3>
                  <div className="text-xs text-slate-500 mt-1 space-x-2">
                    <span><strong>De:</strong> {selected.from_email}</span>
                    <span>·</span>
                    <span><strong>Para:</strong> {selected.to_email}</span>
                    <span>·</span>
                    <span>{new Date(selected.created_at).toLocaleString()}</span>
                  </div>
                </div>
                <button
                  onClick={() => handleDelete(selected.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                  title="Eliminar"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap max-h-56 overflow-y-auto">
                {selected.body_text}
              </div>

              {/* Agent Drafting Controls */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <Bot className="w-4 h-4 text-emerald-600" />
                    <span>Borrador / Respuesta por Resend</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <select
                      value={draftAgent}
                      onChange={(e) => setDraftAgent(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                    >
                      {AGENT_OPTIONS.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleGenerateDraft}
                      disabled={drafting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {drafting ? 'Redactando...' : 'Redactar con Agente'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Responder desde</label>
                    <select
                      value={replyFrom}
                      onChange={(e) => setReplyFrom(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
                    >
                      {Array.from(new Set([senderDefault, ...SENDER_OPTIONS])).map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Asunto de respuesta</label>
                    <input
                      type="text"
                      value={replySubject}
                      onChange={(e) => setReplySubject(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                </div>

                <textarea
                  rows={6}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder="Haz clic en 'Redactar con Agente' o escribe aquí la respuesta..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs leading-relaxed"
                />

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {selected.status === 'sent' && selected.resend_id && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" /> Enviado por {selected.approved_by} ({selected.resend_id})
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleSendReply}
                    disabled={sending || !draftText.trim() || !resendConfigured}
                    className="ml-auto inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sending ? 'Enviando...' : 'Aprobar y Enviar por Resend'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Compose / Simulate Modal */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                {compMode === 'outbound' ? 'Nuevo Correo (Resend @salvathore.lat)' : 'Simular Correo Entrante'}
              </h3>
              <button onClick={() => setComposeOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleComposeSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-600 block mb-1">De</label>
                <input
                  type="email"
                  required
                  value={compFrom}
                  onChange={(e) => setCompFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Para</label>
                <input
                  type="email"
                  required
                  value={compTo}
                  onChange={(e) => setCompTo(e.target.value)}
                  placeholder="cliente@empresa.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Asunto</label>
                <input
                  type="text"
                  required
                  value={compSubject}
                  onChange={(e) => setCompSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Mensaje</label>
                <textarea
                  rows={5}
                  required
                  value={compBody}
                  onChange={(e) => setCompBody(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  {sending ? 'Procesando...' : compMode === 'outbound' ? 'Enviar por Resend' : 'Guardar y Redactar IA'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
