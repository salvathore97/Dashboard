import os from 'node:os';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { db } from './db.js';
import { pingService } from './pinger.js';
import { getDecryptedConnectionsByType } from './vault.js';

export interface HostTelemetry {
  source: 'local-host' | 'glances';
  cpuCores: number;
  cpuPercent: number;
  loadAvg1m: number;
  ramTotalMb: number;
  ramUsedMb: number;
  ramPercent: number;
  diskTotalGb: number;
  diskUsedGb: number;
  diskPercent: number;
  netRxMb: number;
  netTxMb: number;
  uptimeHours: number;
}

export interface CoolifyInstanceConfig {
  id: string;
  label: string;
  url: string;
  token: string;
  glancesUrl?: string;
}

function getCoolifyInstances(): CoolifyInstanceConfig[] {
  const list: CoolifyInstanceConfig[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (cfg: CoolifyInstanceConfig) => {
    const clean = cfg.url.replace(/\/+$/, '').toLowerCase();
    if (!clean || seenUrls.has(clean)) return;
    seenUrls.add(clean);
    list.push({ ...cfg, url: cfg.url.replace(/\/+$/, '') });
  };

  if (process.env.COOLIFY_HOMELAB_URL && process.env.COOLIFY_HOMELAB_TOKEN) {
    pushUnique({
      id: 'homelab',
      label: 'Coolify Homelab',
      url: process.env.COOLIFY_HOMELAB_URL,
      token: process.env.COOLIFY_HOMELAB_TOKEN,
      glancesUrl: process.env.HOMELAB_GLANCES_URL?.replace(/\/+$/, ''),
    });
  }
  if (process.env.COOLIFY_VPS_URL && process.env.COOLIFY_VPS_TOKEN) {
    pushUnique({
      id: 'vps',
      label: 'Coolify Producción (VPS)',
      url: process.env.COOLIFY_VPS_URL,
      token: process.env.COOLIFY_VPS_TOKEN,
      glancesUrl: process.env.VPS_GLANCES_URL?.replace(/\/+$/, ''),
    });
  }
  if (process.env.COOLIFY_2_URL && process.env.COOLIFY_2_TOKEN) {
    pushUnique({
      id: 'coolify2',
      label: 'Coolify 2 (Office / Hermes)',
      url: process.env.COOLIFY_2_URL,
      token: process.env.COOLIFY_2_TOKEN,
    });
  }

  // Also include Coolify instances stored in the encrypted vault
  for (const conn of getDecryptedConnectionsByType('coolify')) {
    if (conn.base_url && conn.secret) {
      pushUnique({
        id: conn.id,
        label: conn.name,
        url: conn.base_url,
        token: conn.secret,
      });
    }
  }

  return list;
}

export function getLocalHostTelemetry(): HostTelemetry {
  const cpuCores = os.cpus().length || 1;
  const loadAvg1m = Number((os.loadavg()[0] || 0).toFixed(2));
  const cpuPercent = Math.min(100, Math.round((loadAvg1m / cpuCores) * 100));

  let ramTotalMb = Math.round(os.totalmem() / (1024 * 1024));
  let ramFreeMb = Math.round(os.freemem() / (1024 * 1024));
  try {
    const meminfo = fs.readFileSync('/proc/meminfo', 'utf8');
    const totalMatch = meminfo.match(/MemTotal:\s+(\d+)\s+kB/);
    const availMatch = meminfo.match(/MemAvailable:\s+(\d+)\s+kB/);
    if (totalMatch) ramTotalMb = Math.round(Number(totalMatch[1]) / 1024);
    if (availMatch) ramFreeMb = Math.round(Number(availMatch[1]) / 1024);
  } catch {
    // fallback to os.*
  }
  const ramUsedMb = Math.max(0, ramTotalMb - ramFreeMb);
  const ramPercent = ramTotalMb > 0 ? Math.round((ramUsedMb / ramTotalMb) * 100) : 0;

  let diskTotalGb = 0;
  let diskUsedGb = 0;
  let diskPercent = 0;
  try {
    const dfOut = execSync('df -k /', { encoding: 'utf8', timeout: 2000 });
    const lines = dfOut.trim().split('\n');
    if (lines.length >= 2) {
      const parts = lines[1].trim().split(/\s+/);
      if (parts.length >= 5) {
        const totalKb = Number(parts[1]) || 0;
        const usedKb = Number(parts[2]) || 0;
        diskTotalGb = Number((totalKb / (1024 * 1024)).toFixed(1));
        diskUsedGb = Number((usedKb / (1024 * 1024)).toFixed(1));
        diskPercent = Number(String(parts[4]).replace('%', '')) || (totalKb > 0 ? Math.round((usedKb / totalKb) * 100) : 0);
      }
    }
  } catch {
    // ignore
  }

  let netRxMb = 0;
  let netTxMb = 0;
  try {
    const netDev = fs.readFileSync('/proc/net/dev', 'utf8');
    for (const line of netDev.split('\n').slice(2)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('lo:')) continue;
      const parts = trimmed.split(/[:\s]+/);
      if (parts.length >= 10) {
        netRxMb += (Number(parts[1]) || 0) / (1024 * 1024);
        netTxMb += (Number(parts[9]) || 0) / (1024 * 1024);
      }
    }
  } catch {
    // ignore
  }

  return {
    source: 'local-host',
    cpuCores,
    cpuPercent,
    loadAvg1m,
    ramTotalMb,
    ramUsedMb,
    ramPercent,
    diskTotalGb,
    diskUsedGb,
    diskPercent,
    netRxMb: Number(netRxMb.toFixed(1)),
    netTxMb: Number(netTxMb.toFixed(1)),
    uptimeHours: Number((os.uptime() / 3600).toFixed(1)),
  };
}

