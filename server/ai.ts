import { db } from './db.js';
import { pingService, pingAllServices } from './pinger.js';
import {
  getDecryptedConnectionById,
  getDecryptedConnectionsByType,
  listSafeConnections,
} from './vault.js';

export interface AiChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  toolCalls?: Array<{
    name: string;
    args: any;
    result?: any;
  }>;
}

export function getOllamaConfig() {
  const vaultOllama = getDecryptedConnectionsByType('ollama')[0];
  const baseUrl =
    vaultOllama?.base_url ||
    db.getSetting('ollama_url') ||
    process.env.OLLAMA_BASE_URL ||
    'http://localhost:11434';
  const model =
    vaultOllama?.model ||
    db.getSetting('ollama_model') ||
    process.env.OLLAMA_MODEL ||
    'llama3.1';
  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    model,
  };
}

export function getAvailableAgents() {
  const conns = listSafeConnections().filter((c) => c.enabled);
  const agents: Array<{ id: string; name: string; type: string; model?: string; url?: string }> = [];

  const hasVaultOllama = conns.some((c) => c.type === 'ollama');
  if (!hasVaultOllama) {
    const { model } = getOllamaConfig();
    agents.push({ id: 'ollama-default', name: 'Ollama (Local / Env)', type: 'ollama', model });
  }

  for (const c of conns) {
    if (['ollama', 'hermes', 'openrouter', 'openai', 'gemini', 'deskrpg'].includes(c.type)) {
      agents.push({
        id: c.id,
        name: c.name,
        type: c.type,
        model: c.model || undefined,
        url: c.type === 'deskrpg' ? c.base_url : undefined,
      });
    }
  }

  return agents;
}

