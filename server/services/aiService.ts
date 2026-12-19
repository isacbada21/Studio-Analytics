import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getContextMarkdownPath, getDb, writeContextMarkdownFile } from '../db/database.ts';
import { listMiningCandidates, listProducts } from './productService.ts';
import { listContentPipelineItems } from './contentService.ts';
import { listContentVideos } from './videoService.ts';
import { generateStudioReport } from './salesAndReportsService.ts';
import type {
  AiAnalysisRecord,
  AiAnalysisType,
  AiContextProfileRecord,
  AiDecisionRecord,
  AiProviderConfigView,
} from '../../shared/types.ts';

const VAULT_KEY_PATH = path.resolve(process.cwd(), 'data', '.vault.key');

function getOrCreateVaultKey(): Buffer {
  const dir = path.dirname(VAULT_KEY_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (fs.existsSync(VAULT_KEY_PATH)) {
    const hex = fs.readFileSync(VAULT_KEY_PATH, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(VAULT_KEY_PATH, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  return key;
}

function encryptSecret(plaintext: string): string {
  const key = getOrCreateVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(payload: string): string | null {
  try {
    const [ivHex, tagHex, dataHex] = payload.split(':');
    if (!ivHex || !tagHex || !dataHex) return null;
    const key = getOrCreateVaultKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

export function saveEncryptedSecret(secretKey: string, plaintext: string): void {
  const db = getDb();
  const raw = plaintext.trim();
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO server_secrets (key, encrypted_value, masked_preview, updated_at)
     VALUES (?, ?, ?, ?)`
  ).run(secretKey, encryptSecret(raw), maskApiKey(raw), nowIso);
}

export function clearEncryptedSecret(secretKey: string): void {
  const db = getDb();
  db.prepare('DELETE FROM server_secrets WHERE key = ?').run(secretKey);
}

export function resolveEncryptedSecret(
  secretKey: string,
  envVarName?: string
): {
  key: string | null;
  source: 'env' | 'server_vault' | 'none';
  masked: string | null;
  updated_at: string | null;
} {
  const envVal = envVarName ? process.env[envVarName]?.trim() : '';
  if (envVal) {
    return {
      key: envVal,
      source: 'env',
      masked: maskApiKey(envVal),
      updated_at: null,
    };
  }
  const db = getDb();
  const row = db
    .prepare('SELECT encrypted_value, masked_preview, updated_at FROM server_secrets WHERE key = ?')
    .get(secretKey) as
    | { encrypted_value: string; masked_preview: string; updated_at: string }
    | undefined;
  if (row) {
    const decrypted = decryptSecret(row.encrypted_value);
    if (decrypted) {
      return {
        key: decrypted,
        source: 'server_vault',
        masked: row.masked_preview,
        updated_at: row.updated_at,
      };
    }
  }
  return { key: null, source: 'none', masked: null, updated_at: null };
}

function isBlockedPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('169.254.') ||
    h.startsWith('192.168.')
  ) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) {
    return true;
  }
  return false;
}

export function sanitizeNvidiaBaseUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (isBlockedPrivateHost(parsed.hostname)) return null;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function resolveNvidiaApiKey(): {
  key: string | null;
  source: 'env' | 'server_vault' | 'none';
  masked: string | null;
} {
  const envKey = process.env.NVIDIA_API_KEY?.trim();
  if (envKey) {
    return { key: envKey, source: 'env', masked: maskApiKey(envKey) };
  }

  const db = getDb();
  const row = db
    .prepare('SELECT encrypted_value, masked_preview FROM server_secrets WHERE key = ?')
    .get('nvidia_api_key') as { encrypted_value: string; masked_preview: string } | undefined;

  if (row) {
    const decrypted = decryptSecret(row.encrypted_value);
    if (decrypted) {
      return { key: decrypted, source: 'server_vault', masked: row.masked_preview };
    }
  }

  return { key: null, source: 'none', masked: null };
}

export function getAiProviderConfig(): AiProviderConfigView {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM ai_provider_configs WHERE provider_id = 'nvidia'`)
    .get() as {
    provider_id: 'nvidia';
    base_url: string;
    model: string;
    enabled: number;
    last_status: 'connected' | 'not_configured' | 'error';
    last_latency_ms: number | null;
    last_error: string | null;
    last_checked_at: string | null;
    total_requests: number;
    total_tokens: number;
    updated_at: string;
  };

  const resolvedKey = resolveNvidiaApiKey();
  const hasKey = Boolean(resolvedKey.key);

  return {
    provider_id: 'nvidia',
    base_url: row.base_url,
    model: row.model,
    enabled: row.enabled === 1,
    has_api_key: hasKey,
    masked_api_key: resolvedKey.masked,
    key_source: resolvedKey.source,
    last_status: !hasKey ? 'not_configured' : row.last_status,
    last_latency_ms: row.last_latency_ms,
    last_error: row.last_error,
    last_checked_at: row.last_checked_at,
    total_requests: Number(row.total_requests) || 0,
    total_tokens: Number(row.total_tokens) || 0,
    updated_at: row.updated_at,
  };
}

export function saveAiProviderConfig(input: {
  base_url?: string;
  model?: string;
  enabled?: boolean;
  api_key?: string;
  clear_api_key?: boolean;
}): { ok: true; config: AiProviderConfigView } | { ok: false; error: string } {
  const db = getDb();
  const current = getAiProviderConfig();
  const nowIso = new Date().toISOString();

  let nextBaseUrl = current.base_url;
  if (input.base_url !== undefined) {
    const clean = sanitizeNvidiaBaseUrl(input.base_url);
    if (!clean) {
      return {
        ok: false,
        error: 'URL do serviço inválida. Use HTTPS público válido (ex: https://integrate.api.nvidia.com/v1).',
      };
    }
    nextBaseUrl = clean;
  }

  const nextModel =
    input.model !== undefined && input.model.trim()
      ? input.model.trim().slice(0, 120)
      : current.model;

  if (input.clear_api_key) {
    db.prepare('DELETE FROM server_secrets WHERE key = ?').run('nvidia_api_key');
  } else if (typeof input.api_key === 'string' && input.api_key.trim()) {
    const rawKey = input.api_key.trim();
    if (/^[•*]+$/.test(rawKey)) {
      return {
        ok: false,
        error: 'Cole a chave NVIDIA completa (começa com nvapi-), não os pontos mascarados.',
      };
    }
    db.prepare(
      `INSERT OR REPLACE INTO server_secrets (key, encrypted_value, masked_preview, updated_at)
       VALUES (?, ?, ?, ?)`
    ).run('nvidia_api_key', encryptSecret(rawKey), maskApiKey(rawKey), nowIso);
  }

  const resolvedAfter = resolveNvidiaApiKey();
  const nextEnabled =
    input.enabled !== undefined ? (input.enabled ? 1 : 0) : resolvedAfter.key ? 1 : 0;
  const nextStatus = resolvedAfter.key
    ? current.last_status === 'not_configured'
      ? 'connected'
      : current.last_status
    : 'not_configured';

  db.prepare(
    `UPDATE ai_provider_configs
     SET base_url = ?, model = ?, enabled = ?, last_status = ?, updated_at = ?
     WHERE provider_id = 'nvidia'`
  ).run(nextBaseUrl, nextModel, nextEnabled, nextStatus, nowIso);

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run('ai', 'update_ai_config', 'manual', `Configuração NVIDIA API atualizada (${nextModel})`, nowIso);

  return { ok: true, config: getAiProviderConfig() };
}

function logIntegrationEvent(
  service: string,
  status: 'ok' | 'warning' | 'error',
  latencyMs: number | null,
  message: string
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO integration_logs (service, status, latency_ms, message, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(service, status, latencyMs, message.slice(0, 500), new Date().toISOString());
}

export async function callNvidiaChatCompletions(options: {
  messages: Array<{ role: 'system' | 'user'; content: string }>;
  maxTokens?: number;
  temperature?: number;
}): Promise<{
  ok: true;
  content: string;
  tokensUsed: number;
  latencyMs: number;
  model: string;
} | {
  ok: false;
  error: string;
  latencyMs: number;
  model: string;
}> {
  const db = getDb();
  const config = getAiProviderConfig();
  const keyInfo = resolveNvidiaApiKey();

  if (!keyInfo.key) {
    return {
      ok: false,
      error: 'NVIDIA API Key não configurada no servidor.',
      latencyMs: 0,
      model: config.model,
    };
  }

  const endpoint = `${config.base_url.replace(/\/+$/, '')}/chat/completions`;
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  const sendRequest = async (includeThinkingToggle: boolean) => {
    const payloadBody: Record<string, unknown> = {
      model: config.model,
      messages: options.messages,
      max_tokens: options.maxTokens ?? 1800,
      temperature: options.temperature ?? 0.3,
    };
    if (includeThinkingToggle && /nemotron/i.test(config.model)) {
      payloadBody.chat_template_kwargs = { enable_thinking: false };
    }
    return fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keyInfo.key}`,
      },
      body: JSON.stringify(payloadBody),
    });
  };

  try {
    let response = await sendRequest(true);
    if (response.status === 400 && /nemotron/i.test(config.model)) {
      response = await sendRequest(false);
    }

    const latencyMs = Date.now() - started;
    const nowIso = new Date().toISOString();

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      let cleanErr = `HTTP ${response.status}: ${errBody.slice(0, 220) || response.statusText}`;
      if (response.status === 401 || response.status === 403) {
        cleanErr =
          'Chave NVIDIA API inválida ou sem permissão (HTTP ' +
          response.status +
          '). Verifique se copiou a chave completa começando com "nvapi-".';
      } else if (response.status === 404 || response.status === 410) {
        cleanErr = `Modelo "${config.model}" não responde ao chat da NVIDIA (HTTP ${response.status}). Clique em "NVIDIA Nemotron 3.5 Lightning 30B (Recomendado)" e tente novamente.`;
      }
      db.prepare(
        `UPDATE ai_provider_configs
         SET last_status = 'error', last_latency_ms = ?, last_error = ?, last_checked_at = ?, total_requests = total_requests + 1
         WHERE provider_id = 'nvidia'`
      ).run(latencyMs, cleanErr, nowIso);
      logIntegrationEvent('nvidia', 'error', latencyMs, cleanErr);
      return { ok: false, error: cleanErr, latencyMs, model: config.model };
    }

    const data = (await response.json()) as {
      choices?: Array<{
        message?: { content?: string | null; reasoning_content?: string | null };
      }>;
      usage?: { total_tokens?: number };
    };

    const rawMsg = data.choices?.[0]?.message;
    const rawContent = rawMsg?.content?.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() || '';
    const content = rawContent;

    if (!content) {
      const emptyErr =
        'O modelo não retornou a resposta final dentro do limite de tokens. Tente novamente ou use "NVIDIA Nemotron 3.5 Bolt".';
      db.prepare(
        `UPDATE ai_provider_configs
         SET last_status = 'error', last_latency_ms = ?, last_error = ?, last_checked_at = ?, total_requests = total_requests + 1
         WHERE provider_id = 'nvidia'`
      ).run(latencyMs, emptyErr, nowIso);
      logIntegrationEvent('nvidia', 'error', latencyMs, emptyErr);
      return { ok: false, error: emptyErr, latencyMs, model: config.model };
    }

    const tokensUsed = Number(data.usage?.total_tokens ?? 0);

    db.prepare(
      `UPDATE ai_provider_configs
       SET last_status = 'connected', last_latency_ms = ?, last_error = NULL, last_checked_at = ?,
           total_requests = total_requests + 1, total_tokens = total_tokens + ?
       WHERE provider_id = 'nvidia'`
    ).run(latencyMs, nowIso, tokensUsed);

    logIntegrationEvent(
      'nvidia',
      'ok',
      latencyMs,
      `Requisição concluída (${config.model}, ${tokensUsed} tokens)`
    );

    return { ok: true, content, tokensUsed, latencyMs, model: config.model };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Tempo limite excedido ao contatar a NVIDIA API (30s).'
          : err.message
        : 'Erro de rede ao contatar NVIDIA API.';
    db.prepare(
      `UPDATE ai_provider_configs
       SET last_status = 'error', last_latency_ms = ?, last_error = ?, last_checked_at = ?, total_requests = total_requests + 1
       WHERE provider_id = 'nvidia'`
    ).run(latencyMs, msg.slice(0, 300), new Date().toISOString());
    logIntegrationEvent('nvidia', 'error', latencyMs, msg);
    return { ok: false, error: msg, latencyMs, model: config.model };
  } finally {
    clearTimeout(timer);
  }
}

export interface NvidiaModelOption {
  id: string;
  label: string;
  recommended?: boolean;
}

const CURATED_NVIDIA_CHAT_MODELS: NvidiaModelOption[] = [
  {
    id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    label: 'NVIDIA Nemotron 3.5 Lightning 30B (Recomendado)',
    recommended: true,
  },
  {
    id: 'nvidia/nemotron-3.5-bolt-e4b',
    label: 'NVIDIA Nemotron 3.5 Bolt (Ultrarrápido)',
    recommended: true,
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    label: 'NVIDIA Nemotron 3.5 Super 120B',
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b',
    label: 'NVIDIA Nemotron 3 Ultra 550B',
  },
  {
    id: 'qwen/qwen4-35b-a3b',
    label: 'Qwen 4 35B',
  },
  {
    id: 'google/gemma-3-12b-it',
    label: 'Google Gemma 3 12B',
  },
  {
    id: 'minimaxai/minimax-m3.1-flash',
    label: 'MiniMax M3.1 Flash',
  },
  {
    id: 'z-ai/glm-5.3-flash',
    label: 'GLM 5.3 Flash',
  },
];

function isChatCapableModelId(id: string): boolean {
  return !/(embed|nvclip|guard|detector|gliner|translate|decision-8b|arctic-embed)/i.test(
    id
  );
}

export async function listAvailableNvidiaModels(): Promise<{
  models: NvidiaModelOption[];
  source: 'live' | 'curated';
}> {
  const config = getAiProviderConfig();
  const keyInfo = resolveNvidiaApiKey();
  const endpoint = `${config.base_url.replace(/\/+$/, '')}/models`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: keyInfo.key ? { Authorization: `Bearer ${keyInfo.key}` } : {},
    });
    if (!res.ok) {
      return { models: CURATED_NVIDIA_CHAT_MODELS, source: 'curated' };
    }
    const payload = (await res.json()) as { data?: Array<{ id?: string }> };
    const liveIds = (payload.data ?? [])
      .map((item) => item.id?.trim() ?? '')
      .filter((id): id is string => id.length > 0 && isChatCapableModelId(id));

    if (liveIds.length === 0) {
      return { models: CURATED_NVIDIA_CHAT_MODELS, source: 'curated' };
    }

    const curatedMap = new Map(CURATED_NVIDIA_CHAT_MODELS.map((m) => [m.id, m]));
    const merged: NvidiaModelOption[] = [];

    for (const curated of CURATED_NVIDIA_CHAT_MODELS) {
      if (liveIds.includes(curated.id)) {
        merged.push(curated);
      }
    }
    for (const id of liveIds.sort()) {
      if (!curatedMap.has(id)) {
        merged.push({ id, label: id });
      }
    }

    return { models: merged, source: 'live' };
  } catch {
    return { models: CURATED_NVIDIA_CHAT_MODELS, source: 'curated' };
  } finally {
    clearTimeout(timer);
  }
}

export async function testNvidiaConnection(): Promise<{
  ok: boolean;
  message: string;
  latencyMs: number;
  config: AiProviderConfigView;
}> {
  const result = await callNvidiaChatCompletions({
    messages: [
      {
        role: 'user',
        content: 'Responda apenas com: OK',
      },
    ],
    maxTokens: 256,
    temperature: 0,
  });

  return {
    ok: result.ok,
    message: result.ok
      ? `Conexão confirmada com ${result.model} (${result.latencyMs} ms).`
      : result.error,
    latencyMs: result.latencyMs,
    config: getAiProviderConfig(),
  };
}

// ---------- Persistent AI Memory ----------

export function getAiContextProfile(): {
  profile: AiContextProfileRecord;
  markdownPath: string;
  markdownPreview: string;
} {
  const db = getDb();
  const profile = db
    .prepare('SELECT * FROM ai_context_profile WHERE id = 1')
    .get() as AiContextProfileRecord;

  const mdPath = getContextMarkdownPath();
  const markdownPreview = fs.existsSync(mdPath)
    ? fs.readFileSync(mdPath, 'utf8')
    : '';

  return { profile, markdownPath: mdPath, markdownPreview };
}

export function updateAiContextProfile(
  input: Partial<Omit<AiContextProfileRecord, 'id' | 'updated_at'>>
): {
  profile: AiContextProfileRecord;
  markdownPath: string;
  markdownPreview: string;
} {
  const db = getDb();
  const current = getAiContextProfile().profile;
  const nowIso = new Date().toISOString();

  const next = {
    operation_name:
      input.operation_name?.trim().slice(0, 120) || current.operation_name,
    operation_goal:
      input.operation_goal?.trim().slice(0, 1000) || current.operation_goal,
    platforms_summary:
      input.platforms_summary?.trim().slice(0, 400) || current.platforms_summary,
    commercial_rules:
      input.commercial_rules?.trim().slice(0, 1500) || current.commercial_rules,
    content_strategy:
      input.content_strategy?.trim().slice(0, 1500) || current.content_strategy,
    preferences:
      input.preferences?.trim().slice(0, 1000) || current.preferences,
    ai_responsibilities:
      input.ai_responsibilities?.trim().slice(0, 1500) || current.ai_responsibilities,
    updated_at: nowIso,
  };

  db.prepare(
    `UPDATE ai_context_profile SET
      operation_name = ?, operation_goal = ?, platforms_summary = ?,
      commercial_rules = ?, content_strategy = ?, preferences = ?,
      ai_responsibilities = ?, updated_at = ?
     WHERE id = 1`
  ).run(
    next.operation_name,
    next.operation_goal,
    next.platforms_summary,
    next.commercial_rules,
    next.content_strategy,
    next.preferences,
    next.ai_responsibilities,
    next.updated_at
  );

  writeContextMarkdownFile(next);
  return getAiContextProfile();
}

export function listAiAnalyses(limit = 20): AiAnalysisRecord[] {
  const db = getDb();
  return db
    .prepare('SELECT * FROM ai_analyses ORDER BY id DESC LIMIT ?')
    .all(Math.min(Math.max(1, limit), 100)) as AiAnalysisRecord[];
}

export function listAiDecisions(limit = 30): AiDecisionRecord[] {
  const db = getDb();
  return db
    .prepare('SELECT * FROM ai_decisions ORDER BY id DESC LIMIT ?')
    .all(Math.min(Math.max(1, limit), 100)) as AiDecisionRecord[];
}

export function createAiDecision(input: {
  title: string;
  category?: string;
  decision_text: string;
  outcome_notes?: string | null;
  analysis_id?: number | null;
}): AiDecisionRecord {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO ai_decisions (title, category, decision_text, outcome_notes, analysis_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.title.trim().slice(0, 160),
      (input.category ?? 'geral').trim().slice(0, 60),
      input.decision_text.trim().slice(0, 2000),
      input.outcome_notes ? input.outcome_notes.trim().slice(0, 1000) : null,
      input.analysis_id ?? null,
      nowIso
    );

  return db
    .prepare('SELECT * FROM ai_decisions WHERE id = ?')
    .get(info.lastInsertRowid) as AiDecisionRecord;
}

// Scoped Context Builder — NEVER sends the full database, only compact relevant summaries
function buildScopedContextForAnalysis(analysisType: AiAnalysisType): {
  promptSummary: string;
  contextJson: string;
} {
  const { profile } = getAiContextProfile();
  const recentAnalyses = listAiAnalyses(2).map((a) => ({
    type: a.analysis_type,
    date: a.created_at.slice(0, 10),
    recommendations: a.recommendations.slice(0, 300),
  }));
  const recentDecisions = listAiDecisions(3).map((d) => ({
    title: d.title,
    decision: d.decision_text.slice(0, 240),
  }));

  const baseIdentity = {
    operation: profile.operation_name,
    goal: profile.operation_goal,
    platforms: profile.platforms_summary,
    commercial_rules: profile.commercial_rules,
    content_strategy: profile.content_strategy,
    preferences: profile.preferences,
    recent_analyses: recentAnalyses,
    recent_decisions: recentDecisions,
  };

  if (analysisType === 'commercial' || analysisType === 'product_mining') {
    const products = listProducts();
    const topProducts = [...products]
      .sort((a, b) => b.total_commission - a.total_commission)
      .slice(0, 5)
      .map((p) => ({
        title: p.title,
        platform: p.platform,
        price: p.promo_price ?? p.price,
        commission_rate: p.commission_rate,
        clicks: p.total_clicks,
        orders: p.total_orders,
        commission_total: p.total_commission,
      }));
    const noSalesProducts = products
      .filter((p) => p.total_orders === 0)
      .slice(0, 5)
      .map((p) => ({
        title: p.title,
        platform: p.platform,
        clicks: p.total_clicks,
        commission_rate: p.commission_rate,
      }));
    const miningCandidates = listMiningCandidates()
      .filter((c) => c.status === 'evaluating')
      .slice(0, 6)
      .map((c) => ({
        title: c.title,
        platform: c.platform,
        price: c.promo_price ?? c.price,
        commission_rate: c.estimated_commission_rate,
        rating: c.rating,
        reviews: c.reviews_count,
        demand_notes: c.demand_notes,
      }));
    const commercialReport = generateStudioReport('commercial', 30);

    return {
      promptSummary: `Análise ${analysisType === 'product_mining' ? 'de mineração e oportunidades' : 'comercial'} (${products.length} produtos, ${miningCandidates.length} candidatos)`,
      contextJson: JSON.stringify({
        identity: baseIdentity,
        commercial_highlights: commercialReport.highlights,
        channels_summary: commercialReport.rows,
        top_products: topProducts,
        zero_sales_products: noSalesProducts,
        mining_candidates: miningCandidates,
      }),
    };
  }

  if (analysisType === 'content') {
    const videos = listContentVideos();
    const pipeline = listContentPipelineItems();
    const topVideos = [...videos]
      .sort((a, b) => b.views - a.views)
      .slice(0, 6)
      .map((v) => ({
        title: v.title,
        platform: v.platform,
        type: v.content_type,
        views: v.views,
        engagement_rate: v.engagement_rate,
        tier: v.performance_tier,
        affiliate_clicks: v.affiliate_clicks,
      }));
    const lowVideos = [...videos]
      .filter((v) => v.performance_tier === 'low')
      .slice(0, 5)
      .map((v) => ({
        title: v.title,
        platform: v.platform,
        views: v.views,
        engagement_rate: v.engagement_rate,
      }));

    return {
      promptSummary: `Análise de conteúdo (${videos.length} vídeos, ${pipeline.length} itens no pipeline)`,
      contextJson: JSON.stringify({
        identity: baseIdentity,
        total_videos: videos.length,
        pipeline_items_count: pipeline.length,
        top_videos: topVideos,
        low_performing_videos: lowVideos,
      }),
    };
  }

  const reportScope =
    analysisType === 'daily_report'
      ? 'daily'
      : analysisType === 'weekly_report'
        ? 'weekly'
        : 'monthly';
  const report = generateStudioReport(reportScope);
  const platformReport = generateStudioReport('platform', reportScope === 'daily' ? 1 : reportScope === 'weekly' ? 7 : 30);

  return {
    promptSummary: `Relatório inteligente (${reportScope}) — ${report.periodLabel}`,
    contextJson: JSON.stringify({
      identity: baseIdentity,
      report_period: report.periodLabel,
      highlights: report.highlights,
      by_platform: platformReport.rows,
      recent_days: report.rows.slice(0, 7),
    }),
  };
}

export function parseAiStructuredSections(raw: string): {
  confirmed_facts: string;
  hypotheses: string;
  recommendations: string;
} {
  const withoutThinking = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  const tryParseJson = (text: string): Record<string, unknown> | null => {
    const cleaned = text.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      const match = /\{[\s\S]*\}/.exec(cleaned);
      if (match) {
        try {
          const parsed = JSON.parse(match[0]);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
          }
        } catch {
          return null;
        }
      }
    }
    return null;
  };

  const formatField = (val: unknown): string => {
    if (typeof val === 'string') return val.trim();
    if (Array.isArray(val)) {
      return val
        .map((item) => {
          if (typeof item === 'string') return item.trim();
          if (item && typeof item === 'object') {
            return Object.entries(item as Record<string, unknown>)
              .map(([k, v]) => `${k}: ${String(v)}`)
              .join(' — ');
          }
          return String(item);
        })
        .filter(Boolean)
        .join('\n');
    }
    if (val && typeof val === 'object') {
      return Object.entries(val as Record<string, unknown>)
        .map(([k, v]) => {
          const cleanKey = k.replace(/_/g, ' ');
          if (Array.isArray(v)) {
            return `${cleanKey}: ${v.map((x) => String(x)).join(', ')}`;
          }
          if (v && typeof v === 'object') {
            return `${cleanKey}: ${JSON.stringify(v)}`;
          }
          return `${cleanKey}: ${String(v)}`;
        })
        .filter(Boolean)
        .join('\n');
    }
    return '';
  };

  const parsed = tryParseJson(withoutThinking);
  if (parsed) {
    const confirmed = formatField(parsed.confirmed_facts);
    const hypotheses = formatField(parsed.hypotheses);
    const recommendations = formatField(parsed.recommendations);
    if (confirmed || hypotheses || recommendations) {
      return {
        confirmed_facts: confirmed || 'Nenhum fato adicional destacado.',
        hypotheses: hypotheses || 'Nenhuma hipótese adicional levantada.',
        recommendations: recommendations || 'Nenhuma recomendação adicional.',
      };
    }
  }

  return {
    confirmed_facts: 'Consulte o resumo gerado pela IA ao lado.',
    hypotheses: 'Avalie os números junto às metas atuais.',
    recommendations: withoutThinking,
  };
}

export async function runNvidiaAnalysis(
  analysisType: AiAnalysisType,
  customQuestion?: string
): Promise<
  | { ok: true; analysis: AiAnalysisRecord }
  | { ok: false; error: string; analysis?: AiAnalysisRecord }
> {
  const db = getDb();
  const { promptSummary, contextJson } = buildScopedContextForAnalysis(analysisType);

  const systemPrompt = [
    'Você é o motor de inteligência estratégica do STUDIO OS.',
    'Analise APENAS os dados fornecidos no JSON de contexto. Nunca invente números nem finja dados inexistentes.',
    'Responda EXCLUSIVAMENTE em JSON válido (sem markdown fora do JSON e sem texto extra) com 3 chaves:',
    '1. "confirmed_facts": array de strings curtas e claras em Português com os fatos numéricos confirmados.',
    '2. "hypotheses": array de strings em Português com hipóteses explicativas.',
    '3. "recommendations": array de strings em Português com ações práticas ordenadas por prioridade.',
    'Cada uma das 3 chaves DEVE ser um array de strings (3 a 6 itens por bloco). Idioma: Português do Brasil.',
  ].join('\n');

  const userPrompt = [
    `Tipo de análise solicitada: ${analysisType}`,
    customQuestion?.trim() ? `Pergunta/foco do operador: ${customQuestion.trim()}` : '',
    `Contexto resumido da operação:\n${contextJson}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await callNvidiaChatCompletions({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    maxTokens: 2200,
    temperature: 0.25,
  });

  const nowIso = new Date().toISOString();

  if (!response.ok) {
    const info = db
      .prepare(
        `INSERT INTO ai_analyses (
          analysis_type, provider, model, prompt_summary, confirmed_facts, hypotheses,
          recommendations, raw_response, tokens_used, latency_ms, status, error_message, created_at
        ) VALUES (?, 'nvidia', ?, ?, '', '', '', NULL, 0, ?, 'error', ?, ?)`
      )
      .run(
        analysisType,
        response.model,
        promptSummary,
        response.latencyMs,
        response.error,
        nowIso
      );

    const failedRecord = db
      .prepare('SELECT * FROM ai_analyses WHERE id = ?')
      .get(info.lastInsertRowid) as AiAnalysisRecord;

    return { ok: false, error: response.error, analysis: failedRecord };
  }

  const structured = parseAiStructuredSections(response.content);

  const info = db
    .prepare(
      `INSERT INTO ai_analyses (
        analysis_type, provider, model, prompt_summary, confirmed_facts, hypotheses,
        recommendations, raw_response, tokens_used, latency_ms, status, error_message, created_at
      ) VALUES (?, 'nvidia', ?, ?, ?, ?, ?, ?, ?, ?, 'success', NULL, ?)`
    )
    .run(
      analysisType,
      response.model,
      promptSummary,
      structured.confirmed_facts,
      structured.hypotheses,
      structured.recommendations,
      response.content,
      response.tokensUsed,
      response.latencyMs,
      nowIso
    );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run('ai', 'run_analysis', 'ai', `Análise IA concluída: ${promptSummary}`, nowIso);

  const saved = db
    .prepare('SELECT * FROM ai_analyses WHERE id = ?')
    .get(info.lastInsertRowid) as AiAnalysisRecord;

  return { ok: true, analysis: saved };
}
