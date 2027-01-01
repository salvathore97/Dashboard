import React, { useState } from 'react';
import {
  Rocket,
  Users,
  ShoppingCart,
  MessageSquare,
  TrendingUp,
  Landmark,
  Briefcase,
  Megaphone,
  Server,
  KeyRound,
  BarChart3,
  AlertTriangle,
  Zap,
  Bot,
  Settings,
  ExternalLink,
  Workflow,
  Scale,
  Mail,
} from 'lucide-react';
import { SidebarTab, SystemStats } from '../../types';

interface AppLauncherViewProps {
  stats: SystemStats;
  onSelectTab: (tab: SidebarTab) => void;
}

interface AppTile {
  id: string;
  label: string;
  subtitle: string;
  group: 'empresa' | 'operaciones' | 'sistemas';
  icon: React.FC<{ className?: string }>;
  gradient: string;
  tab?: SidebarTab;
  externalUrl?: string;
  badge?: string | number;
}

export const AppLauncherView: React.FC<AppLauncherViewProps> = ({ stats, onSelectTab }) => {
  const [groupFilter, setGroupFilter] = useState<'all' | 'empresa' | 'operaciones' | 'sistemas'>('all');

  const tiles: AppTile[] = [
    // Operaciones / Empresa
    {
      id: 'launchpad',
      label: 'Mis Programas',
      subtitle: 'Carpetas y URLs',
      group: 'sistemas',
      icon: Rocket,
      gradient: 'from-emerald-500 to-teal-600',
      tab: 'launchpad',
      badge: stats.total > 0 ? stats.total : undefined,
    },
    {
      id: 'agents',
      label: 'Agentes & Flujos',
      subtitle: 'Hermes + Aprobaciones',
      group: 'empresa',
      icon: Users,
      gradient: 'from-purple-500 to-indigo-600',
      tab: 'agents',
    },
    {
      id: 'crm',
      label: 'CRM Chatwoot',
      subtitle: '@jorge · @lucas',
      group: 'operaciones',
      icon: MessageSquare,
      gradient: 'from-sky-500 to-blue-600',
      tab: 'crm',
    },
    {
      id: 'email',
      label: 'Correo & Borradores',
      subtitle: 'Resend + Cloudflare IA',
      group: 'empresa',
      icon: Mail,
      gradient: 'from-sky-600 to-indigo-600',
      tab: 'email',
    },
    {
      id: 'procurement',
      label: '01. Compras & ERP',
      subtitle: '@marcos · @rodrigo · @daniel',
      group: 'empresa',
      icon: ShoppingCart,
      gradient: 'from-amber-500 to-orange-600',
      tab: 'procurement',
    },
    {
      id: 'dept_sales',
      label: '02. Ventas',
      subtitle: '@valeria · @jorge · @lucas',
      group: 'empresa',
      icon: TrendingUp,
      gradient: 'from-rose-500 to-pink-600',
      tab: 'dept_sales',
    },
    {
      id: 'dept_commercial',
      label: '03. Comercial & Mkt',
      subtitle: '@camila · @elena · @steven · @diana',
      group: 'empresa',
      icon: Megaphone,
      gradient: 'from-fuchsia-500 to-purple-600',
      tab: 'dept_commercial',
    },
    {
      id: 'dept_systems',
      label: '04. Sistemas',
      subtitle: '@gabriel · @mateo · @alex · @nicolas',
      group: 'empresa',
      icon: Briefcase,
      gradient: 'from-cyan-500 to-blue-700',
      tab: 'dept_systems',
    },
    {
      id: 'dept_admin',
      label: '05. Administración',
      subtitle: '@victor · @sofia · Finanzas/ERP',
      group: 'empresa',
      icon: Landmark,
      gradient: 'from-teal-500 to-emerald-700',
      tab: 'dept_admin',
    },
    {
      id: 'dept_legal',
      label: '06. Legal',
      subtitle: 'Contratos · Cumplimiento',
      group: 'empresa',
      icon: Scale,
      gradient: 'from-amber-600 to-orange-700',
      tab: 'dept_legal',
    },
    // Sistemas & DevOps
    {
      id: 'n8n',
      label: 'Automatizaciones n8n',
      subtitle: 'Workflows & Webhooks',
      group: 'sistemas',
      icon: Workflow,
      gradient: 'from-rose-500 to-red-600',
      tab: 'n8n',
    },
    {
      id: 'coolify',
      label: 'Capacidad Coolify',
      subtitle: 'Homelab · VPS · Coolify 2',
      group: 'sistemas',
      icon: Server,
      gradient: 'from-cyan-500 to-sky-700',
      tab: 'coolify',
    },
    {
      id: 'connections',
      label: 'Bóveda & Keys',
      subtitle: 'AES-256-GCM',
      group: 'sistemas',
      icon: KeyRound,
      gradient: 'from-slate-700 to-slate-900',
      tab: 'connections',
    },
    {
      id: 'ai_hub',
      label: 'Launchpad AI',
      subtitle: 'Ollama · Gemini · Hermes',
      group: 'empresa',
      icon: Bot,
      gradient: 'from-violet-500 to-purple-700',
      tab: 'ai_hub',
    },
    {
      id: 'analytics',
      label: 'Métricas & Uptime',
      subtitle: 'Rendimiento HTTP',
      group: 'sistemas',
      icon: BarChart3,
      gradient: 'from-emerald-600 to-green-700',
      tab: 'analytics',
      badge: `${stats.avgUptime}%`,
    },
    {
      id: 'incidents',
      label: 'Registro Caídas',
      subtitle: 'Alertas y Downtime',
      group: 'sistemas',
      icon: AlertTriangle,
      gradient: 'from-red-500 to-rose-700',
      tab: 'incidents',
      badge: stats.offline > 0 ? stats.offline : undefined,
    },
    {
      id: 'inspector',
      label: 'Inspector HTTP',
      subtitle: 'Ping & Headers',
      group: 'sistemas',
      icon: Zap,
      gradient: 'from-yellow-500 to-amber-600',
      tab: 'inspector',
    },
    {
      id: 'settings',
      label: 'Ajustes & SQLite',
      subtitle: 'Categorías · Auditoría',
      group: 'sistemas',
      icon: Settings,
      gradient: 'from-slate-500 to-slate-700',
      tab: 'settings',
    },
    {
      id: 'deskrpg_ext',
      label: 'Oficina DeskRPG',
      subtitle: 'office.salvathore.lat',
      group: 'empresa',
      icon: ExternalLink,
      gradient: 'from-lime-500 to-emerald-600',
      externalUrl: 'https://office.salvathore.lat',
    },
  ];

  const visibleTiles = tiles.filter((t) => groupFilter === 'all' || t.group === groupFilter);

  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-8 space-y-6">
      {/* Compact Group Filter Pills */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          {[
            { id: 'all', label: 'Todos los Módulos' },
            { id: 'empresa', label: 'Empresa & Agentes' },
            { id: 'operaciones', label: 'Compras & CRM' },
            { id: 'sistemas', label: 'Sistemas & DevOps' },
          ].map((g) => (
            <button
              key={g.id}
              onClick={() => setGroupFilter(g.id as any)}
              className={`px-3.5 py-1.5 rounded-full font-bold transition-colors cursor-pointer shrink-0 ${
                groupFilter === g.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
            ● {stats.online} Activos
          </span>
          {stats.offline > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold">
              ● {stats.offline} Caídos
            </span>
          )}
        </div>
      </div>

      {/* Odoo-style App Grid */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4 sm:gap-6">
        {visibleTiles.map((tile) => {
          const Icon = tile.icon;
          const content = (
            <div className="group flex flex-col items-center text-center cursor-pointer">
              <div className="relative mb-2.5">
                <div
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br ${tile.gradient} flex items-center justify-center text-white shadow-md group-hover:scale-105 group-hover:shadow-xl transition-all duration-200`}
                >
                  <Icon className="w-8 h-8 sm:w-9 sm:h-9" />
                </div>
                {tile.badge !== undefined && (
                  <span className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-slate-900 text-white border-2 border-slate-50 shadow-sm">
                    {tile.badge}
                  </span>
                )}
              </div>
              <span className="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 transition-colors leading-tight">
                {tile.label}
              </span>
              <span className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">
                {tile.subtitle}
              </span>
            </div>
          );

          if (tile.externalUrl) {
            return (
              <a
                key={tile.id}
                href={tile.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {content}
              </a>
            );
          }

          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => tile.tab && onSelectTab(tile.tab)}
              className="focus:outline-none"
            >
              {content}
            </button>
          );
        })}
      </div>
    </div>
  );
};
