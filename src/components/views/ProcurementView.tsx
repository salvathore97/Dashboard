import React, { useEffect, useState } from 'react';
import {
  ShoppingCart,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Trash2,
  Bot,
  Database,
  Clock,
  Sparkles,
  Award,
  TrendingDown,
  TrendingUp,
  Send,
} from 'lucide-react';
import { motion } from 'motion/react';
import { apiFetch } from '../../utils/api';

export const ProcurementView: React.FC = () => {
  const [requests, setRequests] = useState<any[]>([]);
  const [erp, setErp] = useState<{
    configured: boolean;
    readOnly?: boolean;
    canWriteCompras?: boolean;
    canWriteProductos?: boolean;
    mode?: string;
    selectedIdempresa?: number;
    selectedEmpresaNombre?: string;
    products: any[];
    empresas?: any[];
    proveedores?: any[];
    familias?: any[];
    marcas?: any[];
    resumen?: any;
    error?: string;
  }>({
    configured: false,
    products: [],
    empresas: [],
    proveedores: [],
    familias: [],
    marcas: [],
  });
  const [apifyConfigured, setApifyConfigured] = useState(false);
  const [live, setLive] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedUrls, setSelectedUrls] = useState<Record<string, string>>({});
  const [editMargins, setEditMargins] = useState<Record<string, number>>({});
  const [editShipping, setEditShipping] = useState<Record<string, number>>({});
  const [editEmpresas, setEditEmpresas] = useState<Record<string, number>>({});
  const [editProveedores, setEditProveedores] = useState<Record<string, string>>({});
  const [editFamilias, setEditFamilias] = useState<Record<string, string>>({});
  const [editMarcas, setEditMarcas] = useState<Record<string, string>>({});

  // Form
  const [query, setQuery] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [budget, setBudget] = useState('');
  const [shippingCost, setShippingCost] = useState('0');
  const [marginPct, setMarginPct] = useState('35');
  const [idempresa, setIdempresa] = useState<number>(5);
  const [source, setSource] = useState<'both' | 'amazon' | 'aliexpress'>('both');
  const [agent, setAgent] = useState<'marcos' | 'rodrigo'>('marcos');
  const [submitting, setSubmitting] = useState(false);

  // RFQ directo a proveedor con firma Resend
  const [rfqEmail, setRfqEmail] = useState('');
  const [rfqSupplierName, setRfqSupplierName] = useState('');
  const [rfqNotes, setRfqNotes] = useState('');
  const [rfqSending, setRfqSending] = useState(false);
  const [rfqNotice, setRfqNotice] = useState<string | null>(null);

  const handleSendRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rfqEmail.trim() || !query.trim()) {
      setRfqNotice('⚠️ Completa el producto arriba y el correo del proveedor.');
      return;
    }
    setRfqSending(true);
    setRfqNotice(null);
    try {
      const res = await apiFetch('/api/procurement/rfq', {
        method: 'POST',
        body: JSON.stringify({
          supplier_email: rfqEmail.trim(),
          supplier_name: rfqSupplierName.trim() || undefined,
          product_query: query.trim(),
          quantity,
          notes: rfqNotes.trim() || undefined,
          agent_profile: agent,
        }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        setRfqNotice(`✅ RFQ enviado via Resend (${d.resend_id}) con firma de @${agent}`);
        setRfqEmail('');
        setRfqNotes('');
      } else {
        setRfqNotice(`⚠️ ${d.error || 'Error enviando RFQ'}`);
      }
    } finally {
      setRfqSending(false);
    }
  };

  const loadOverview = async (overrideEmpId?: number) => {
    try {
      const targetEmp = overrideEmpId ?? idempresa;
      const qs = targetEmp ? `?idempresa=${encodeURIComponent(String(targetEmp))}` : '';
      const res = await apiFetch(`/api/procurement/overview${qs}`);
      if (res.ok) {
        const d = await res.json();
        setRequests(d.requests || []);
        setErp(d.erp || { configured: false, products: [], empresas: [] });
        setApifyConfigured(Boolean(d.apifyConfigured));
        setLive(d.live || null);
        if (d.erp?.selectedIdempresa) {
          setIdempresa(Number(d.erp.selectedIdempresa));
        } else if (d.erp?.empresas?.length > 0 && !overrideEmpId) {
          setIdempresa(d.erp.empresas[0].idempresa);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    const hasSearching = requests.some((r) => r.status === 'searching');
    if (!hasSearching) return;
    const t = setInterval(loadOverview, 2500);
    return () => clearInterval(t);
  }, [requests]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/procurement/requests', {
        method: 'POST',
        body: JSON.stringify({
          product_query: query.trim(),
          quantity,
          target_budget: Number(budget) || 0,
          shipping_cost: Number(shippingCost) || 0,
          margin_pct: Number(marginPct) || 35,
          idempresa,
          source,
          agent_profile: agent,
        }),
      });
      if (res.ok) {
        setQuery('');
        setBudget('');
        await loadOverview();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecide = async (r: any, action: 'approve' | 'reject', sendToErp = false) => {
    const res = await apiFetch(`/api/procurement/requests/${r.id}/${action}`, {
      method: 'POST',
      body: JSON.stringify({
        selected_product_url: selectedUrls[r.id] || r.selected_product_url || '',
        shipping_cost: editShipping[r.id] ?? r.shipping_cost ?? 0,
        margin_pct: editMargins[r.id] ?? r.margin_pct ?? 35,
        idempresa: editEmpresas[r.id] ?? r.idempresa ?? erp.selectedIdempresa ?? 5,
        codproveedor: editProveedores[r.id] || '',
        familia: editFamilias[r.id] || '',
        marca: editMarcas[r.id] || '',
        send_to_erp: sendToErp,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setRequests((prev) => prev.map((item) => (item.id === r.id ? d.request : item)));
      if (sendToErp) {
        await loadOverview();
      }
    }
  };

  const handleDelete = async (id: string) => {
    const res = await apiFetch(`/api/procurement/requests/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setRequests((prev) => prev.filter((r) => r.id !== id));
    }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-0">
      {/* Header & Live Hermes + DeskRPG Status */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-emerald-600" />
              <span>Compras (Amazon & AliExpress) + ERP</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cotiza con <strong>Apify</strong>, calcula costo + envío + margen, compara historial de precios y envía la orden al <strong>ERP InsForge</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {live?.deskrpg?.url && (
              <a
                href={live.deskrpg.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold"
              >
                <span>Ver en DeskRPG</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              onClick={() => loadOverview()}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              title="Actualizar"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs font-mono">
          <span
            className={`px-3 py-1 rounded-full font-bold border ${
              apifyConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            Apify: {apifyConfigured ? '● Conectado (máx 3 pág.)' : '○ Falta agregar en Bóveda'}
          </span>
          <span
            className={`px-3 py-1 rounded-full font-bold border ${
              live?.hermes?.gatewayRunning
                ? 'bg-purple-50 text-purple-800 border-purple-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            Hermes Gateway: {live?.hermes?.gatewayRunning ? '● En línea' : '○ Local'}
          </span>
          <span
            className={`px-3 py-1 rounded-full font-bold border ${
              erp.configured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {erp.configured
              ? `ERP ${erp.selectedEmpresaNombre || ''}${erp.selectedIdempresa ? ` (#${erp.selectedIdempresa})` : ''}: ● ${erp.canWriteCompras && erp.canWriteProductos ? 'Stock + OC Activo' : erp.canWriteCompras ? 'OC Activo (Falta write:productos)' : erp.readOnly ? 'Solo Lectura' : 'Conectado'} (${erp.products.length} prod.)`
              : 'ERP Facturación: ○ Conectar en Bóveda'}
          </span>
        </div>
      </div>

      {/* Isolated Company Catalog (Read-only) */}
      {erp.configured && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <Database className="w-4 h-4 text-teal-600" />
              <span>
                Catálogo ERP aislado: {erp.selectedEmpresaNombre || `Empresa #${erp.selectedIdempresa}`}
              </span>
              {erp.readOnly ? (
                <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-mono">
                  SOLO LECTURA (sg_live)
                </span>
              ) : erp.canWriteCompras ? (
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-mono">
                  LECTURA + ÓRDENES OC (sg_live)
                </span>
              ) : null}
            </div>
            {erp.resumen && (
              <div className="text-[11px] font-mono text-slate-500">
                OC Pendientes: {erp.resumen.ordenes_compra_pendientes ?? 0} · Bajo mínimo: {erp.resumen.productos_bajo_minimo ?? 0}
              </div>
            )}
          </div>
          {erp.products.length === 0 ? (
            <div className="text-xs text-slate-500">
              Esta empresa aún no tiene productos registrados en su catálogo ERP (aislamiento verificado: no se muestran productos de otras empresas).
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {erp.products.slice(0, 12).map((p: any, idx: number) => {
                const pName = p.descripcion || p.nombre || p.name || `Producto #${idx + 1}`;
                return (
                  <button
                    key={p.idproducto || idx}
                    type="button"
                    onClick={() => setQuery(String(pName))}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-[11px] font-medium text-slate-700 cursor-pointer"
                  >
                    + {pName} {p.stockfis !== undefined ? `(stock: ${p.stockfis})` : ''}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Search & Quote Request Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <Search className="w-4 h-4 text-emerald-600" />
          <span>Solicitar Búsqueda y Cotización</span>
        </h3>
        <form onSubmit={handleSubmit} className="space-y-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
            <input
              type="text"
              required
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Producto (ej. Toner HP 85A, Impresora Térmica)..."
              className="sm:col-span-2 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            />
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              placeholder="Cant."
              title="Cantidad"
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
            />
            <input
              type="number"
              min={0}
              step="0.01"
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
              placeholder="Envío $"
              title="Costo de envío estimado ($)"
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
            />
            <input
              type="number"
              min={0}
              max={500}
              value={marginPct}
              onChange={(e) => setMarginPct(e.target.value)}
              placeholder="Margen %"
              title="Margen de ganancia (%)"
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
            />
            <input
              type="number"
              min={0}
              step="0.01"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="Tope $"
              title="Presupuesto máximo ($)"
              className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="both">Amazon + AliExpress</option>
              <option value="amazon">Solo Amazon</option>
              <option value="aliexpress">Solo AliExpress</option>
            </select>
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="marcos">@marcos (Compras)</option>
              <option value="rodrigo">@rodrigo (Benchmarking)</option>
            </select>
            {erp.empresas && erp.empresas.length > 0 && (
              <select
                value={idempresa}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setIdempresa(nextId);
                  loadOverview(nextId);
                }}
                className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
              >
                {erp.empresas.map((emp: any) => (
                  <option key={emp.idempresa} value={emp.idempresa}>
                    Empresa ERP: {emp.nombre} (#{emp.idempresa})
                  </option>
                ))}
              </select>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="ml-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Lanzando...' : 'Buscar y Cotizar'}
            </button>
          </div>
        </form>
      </div>

      {/* Direct RFQ to Supplier via Resend with Corporate Signature */}
      <details className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs text-xs">
        <summary className="cursor-pointer font-bold text-slate-900 flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <Send className="w-4 h-4 text-sky-600" />
            Solicitar Cotización Directa (RFQ) a Proveedor por Correo con Firma (@{agent})
          </span>
          <span className="text-[11px] font-mono text-sky-700">Resend @salvathore.lat</span>
        </summary>
        <form onSubmit={handleSendRfq} className="mt-3 space-y-2.5 pt-3 border-t border-slate-100">
          {rfqNotice && (
            <div className="px-3 py-2 rounded-xl bg-slate-900 text-white font-medium">{rfqNotice}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {erp.proveedores && erp.proveedores.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const sup = erp.proveedores?.find((p: any) => String(p.codproveedor) === e.target.value);
                  if (sup) {
                    setRfqSupplierName(String(sup.nombre || ''));
                    if (sup.email) setRfqEmail(String(sup.email));
                  }
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold"
              >
                <option value="">Elegir proveedor ERP...</option>
                {erp.proveedores.map((p: any) => (
                  <option key={p.codproveedor} value={p.codproveedor}>
                    {p.nombre} {p.email ? `(${p.email})` : ''}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={rfqSupplierName}
              onChange={(e) => setRfqSupplierName(e.target.value)}
              placeholder="Nombre proveedor"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
            />
            <input
              type="email"
              required
              value={rfqEmail}
              onChange={(e) => setRfqEmail(e.target.value)}
              placeholder="ventas@proveedor.com *"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={rfqNotes}
              onChange={(e) => setRfqNotes(e.target.value)}
              placeholder={`Notas para RFQ de "${query || 'el producto de arriba'}" (ej. Entrega Santo Domingo, pago crédito 30 días)...`}
              className="flex-1 min-w-[240px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
            />
            <button
              type="submit"
              disabled={rfqSending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {rfqSending ? 'Enviando...' : 'Enviar RFQ con Firma'}
            </button>
          </div>
        </form>
      </details>

      {/* Procurement Requests List */}
      <div className="space-y-4">
        {requests.length === 0 ? (
          <div className="p-10 text-center bg-white rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500">
            Aún no hay solicitudes de compra. Escribe un producto arriba para ver a <strong>@marcos</strong> o <strong>@rodrigo</strong> trabajando en vivo.
          </div>
        ) : (
          requests.map((r) => {
            let items: any[] = [];
            try {
              items = JSON.parse(r.results_json || '[]');
            } catch {
              items = [];
            }

            let bestUrl = '';
            let minPrice = Infinity;
            for (const it of items) {
              const num = Number(String(it.price || '').replace(/[^0-9.]/g, ''));
              if (Number.isFinite(num) && num > 0 && num < minPrice) {
                minPrice = num;
                bestUrl = it.url;
              }
            }

            const isSearching = r.status === 'searching';
            const isPending = r.status === 'pending_approval';
            const isApproved = r.status === 'approved';
            const step = r.current_step || 'apify';
            const activeSelectedUrl = selectedUrls[r.id] || r.selected_product_url || bestUrl;
            const selectedItem = items.find((i) => i.url === activeSelectedUrl) || items[0] || null;
            const selectedUnitPrice = selectedItem
              ? Number(String(selectedItem.price || '').replace(/[^0-9.]/g, '')) || 0
              : 0;

            const qty = Math.max(1, Number(r.quantity) || 1);
            const curShipping = editShipping[r.id] ?? Number(r.shipping_cost || 0);
            const curMargin = editMargins[r.id] ?? Number(r.margin_pct ?? 35);
            const curEmpresa = editEmpresas[r.id] ?? Number(r.idempresa ?? 1);

            const unitWithShipping = selectedUnitPrice > 0 ? selectedUnitPrice + curShipping / qty : 0;
            const totalOrderCost = unitWithShipping * qty;
            const suggestedSalePrice = unitWithShipping * (1 + curMargin / 100);
            const estimatedProfit = (suggestedSalePrice - unitWithShipping) * qty;

            // Price history comparison (compare current minPrice vs older recorded entries)
            const historyList: any[] = Array.isArray(r.price_history) ? r.price_history : [];
            const olderPrices = historyList.filter(
              (h) => new Date(h.recorded_at).getTime() < new Date(r.created_at).getTime()
            );
            const prevBestPrice = olderPrices.length > 0 ? Number(olderPrices[0].unit_price) : null;
            const priceDiff =
              prevBestPrice !== null && minPrice < Infinity ? Number((minPrice - prevBestPrice).toFixed(2)) : null;

            return (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs space-y-4 ${
                  isPending
                    ? 'border-amber-400 ring-2 ring-amber-400/20'
                    : isSearching
                    ? 'border-purple-400 ring-2 ring-purple-400/20'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="relative">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-purple-50 text-purple-800 border border-purple-200 ${
                          isSearching ? 'animate-pulse' : ''
                        }`}
                      >
                        <Bot className="w-3.5 h-3.5" />@{r.agent_profile}
                      </span>
                      {isSearching && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-slate-900">
                      {r.product_query} <span className="text-slate-500 font-mono text-xs">(x{qty})</span>
                    </h4>
                    {priceDiff !== null && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                          priceDiff <= 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {priceDiff <= 0 ? <TrendingDown className="w-3 h-3" /> : <TrendingUp className="w-3 h-3" />}
                        {priceDiff <= 0 ? `-$${Math.abs(priceDiff)} vs historial` : `+$${priceDiff} vs historial`}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {r.erp_order_code && (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-teal-50 text-teal-800 border border-teal-200">
                        ERP: {r.erp_order_code}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold ${
                        isSearching
                          ? 'bg-purple-100 text-purple-800'
                          : isPending
                          ? 'bg-amber-100 text-amber-800'
                          : isApproved
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {isSearching && <RefreshCw className="w-3 h-3 animate-spin" />}
                      {isPending && <Clock className="w-3 h-3" />}
                      {isApproved && <CheckCircle2 className="w-3 h-3" />}
                      <span>
                        {isSearching
                          ? step === 'hermes'
                            ? 'Analizando precios...'
                            : 'Scrapeando Apify...'
                          : isPending
                          ? 'Por Aprobar'
                          : isApproved
                          ? `Aprobada (${r.approved_by})`
                          : 'Rechazada'}
                      </span>
                    </span>
                    <button
                      onClick={() => handleDelete(r.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Animated Live Agent Pipeline */}
                {isSearching && (
                  <div className="p-4 rounded-xl bg-gradient-to-r from-purple-50 via-white to-emerald-50 border border-purple-200 space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="font-bold text-purple-900 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-purple-600 animate-spin" />
                        <span>@{r.agent_profile} está trabajando en tiempo real...</span>
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {step === 'apify' ? 'Paso 1/2' : 'Paso 2/2'}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <motion.div
                        className="h-full bg-gradient-to-r from-purple-500 to-emerald-500"
                        initial={{ width: '15%' }}
                        animate={{ width: step === 'hermes' ? '82%' : '45%' }}
                        transition={{ duration: 0.8 }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                      <div className={`p-2 rounded-lg border ${step === 'apify' ? 'bg-white border-purple-300 text-purple-900 font-bold' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                        1. Apify ({r.source})
                      </div>
                      <div className={`p-2 rounded-lg border ${step === 'hermes' ? 'bg-white border-purple-300 text-purple-900 font-bold animate-pulse' : 'bg-slate-50 border-slate-200 text-slate-400'}`}>
                        2. Análisis @{r.agent_profile}
                      </div>
                      <div className="p-2 rounded-lg border bg-slate-50 border-slate-200 text-slate-400">
                        3. Aprobación & ERP
                      </div>
                    </div>
                  </div>
                )}

                {/* Scraped Products Grid */}
                {items.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {items.map((it, idx) => {
                      const isBest = it.url === bestUrl;
                      const isSelected = it.url === activeSelectedUrl;
                      return (
                        <div
                          key={idx}
                          onClick={() => isPending && setSelectedUrls((prev) => ({ ...prev, [r.id]: it.url }))}
                          className={`p-3 rounded-xl border transition-all text-xs ${
                            isPending ? 'cursor-pointer' : ''
                          } ${
                            isSelected
                              ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20'
                              : 'bg-slate-50 hover:bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded ${
                                  it.source === 'amazon'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-rose-100 text-rose-900'
                                }`}
                              >
                                {it.source}
                              </span>
                              {isBest && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                  <Award className="w-2.5 h-2.5" /> Mejor Precio
                                </span>
                              )}
                            </div>
                            <a
                              href={it.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title="Abrir producto directo"
                              className="p-1 rounded hover:bg-slate-200 text-slate-500 hover:text-emerald-700"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                          <p className="font-semibold text-slate-900 line-clamp-2 mb-1.5">{it.title}</p>
                          <div className="flex items-center justify-between font-mono text-[11px]">
                            <span className="font-bold text-emerald-700">{it.price}</span>
                            <span className="text-slate-500">★ {it.rating}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Cost + Shipping + Margin Calculator */}
                {selectedUnitPrice > 0 && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                      <span className="font-bold text-slate-800">
                        Comparativa de Costo, Envío y Margen ERP
                      </span>
                      {(isPending || (r.status === 'approved' && erp.configured && !erp.readOnly)) && (
                        <div className="flex items-center gap-2 flex-wrap font-mono">
                          <label className="flex items-center gap-1 text-[11px]">
                            Envío $:
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={curShipping}
                              onChange={(e) =>
                                setEditShipping((prev) => ({ ...prev, [r.id]: Number(e.target.value) || 0 }))
                              }
                              className="w-16 px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[11px]">
                            Margen %:
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={curMargin}
                              onChange={(e) =>
                                setEditMargins((prev) => ({ ...prev, [r.id]: Number(e.target.value) || 0 }))
                              }
                              className="w-16 px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                            />
                          </label>
                          {erp.proveedores && erp.proveedores.length > 0 && (
                            <select
                              value={editProveedores[r.id] || ''}
                              onChange={(e) =>
                                setEditProveedores((prev) => ({ ...prev, [r.id]: e.target.value }))
                              }
                              className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-sans font-semibold"
                            >
                              <option value="">Suplidor auto (Amazon / 1°)</option>
                              {erp.proveedores.map((prov: any) => (
                                <option key={prov.codproveedor} value={prov.codproveedor}>
                                  {prov.nombre} ({prov.codproveedor})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            list={`fam-list-${r.id}`}
                            value={editFamilias[r.id] ?? ''}
                            onChange={(e) =>
                              setEditFamilias((prev) => ({ ...prev, [r.id]: e.target.value }))
                            }
                            placeholder="Familia (auto: General)"
                            className="w-32 px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-sans"
                          />
                          <datalist id={`fam-list-${r.id}`}>
                            {(erp.familias || []).map((f: any) => (
                              <option key={f.codfamilia} value={f.nombre || f.descripcion} />
                            ))}
                          </datalist>
                          <input
                            type="text"
                            list={`mrc-list-${r.id}`}
                            value={editMarcas[r.id] ?? ''}
                            onChange={(e) =>
                              setEditMarcas((prev) => ({ ...prev, [r.id]: e.target.value }))
                            }
                            placeholder="Marca (auto producto)"
                            className="w-32 px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-sans"
                          />
                          <datalist id={`mrc-list-${r.id}`}>
                            {(erp.marcas || []).map((m: any) => (
                              <option key={m.codfabricante} value={m.nombre} />
                            ))}
                          </datalist>
                          {erp.empresas && erp.empresas.length > 0 && (
                            <select
                              value={curEmpresa}
                              onChange={(e) =>
                                setEditEmpresas((prev) => ({ ...prev, [r.id]: Number(e.target.value) }))
                              }
                              className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-sans font-semibold"
                            >
                              {erp.empresas.map((emp: any) => (
                                <option key={emp.idempresa} value={emp.idempresa}>
                                  {emp.nombre}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Costo Unit. (+Envío)</span>
                        <span className="font-bold text-slate-900">${unitWithShipping.toFixed(2)}</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Total Orden (x{qty})</span>
                        <span className="font-bold text-slate-900">${totalOrderCost.toFixed(2)}</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                        <span className="text-[10px] text-emerald-700 block">Venta ERP (+{curMargin}%)</span>
                        <span className="font-bold text-emerald-800">${suggestedSalePrice.toFixed(2)}</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-200">
                        <span className="text-[10px] text-sky-700 block">Ganancia Est.</span>
                        <span className="font-bold text-sky-800">${estimatedProfit.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {r.agent_recommendation && (
                  <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                    {r.agent_recommendation}
                  </div>
                )}

                {r.erp_sync_status && (
                  <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 font-medium">
                    {r.erp_sync_status}
                  </div>
                )}

                {(isPending || (r.status === 'approved' && erp.configured && !erp.readOnly)) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {erp.configured && !erp.readOnly && (
                      <button
                        onClick={() => handleDecide(r, 'approve', true)}
                        className="flex-1 min-w-[220px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {r.erp_order_code
                            ? 'Crear Nueva OC + Producto en ERP (5 pasos)'
                            : r.status === 'approved'
                              ? 'Crear Producto (Stock) + OC en ERP'
                              : 'Aprobar & Crear Stock + OC en ERP'}
                        </span>
                      </button>
                    )}
                    {isPending && (
                      <>
                        <button
                          onClick={() => handleDecide(r, 'approve', false)}
                          className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Solo Aprobar</span>
                        </button>
                        <button
                          onClick={() => handleDecide(r, 'reject', false)}
                          className="py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Rechazar</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
};
