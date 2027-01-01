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
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

export const ProcurementView: React.FC = () => {
  const [requests, setRequests] = useState<any[]>([]);
  const [erp, setErp] = useState<{ configured: boolean; products: any[]; error?: string }>({
    configured: false,
    products: [],
  });
  const [apifyConfigured, setApifyConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  // Form
  const [query, setQuery] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [budget, setBudget] = useState('');
  const [source, setSource] = useState<'both' | 'amazon' | 'aliexpress'>('both');
  const [agent, setAgent] = useState<'marcos' | 'rodrigo'>('marcos');
  const [submitting, setSubmitting] = useState(false);

  const loadOverview = async () => {
    try {
      const res = await apiFetch('/api/procurement/overview');
      if (res.ok) {
        const d = await res.json();
        setRequests(d.requests || []);
        setErp(d.erp || { configured: false, products: [] });
        setApifyConfigured(Boolean(d.apifyConfigured));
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
    const t = setInterval(loadOverview, 4000);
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

  const handleDecide = async (id: string, action: 'approve' | 'reject') => {
    const res = await apiFetch(`/api/procurement/requests/${id}/${action}`, { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      setRequests((prev) => prev.map((r) => (r.id === id ? d.request : r)));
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
      {/* Header & Integration Status */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-emerald-600" />
              <span>Compras (Amazon & AliExpress) + ERP</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tus agentes <strong>@marcos</strong> y <strong>@rodrigo</strong> buscan precios con <strong>Apify</strong> y preparan la compra para aprobar e ingresar a tu ERP de facturación.
            </p>
          </div>
          <button
            onClick={loadOverview}
            className="self-start p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Actualizar"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 text-xs font-mono">
          <span
            className={`px-3 py-1 rounded-full font-bold border ${
              apifyConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            Apify: {apifyConfigured ? '● Conectado' : '○ Falta agregar en Bóveda & Conexiones'}
          </span>
          <span
            className={`px-3 py-1 rounded-full font-bold border ${
              erp.configured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            ERP Facturación (InsForge): {erp.configured ? `● Conectado (${erp.products.length} prod.)` : '○ Opcional en Bóveda'}
          </span>
        </div>
      </div>

      {/* Quick ERP Products Suggestions if connected */}
      {erp.configured && erp.products.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 mb-2">
            <Database className="w-4 h-4 text-teal-600" />
            <span>Productos desde tu ERP (clic para cotizar reposición):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {erp.products.slice(0, 12).map((p: any, idx: number) => {
              const pName = p.nombre || p.descripcion || p.name || `Producto #${idx + 1}`;
              return (
                <button
                  key={p.id || idx}
                  type="button"
                  onClick={() => setQuery(String(pName))}
                  className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-[11px] font-medium text-slate-700 cursor-pointer"
                >
                  + {pName}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Quote Request Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <Search className="w-4 h-4 text-emerald-600" />
          <span>Solicitar Búsqueda y Cotización</span>
        </h3>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
          <input
            type="text"
            required
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Producto (ej. Toner HP 85A, Impresora Térmica 80mm)..."
            className="sm:col-span-2 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
          />
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            placeholder="Cant."
            className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
          />
          <input
            type="number"
            min={0}
            step="0.01"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="Presupuesto $"
            className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
          />
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as any)}
            className="px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
          >
            <option value="both">Amazon + AliExpress</option>
            <option value="amazon">Solo Amazon</option>
            <option value="aliexpress">Solo AliExpress</option>
          </select>
          <div className="flex gap-2">
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value as any)}
              className="px-2.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="marcos">@marcos</option>
              <option value="rodrigo">@rodrigo</option>
            </select>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? '...' : 'Buscar'}
            </button>
          </div>
        </form>
      </div>

      {/* Procurement Requests List */}
      <div className="space-y-4">
        {requests.length === 0 ? (
          <div className="p-10 text-center bg-white rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500">
            Aún no hay solicitudes de compra. Escribe un producto arriba para que <strong>@marcos</strong> o <strong>@rodrigo</strong> lo busquen en Amazon y AliExpress.
          </div>
        ) : (
          requests.map((r) => {
            let items: any[] = [];
            try {
              items = JSON.parse(r.results_json || '[]');
            } catch {
              items = [];
            }
            const isSearching = r.status === 'searching';
            const isPending = r.status === 'pending_approval';
            const isApproved = r.status === 'approved';

            return (
              <div
                key={r.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs space-y-3 ${
                  isPending
                    ? 'border-amber-400 ring-2 ring-amber-400/20'
                    : isSearching
                    ? 'border-purple-300'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-purple-50 text-purple-800 border border-purple-200">
                        <Bot className="w-3 h-3" />@{r.agent_profile}
                      </span>
                      <h4 className="font-bold text-sm text-slate-900">
                        {r.product_query} <span className="text-slate-500 font-mono text-xs">(x{r.quantity})</span>
                      </h4>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold ${
                        isSearching
                          ? 'bg-purple-100 text-purple-800 animate-pulse'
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
                          ? 'Buscando en Apify...'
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

                {/* Scraped Products Grid */}
                {items.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {items.map((it, idx) => (
                      <a
                        key={idx}
                        href={it.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3 rounded-xl bg-slate-50 hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 transition-colors block text-xs"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span
                            className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded ${
                              it.source === 'amazon'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-rose-100 text-rose-900'
                            }`}
                          >
                            {it.source}
                          </span>
                          <ExternalLink className="w-3 h-3 text-slate-400" />
                        </div>
                        <p className="font-semibold text-slate-900 line-clamp-2 mb-1">{it.title}</p>
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-bold text-emerald-700">{it.price}</span>
                          <span className="text-slate-500">★ {it.rating}</span>
                        </div>
                      </a>
                    ))}
                  </div>
                )}

                {r.agent_recommendation && (
                  <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                    {r.agent_recommendation}
                  </div>
                )}

                {isPending && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      onClick={() => handleDecide(r.id, 'approve')}
                      className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Aprobar Compra</span>
                    </button>
                    <button
                      onClick={() => handleDecide(r.id, 'reject')}
                      className="py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Rechazar</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
