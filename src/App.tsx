/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Search,
  Plus,
  RefreshCw,
  Globe,
  Database,
  Bot,
  X,
  LayoutGrid,
  Table as TableIcon,
  Menu,
  FolderPlus,
  Folder,
  ArrowLeft,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Pin,
  GripVertical,
  Rocket,
  Users,
  MessageSquare,
  Server,
  ShoppingCart,
  LogOut,
  Grid,
} from 'lucide-react';
import { ServiceItem, FolderItem, CategoryItem, SystemStats, UserSession, SidebarTab } from './types';
import { apiFetch, getStoredSession, setStoredSession, clearStoredSession } from './utils/api';
import { CommandPalette } from './components/CommandPalette';
import { StatsOverview } from './components/StatsOverview';
import { ServiceCard } from './components/ServiceCard';
import { TableView } from './components/TableView';
import { AnalyticsView } from './components/views/AnalyticsView';
import { IncidentsView } from './components/views/IncidentsView';
import { InspectorView } from './components/views/InspectorView';
import { HermesHubView } from './components/views/HermesHubView';
import { SettingsView } from './components/views/SettingsView';
import { CoolifyView } from './components/views/CoolifyView';
import { ConnectionsView } from './components/views/ConnectionsView';
import { CrmView } from './components/views/CrmView';
import { AgentsView } from './components/views/AgentsView';
import { ProcurementView } from './components/views/ProcurementView';
import { AppLauncherView } from './components/views/AppLauncherView';
import { DepartmentView } from './components/views/DepartmentView';
import { N8nView } from './components/views/N8nView';
import { EmailView } from './components/views/EmailView';
import { AddServiceModal } from './components/AddServiceModal';
import { FolderModal } from './components/FolderModal';
import { ProgramDetailModal } from './components/ProgramDetailModal';
import { HermesAgentDrawer } from './components/HermesAgentDrawer';
import { LoginScreen } from './components/LoginScreen';

const DEFAULT_STATS: SystemStats = {
  total: 0,
  online: 0,
  offline: 0,
  degraded: 0,
  checking: 0,
  avgLatency: 0,
  avgUptime: 100,
};