const ollamaTools = [
  {
    type: 'function',
    function: {
      name: 'list_services',
      description:
        'Obtiene la lista completa de programas y páginas web registradas en el Launchpad con su estado actual (online, offline, degraded), latencia y porcentaje de estabilidad.',
      parameters: {
        type: 'object',
        properties: {
          filter: {
            type: 'string',
            description: 'Opcional: filtrar por "online", "offline" o categoría.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_service',
      description:
        'Registra un nuevo programa o URL web en SQLite y realiza un chequeo inmediato de salud.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nombre del programa o servicio' },
          url: { type: 'string', description: 'URL completa con https:// o http://' },
          category: { type: 'string', description: 'Categoría opcional' },
          description: { type: 'string', description: 'Descripción breve' },
        },
        required: ['name', 'url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_service_status',
      description:
        'Ejecuta un ping en tiempo real a un programa o URL existente para verificar su estado y latencia.',
      parameters: {
        type: 'object',
        properties: {
          name_or_url: { type: 'string', description: 'Nombre o URL del servicio a verificar' },
        },
        required: ['name_or_url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_service',
      description: 'Elimina un programa o URL de la base de datos SQLite.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nombre exacto o aproximado del programa a eliminar' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_system_status',
      description:
        'Obtiene un resumen global del estado del sistema: total de programas, activos, caídos y latencia promedio.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
];

async function executeTool(name: string, args: any = {}) {
  switch (name) {
    case 'list_services': {
      const all = db.getServices();
      const filtered = args.filter
        ? all.filter(
            (s) =>
              s.status === args.filter ||
              s.category.toLowerCase().includes(String(args.filter).toLowerCase())
          )
        : all;
      return {
        count: filtered.length,
        services: filtered.map((s) => ({
          id: s.id,
          name: s.name,
          url: s.url,
          category: s.category,
          status: s.status,
          latency_ms: s.last_response_time_ms,
          uptime_percent: s.uptime_percentage,
          last_checked: s.last_checked_at,
        })),
      };
    }

    case 'add_service': {
      const added = db.addService({
        name: args.name,
        url: args.url,
        category: args.category || 'General',
        description: args.description || '',
      });
      const checkResult = await pingService(added);
      const updated = db.getService(added.id);
      return {
        success: true,
        message: `Servicio "${args.name}" agregado y guardado en SQLite.`,
        service: updated,
        initialPing: checkResult,
      };
    }

    case 'check_service_status': {
      const query = String(args.name_or_url || '').toLowerCase();
      const all = db.getServices();
      const matched = all.find(
        (s) => s.name.toLowerCase().includes(query) || s.url.toLowerCase().includes(query)
      );
      if (!matched) {
        return {
          success: false,
          error: `No se encontró ningún servicio registrado que coincida con "${args.name_or_url}".`,
        };
      }
      const result = await pingService(matched);
      return {
        success: true,
        service: matched.name,
        url: matched.url,
        status: result.status,
        statusCode: result.statusCode,
        responseTimeMs: result.responseTimeMs,
        errorMessage: result.errorMessage,
        uptime_percent: matched.uptime_percentage,
      };
    }

    case 'delete_service': {
      const query = String(args.name || '').toLowerCase();
      const all = db.getServices();
      const matched = all.find((s) => s.name.toLowerCase().includes(query));
      if (!matched) {
        return { success: false, error: `No se encontró servicio con nombre "${args.name}".` };
      }
      db.deleteService(matched.id);
      return { success: true, message: `Servicio "${matched.name}" eliminado correctamente.` };
    }

    case 'get_system_status': {
      const stats = db.getStats();
      const all = db.getServices();
      const offlineNames = all.filter((s) => s.status === 'offline').map((s) => s.name);
      return {
        ...stats,
        offlineServices: offlineNames,
      };
    }

    default:
      return { error: `Herramienta desconocida: ${name}` };
  }
}

export async function processAiChat(
  userMessage: string,
  history: AiChatMessage[] = [],
  targetId?: string,
  options?: { modelOverride?: string; temperature?: number }
): Promise<{ reply: string; toolResults: any[]; provider: string }> {
  const temp = typeof options?.temperature === 'number' ? options.temperature : 0.7;

  // Route to Gemini, Hermes Agent, OpenRouter, or OpenAI if selected from vault
  if (targetId && targetId !== 'ollama-default') {
    const conn = getDecryptedConnectionById(targetId);
    if (conn && conn.type === 'gemini') {
      const modelName = options?.modelOverride || conn.model || 'gemini-2.5-flash';
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 35000);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(conn.secret)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [
                ...history.slice(-6).map((m) => ({
                  role: m.role === 'assistant' ? 'model' : 'user',
                  parts: [{ text: m.content }],
                })),
                { role: 'user', parts: [{ text: userMessage }] },
              ],
              generationConfig: { temperature: temp },
            }),
          }
        );
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: any = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'Sin respuesta de Gemini.';
        return { reply: text, toolResults: [], provider: `gemini:${modelName}` };
      } catch (err: any) {
        return {
          reply: `No se pudo conectar con ${conn.name}: ${err?.message || 'Error de red'}.`,
          toolResults: [],
          provider: 'gemini:error',
        };
      }
    }

    if (conn && (conn.type === 'hermes' || conn.type === 'openrouter' || conn.type === 'openai')) {
      const endpointBase =
        conn.base_url ||
        (conn.type === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1');
      const modelName =
        options?.modelOverride || conn.model || (conn.type === 'hermes' ? 'hermes-agent' : 'openai/gpt-4o-mini');
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 35000);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (conn.secret) headers['Authorization'] = `Bearer ${conn.secret}`;

        const res = await fetch(`${endpointBase}/chat/completions`, {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            model: modelName,
            temperature: temp,
            messages: [
              ...history.slice(-6).map((m) => ({
                role: m.role === 'assistant' ? 'assistant' : 'user',
                content: m.content,
              })),
              { role: 'user', content: userMessage },
            ],
          }),
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: any = await res.json();
        const content = data?.choices?.[0]?.message?.content || 'Sin respuesta del agente.';
        return {
          reply: content,
          toolResults: [],
          provider: `${conn.type}:${conn.name}`,
        };
      } catch (err: any) {
        return {
          reply: `No se pudo conectar con ${conn.name}: ${err?.message || 'Error de red'}.`,
          toolResults: [],
          provider: `${conn.type}:error`,
        };
      }
    }
  }

  const ollamaCfg = getOllamaConfig();
  const selectedVaultOllama =
    targetId && targetId !== 'ollama-default' ? getDecryptedConnectionById(targetId) : null;
  const baseUrl = (
    selectedVaultOllama?.type === 'ollama' && selectedVaultOllama.base_url
      ? selectedVaultOllama.base_url
      : ollamaCfg.baseUrl
  ).replace(/\/+$/, '');
  const model =
    options?.modelOverride ||
    (selectedVaultOllama?.type === 'ollama' && selectedVaultOllama.model
      ? selectedVaultOllama.model
      : ollamaCfg.model);

  const liveStats = db.getStats();
  const allServicesSnapshot = db.getServices();
  const offlineSnapshot = allServicesSnapshot
    .filter((s) => s.status === 'offline')
    .map((s) => `${s.name} (${s.url})`)
    .join(', ');
  const degradedSnapshot = allServicesSnapshot
    .filter((s) => s.status === 'degraded')
    .map((s) => `${s.name} (HTTP ${s.last_status_code || 'err'})`)
    .join(', ');

  const systemInstruction = `
Eres Launchpad AI, un asistente especializado en DevOps y monitoreo de infraestructura web y aplicaciones.
Tu misión es gestionar el dashboard de URLs y programas del usuario almacenados en SQLite.

Resumen en tiempo real de SQLite ahora mismo:
- Total programas: ${liveStats.total} | Online (verde): ${liveStats.online} | Degradados (amarillo): ${liveStats.degraded} | Caídos (rojo): ${liveStats.offline} | Latencia promedio: ${liveStats.avgLatency}ms | Uptime: ${liveStats.avgUptime}%
- Caídos ahora: ${offlineSnapshot || 'Ninguno'}
- Degradados ahora: ${degradedSnapshot || 'Ninguno'}

Instrucciones:
- Responde siempre en español claro y conciso usando estos datos exactos si preguntan por el estado o servicios caídos.
- Usa las herramientas (tools) cuando necesites agregar URLs, eliminar un servicio o ejecutar un ping/chequeo en vivo.
  `.trim();

  const messages: any[] = [
    { role: 'system', content: systemInstruction },
    ...history.slice(-6).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    })),
    { role: 'user', content: userMessage },
  ];

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000);

    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        think: false,
        messages,
        tools: ollamaTools,
        options: {
          num_ctx: 8192,
          temperature: temp,
        },
        stream: false,
      }),
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`Ollama respondió con HTTP ${res.status}`);
    }

    const data: any = await res.json();
    const assistantMessage = data?.message;
    const toolCalls = assistantMessage?.tool_calls;

    if (Array.isArray(toolCalls) && toolCalls.length > 0) {
      const executedResults: any[] = [];
      const followUpMessages: any[] = [...messages, assistantMessage];

      for (const call of toolCalls) {
        const fnName = call?.function?.name;
        let fnArgs = call?.function?.arguments || {};
        if (typeof fnArgs === 'string') {
          try {
            fnArgs = JSON.parse(fnArgs);
          } catch {
            fnArgs = {};
          }
        }
        if (!fnName) continue;
        const result = await executeTool(fnName, fnArgs);
        executedResults.push({ tool: fnName, args: fnArgs, result });
        followUpMessages.push({
          role: 'tool',
          content: JSON.stringify(result),
        });
      }

      const followUpController = new AbortController();
      const followUpTimeout = setTimeout(() => followUpController.abort(), 90000);

      const followUpRes = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: followUpController.signal,
        body: JSON.stringify({
          model,
          think: false,
          messages: followUpMessages,
          options: {
            num_ctx: 8192,
            temperature: temp,
          },
          stream: false,
        }),
      });
      clearTimeout(followUpTimeout);

      if (followUpRes.ok) {
        const followUpData: any = await followUpRes.json();
        return {
          reply:
            followUpData?.message?.content ||
            'Operación completada con éxito por Launchpad AI.',
          toolResults: executedResults,
          provider: `ollama:${model}`,
        };
      }

      return {
        reply: 'Operación ejecutada en SQLite con éxito.',
        toolResults: executedResults,
        provider: `ollama:${model}`,
      };
    }

    return {
      reply:
        assistantMessage?.content ||
        'Entendido. ¿En qué más puedo ayudarte con tus programas y URLs?',
      toolResults: [],
      provider: `ollama:${model}`,
    };
  } catch (error: any) {
    console.warn(
      `[Launchpad AI] Ollama no disponible (${baseUrl}, modelo ${model}): ${error?.message}. Usando modo determinista.`
    );
    const fallback = await handleDeterministicAgent(userMessage, `${baseUrl} (${model}): ${error?.message || 'timeout'}`);
    return { ...fallback, provider: 'deterministic-fallback' };
  }
}

