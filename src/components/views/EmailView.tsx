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
  BadgeCheck,
  Pencil,
  Copy,
  Check,
  Save,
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

interface EmailSignature {
  profile: string;
  full_name: string;
  title: string;
  email: string;
  phone: string;
  website: string;
  company_note: string;
  dept_id: string;
  updated_at?: string;
}

const FALLBACK_AGENT_OPTIONS = [
  { id: 'sofia', label: '@sofia — Sofía Rodríguez (Orquestación Central)' },
  { id: 'valeria', label: '@valeria — Valeria Mendoza (02. Ventas)' },
  { id: 'jorge', label: '@jorge — Jorge Luis Castillo (Soporte Print OS)' },
  { id: 'lucas', label: '@lucas — Lucas Peralta (Seguimiento CRM)' },
  { id: 'marcos', label: '@marcos — Marcos Peña (01. Compras)' },
  { id: 'daniel', label: '@daniel — Daniel Jiménez (Proveedores)' },
  { id: 'rodrigo', label: '@rodrigo — Rodrigo Vargas (Logística & Cotizaciones)' },
  { id: 'camila', label: '@camila — Camila Ortiz (03. Marketing)' },
  { id: 'elena', label: '@elena — Elena Navarro (Investigación de Mercado)' },
  { id: 'steven', label: '@steven — Steven Paredes (Redes & Contenido)' },
  { id: 'gabriel', label: '@gabriel — Gabriel Guzmán (04. Sistemas DevOps)' },
  { id: 'alex', label: '@alex — Alex Santana (Arquitectura Cloud)' },
  { id: 'mateo', label: '@mateo — Mateo Reyes (Full-Stack GitHub)' },
  { id: 'nicolas', label: '@nicolas — Nicolás Herrera (QA & Seguridad)' },
  { id: 'victor', label: '@victor — Víctor Almonte (05. Administración & CFO)' },
  { id: 'diana', label: '@diana — Diana Moronta (Auditoría & BI)' },
  { id: 'legal', label: '@legal — Lic. Carolina Mejía (06. Legal RD)' },
];

const SENDER_OPTIONS = [
  'contacto@salvathore.lat',
  'ventas@salvathore.lat',
  'compras@salvathore.lat',
  'legal@salvathore.lat',
  'admin@salvathore.lat',
  'marketing@salvathore.lat',
  'sistemas@salvathore.lat',
  'info@salvathore.lat',
];

function buildSignatureHtml(sig: EmailSignature): string {
  const cleanWeb = (sig.website || 'salvathore.site').replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const webHref = sig.website?.startsWith('http') ? sig.website : `https://${cleanWeb}/`;
  return `<table cellpadding="0" cellspacing="0" border="0" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1e293b; max-width: 580px; margin-top: 16px; border-top: 1px solid #e2e8f0; padding-top: 16px;">
  <tr>
    <td style="vertical-align: middle; padding-right: 16px; width: 76px;">
      <img src="https://dashboard.salvathore.lat/sg-logo.png" alt="Salvathore Group" width="68" height="68" style="display: block; width: 68px; height: 68px; border-radius: 50%; border: 1px solid #e2e8f0; object-fit: cover;" />
    </td>
    <td style="vertical-align: top; border-left: 3px solid #c25e00; padding-left: 16px;">
      <div style="font-size: 16px; font-weight: 800; color: #0f172a; line-height: 1.25;">${sig.full_name}</div>
      <div style="font-size: 13px; font-weight: 700; color: #b45309; margin: 2px 0 8px 0;">${sig.title}</div>
      <div style="font-size: 12px; color: #475569; line-height: 1.65;">
        <div>&#9993;&#65039; E-mail: <a href="mailto:${sig.email}" style="color: #1d4ed8; font-weight: 600; text-decoration: none;">${sig.email}</a></div>
        <div>&#128222; Tel: <a href="tel:${sig.phone.replace(/[^+\d]/g, '')}" style="color: #1d4ed8; font-weight: 600; text-decoration: underline;">${sig.phone}</a></div>
        <div>&#127760; Web: <a href="${webHref}" target="_blank" style="color: #1d4ed8; font-weight: 600; text-decoration: none;">${cleanWeb}</a></div>
      </div>
      <div style="font-size: 11px; font-style: italic; color: #64748b; margin-top: 8px;">&#128274; ${sig.company_note}</div>
    </td>
  </tr>
</table>`;
}

