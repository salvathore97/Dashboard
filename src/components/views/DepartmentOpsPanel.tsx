import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Send,
  Plus,
  Trash2,
  Printer,
  Sparkles,
  Copy,
  Check,
  ShieldAlert,
  Download,
  RefreshCw,
  CreditCard,
  Upload,
  FileText,
  Play,
  Database,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { SidebarTab } from '../../types';

interface DepartmentOpsPanelProps {
  policyId: string;
  onSendToAgentChat?: (prompt: string) => void;
  onNavigateTab: (tab: SidebarTab) => void;
}

export const DepartmentOpsPanel: React.FC<DepartmentOpsPanelProps> = ({
  policyId,
  onSendToAgentChat,
  onNavigateTab,
}) => {
  const [notice, setNotice] = useState<string | null>(null);

  // ==================== 02. VENTAS ====================
  const [quotes, setQuotes] = useState<any[]>([]);
  const [erpProducts, setErpProducts] = useState<any[]>([]);
  const [erpEmpresaNombre, setErpEmpresaNombre] = useState<string>('');
  const [qClientName, setQClientName] = useState('');
  const [qClientEmail, setQClientEmail] = useState('');
  const [qClientRnc, setQClientRnc] = useState('');
  const [qApplyItbis, setQApplyItbis] = useState(true);
  const [qNotes, setQNotes] = useState('Entrega en Santo Domingo · Validez 15 días.');
  const [qItems, setQItems] = useState<Array<{ referencia: string; descripcion: string; cantidad: number; precio_unitario: number }>>([
    { referencia: 'SRV-001', descripcion: '', cantidad: 1, precio_unitario: 0 },
  ]);
  const [qSubmitting, setQSubmitting] = useState(false);

  // ==================== 03. MARKETING ====================
  const [mktItems, setMktItems] = useState<any[]>([]);
  const [mktTopic, setMktTopic] = useState('');
  const [mktChannel, setMktChannel] = useState<'ghost' | 'instagram' | 'linkedin' | 'tiktok'>('ghost');
  const [mktAgent, setMktAgent] = useState('steven');
  const [mktGenerating, setMktGenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // ==================== 04. SISTEMAS ====================
  const [sysHealth, setSysHealth] = useState<any>(null);
  const [sysTriggering, setSysTriggering] = useState<string | null>(null);

  // ==================== 05. ADMINISTRACIÓN ====================
  const [finSummary, setFinSummary] = useState<any>(null);
  const [subName, setSubName] = useState('');
  const [subProvider, setSubProvider] = useState('');
  const [subAmount, setSubAmount] = useState('');
  const [subCycle, setSubCycle] = useState<'monthly' | 'annual'>('monthly');
  const [subRenewal, setSubRenewal] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));

  // ==================== 06. LEGAL RD ====================
  const [legalTemplates, setLegalTemplates] = useState<any[]>([]);
  const [extractingFile, setExtractingFile] = useState(false);
  const [extractedMeta, setExtractedMeta] = useState<{ format: string; precheck: any; text: string } | null>(null);

  const loadSection = async () => {
    if (policyId === 'dept_sales') {
      const res = await apiFetch('/api/sales/overview');
      if (res.ok) {
        const d = await res.json();
        setQuotes(d.quotes || []);
        setErpProducts(d.erp?.products || []);
        setErpEmpresaNombre(d.erp?.selectedEmpresaNombre || '');
      }
    } else if (policyId === 'dept_commercial') {
      const res = await apiFetch('/api/marketing/content');
      if (res.ok) {
        const d = await res.json();
        setMktItems(d.items || []);
      }
    } else if (policyId === 'dept_systems') {
      const res = await apiFetch('/api/systems/health-overview');
      if (res.ok) {
        setSysHealth(await res.json());
      }
    } else if (policyId === 'dept_admin') {
      const res = await apiFetch('/api/admin/financial-overview');
      if (res.ok) {
        setFinSummary(await res.json());
      }
    } else if (policyId === 'dept_legal') {
      const res = await apiFetch('/api/enterprise/legal/templates');
      if (res.ok) {
        const d = await res.json();
        setLegalTemplates(d.templates || []);
      }
    }
  };

  useEffect(() => {
    setNotice(null);
    loadSection();
  }, [policyId]);

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  };

  // ==================== HANDLERS VENTAS ====================
  const handlePickErpProduct = (prod: any) => {
    const cost = Number(prod.coste || 0);
    const price = Number(prod.precio || 0) || Number((cost * 1.35).toFixed(2));
    const entry = {
      referencia: String(prod.referencia || `PRD-${prod.idproducto || '1'}`),
      descripcion: String(prod.descripcion || prod.nombre || 'Producto ERP'),
      cantidad: 1,
      precio_unitario: price,
    };
    setQItems((prev) => {
      if (prev.length === 1 && !prev[0].descripcion.trim()) return [entry];
      return [...prev, entry];
    });
  };

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = qItems.filter((i) => i.descripcion.trim() && i.precio_unitario > 0);
    if (!qClientName.trim() || !qClientEmail.trim() || validItems.length === 0) {
      setNotice('⚠️ Completa cliente, correo y al menos 1 ítem con precio > 0.');
      return;
    }
    setQSubmitting(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/sales/quotes', {
        method: 'POST',
        body: JSON.stringify({
          client_name: qClientName.trim(),
          client_email: qClientEmail.trim(),
          client_rnc: qClientRnc.trim(),
          items: validItems,
          apply_itbis: qApplyItbis,
          notes: qNotes,
          agent_profile: 'valeria',
        }),
      });
      const d = await res.json();
      if (res.ok && d.quote) {
        setQuotes((prev) => [d.quote, ...prev]);
        setQClientName('');
        setQClientEmail('');
        setQClientRnc('');
        setQItems([{ referencia: 'SRV-001', descripcion: '', cantidad: 1, precio_unitario: 0 }]);
        setNotice(`✅ Cotización ${d.quote.quote_number} creada por $${Number(d.quote.total).toFixed(2)}`);
      } else {
        setNotice(`⚠️ ${d.error || 'Error creando cotización'}`);
      }
    } finally {
      setQSubmitting(false);
    }
  };

  const handleSendQuote = async (id: string) => {
    setNotice('Enviando cotización formal por Resend con firma de @valeria...');
    const res = await apiFetch(`/api/sales/quotes/${id}/send`, { method: 'POST' });
    const d = await res.json();
    if (res.ok && d.ok) {
      setNotice(`✅ Cotización enviada por Resend (${d.resend_id}) con firma corporativa de Valeria.`);
      await loadSection();
    } else {
      setNotice(`⚠️ ${d.error || 'No se pudo enviar la cotización'}`);
    }
  };

  const handlePrintQuote = (q: any) => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;
    const rows = (q.items || [])
      .map(
        (it: any) =>
          `<tr><td>${it.referencia}</td><td>${it.descripcion}</td><td style="text-align:center">${it.cantidad}</td><td style="text-align:right">$${Number(it.precio_unitario).toFixed(2)}</td><td style="text-align:right">$${Number(it.total_linea).toFixed(2)}</td></tr>`
      )
      .join('');
    win.document.write(`<!DOCTYPE html><html><head><title>${q.quote_number}</title><style>body{font-family:Arial,sans-serif;padding:32px;color:#0f172a}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{padding:8px;border-bottom:1px solid #cbd5e1;text-align:left;font-size:13px}th{background:#f1f5f9}</style></head><body><h2>Salvathore Group, S.R.L. — ${q.quote_number}</h2><p><strong>Cliente:</strong> ${q.client_name} ${q.client_rnc ? `· RNC: ${q.client_rnc}` : ''}<br/><strong>Email:</strong> ${q.client_email}<br/><strong>Fecha:</strong> ${new Date(q.created_at).toLocaleDateString()}</p><table><thead><tr><th>Ref</th><th>Descripción</th><th>Cant</th><th>P. Unit</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><div style="text-align:right"><p>Subtotal: $${Number(q.subtotal).toFixed(2)}</p><p>ITBIS (18%): $${Number(q.itbis).toFixed(2)}</p><h3>Total: $${Number(q.total).toFixed(2)}</h3></div><p>${q.notes || ''}</p><script>window.print()</script></body></html>`);
    win.document.close();
  };

  // ==================== HANDLERS MARKETING ====================
  const handleGenerateMarketing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mktTopic.trim()) return;
    setMktGenerating(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/marketing/generate', {
        method: 'POST',
        body: JSON.stringify({ topic: mktTopic.trim(), channel: mktChannel, agent_profile: mktAgent }),
      });
      const d = await res.json();
      if (res.ok && d.item) {
        setMktItems((prev) => [d.item, ...prev]);
        setMktTopic('');
        setNotice(`✅ Paquete editorial "${d.item.title}" generado.`);
      } else {
        setNotice(`⚠️ ${d.error || 'Error generando contenido'}`);
      }
    } finally {
      setMktGenerating(false);
    }
  };

  // ==================== HANDLERS SISTEMAS ====================
  const handleTriggerSystemHook = async (webhookPath: string, label: string) => {
    setSysTriggering(webhookPath);
    setNotice(null);
    try {
      const res = await apiFetch('/api/n8n/trigger', {
        method: 'POST',
        body: JSON.stringify({
          webhookPath,
          payload: { reason: 'manual_dashboard_trigger', dept: 'dept_systems' },
        }),
      });
      const d = await res.json();
      if (res.ok) {
        setNotice(`✅ ${label} ejecutado en n8n correctamente.`);
      } else {
        setNotice(`⚠️ ${d.error || 'Webhook no activo o no encontrado en n8n'}`);
      }
    } finally {
      setSysTriggering(null);
    }
  };

  // ==================== HANDLERS ADMIN ====================
  const handleAddSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subName.trim() || !subProvider.trim()) return;
    const res = await apiFetch('/api/admin/subscriptions', {
      method: 'POST',
      body: JSON.stringify({
        name: subName.trim(),
        provider: subProvider.trim(),
        amount_usd: Number(subAmount || 0),
        billing_cycle: subCycle,
        renewal_date: subRenewal,
      }),
    });
    if (res.ok) {
      setSubName('');
      setSubProvider('');
      setSubAmount('');
      setNotice('✅ Suscripción registrada para control mensual y alertas n8n.');
      await loadSection();
    }
  };

  // ==================== HANDLERS LEGAL FILE EXTRACT ====================
  const handleLegalFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractingFile(true);
    setNotice(null);
    try {
      const arr = await file.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(arr);
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const dataBase64 = btoa(binary);
      const res = await apiFetch('/api/enterprise/legal/extract-file', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataBase64 }),
      });
      const d = await res.json();
      if (res.ok) {
        setExtractedMeta({ format: d.format, precheck: d.precheck, text: d.text });
        setNotice(`✅ Archivo "${file.name}" (${String(d.format).toUpperCase()}) analizado: Semáforo ${d.precheck.riskLevel}`);
      } else {
        setNotice(`⚠️ ${d.error || 'No se pudo extraer texto del archivo'}`);
      }
    } finally {
      setExtractingFile(false);
      e.target.value = '';
    }
  };

  const subtotalPreview = qItems.reduce((acc, i) => acc + Number(i.cantidad || 1) * Number(i.precio_unitario || 0), 0);
  const itbisPreview = qApplyItbis ? subtotalPreview * 0.18 : 0;

  return (
    <div className="space-y-4">
      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium">
          {notice}
        </div>
      )}

      {/* ==================== 02. VENTAS ==================== */}
      {policyId === 'dept_sales' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-rose-600" />
                <span>Cotizador Formal ERP {erpEmpresaNombre ? `(${erpEmpresaNombre})` : ''} + Resend</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Arma presupuestos con catálogo real del ERP, ITBIS 18%, PDF imprimible, firma de @valeria y seguimiento automático en n8n (3d/7d).
              </p>
            </div>
            <button onClick={loadSection} className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {erpProducts.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-50/50 border border-rose-200/70 space-y-2">
              <div className="text-[11px] font-bold text-rose-900">Agregar rápido desde Catálogo ERP Emp-5:</div>
              <div className="flex flex-wrap gap-1.5">
                {erpProducts.slice(0, 10).map((p: any, idx: number) => (
                  <button
                    key={p.idproducto || idx}
                    type="button"
                    onClick={() => handlePickErpProduct(p)}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-100 border border-rose-200 text-[11px] font-medium text-slate-800"
                  >
                    + {p.descripcion || p.nombre} (${Number(p.precio || p.coste || 0).toFixed(2)})
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleCreateQuote} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={qClientName}
                onChange={(e) => setQClientName(e.target.value)}
                placeholder="Nombre / Empresa del cliente *"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
              <input
                type="email"
                required
                value={qClientEmail}
                onChange={(e) => setQClientEmail(e.target.value)}
                placeholder="correo@cliente.com *"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
              />
              <input
                type="text"
                value={qClientRnc}
                onChange={(e) => setQClientRnc(e.target.value)}
                placeholder="RNC / Cédula (opcional)"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
              />
            </div>

            <div className="space-y-2">
              {qItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={it.referencia}
                    onChange={(e) => setQItems((prev) => prev.map((x, i) => (i === idx ? { ...x, referencia: e.target.value } : x)))}
                    placeholder="Ref"
                    className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={it.descripcion}
                    onChange={(e) => setQItems((prev) => prev.map((x, i) => (i === idx ? { ...x, descripcion: e.target.value } : x)))}
                    placeholder="Descripción del producto o servicio *"
                    className="col-span-5 px-2.5 py-2 rounded-lg border border-slate-200"
                  />
                  <input
                    type="number"
                    min={1}
                    value={it.cantidad}
                    onChange={(e) => setQItems((prev) => prev.map((x, i) => (i === idx ? { ...x, cantidad: Number(e.target.value) || 1 } : x)))}
                    className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={it.precio_unitario}
                    onChange={(e) => setQItems((prev) => prev.map((x, i) => (i === idx ? { ...x, precio_unitario: Number(e.target.value) || 0 } : x)))}
                    placeholder="Precio $"
                    className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setQItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                    className="col-span-1 p-2 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setQItems((prev) => [...prev, { referencia: `SRV-00${prev.length + 1}`, descripcion: '', cantidad: 1, precio_unitario: 0 }])}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:underline"
              >
                <Plus className="w-3 h-3" /> Añadir línea
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-3 flex-wrap">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={qApplyItbis} onChange={(e) => setQApplyItbis(e.target.checked)} />
                  Incluir ITBIS (18%)
                </label>
                <input
                  type="text"
                  value={qNotes}
                  onChange={(e) => setQNotes(e.target.value)}
                  placeholder="Notas / Validez"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 w-64"
                />
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono font-bold text-slate-800">
                  Total: ${(subtotalPreview + itbisPreview).toFixed(2)}
                </span>
                <button
                  type="submit"
                  disabled={qSubmitting}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
                >
                  {qSubmitting ? 'Guardando...' : 'Guardar Cotización'}
                </button>
              </div>
            </div>
          </form>

          {quotes.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-700">Cotizaciones Recientes ({quotes.length})</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {quotes.slice(0, 6).map((q) => (
                  <div key={q.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex flex-col justify-between gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-slate-900">{q.quote_number}</span>{' '}
                        <span className="font-bold text-slate-700">· {q.client_name}</span>
                        <div className="text-[11px] text-slate-500 font-mono">{q.client_email} · Total: ${Number(q.total).toFixed(2)}</div>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        q.status === 'accepted' ? 'bg-emerald-100 text-emerald-700' :
                        q.status === 'sent' ? 'bg-sky-100 text-sky-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {q.status}{q.follow_up_count > 0 ? ` · Seg.${q.follow_up_count}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSendQuote(q.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                      >
                        <Send className="w-3 h-3" /> Enviar Resend
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintQuote(q)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold"
                      >
                        <Printer className="w-3 h-3" /> PDF
                      </button>
                      {q.status !== 'accepted' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/sales/quotes/${q.id}/status`, { method: 'PUT', body: JSON.stringify({ status: 'accepted' }) });
                            loadSection();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold"
                        >
                          ✓ Aceptada
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 03. COMERCIAL Y MARKETING ==================== */}
      {policyId === 'dept_commercial' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-600" />
                <span>Cola Editorial, Hooks Virales & Ghost Blog</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Genera paquetes listos (título SEO + 3 hooks + artículo Markdown) o recibe borradores semanales automáticos desde n8n.
              </p>
            </div>
          </div>

          <form onSubmit={handleGenerateMarketing} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
            <input
              type="text"
              required
              value={mktTopic}
              onChange={(e) => setMktTopic(e.target.value)}
              placeholder="Tema o campaña (ej. Cómo ahorrar costos con ERP e IA local en RD)..."
              className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
            />
            <select
              value={mktChannel}
              onChange={(e) => setMktChannel(e.target.value as any)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="ghost">Ghost Blog SEO</option>
              <option value="instagram">Instagram / Reels</option>
              <option value="linkedin">LinkedIn B2B</option>
              <option value="tiktok">TikTok Hooks</option>
            </select>
            <select
              value={mktAgent}
              onChange={(e) => setMktAgent(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="steven">@steven (SEO Blog)</option>
              <option value="camila">@camila (Social)</option>
              <option value="elena">@elena (Hooks)</option>
              <option value="diana">@diana (Leads B2B)</option>
            </select>
            <button
              type="submit"
              disabled={mktGenerating}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
            >
              {mktGenerating ? 'Creando...' : 'Generar Pack'}
            </button>
          </form>

          {mktItems.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              {mktItems.slice(0, 6).map((item) => (
                <div key={item.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold uppercase mr-1.5">{item.channel}</span>
                      <span className="font-bold text-slate-900">{item.title}</span>
                    </div>
                    <select
                      value={item.status}
                      onChange={async (e) => {
                        await apiFetch(`/api/marketing/content/${item.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        loadSection();
                      }}
                      className="text-[10px] font-bold px-2 py-0.5 rounded border border-slate-200 bg-white"
                    >
                      <option value="draft">Borrador</option>
                      <option value="ready">Listo</option>
                      <option value="scheduled">Programado</option>
                      <option value="published">Publicado</option>
                    </select>
                  </div>
                  {Array.isArray(item.hooks) && item.hooks.length > 0 && (
                    <ul className="text-[11px] text-slate-700 list-disc pl-4 space-y-0.5">
                      {item.hooks.map((h: string, i: number) => <li key={i}>{h}</li>)}
                    </ul>
                  )}
                  <p className="text-[11px] text-slate-600 line-clamp-3 whitespace-pre-wrap">{item.content_body}</p>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, `${item.title}\n\n${(item.hooks || []).join('\n')}\n\n${item.content_body}`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold"
                    >
                      {copiedId === item.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      {copiedId === item.id ? 'Copiado' : 'Copiar Kit'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/marketing/content/${item.id}`, { method: 'DELETE' });
                        loadSection();
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 04. SISTEMAS ==================== */}
      {policyId === 'dept_systems' && sysHealth && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-cyan-600" />
                <span>Salud Infraestructura, SSL & Backups Automáticos (n8n)</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Alertas automáticas por caída o certificado SSL &lt; 15 días + respaldo nocturno de SQLite vía n8n.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                disabled={sysTriggering !== null}
                onClick={() => handleTriggerSystemHook('systems-backup-now', 'Backup SQLite')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold"
              >
                <Play className="w-3.5 h-3.5" />
                {sysTriggering === 'systems-backup-now' ? 'Respaldando...' : 'Backup SQLite Ahora'}
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('coolify')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold"
              >
                Capacidad Coolify →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-slate-500 text-[11px]">Apps Online</div>
              <div className="text-xl font-black text-emerald-700">{sysHealth.onlineCount} / {sysHealth.totalServices}</div>
            </div>
            <div className={`p-3 rounded-xl border ${sysHealth.offlineServices?.length > 0 ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="text-slate-500 text-[11px]">Caídas / Degradadas</div>
              <div className="text-xl font-black text-slate-900">{sysHealth.offlineServices?.length || 0}</div>
            </div>
            <div className={`p-3 rounded-xl border ${sysHealth.sslWarnings?.length > 0 ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="text-slate-500 text-[11px]">SSL &le; 15 días</div>
              <div className="text-xl font-black text-amber-800">{sysHealth.sslWarnings?.length || 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-500 text-[11px]">Incidentes recientes</div>
              <div className="text-xl font-black text-slate-900">{sysHealth.recentIncidents?.length || 0}</div>
            </div>
          </div>

          {(sysHealth.sslWarnings?.length > 0 || sysHealth.offlineServices?.length > 0) && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
              <div className="font-bold text-amber-950 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" /> Atención requerida en Servicios:
              </div>
              {sysHealth.sslWarnings?.map((s: any) => (
                <div key={`ssl-${s.id}`} className="text-amber-900">• SSL por vencer: <strong>{s.name}</strong> ({s.ssl_days_remaining} días)</div>
              ))}
              {sysHealth.offlineServices?.map((s: any) => (
                <div key={`off-${s.id}`} className="text-rose-800">• {s.status.toUpperCase()}: <strong>{s.name}</strong> ({s.url})</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 05. ADMINISTRACIÓN ==================== */}
      {policyId === 'dept_admin' && finSummary && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>Suscripciones SaaS, Finanzas ERP {finSummary.erpEmpresa ? `(${finSummary.erpEmpresa})` : ''} & Pre-Cierre RD</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Control de gasto fijo mensual y alertas automáticas en n8n 7 días antes de cada cobro recurrente.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[11px] text-emerald-800">Gasto SaaS/Infra Mensual</div>
              <div className="text-xl font-black text-emerald-900">${Number(finSummary.monthlyBurnUsd || 0).toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[11px] text-amber-800">Renovaciones &le; 7 días</div>
              <div className="text-xl font-black text-amber-900">{finSummary.upcomingRenewals?.length || 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
              <div className="text-[11px] text-sky-800">Cotizaciones Pendientes</div>
              <div className="text-xl font-black text-sky-900">${Number(finSummary.pendingQuotesTotal || 0).toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-600">OC ERP Pendientes</div>
              <div className="text-xl font-black text-slate-900">{finSummary.erpResumen?.ordenes_compra_pendientes ?? '—'}</div>
            </div>
          </div>

          <form onSubmit={handleAddSubscription} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
            <input type="text" required value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Servicio (ej. VPS Hetzner)" className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50" />
            <input type="text" required value={subProvider} onChange={(e) => setSubProvider(e.target.value)} placeholder="Proveedor" className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50" />
            <input type="number" step="0.01" required value={subAmount} onChange={(e) => setSubAmount(e.target.value)} placeholder="USD $" className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono" />
            <select value={subCycle} onChange={(e) => setSubCycle(e.target.value as any)} className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="monthly">Mensual</option>
              <option value="annual">Anual</option>
            </select>
            <div className="flex gap-1.5">
              <input type="date" required value={subRenewal} onChange={(e) => setSubRenewal(e.target.value)} className="flex-1 px-2 py-2 rounded-xl border border-slate-200 text-[11px]" />
              <button type="submit" className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">+</button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
            {(finSummary.subscriptions || []).map((s: any) => (
              <div key={s.id} className="p-2.5 px-3 flex flex-wrap items-center justify-between gap-2 bg-white hover:bg-slate-50">
                <div>
                  <span className="font-bold text-slate-900">{s.name}</span>{' '}
                  <span className="text-slate-500">({s.provider})</span>
                  <span className="ml-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100">{s.billing_cycle}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-slate-900">${Number(s.amount_usd).toFixed(2)}</span>
                  <span className={`font-mono text-[11px] px-2 py-0.5 rounded ${
                    s.days_until_renewal <= 7 ? 'bg-amber-100 text-amber-900 font-bold' : 'bg-slate-100 text-slate-600'
                  }`}>
                    Renueva {s.renewal_date} ({s.days_until_renewal}d)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/subscriptions/${s.id}`, { method: 'DELETE' });
                      loadSection();
                    }}
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== 06. LEGAL RD: UPLOAD PDF/DOCX + PLANTILLAS RD ==================== */}
      {policyId === 'dept_legal' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-600" />
                <span>Subir Contrato (PDF / DOCX / TXT) & Plantillas Legales RD</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Extrae el texto localmente con 0 tokens, ejecuta el semáforo DGII/RD y descarga contratos base listos para completar.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {extractingFile ? 'Extrayendo...' : 'Subir PDF / DOCX / TXT'}
              <input type="file" accept=".pdf,.docx,.txt,.md" onChange={handleLegalFileUpload} className="hidden" />
            </label>
          </div>

          {extractedMeta && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-950">
                  Resultado Extractor ({extractedMeta.format.toUpperCase()}) · Semáforo: {extractedMeta.precheck.riskLevel}
                </span>
                {onSendToAgentChat && (
                  <button
                    type="button"
                    onClick={() =>
                      onSendToAgentChat(
                        `Audita este documento (${extractedMeta.format}) bajo legislación RD. Semáforo: ${extractedMeta.precheck.riskLevel}.\n\nTexto:\n${extractedMeta.precheck.compactText}`
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Enviar a @legal
                  </button>
                )}
              </div>
              <div className="space-y-1">
                {extractedMeta.precheck.findings?.map((f: any, idx: number) => (
                  <div key={idx} className="text-[11px]">• [{f.severity}] {f.item}</div>
                ))}
              </div>
            </div>
          )}

          {legalTemplates.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {legalTemplates.map((tpl) => (
                <div key={tpl.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs flex flex-col justify-between">
                  <div>
                    <div className="font-bold text-slate-900">{tpl.title}</div>
                    <div className="text-[10px] font-mono text-amber-700 mt-0.5">{tpl.category}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(tpl.id, tpl.content)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold"
                    >
                      {copiedId === tpl.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      {copiedId === tpl.id ? 'Copiado' : 'Copiar'}
                    </button>
                    <a
                      href={`data:text/plain;charset=utf-8,${encodeURIComponent(tpl.content)}`}
                      download={`${tpl.id}.txt`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold"
                    >
                      <Download className="w-3 h-3" /> .TXT
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