export default function App() {
  const [user, setUser] = useState<UserSession | null>(() => getStoredSession());

  const [currentTab, setCurrentTab] = useState<SidebarTab>('home');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [categoriesMaster, setCategoriesMaster] = useState<CategoryItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [stats, setStats] = useState<SystemStats>(DEFAULT_STATS);
  const [loading, setLoading] = useState(true);

  // View style for launchpad: grid cards vs compact table
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Filters and search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline' | 'degraded'>('all');

  // Modals & Panels
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderItem | null>(null);
  const [detailService, setDetailService] = useState<ServiceItem | null>(null);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [isHermesOpen, setIsHermesOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast((prev) => (prev?.message === message ? null : prev)), 3500);
  }, []);

  // Sound and monitoring settings
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [pingIntervalSec, setPingIntervalSec] = useState(30);

  const prevOfflineCount = useRef<number>(0);

  // Beep sound on service down
  const playAlertSound = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(640, audioCtx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.35);
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  // Load services, folders, categories & stats with auth
  const fetchServicesAndStats = useCallback(async () => {
    try {
      const [resServices, resStats, resFolders, resCategories] = await Promise.all([
        apiFetch('/api/services').catch(() => null),
        apiFetch('/api/stats').catch(() => null),
        apiFetch('/api/folders').catch(() => null),
        apiFetch('/api/categories').catch(() => null),
      ]);

      if (resServices && resServices.ok) {
        const dataServices = await resServices.json().catch(() => null);
        if (dataServices && Array.isArray(dataServices.services)) {
          setServices(dataServices.services);
        }
      }
      if (resFolders && resFolders.ok) {
        const dataFolders = await resFolders.json().catch(() => null);
        if (dataFolders && Array.isArray(dataFolders.folders)) {
          setFolders(dataFolders.folders);
        }
      }
      if (resCategories && resCategories.ok) {
        const dataCats = await resCategories.json().catch(() => null);
        if (dataCats && Array.isArray(dataCats.categories)) {
          setCategoriesMaster(dataCats.categories);
        }
      }
      if (resStats && resStats.ok) {
        const dataStats = await resStats.json().catch(() => null);
        if (dataStats && dataStats.stats) {
          const currentStats: SystemStats = dataStats.stats;
          if (currentStats.offline > prevOfflineCount.current && prevOfflineCount.current > 0) {
            playAlertSound();
          }
          prevOfflineCount.current = currentStats.offline;
          setStats(currentStats);
        }
      }
    } catch {
      // Quiet recovery: will retry cleanly on the next cycle
    } finally {
      setLoading(false);
    }
  }, [playAlertSound]);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('launchpad:unauthorized', onUnauthorized);
    return () => window.removeEventListener('launchpad:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (user) {
      fetchServicesAndStats();
      const intervalMs = Math.max(10, pingIntervalSec) * 1000;
      const timer = setInterval(fetchServicesAndStats, intervalMs);
      return () => clearInterval(timer);
    }
  }, [user, pingIntervalSec, fetchServicesAndStats]);

  // Command palette shortcut (Cmd + K or Ctrl + K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleLoginSuccess = (newUser: UserSession) => {
    setUser(newUser);
    setStoredSession(newUser);
  };

  const handleLogout = () => {
    setUser(null);
    clearStoredSession();
  };

  const handleCheckSingle = async (id: string) => {
    try {
      const res = await apiFetch(`/api/services/${id}/check`, { method: 'POST' }).catch(() => null);
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        if (data && data.service) {
          setServices((prev) =>
            prev.map((s) => (s.id === id ? { ...s, ...data.service } : s))
          );
        }
        const resStats = await apiFetch('/api/stats').catch(() => null);
        if (resStats && resStats.ok) {
          const statsData = await resStats.json().catch(() => null);
          if (statsData && statsData.stats) {
            setStats(statsData.stats);
          }
        }
      } else {
        showToast('error', 'No se pudo verificar el servicio');
      }
    } catch {
      showToast('error', 'Error de red al verificar servicio');
    }
  };

  const handleDeleteService = async (id: string) => {
    try {
      const res = await apiFetch(`/api/services/${id}`, { method: 'DELETE' }).catch(() => null);
      if (res && res.ok) {
        setServices((prev) => prev.filter((s) => s.id !== id));
        showToast('success', 'Programa eliminado');
        fetchServicesAndStats();
      } else {
        showToast('error', 'No se pudo eliminar el programa');
      }
    } catch {
      showToast('error', 'Error de red al eliminar');
    }
  };

  const handleRefreshAll = async () => {
    setIsCheckingAll(true);
    try {
      const res = await apiFetch('/api/services/check-all', { method: 'POST' }).catch(() => null);
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        if (data) {
          if (data.services) setServices(data.services);
          if (data.stats) setStats(data.stats);
          showToast('success', 'Verificación completa finalizada');
        }
      } else {
        showToast('error', 'Error al verificar todos los servicios');
      }
    } catch {
      showToast('error', 'Error de conexión al verificar');
    } finally {
      setIsCheckingAll(false);
    }
  };

  const handleServiceAdded = (newService: ServiceItem) => {
    setServices((prev) => [newService, ...prev]);
    showToast('success', `"${newService.name}" agregado`);
    fetchServicesAndStats();
  };

  const handleServiceUpdated = (updatedService: ServiceItem) => {
    setServices((prev) => prev.map((s) => (s.id === updatedService.id ? updatedService : s)));
    showToast('success', `"${updatedService.name}" actualizado`);
    fetchServicesAndStats();
  };

  const handleTogglePin = async (service: ServiceItem) => {
    const nextPinned = service.is_pinned ? 0 : 1;
    try {
      const res = await apiFetch(`/api/services/${service.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_pinned: nextPinned }),
      });
      if (res.ok) {
        const data = await res.json();
        setServices((prev) =>
          prev.map((s) => (s.id === service.id ? { ...s, ...data.service } : s))
        );
        showToast('success', nextPinned ? `"${service.name}" fijado en favoritos` : `"${service.name}" desfijado`);
      }
    } catch {
      showToast('error', 'No se pudo actualizar favorito');
    }
  };

  const handleFolderDrop = async (targetFolderId: string) => {
    if (!draggedFolderId || draggedFolderId === targetFolderId) {
      setDraggedFolderId(null);
      return;
    }
    const oldIdx = folders.findIndex((f) => f.id === draggedFolderId);
    const newIdx = folders.findIndex((f) => f.id === targetFolderId);
    if (oldIdx === -1 || newIdx === -1) return;

    const reordered = [...folders];
    const [moved] = reordered.splice(oldIdx, 1);
    reordered.splice(newIdx, 0, moved);
    setFolders(reordered);
    setDraggedFolderId(null);

    try {
      await apiFetch('/api/folders/reorder', {
        method: 'PUT',
        body: JSON.stringify({ orderedIds: reordered.map((f) => f.id) }),
      });
    } catch {
      showToast('error', 'Error al guardar orden de carpetas');
    }
  };

  const handleFolderSaved = (folder: FolderItem, isEdit: boolean) => {
    if (isEdit) {
      setFolders((prev) => prev.map((f) => (f.id === folder.id ? { ...f, ...folder } : f)));
      showToast('success', `Carpeta "${folder.name}" actualizada`);
    } else {
      setFolders((prev) => [...prev, folder]);
      showToast('success', `Carpeta "${folder.name}" creada`);
    }
    fetchServicesAndStats();
  };

  const handleDeleteFolder = async (folder: FolderItem) => {
    try {
      const res = await apiFetch(`/api/folders/${folder.id}`, { method: 'DELETE' });
      if (res.ok) {
        if (selectedFolderId === folder.id) setSelectedFolderId(null);
        setFolders((prev) => prev.filter((f) => f.id !== folder.id));
        showToast('success', `Carpeta "${folder.name}" eliminada (programas movidos a principal)`);
        fetchServicesAndStats();
      } else {
        showToast('error', 'No se pudo eliminar la carpeta');
      }
    } catch {
      showToast('error', 'Error de conexión al eliminar carpeta');
    }
  };

  const handleQuickSaveFromInspector = async (name: string, url: string) => {
    try {
      const res = await apiFetch('/api/services', {
        method: 'POST',
        body: JSON.stringify({ name, url, category: 'Inspector', folder_id: selectedFolderId }),
      });
      const data = await res.json();
      if (data.service) {
        handleServiceAdded(data.service);
      }
    } catch (err) {
      console.error('Error saving from inspector:', err);
    }
  };

  // Distinct categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    services.forEach((s) => {
      if (s.category) set.add(s.category);
    });
    return Array.from(set);
  }, [services]);

  // Scoped services: inside a folder shows folder items; at root shows only unfoldered items unless searching
  const scopedServices = useMemo(() => {
    if (selectedFolderId !== null) {
      return services.filter((s) => s.folder_id === selectedFolderId);
    }
    if (searchQuery.trim()) {
      return services;
    }
    return services.filter((s) => !s.folder_id);
  }, [services, selectedFolderId, searchQuery]);

  // Filtered services
  const filteredServices = useMemo(() => {
    return scopedServices.filter((s) => {
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesName = s.name.toLowerCase().includes(query);
        const matchesUrl = s.url.toLowerCase().includes(query);
        const matchesDesc = (s.description || '').toLowerCase().includes(query);
        const matchesCat = (s.category || '').toLowerCase().includes(query);
        if (!matchesName && !matchesUrl && !matchesDesc && !matchesCat) {
          return false;
        }
      }

      if (selectedCategory !== 'all' && s.category !== selectedCategory) {
        return false;
      }

      if (statusFilter !== 'all' && s.status !== statusFilter) {
        return false;
      }

      return true;
    });
  }, [scopedServices, searchQuery, selectedCategory, statusFilter]);

  if (!user) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-slate-50 to-emerald-50/30 text-slate-900 flex selection:bg-emerald-500/20 selection:text-emerald-900">
      {/* Main Content Area (Full-width Odoo-style) */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-8 py-3 flex items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setCurrentTab('home')}
              title="Ver todos los módulos (Apps)"
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                currentTab === 'home'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
              }`}
            >
              <Grid className="w-4 h-4" />
              <span className="hidden sm:inline">Apps</span>
            </button>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm text-slate-900 uppercase font-mono tracking-wider">
                {currentTab === 'home' && '🏢 Salvathore Group // Módulos'}
                {currentTab === 'launchpad' && '🚀 Mis Programas'}
                {currentTab === 'agents' && '🤖 Agentes & Aprobaciones'}
                {currentTab === 'procurement' && '🛒 01. Compras & ERP'}
                {currentTab === 'n8n' && '🔁 Automatizaciones n8n'}
                {currentTab === 'email' && '📧 Correo & Borradores'}
                {currentTab === 'crm' && '💬 CRM Chatwoot'}
                {currentTab === 'dept_sales' && '📈 02. Ventas'}
                {currentTab === 'dept_commercial' && '📣 03. Comercial y Marketing'}
                {currentTab === 'dept_marketing' && '📣 03. Comercial y Marketing'}
                {currentTab === 'dept_systems' && '⚙️ 04. Sistemas'}
                {currentTab === 'dept_admin' && '🏦 05. Administración & CFO'}
                {currentTab === 'dept_legal' && '⚖️ 06. Legal'}
                {currentTab === 'coolify' && '🖥️ Capacidad Coolify'}
                {currentTab === 'connections' && '🔐 Bóveda & Conexiones'}
                {currentTab === 'analytics' && '📊 Métricas & Uptime'}
                {currentTab === 'incidents' && '⚠️ Registro de Caídas'}
                {currentTab === 'inspector' && '⚡ Inspector HTTP'}
                {currentTab === 'ai_hub' && '🤖 Launchpad AI Hub'}
                {currentTab === 'settings' && '⚙️ Ajustes & SQLite'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Quick search button */}
            <button
              onClick={() => setIsCommandPaletteOpen(true)}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-mono transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Buscar...</span>
              <kbd className="px-1 text-[10px] bg-white border border-slate-200 rounded">⌘K</kbd>
            </button>

            {/* Refresh all */}
            <button
              onClick={handleRefreshAll}
              disabled={isCheckingAll}
              title="Escanear estado de todas las URLs"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-teal-600 ${isCheckingAll ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {isCheckingAll ? 'Escaneando...' : 'Verificar Todos'}
              </span>
            </button>

            {/* New folder button */}
            <button
              onClick={() => {
                setEditingFolder(null);
                setIsFolderModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold text-xs transition-all shadow-2xs cursor-pointer"
              title="Crear nueva carpeta"
            >
              <FolderPlus className="w-4 h-4 text-emerald-600" />
              <span className="hidden sm:inline">Nueva Carpeta</span>
            </button>

            {/* Add program */}
            <button
              onClick={() => {
                setEditingService(null);
                setIsAddModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span className="hidden sm:inline">Agregar Programa</span>
              <span className="sm:hidden">Nuevo</span>
            </button>

            {/* Launchpad AI Drawer Trigger */}
            <button
              onClick={() => setIsHermesOpen(true)}
              className="p-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition-colors shadow-2xs cursor-pointer relative"
              title="Abrir Launchpad AI (Ollama)"
            >
              <Bot className="w-4 h-4" />
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
            </button>

            {/* User & Logout */}
            <button
              onClick={handleLogout}
              title={`Cerrar sesión (${user.username})`}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 text-xs font-semibold cursor-pointer"
            >
              <span className="hidden lg:inline font-mono">{user.username}</span>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Views Container */}
        <main className="flex-1 p-4 sm:p-8 pb-24 md:pb-8 max-w-7xl w-full mx-auto">
          {/* TAB: ODOO-STYLE APP LAUNCHER */}
          {currentTab === 'home' && (
            <AppLauncherView stats={stats} onSelectTab={setCurrentTab} />
          )}

          {/* TAB: LAUNCHPAD */}
          {currentTab === 'launchpad' && (
            <div className="space-y-6">
              {/* Global Health Overview */}
              <StatsOverview stats={stats} />

              {/* Pinned Favorites Section (at root when not searching) */}
              {selectedFolderId === null && !searchQuery.trim() && services.some((s) => s.is_pinned) && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Pin className="w-4 h-4 text-amber-500" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 font-mono">
                      Favoritos Fijados ({services.filter((s) => s.is_pinned).length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {services
                      .filter((s) => s.is_pinned)
                      .map((service) => (
                        <ServiceCard
                          key={`pin-${service.id}`}
                          service={service}
                          onCheckSingle={handleCheckSingle}
                          onDelete={handleDeleteService}
                          onTogglePin={handleTogglePin}
                          onSelectDetails={setDetailService}
                          onEdit={(srv) => {
                            setEditingService(srv);
                            setIsAddModalOpen(true);
                          }}
                        />
                      ))}
                  </div>
                </div>
              )}

              {/* Folders Section / Breadcrumb */}
              {selectedFolderId === null ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Folder className="w-4 h-4 text-emerald-600" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 font-mono">
                        Carpetas ({folders.length})
                      </h2>
                    </div>
                    <button
                      onClick={() => {
                        setEditingFolder(null);
                        setIsFolderModalOpen(true);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>Agregar Carpeta</span>
                    </button>
                  </div>

                  {folders.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Aún no tienes carpetas. Crea una para agrupar tus programas por proyecto o entorno.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                      {folders.map((folder) => {
                        const folderServices = services.filter((s) => s.folder_id === folder.id);
                        const offlineCount = folderServices.filter((s) => s.status === 'offline').length;
                        const colorMap: Record<string, string> = {
                          emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                          sky: 'bg-sky-50 text-sky-700 border-sky-200',
                          purple: 'bg-purple-50 text-purple-700 border-purple-200',
                          amber: 'bg-amber-50 text-amber-700 border-amber-200',
                          rose: 'bg-rose-50 text-rose-700 border-rose-200',
                          slate: 'bg-slate-100 text-slate-700 border-slate-300',
                        };
                        const badgeCls = colorMap[folder.color] || colorMap.emerald;

                        return (
                          <div
                            key={folder.id}
                            draggable
                            onDragStart={() => setDraggedFolderId(folder.id)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleFolderDrop(folder.id)}
                            onClick={() => setSelectedFolderId(folder.id)}
                            className={`group relative p-3 rounded-xl border transition-all cursor-pointer shadow-2xs ${
                              draggedFolderId === folder.id
                                ? 'border-emerald-500 bg-emerald-50/40 opacity-60'
                                : 'border-slate-200 hover:border-emerald-400 bg-slate-50/70 hover:bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1 mb-2">
                              <div className="flex items-center gap-1.5">
                                <GripVertical className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 cursor-grab" />
                                <div className={`p-2 rounded-lg border ${badgeCls}`}>
                                  <Folder className="w-4 h-4" />
                                </div>
                              </div>
                              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingFolder(folder);
                                    setIsFolderModalOpen(true);
                                  }}
                                  title="Editar carpeta"
                                  className="p-1 rounded hover:bg-slate-200 text-slate-500"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteFolder(folder);
                                  }}
                                  title="Eliminar carpeta"
                                  className="p-1 rounded hover:bg-rose-100 text-slate-500 hover:text-rose-600"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            <div className="font-bold text-xs text-slate-900 truncate">{folder.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center justify-between">
                              <span>{folderServices.length} prog.</span>
                              {offlineCount > 0 && (
                                <span className="text-rose-600 font-bold">{offlineCount} caídos</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-emerald-200 rounded-2xl p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setSelectedFolderId(null)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Todas las carpetas</span>
                    </button>
                    <div className="flex items-center gap-2">
                      <Folder className="w-4 h-4 text-emerald-600" />
                      <span className="font-bold text-sm text-slate-900">
                        {folders.find((f) => f.id === selectedFolderId)?.name || 'Carpeta'}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        ({filteredServices.length} programas)
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setEditingService(null);
                      setIsAddModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Agregar Programa en esta Carpeta</span>
                  </button>
                </div>
              )}

              {/* Search, Filter Bar and View Switcher */}
              <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                {/* Search box */}
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por nombre, URL, tag o categoría..."
                    className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:bg-white transition-all"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Filters & Status Segmented Controls */}
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Category dropdown */}
                  {categories.length > 0 && (
                    <select
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      className="px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:border-emerald-500"
                    >
                      <option value="all">Todas las categorías ({scopedServices.length})</option>
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Status segmented buttons */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl text-xs">
                    <button
                      onClick={() => setStatusFilter('all')}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                        statusFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Todos ({scopedServices.length})
                    </button>
                    <button
                      onClick={() => setStatusFilter('online')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                        statusFilter === 'online'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-semibold shadow-2xs'
                          : 'text-slate-600 hover:text-emerald-700'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span>Activos ({scopedServices.filter((s) => s.status === 'online').length})</span>
                    </button>
                    <button
                      onClick={() => setStatusFilter('offline')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                        statusFilter === 'offline'
                          ? 'bg-rose-50 text-rose-800 border border-rose-300 font-semibold shadow-2xs'
                          : 'text-slate-600 hover:text-rose-700'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      <span>Caídos ({scopedServices.filter((s) => s.status === 'offline').length})</span>
                    </button>
                  </div>

                  {/* View Mode Toggle (Grid vs Table) */}
                  <div className="flex items-center p-1 bg-slate-100 border border-slate-200 rounded-xl text-xs">
                    <button
                      onClick={() => setViewMode('grid')}
                      title="Vista Grill Cards (con Aros)"
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        viewMode === 'grid'
                          ? 'bg-white text-emerald-700 shadow-2xs font-bold'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setViewMode('table')}
                      title="Vista Tabla Compacta"
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        viewMode === 'table'
                          ? 'bg-white text-emerald-700 shadow-2xs font-bold'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <TableIcon className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Services Rendering */}
              {loading ? (
                <div className="py-20 flex flex-col items-center justify-center text-center">
                  <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
                  <p className="text-sm text-slate-500 font-medium">Cargando programas desde SQLite...</p>
                </div>
              ) : filteredServices.length === 0 ? (
                <div className="py-16 px-4 text-center rounded-2xl border border-dashed border-slate-300 bg-white shadow-xs">
                  <Globe className="w-12 h-12 text-slate-400 mx-auto mb-3" />
                  <h3 className="text-base font-bold text-slate-800">
                    No se encontraron programas
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">
                    {searchQuery || selectedCategory !== 'all' || statusFilter !== 'all'
                      ? 'Ningún programa coincide con los filtros de búsqueda actuales.'
                      : 'Aún no has registrado ninguna URL en la base de datos SQLite.'}
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    {(searchQuery || selectedCategory !== 'all' || statusFilter !== 'all') && (
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory('all');
                          setStatusFilter('all');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 cursor-pointer border border-slate-200"
                      >
                        Limpiar Filtros
                      </button>
                    )}
                    <button
                      onClick={() => setIsAddModalOpen(true)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/20"
                    >
                      <Plus className="w-4 h-4 stroke-[3]" />
                      <span>Agregar Primer Programa</span>
                    </button>
                  </div>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredServices.map((service) => (
                    <ServiceCard
                      key={service.id}
                      service={service}
                      onCheckSingle={handleCheckSingle}
                      onDelete={handleDeleteService}
                      onTogglePin={handleTogglePin}
                      onSelectDetails={setDetailService}
                      onEdit={(srv) => {
                        setEditingService(srv);
                        setIsAddModalOpen(true);
                      }}
                    />
                  ))}
                </div>
              ) : (
                <TableView
                  services={filteredServices}
                  onCheckSingle={handleCheckSingle}
                  onDelete={handleDeleteService}
                  onEdit={(srv) => {
                    setEditingService(srv);
                    setIsAddModalOpen(true);
                  }}
                />
              )}
            </div>
          )}

          {/* TAB: AGENTS & APPROVALS */}
          {currentTab === 'agents' && <AgentsView services={services} />}

          {/* TAB: PROCUREMENT & ERP */}
          {currentTab === 'procurement' && <ProcurementView />}

          {/* TAB: N8N WORKFLOWS */}
          {currentTab === 'n8n' && <N8nView />}

          {/* TAB: CORREO & BORRADORES */}
          {currentTab === 'email' && <EmailView onOpenConnections={() => setCurrentTab('connections')} />}

          {/* TABS: COMPANY DEPARTMENTS */}
          {(currentTab === 'dept_sales' ||
            currentTab === 'dept_admin' ||
            currentTab === 'dept_commercial' ||
            currentTab === 'dept_marketing' ||
            currentTab === 'dept_systems' ||
            currentTab === 'dept_legal') && (
            <DepartmentView
              department={currentTab}
              services={services}
              onNavigateTab={setCurrentTab}
            />
          )}

          {/* TAB: CRM CHATWOOT */}
          {currentTab === 'crm' && <CrmView />}

          {/* TAB: COOLIFY CAPACITY */}
          {currentTab === 'coolify' && <CoolifyView />}

          {/* TAB: CONNECTIONS VAULT */}
          {currentTab === 'connections' && <ConnectionsView />}

          {/* TAB: ANALYTICS */}
          {currentTab === 'analytics' && (
            <AnalyticsView services={services} stats={stats} />
          )}

          {/* TAB: INCIDENTS */}
          {currentTab === 'incidents' && (
            <IncidentsView onCheckService={handleCheckSingle} />
          )}

          {/* TAB: INSPECTOR */}
          {currentTab === 'inspector' && (
            <InspectorView onSaveToLaunchpad={handleQuickSaveFromInspector} />
          )}

          {/* TAB: LAUNCHPAD AI HUB */}
          {currentTab === 'ai_hub' && (
            <HermesHubView
              services={services}
              onRefreshServices={fetchServicesAndStats}
            />
          )}

          {/* TAB: SETTINGS */}
          {currentTab === 'settings' && (
            <SettingsView
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((prev) => !prev)}
              pingIntervalSec={pingIntervalSec}
              onChangePingInterval={setPingIntervalSec}
              onRefreshData={fetchServicesAndStats}
              categories={categoriesMaster}
              onRefreshCategories={fetchServicesAndStats}
            />
          )}
        </main>
      </div>

      {/* Modals & Command Palette */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        services={services}
      />

      <AddServiceModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setEditingService(null);
        }}
        onServiceAdded={handleServiceAdded}
        onServiceUpdated={handleServiceUpdated}
        editingService={editingService}
        folders={folders}
        categories={categoriesMaster}
        defaultFolderId={selectedFolderId && selectedFolderId !== '__none__' ? selectedFolderId : null}
      />

      <FolderModal
        isOpen={isFolderModalOpen}
        onClose={() => {
          setIsFolderModalOpen(false);
          setEditingFolder(null);
        }}
        onSaved={handleFolderSaved}
        editingFolder={editingFolder}
      />

      <ProgramDetailModal
        service={detailService}
        onClose={() => setDetailService(null)}
      />

      <HermesAgentDrawer
        isOpen={isHermesOpen}
        onClose={() => setIsHermesOpen(false)}
        onRefreshServices={fetchServicesAndStats}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold bg-white border-slate-200 text-slate-900">
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-1.5 flex items-center justify-around shadow-lg">
        {[
          { id: 'home' as SidebarTab, label: 'Apps', icon: Grid },
          { id: 'launchpad' as SidebarTab, label: 'Programas', icon: Rocket },
          { id: 'agents' as SidebarTab, label: 'Agentes', icon: Users },
          { id: 'procurement' as SidebarTab, label: 'Compras', icon: ShoppingCart },
          { id: 'crm' as SidebarTab, label: 'CRM', icon: MessageSquare },
        ].map((item) => {
          const Icon = item.icon;
          const active = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setCurrentTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-bold transition-colors ${
                active ? 'text-emerald-700 bg-emerald-50' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