const SignaturePreviewCard: React.FC<{ sig: EmailSignature; compact?: boolean }> = ({ sig, compact }) => {
  const cleanWeb = (sig.website || 'salvathore.site').replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const webHref = sig.website?.startsWith('http') ? sig.website : `https://${cleanWeb}/`;
  return (
    <div className={`bg-white rounded-xl border border-slate-200 ${compact ? 'p-3' : 'p-4'} flex items-center gap-4 shadow-2xs`}>
      <img
        src="/sg-logo.png"
        alt="Salvathore Group"
        className={`${compact ? 'w-12 h-12' : 'w-16 h-16'} rounded-full border border-slate-200 object-cover shrink-0 bg-slate-50`}
      />
      <div className="border-l-[3px] border-[#c25e00] pl-3.5 min-w-0">
        <div className={`${compact ? 'text-sm' : 'text-base'} font-extrabold text-slate-900 leading-tight truncate`}>
          {sig.full_name}
        </div>
        <div className={`${compact ? 'text-[11px]' : 'text-xs'} font-bold text-[#b45309] mb-1.5 truncate`}>
          {sig.title}
        </div>
        <div className="text-[11px] text-slate-600 space-y-0.5 leading-snug">
          <div className="truncate">
            ✉️ E-mail: <a href={`mailto:${sig.email}`} className="text-blue-700 font-semibold hover:underline">{sig.email}</a>
          </div>
          <div className="truncate">
            📞 Tel: <span className="text-blue-700 font-semibold underline">{sig.phone}</span>
          </div>
          <div className="truncate">
            🌐 Web: <a href={webHref} target="_blank" rel="noreferrer" className="text-blue-700 font-semibold hover:underline">{cleanWeb}</a>
          </div>
        </div>
        <div className="text-[10px] italic text-slate-500 mt-1.5 leading-tight">
          🔒 {sig.company_note}
        </div>
      </div>
    </div>
  );
};