async function handleDeterministicAgent(
  userMessage: string,
  ollamaErrorDetail = ''
): Promise<{ reply: string; toolResults: any[] }> {
  const msg = userMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const toolResults: any[] = [];

  const urlRegex = /(https?:\/\/[^\s]+)/i;
  const urlMatch = userMessage.match(urlRegex);

  if (
    (msg.includes('agrega') ||
      msg.includes('agregar') ||
      msg.includes('añade') ||
      msg.includes('anade')) &&
    urlMatch
  ) {
    const url = urlMatch[1];
    let name = 'Nueva Página';
    try {
      const parsedUrl = new URL(url);
      name = parsedUrl.hostname.replace('www.', '').split('.')[0];
      name = name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
      // ignore
    }

    const added: any = await executeTool('add_service', {
      name,
      url,
      category: 'General',
      description: 'Agregado mediante Launchpad AI',
    });
    toolResults.push({ tool: 'add_service', args: { name, url }, result: added });

    const initialStatus = added?.initialPing?.status || 'online';
    const initialLatency = added?.initialPing?.responseTimeMs ?? 100;
    const statusText =
      initialStatus === 'online' ? 'activo (anillo verde)' : 'con error (anillo rojo)';
    return {
      reply: `Launchpad AI (modo local): He agregado "${name}" (${url}) a la base de datos SQLite. El estado inicial es ${statusText} con tiempo de respuesta de ${initialLatency}ms.`,
      toolResults,
    };
  }

  if (
    msg.includes('status') ||
    msg.includes('estado') ||
    msg.includes('caid') ||
    msg.includes('degradad') ||
    msg.includes('resumen') ||
    msg.includes('cuant') ||
    msg.includes('programa') ||
    msg.includes('servicio')
  ) {
    const stats: any = await executeTool('get_system_status', {});
    toolResults.push({ tool: 'get_system_status', args: {}, result: stats });

    const offlineList =
      stats.offlineServices && stats.offlineServices.length > 0
        ? `(${stats.offlineServices.join(', ')})`
        : '';
    return {
      reply: `Launchpad AI - Resumen de Salud del Sistema:
• Total de programas monitoreados: ${stats.total ?? 0}
• Activos (anillo verde): ${stats.online ?? 0}
• Caídos (anillo rojo): ${stats.offline ?? 0} ${offlineList}
• Latencia promedio: ${stats.avgLatency ?? 0}ms
• Estabilidad global: ${stats.avgUptime ?? 100}%`,
      toolResults,
    };
  }

  if (
    msg.includes('verificar') ||
    msg.includes('revisa') ||
    msg.includes('ping') ||
    msg.includes('chequea')
  ) {
    await pingAllServices();
    const stats = db.getStats();
    return {
      reply: `Launchpad AI: Se ha completado el escaneo de salud de todos los programas (${stats.total} comprobados). ${stats.online} activos y ${stats.offline} caídos.`,
      toolResults: [{ tool: 'check_all', result: stats }],
    };
  }

  return {
    reply: `Launchpad AI en modo local (${ollamaErrorDetail || 'Ollama sin respuesta a tiempo'}). Puedes pedirme:
1. "Agrega https://mi-sitio.com" para registrar y probar una nueva URL.
2. "¿Cuál es el estado de mis programas?" o "¿Cuántos servicios están caídos?" para ver el resumen real.
3. "Verifica todos los servicios" para lanzar un ping en tiempo real a todas las páginas.

Tip: Revisa tu conexión de Ollama Proxmox en Bóveda & Conexiones (modelo recomendado rápido: qwen2.5:3b o qwen3.5:9b).`,
    toolResults: [],
  };
}

export function getExternalToolSchema() {
  return {
    openapi: '3.0.0',
    info: {
      title: 'Launchpad Status & URL Manager API',
      version: '2.0.0',
      description: 'API externa para que agentes autónomos interactúen con Launchpad y SQLite.',
    },
    tools: ollamaTools,
  };
}