async function fetchCoolifyJson(baseUrl: string, token: string, endpoint: string) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    clearTimeout(timeoutId);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    clearTimeout(timeoutId);
    return null;
  }
}

export async function getCoolifyOverview() {
  const instances = getCoolifyInstances();
  const localTelemetry = getLocalHostTelemetry();

  const results = await Promise.all(
    instances.map(async (inst) => {
      const [servers, apps, services, versionRes] = await Promise.all([
        fetchCoolifyJson(inst.url, inst.token, '/api/v1/servers'),
        fetchCoolifyJson(inst.url, inst.token, '/api/v1/applications'),
        fetchCoolifyJson(inst.url, inst.token, '/api/v1/services'),
        fetch(`${inst.url}/api/v1/version`, { headers: { Authorization: `Bearer ${inst.token}` } })
          .then((r) => (r.ok ? r.text() : null))
          .catch(() => null),
      ]);

      const srv = Array.isArray(servers) ? servers[0] : null;
      const settings = srv?.settings || {};
      const patch = settings?.patch_check_result || {};

      const appList = Array.isArray(apps) ? apps : [];
      const svcList = Array.isArray(services) ? services : [];

      return {
        id: inst.id,
        label: inst.label,
        baseUrl: inst.url,
        connected: Boolean(srv) || appList.length > 0 || svcList.length > 0,
        server: srv
          ? {
              uuid: srv.uuid,
              name: srv.name,
              ip: srv.ip,
              isReachable: Boolean(settings.is_reachable),
              os: patch.osId || 'linux',
              kernel: patch.kernels?.running || null,
              dockerVersion: settings.docker_version || null,
              composeVersion: settings.compose_version || null,
              pendingUpdates: patch.total_updates ?? 0,
              updatesList: Array.isArray(patch.updates) ? patch.updates.slice(0, 30) : [],
              rebootRequired: Boolean(patch.reboot_required),
              coolifyVersion: versionRes ? versionRes.trim() : null,
              sentinelEnabled: Boolean(settings.is_sentinel_enabled),
              sentinelUpdatedAt: srv.sentinel_updated_at || null,
            }
          : null,
        counts: {
          runningApps: appList.filter((a: any) => String(a.status || '').startsWith('running')).length,
          totalApps: appList.length,
          runningServices: svcList.filter((s: any) => String(s.status || '').startsWith('running')).length,
          totalServices: svcList.length,
        },
        telemetry: inst.id === 'homelab' ? localTelemetry : null,
        apps: appList.map((a: any) => ({
          uuid: a.uuid,
          name: a.name,
          fqdn: a.fqdn,
          status: a.status,
          buildPack: a.build_pack,
          gitRepository: a.git_repository,
          gitBranch: a.git_branch,
          limitsMemory: a.limits_memory || '0',
          limitsCpus: a.limits_cpus || '0',
          limitsCpuShares: a.limits_cpu_shares || 1024,
          updatedAt: a.updated_at,
        })),
      };
    })
  );

  return {
    configured: instances.length > 0,
    instances: results,
    localTelemetry,
  };
}