export const EmailView: React.FC<{ onOpenConnections?: () => void }> = ({ onOpenConnections }) => {
  const [subTab, setSubTab] = useState<'inbox' | 'signatures'>('inbox');
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [signatures, setSignatures] = useState<EmailSignature[]>([]);
  const [resendConfigured, setResendConfigured] = useState(false);
  const [senderDefault, setSenderDefault] = useState('compras@salvathore.lat');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [draftAgent, setDraftAgent] = useState('valeria');
  const [draftText, setDraftText] = useState('');
  const [replyFrom, setReplyFrom] = useState('ventas@salvathore.lat');
  const [replySubject, setReplySubject] = useState('');
  const [includeSignature, setIncludeSignature] = useState(true);
  const [drafting, setDrafting] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Signature editing state
  const [editingSig, setEditingSig] = useState<EmailSignature | null>(null);
  const [savingSig, setSavingSig] = useState(false);
  const [copiedProfile, setCopiedProfile] = useState<string | null>(null);

  // Compose modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [compMode, setCompMode] = useState<'outbound' | 'inbound_test'>('outbound');
  const [compAgent, setCompAgent] = useState('sofia');
  const [compFrom, setCompFrom] = useState('contacto@salvathore.lat');
  const [compTo, setCompTo] = useState('');
  const [compSubject, setCompSubject] = useState('');
  const [compBody, setCompBody] = useState('');
  const [compIncludeSig, setCompIncludeSig] = useState(true);

  const loadEmails = async () => {
    try {
      const res = await apiFetch('/api/email/messages');
      if (res.ok) {
        const data = await res.json();
        const list: EmailItem[] = data.emails || [];
        setEmails(list);
        if (Array.isArray(data.signatures)) {
          setSignatures(data.signatures);
        }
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

  const getAgentSignature = (profile: string): EmailSignature | undefined =>
    signatures.find((s) => s.profile === profile);

  const agentOptions =
    signatures.length > 0
      ? signatures.map((s) => ({ id: s.profile, label: `@${s.profile} — ${s.full_name} (${s.title})` }))
      : FALLBACK_AGENT_OPTIONS;

  const handleSelectDraftAgent = (profile: string) => {
    setDraftAgent(profile);
    const sig = getAgentSignature(profile);
    if (sig?.email) setReplyFrom(sig.email);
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
          include_signature: includeSignature,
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
            agent_profile: compAgent,
            include_signature: compIncludeSig,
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

  const handleSaveSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSig) return;
    setSavingSig(true);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/email/signatures/${editingSig.profile}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: editingSig.full_name,
          title: editingSig.title,
          email: editingSig.email,
          phone: editingSig.phone,
          website: editingSig.website,
          company_note: editingSig.company_note,
        }),
      });
      const data = await res.json();
      if (res.ok && data.signature) {
        setSignatures((prev) =>
          prev.map((s) => (s.profile === data.signature.profile ? data.signature : s)),
        );
        setNotice(`✅ Firma actualizada para ${data.signature.full_name}`);
        setEditingSig(null);
      } else {
        setNotice(`⚠️ ${data.error || 'No se pudo actualizar la firma'}`);
      }
    } finally {
      setSavingSig(false);
    }
  };

  const handleCopySignatureHtml = async (sig: EmailSignature) => {
    const html = buildSignatureHtml(sig);
    await navigator.clipboard.writeText(html);
    setCopiedProfile(sig.profile);
    setTimeout(() => setCopiedProfile((p) => (p === sig.profile ? null : p)), 2200);
  };

  const activeReplySig = getAgentSignature(draftAgent);
  const activeCompSig = getAgentSignature(compAgent);

  return (
    <div className="space-y-5 pb-20 md:pb-0">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Mail className="w-5 h-5 text-sky-600" />
              <span>Correo & Borradores con Agentes (Cloudflare + Resend)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lee correos recibidos en tu dominio, deja que tus agentes redacten con firma corporativa y aprueba el envío desde <code>@salvathore.lat</code>.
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
                const sofiaSig = getAgentSignature('sofia');
                setCompAgent('sofia');
                setCompFrom(sofiaSig?.email || 'contacto@salvathore.lat');
                setCompIncludeSig(true);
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

        {/* Sub-tabs */}
        <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setSubTab('inbox')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'inbox'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            Bandeja & Borradores ({emails.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('signatures')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'signatures'
                ? 'bg-amber-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <BadgeCheck className="w-3.5 h-3.5" />
            Firmas de Agentes ({signatures.length || 17})
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium">
          {notice}
        </div>
      )}

      {subTab === 'signatures' ? (
        <div className="space-y-4">
          <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-amber-950">
                Plantilla Corporativa Salvathore Group, S.R.L.
              </h3>
              <p className="text-xs text-amber-900/80 mt-0.5">
                Cada agente envía sus correos con su nombre, cargo, correo oficial y firma visual automática al enviar desde Resend.
              </p>
            </div>
            <span className="text-[11px] font-mono bg-white px-2.5 py-1 rounded-lg border border-amber-200 text-amber-900 font-bold">
              {signatures.length} perfiles activos
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {signatures.map((sig) => (
              <div
                key={sig.profile}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold">
                      @{sig.profile}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold uppercase">
                      {sig.dept_id}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopySignatureHtml(sig)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                    >
                      {copiedProfile === sig.profile ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" /> ¡Copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copiar HTML
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingSig({ ...sig })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold"
                    >
                      <Pencil className="w-3 h-3" /> Editar
                    </button>
                  </div>
                </div>

                <SignaturePreviewCard sig={sig} />
              </div>
            ))}
          </div>
        </div>
      ) : (
      /* Split View */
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
                      onChange={(e) => handleSelectDraftAgent(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold max-w-[260px]"
                    >
                      {agentOptions.map((a) => (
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
                      {Array.from(new Set([senderDefault, replyFrom, ...SENDER_OPTIONS])).map((s) => (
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

                {/* Live signature preview */}
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeSignature}
                      onChange={(e) => setIncludeSignature(e.target.checked)}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    Incluir firma corporativa de {activeReplySig?.full_name || `@${draftAgent}`} al enviar
                  </label>
                  {includeSignature && activeReplySig && (
                    <SignaturePreviewCard sig={activeReplySig} compact />
                  )}
                </div>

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
      )}

      {/* Edit Signature Modal */}
      {editingSig && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 border border-slate-200 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                Editar Firma — @{editingSig.profile}
              </h3>
              <button onClick={() => setEditingSig(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <SignaturePreviewCard sig={editingSig} compact />
            <form onSubmit={handleSaveSignature} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Nombre completo</label>
                  <input
                    type="text"
                    required
                    value={editingSig.full_name}
                    onChange={(e) => setEditingSig({ ...editingSig, full_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Cargo / Posición</label>
                  <input
                    type="text"
                    required
                    value={editingSig.title}
                    onChange={(e) => setEditingSig({ ...editingSig, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">E-mail corporativo</label>
                  <input
                    type="email"
                    required
                    value={editingSig.email}
                    onChange={(e) => setEditingSig({ ...editingSig, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Teléfono</label>
                  <input
                    type="text"
                    required
                    value={editingSig.phone}
                    onChange={(e) => setEditingSig({ ...editingSig, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Sitio Web</label>
                <input
                  type="text"
                  required
                  value={editingSig.website}
                  onChange={(e) => setEditingSig({ ...editingSig, website: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Nota legal / confidencialidad</label>
                <textarea
                  rows={2}
                  required
                  value={editingSig.company_note}
                  onChange={(e) => setEditingSig({ ...editingSig, company_note: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSig(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingSig}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingSig ? 'Guardando...' : 'Guardar Firma'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Compose / Simulate Modal */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                {compMode === 'outbound' ? 'Nuevo Correo (Resend @salvathore.lat)' : 'Simular Correo Entrante'}
              </h3>
              <button onClick={() => setComposeOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleComposeSubmit} className="space-y-3 text-xs">
              {compMode === 'outbound' && (
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Firmar como agente</label>
                  <select
                    value={compAgent}
                    onChange={(e) => {
                      const p = e.target.value;
                      setCompAgent(p);
                      const sig = getAgentSignature(p);
                      if (sig?.email) setCompFrom(sig.email);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    {agentOptions.map((a) => (
                      <option key={a.id} value={a.id}>{a.label}</option>
                    ))}
                  </select>
                </div>
              )}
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
              {compMode === 'outbound' && (
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={compIncludeSig}
                      onChange={(e) => setCompIncludeSig(e.target.checked)}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    Adjuntar firma corporativa
                  </label>
                  {compIncludeSig && activeCompSig && (
                    <SignaturePreviewCard sig={activeCompSig} compact />
                  )}
                </div>
              )}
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
