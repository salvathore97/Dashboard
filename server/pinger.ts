import tls from 'node:tls';
import { db, ServiceRecord } from './db.js';

export interface PingResult {
  serviceId: string;
  status: 'online' | 'offline' | 'degraded';
  statusCode: number;
  responseTimeMs: number;
  errorMessage?: string;
  sslDaysRemaining?: number | null;
  sslExpiresAt?: string | null;
  timestamp: string;
}

function buildCheckUrl(baseUrl: string, checkPath?: string): string {
  let targetUrl = baseUrl.trim();
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    targetUrl = 'https://' + targetUrl;
  }
  if (!checkPath || !checkPath.trim()) return targetUrl;

  try {
    const parsed = new URL(targetUrl);
    const cleanPath = checkPath.trim().startsWith('/') ? checkPath.trim() : `/${checkPath.trim()}`;
    parsed.pathname = cleanPath;
    return parsed.toString();
  } catch {
    return targetUrl;
  }
}

function isStatusCodeAccepted(statusCode: number, expectedSpec?: string): boolean {
  const spec = (expectedSpec || '200-399').trim();
  if (!spec) return statusCode >= 200 && statusCode < 400;

  const parts = spec.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Number(startStr);
      const end = Number(endStr);
      if (!Number.isNaN(start) && !Number.isNaN(end) && statusCode >= start && statusCode <= end) {
        return true;
      }
    } else {
      const exact = Number(part);
      if (!Number.isNaN(exact) && statusCode === exact) {
        return true;
      }
    }
  }
  return false;
}

async function getSslInfo(targetUrl: string): Promise<{ daysRemaining: number; expiresAt: string } | null> {
  if (!targetUrl.startsWith('https://')) return null;
  try {
    const parsed = new URL(targetUrl);
    const host = parsed.hostname;
    const port = parsed.port ? Number(parsed.port) : 443;

    return await new Promise((resolve) => {
      let settled = false;
      const done = (val: { daysRemaining: number; expiresAt: string } | null) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      const socket = tls.connect(
        {
          host,
          port,
          servername: host,
          rejectUnauthorized: false,
        },
        () => {
          try {
            const cert = socket.getPeerCertificate();
            if (cert && cert.valid_to) {
              const expDate = new Date(cert.valid_to);
              if (!Number.isNaN(expDate.getTime())) {
                const days = Math.floor((expDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                done({ daysRemaining: days, expiresAt: expDate.toISOString() });
                socket.end();
                return;
              }
            }
          } catch {
            // ignore
          }
          socket.end();
          done(null);
        }
      );

      socket.setTimeout(2500, () => {
        socket.destroy();
        done(null);
      });

      socket.on('error', () => {
        done(null);
      });
    });
  } catch {
    return null;
  }
}

export async function pingService(service: ServiceRecord, persistImmediately = true): Promise<PingResult> {
  const startTime = performance.now();
  const timestamp = new Date().toISOString();
  const targetUrl = buildCheckUrl(service.url, service.check_path);
  const method = service.check_method === 'HEAD' ? 'HEAD' : 'GET';
  const latencyThreshold = Number(service.latency_threshold_ms) || 1400;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const [response, sslInfo] = await Promise.all([
      fetch(targetUrl, {
        method,
        signal: controller.signal,
        headers: {
          'User-Agent': 'Launchpad-Status-Monitor/2.0',
          'Accept': '*/*',
        },
        redirect: 'follow',
      }),
      getSslInfo(targetUrl),
    ]);

    await response.body?.cancel().catch(() => {});
    clearTimeout(timeoutId);

    const duration = Math.round(performance.now() - startTime);
    const statusCode = response.status;

    let status: 'online' | 'offline' | 'degraded' = 'online';
    if (isStatusCodeAccepted(statusCode, service.expected_status_codes)) {
      status = duration > latencyThreshold ? 'degraded' : 'online';
    } else if (statusCode >= 400 && statusCode < 500) {
      status = 'degraded';
    } else {
      status = 'offline';
    }

    const result: PingResult = {
      serviceId: service.id,
      status,
      statusCode,
      responseTimeMs: duration,
      sslDaysRemaining: sslInfo?.daysRemaining ?? null,
      sslExpiresAt: sslInfo?.expiresAt ?? null,
      timestamp,
    };

    db.recordCheckResult(
      service.id,
      {
        status: result.status,
        statusCode: result.statusCode,
        responseTimeMs: result.responseTimeMs,
        sslDaysRemaining: result.sslDaysRemaining,
        sslExpiresAt: result.sslExpiresAt,
      },
      persistImmediately
    );

    return result;
  } catch (err: any) {
    clearTimeout(timeoutId);
    const duration = Math.round(performance.now() - startTime);
    const isTimeout = err?.name === 'AbortError';

    const result: PingResult = {
      serviceId: service.id,
      status: 'offline',
      statusCode: isTimeout ? 504 : 0,
      responseTimeMs: isTimeout ? 6000 : duration,
      errorMessage: isTimeout
        ? 'Tiempo de espera agotado (Timeout > 6s)'
        : (err?.message || 'Error de conexión / Red inalcanzable'),
      timestamp,
    };

    db.recordCheckResult(
      service.id,
      {
        status: 'offline',
        statusCode: result.statusCode,
        responseTimeMs: result.responseTimeMs,
        errorMessage: result.errorMessage,
      },
      persistImmediately
    );

    return result;
  }
}

export async function pingAllServices(): Promise<PingResult[]> {
  const services = db.getServices();
  const CONCURRENCY = 6;
  const results: PingResult[] = [];

  for (let i = 0; i < services.length; i += CONCURRENCY) {
    const batch = services.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(batch.map((s) => pingService(s, false)));
    results.push(...batchResults);
  }

  if (services.length > 0) {
    db.persist();
  }

  return results;
}

let monitorInterval: NodeJS.Timeout | null = null;

export function startBackgroundMonitor(intervalMs = 60000) {
  if (monitorInterval) clearInterval(monitorInterval);
  monitorInterval = setInterval(async () => {
    try {
      await pingAllServices();
    } catch (e) {
      console.error('Background monitor check error:', e);
    }
  }, intervalMs);
}