export async function getCoolifyAppDetailsByUrl(targetUrl: string) {
  const instances = getCoolifyInstances();
  const cleanTarget = targetUrl.trim().replace(/\/+$/, '').toLowerCase();
  if (!cleanTarget) return null;

  for (const inst of instances) {
    const apps = await fetchCoolifyJson(inst.url, inst.token, '/api/v1/applications');
    if (!Array.isArray(apps)) continue;

    const matched = apps.find((a: any) => {
      if (!a.fqdn) return false;
      const urls = String(a.fqdn)
        .split(',')
        .map((u) => u.trim().replace(/\/+$/, '').toLowerCase());
      return urls.some((u) => u === cleanTarget || cleanTarget.startsWith(u));
    });

    if (matched) {
      return {
        instanceId: inst.id,
        instanceLabel: inst.label,
        uuid: matched.uuid,
        name: matched.name,
        status: matched.status,
        buildPack: matched.build_pack,
        gitRepository: matched.git_repository,
        gitBranch: matched.git_branch,
        limitsMemory: matched.limits_memory || '0',
        limitsCpus: matched.limits_cpus || '0',
        limitsCpuShares: matched.limits_cpu_shares || 1024,
        updatedAt: matched.updated_at,
        hostTelemetry: inst.id === 'homelab' ? getLocalHostTelemetry() : null,
      };
    }
  }

  return null;
}

export async function validateCoolifyServer(instanceId: string) {
  const inst = getCoolifyInstances().find((i) => i.id === instanceId);
  if (!inst) throw new Error('Instancia Coolify no configurada');
  const servers = await fetchCoolifyJson(inst.url, inst.token, '/api/v1/servers');
  const srv = Array.isArray(servers) ? servers[0] : null;
  if (!srv?.uuid) throw new Error('Servidor no encontrado');

  const res = await fetch(`${inst.url}/api/v1/servers/${srv.uuid}/validate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${inst.token}` },
  });
  return res.json().catch(() => ({ message: 'Validación iniciada' }));
}

export async function deployCoolifyApp(instanceId: string, appUuid: string) {
  const inst = getCoolifyInstances().find((i) => i.id === instanceId);
  if (!inst) throw new Error('Instancia Coolify no configurada');

  const res = await fetch(`${inst.url}/api/v1/deploy?uuid=${encodeURIComponent(appUuid)}&force=false`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${inst.token}` },
  });
  if (!res.ok) {
    throw new Error(`Coolify respondió HTTP ${res.status}`);
  }
  return res.json().catch(() => ({ message: 'Deploy en cola' }));
}

export async function syncCoolifyAppsToDashboard() {
  const instances = getCoolifyInstances();
  const existingServices = db.getServices();
  const existingUrls = new Set(existingServices.map((s) => s.url.replace(/\/+$/, '').toLowerCase()));
  const existingFolders = db.getFolders();

  let added = 0;
  let skipped = 0;

  for (const inst of instances) {
    const apps = await fetchCoolifyJson(inst.url, inst.token, '/api/v1/applications');
    if (!Array.isArray(apps)) continue;

    let folder = existingFolders.find((f) => f.name.toLowerCase() === inst.label.toLowerCase());
    if (!folder) {
      folder = db.addFolder({
        name: inst.label,
        color: inst.id === 'vps' ? 'emerald' : 'sky',
        description: `Aplicaciones activas en ${inst.label}`,
      });
      existingFolders.push(folder);
    }

    const category = inst.id === 'vps' ? 'Producción' : 'Homelab';
    for (const app of apps) {
      if (!app.status || !String(app.status).startsWith('running') || !app.fqdn) continue;
      const primaryUrl = String(app.fqdn).split(',')[0].trim().replace(/\/+$/, '');
      if (!primaryUrl || primaryUrl === 'null') continue;

      if (existingUrls.has(primaryUrl.toLowerCase())) {
        skipped++;
        continue;
      }
      existingUrls.add(primaryUrl.toLowerCase());

      const created = db.addService({
        name: app.name,
        url: primaryUrl,
        category,
        folder_id: folder.id,
        description: `Coolify (${app.status})`,
        tags: ['coolify', category.toLowerCase()],
      });
      await pingService(created, false);
      added++;
    }
  }

  if (added > 0) db.persist();
  return { added, skipped };
}
