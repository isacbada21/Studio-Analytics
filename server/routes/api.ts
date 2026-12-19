import express from 'express';
import type { Request, Response } from 'express';
import { getDatabasePath, getDb } from '../db/database.ts';
import { listConnectors, listPlatformModules } from '../connectors/types.ts';
import { requireAdminGuard, requireAgentGuard } from '../middleware/security.ts';
import {
  clearDemoRecords,
  createGoal,
  createMetricEntry,
  deleteGoal,
  deleteMetricById,
  getDashboardData,
  getHistoryData,
  listGoals,
  listMetrics,
  updateGoal,
  type CreateMetricInput,
} from '../services/analyticsService.ts';
import {
  createContentVideo,
  deleteContentVideo,
  listContentVideos,
  resolveVideoUrl,
  updateContentVideo,
} from '../services/videoService.ts';
import {
  createMiningCandidate,
  createProduct,
  deleteMiningCandidate,
  deleteProduct,
  getProductDetail,
  listMiningCandidates,
  listProducts,
  promoteMiningCandidateToProduct,
  recordProductPerformance,
  updateMiningCandidateStatus,
  updateProduct,
} from '../services/productService.ts';
import {
  approveAndPublishContent,
  createContentPipelineItem,
  deleteContentPipelineItem,
  generateContentCaptionWithAi,
  listContentPipelineItems,
  normalizeTargetPlatforms,
  updateContentPipelineItem,
} from '../services/contentService.ts';
import {
  generateStudioReport,
  getAudienceOverview,
  getSalesDashboardData,
} from '../services/salesAndReportsService.ts';
import {
  createAiDecision,
  getAiContextProfile,
  getAiProviderConfig,
  listAiAnalyses,
  listAiDecisions,
  listAvailableNvidiaModels,
  runNvidiaAnalysis,
  saveAiProviderConfig,
  testNvidiaConnection,
  updateAiContextProfile,
} from '../services/aiService.ts';
import {
  analyzeSocialChannelWithAi,
  deleteSocialChannel,
  getSocialApiCredentialsStatus,
  listSocialChannels,
  registerOrConnectSocialChannel,
  saveSocialApiCredential,
  syncSocialChannel,
  syncYouTubeChannelWithOAuth,
  SyncHttpError,
} from '../services/channelService.ts';
import {
  approveAgentTask,
  createAgentTask,
  createScheduledAutomation,
  deleteAgentTask,
  deleteScheduledAutomation,
  getAgentPermissions,
  getAgentStatusPayload,
  getAgentTaskByIdOrCode,
  getIntegrationsOverview,
  listAgentTasks,
  listScheduledAutomations,
  submitAgentTaskResult,
  updateAgentPermissions,
  updateAgentTaskStatus,
  updateScheduledAutomationStatus,
} from '../services/agentService.ts';
import type {
  AgentTaskPriority,
  AgentTaskStatus,
  AgentTaskType,
  AiAnalysisType,
  ContentHubSectionKey,
  ContentPipelineStage,
  ContentType,
  GoalMetricKey,
  HistoryGranularity,
  MiningCandidateStatus,
  PeriodFilter,
  PlatformId,
  ProductStatus,
  ScheduleType,
  StudioReportType,
  UpdateSource,
  VideoPlatformId,
} from '../../shared/types.ts';

const VALID_PLATFORMS = new Set<PlatformId>([
  'instagram',
  'tiktok',
  'youtube',
  'facebook',
  'shopee',
]);
const VALID_VIDEO_PLATFORMS = new Set<VideoPlatformId>([
  'instagram',
  'tiktok',
  'youtube',
  'facebook',
]);
const VALID_CONTENT_TYPES = new Set<ContentType>([
  'reel',
  'post',
  'tiktok',
  'youtube_video',
  'youtube_short',
]);
const VALID_PERIODS = new Set<PeriodFilter>(['7d', '30d', '90d', 'all']);
const VALID_GRANULARITIES = new Set<HistoryGranularity>(['daily', 'weekly', 'monthly']);
const VALID_GOAL_METRICS = new Set<GoalMetricKey>([
  'views',
  'followers',
  'new_followers',
  'posts_count',
  'clicks',
  'orders',
  'commission',
  'revenue',
  'likes',
  'custom',
]);
const VALID_PRODUCT_STATUSES = new Set<ProductStatus>(['active', 'paused', 'archived']);
const VALID_MINING_STATUSES = new Set<MiningCandidateStatus>([
  'evaluating',
  'approved',
  'discarded',
]);
const VALID_PIPELINE_STAGES = new Set<ContentPipelineStage>([
  'idea',
  'planning',
  'script',
  'production',
  'ready',
  'scheduled',
  'published',
]);
const VALID_PIPELINE_SECTIONS = new Set<ContentHubSectionKey>([
  'ideas',
  'planning',
  'scripts',
  'assets',
  'publications',
  'calendar',
]);
const VALID_REPORT_TYPES = new Set<StudioReportType>([
  'daily',
  'weekly',
  'monthly',
  'platform',
  'product',
  'content',
  'commercial',
]);
const VALID_AI_ANALYSIS_TYPES = new Set<AiAnalysisType>([
  'commercial',
  'content',
  'daily_report',
  'weekly_report',
  'monthly_report',
  'product_mining',
]);
const VALID_TASK_TYPES = new Set<AgentTaskType>([
  'research_product',
  'collect_metrics',
  'prepare_content',
  'check_links',
  'custom_checklist',
]);
const VALID_TASK_PRIORITIES = new Set<AgentTaskPriority>([
  'low',
  'medium',
  'high',
  'urgent',
]);
const VALID_TASK_STATUSES = new Set<AgentTaskStatus>([
  'pending',
  'in_progress',
  'completed',
  'failed',
  'awaiting_approval',
]);
const VALID_SCHEDULE_TYPES = new Set<ScheduleType>([
  'content_publish',
  'product_check',
  'metrics_sync',
  'report',
  'custom',
]);

function parseNonNegativeNumber(val: unknown, fallback = 0): number | null {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function validateMetricPayload(body: Record<string, unknown>):
  | { ok: true; data: CreateMetricInput }
  | { ok: false; error: string } {
  const platform = body.platform;
  if (typeof platform !== 'string' || !VALID_PLATFORMS.has(platform as PlatformId)) {
    return {
      ok: false,
      error: 'Campo "platform" inválido. Use: instagram, tiktok, youtube, facebook ou shopee.',
    };
  }

  const numericKeys = [
    'followers',
    'new_followers',
    'reach',
    'views',
    'likes',
    'comments',
    'shares',
    'posts_count',
    'video_avg_views',
    'video_engagement_rate',
    'clicks',
    'orders',
    'products_sold',
    'commission',
    'revenue',
  ] as const;

  const parsedNumbers: Record<string, number> = {};
  for (const key of numericKeys) {
    const parsed = parseNonNegativeNumber(body[key], 0);
    if (parsed === null) {
      return {
        ok: false,
        error: `Campo numérico "${key}" deve ser um número maior ou igual a zero.`,
      };
    }
    parsedNumbers[key] = parsed;
  }

  if (body.recorded_at !== undefined && body.recorded_at !== null) {
    if (
      typeof body.recorded_at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.recorded_at)
    ) {
      return {
        ok: false,
        error: 'Campo "recorded_at" deve estar no formato YYYY-MM-DD.',
      };
    }
  }

  const source: UpdateSource =
    body.source === 'manual' || body.source === 'opencode-api'
      ? body.source
      : 'opencode-api';

  let video: CreateMetricInput['video'];
  if (body.video && typeof body.video === 'object' && !Array.isArray(body.video)) {
    const v = body.video as Record<string, unknown>;
    if (typeof v.title === 'string' && v.title.trim()) {
      video = {
        title: v.title.trim(),
        published_at:
          typeof v.published_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.published_at)
            ? v.published_at
            : undefined,
        views: parseNonNegativeNumber(v.views, 0) ?? 0,
        likes: parseNonNegativeNumber(v.likes, 0) ?? 0,
        shares: parseNonNegativeNumber(v.shares, 0) ?? 0,
        comments: parseNonNegativeNumber(v.comments, 0) ?? 0,
        duration_seconds: parseNonNegativeNumber(v.duration_seconds, 30) ?? 30,
      };
    }
  }

  return {
    ok: true,
    data: {
      platform: platform as PlatformId,
      recorded_at: typeof body.recorded_at === 'string' ? body.recorded_at : undefined,
      followers: parsedNumbers.followers,
      new_followers: parsedNumbers.new_followers,
      reach: parsedNumbers.reach,
      views: parsedNumbers.views,
      likes: parsedNumbers.likes,
      comments: parsedNumbers.comments,
      shares: parsedNumbers.shares,
      posts_count: parsedNumbers.posts_count,
      video_avg_views: parsedNumbers.video_avg_views,
      video_engagement_rate: parsedNumbers.video_engagement_rate,
      clicks: parsedNumbers.clicks,
      orders: parsedNumbers.orders,
      products_sold: parsedNumbers.products_sold,
      commission: parsedNumbers.commission,
      revenue: parsedNumbers.revenue,
      notes: typeof body.notes === 'string' ? body.notes : null,
      source,
      video,
    },
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ---------- Health & Core Dashboard (Preserved) ----------
  router.get('/health', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const row = db
        .prepare('SELECT COUNT(*) as total FROM metrics_snapshots')
        .get() as { total: number };
      res.json({
        status: 'ok',
        service: 'STUDIO OS',
        version: '2.0.0',
        database: {
          connected: true,
          path: getDatabasePath(),
          totalSnapshots: row.total,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({
        status: 'error',
        message: error instanceof Error ? error.message : 'Erro interno no banco SQLite',
      });
    }
  });

  router.get('/dashboard', (req: Request, res: Response) => {
    const rawPeriod = typeof req.query.period === 'string' ? req.query.period : '30d';
    const period: PeriodFilter = VALID_PERIODS.has(rawPeriod as PeriodFilter)
      ? (rawPeriod as PeriodFilter)
      : '30d';
    res.json(getDashboardData(period));
  });

  // ---------- Metrics Snapshots (Preserved + Facebook + Agent Permission Guard) ----------
  router.get('/metrics', (req: Request, res: Response) => {
    const rawPlatform = typeof req.query.platform === 'string' ? req.query.platform : undefined;
    const platform =
      rawPlatform && VALID_PLATFORMS.has(rawPlatform as PlatformId)
        ? (rawPlatform as PlatformId)
        : undefined;

    if (rawPlatform && rawPlatform !== 'all' && !platform) {
      res.status(400).json({
        error: 'Parâmetro "platform" inválido. Use: instagram, tiktok, youtube, facebook ou shopee.',
      });
      return;
    }

    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : undefined;
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : undefined;
    const limit =
      typeof req.query.limit === 'string' ? Number(req.query.limit) || 100 : 100;
    const includeDemo = req.query.includeDemo !== 'false';

    const metrics = listMetrics({ platform, from, to, limit, includeDemo });
    res.json({ count: metrics.length, metrics });
  });

  router.post('/metrics', (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Corpo JSON inválido.' });
      return;
    }

    const validated = validateMetricPayload(req.body as Record<string, unknown>);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    if (validated.data.source === 'opencode-api') {
      const perms = getAgentPermissions();
      if (!perms.allow_write_metrics) {
        res.status(403).json({
          error: 'Gravação de métricas via OpenCode desativada nas permissões do STUDIO OS.',
          code: 'AGENT_PERMISSION_DENIED',
        });
        return;
      }
    }

    const created = createMetricEntry(validated.data);
    res.status(201).json({
      message: 'Métrica registrada com sucesso.',
      metric: created,
    });
  });

  router.post('/metrics/batch', (req: Request, res: Response) => {
    const body = req.body as { items?: unknown[] } | undefined;
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({
        error: 'Envie { "items": [ ... ] } com pelo menos 1 registro válido.',
      });
      return;
    }

    if (body.items.length > 100) {
      res.status(400).json({ error: 'Máximo de 100 registros por lote.' });
      return;
    }

    const validatedItems: CreateMetricInput[] = [];
    for (let i = 0; i < body.items.length; i++) {
      const item = body.items[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        res.status(400).json({ error: `Item ${i} inválido.` });
        return;
      }
      const result = validateMetricPayload(item as Record<string, unknown>);
      if (!result.ok) {
        res.status(400).json({ error: `Item ${i}: ${result.error}` });
        return;
      }
      validatedItems.push(result.data);
    }

    if (validatedItems.some((item) => item.source === 'opencode-api')) {
      const perms = getAgentPermissions();
      if (!perms.allow_write_metrics) {
        res.status(403).json({
          error: 'Gravação em lote via OpenCode desativada nas permissões do STUDIO OS.',
          code: 'AGENT_PERMISSION_DENIED',
        });
        return;
      }
    }

    const created = validatedItems.map((item) => createMetricEntry(item));
    res.status(201).json({
      message: `${created.length} métricas registradas com sucesso.`,
      metrics: created,
    });
  });

  router.delete(
    '/metrics/demo',
    requireAdminGuard({ sensitive: true }),
    (req: Request, res: Response) => {
      const clearGoals = req.query.clearGoals !== 'false';
      const result = clearDemoRecords(clearGoals);
      res.json({
        message: 'Todos os dados de demonstração foram removidos com sucesso.',
        ...result,
      });
    }
  );

  router.delete('/metrics/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const deleted = deleteMetricById(id);
    if (!deleted) {
      res.status(404).json({ error: 'Registro não encontrado.' });
      return;
    }

    res.json({ message: 'Registro removido.', id });
  });

  // ---------- Goals (Preserved) ----------
  router.get('/goals', (_req: Request, res: Response) => {
    const goals = listGoals();
    res.json({ count: goals.length, goals });
  });

  router.post('/goals', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Corpo JSON inválido.' });
      return;
    }

    if (typeof body.title !== 'string' || body.title.trim().length < 2) {
      res.status(400).json({ error: 'Título da meta é obrigatório (mínimo 2 caracteres).' });
      return;
    }

    const targetValue = Number(body.target_value);
    if (!Number.isFinite(targetValue) || targetValue <= 0) {
      res.status(400).json({ error: 'O valor alvo (target_value) deve ser maior que zero.' });
      return;
    }

    const currentValue = parseNonNegativeNumber(body.current_value, 0);
    if (currentValue === null) {
      res.status(400).json({ error: 'Valor atual inválido.' });
      return;
    }

    const platform =
      typeof body.platform === 'string' &&
      (body.platform === 'all' || VALID_PLATFORMS.has(body.platform as PlatformId))
        ? (body.platform as PlatformId | 'all')
        : 'all';

    const metricKey =
      typeof body.metric_key === 'string' &&
      VALID_GOAL_METRICS.has(body.metric_key as GoalMetricKey)
        ? (body.metric_key as GoalMetricKey)
        : 'custom';

    const created = createGoal({
      title: body.title,
      description: typeof body.description === 'string' ? body.description : null,
      platform,
      metric_key: metricKey,
      target_value: targetValue,
      current_value: currentValue,
      unit: typeof body.unit === 'string' ? body.unit : '',
      deadline:
        typeof body.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deadline)
          ? body.deadline
          : null,
      auto_sync: body.auto_sync === false ? false : metricKey !== 'custom',
      source:
        body.source === 'manual' || body.source === 'opencode-api'
          ? body.source
          : 'opencode-api',
    });

    res.status(201).json({
      message: 'Meta criada com sucesso.',
      goal: created,
    });
  });

  router.put('/goals/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID de meta inválido.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Corpo JSON inválido.' });
      return;
    }

    if (body.target_value !== undefined) {
      const tv = Number(body.target_value);
      if (!Number.isFinite(tv) || tv <= 0) {
        res.status(400).json({ error: 'target_value deve ser maior que zero.' });
        return;
      }
    }

    if (body.current_value !== undefined) {
      const cv = parseNonNegativeNumber(body.current_value, 0);
      if (cv === null) {
        res.status(400).json({ error: 'current_value deve ser maior ou igual a zero.' });
        return;
      }
    }

    const updated = updateGoal(id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      description:
        body.description === null || typeof body.description === 'string'
          ? body.description
          : undefined,
      platform:
        typeof body.platform === 'string' &&
        (body.platform === 'all' || VALID_PLATFORMS.has(body.platform as PlatformId))
          ? (body.platform as PlatformId | 'all')
          : undefined,
      metric_key:
        typeof body.metric_key === 'string' &&
        VALID_GOAL_METRICS.has(body.metric_key as GoalMetricKey)
          ? (body.metric_key as GoalMetricKey)
          : undefined,
      target_value:
        body.target_value !== undefined ? Number(body.target_value) : undefined,
      current_value:
        body.current_value !== undefined ? Number(body.current_value) : undefined,
      unit: typeof body.unit === 'string' ? body.unit : undefined,
      deadline:
        body.deadline === null ||
        (typeof body.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deadline))
          ? body.deadline
          : undefined,
      auto_sync:
        typeof body.auto_sync === 'boolean' ? body.auto_sync : undefined,
      status:
        body.status === 'active' || body.status === 'completed' || body.status === 'paused'
          ? body.status
          : undefined,
      source:
        body.source === 'manual' || body.source === 'opencode-api'
          ? body.source
          : 'opencode-api',
    });

    if (!updated) {
      res.status(404).json({ error: 'Meta não encontrada.' });
      return;
    }

    res.json({
      message: 'Meta atualizada com sucesso.',
      goal: updated,
    });
  });

  router.delete('/goals/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const deleted = deleteGoal(id);
    if (!deleted) {
      res.status(404).json({ error: 'Meta não encontrada.' });
      return;
    }

    res.json({ message: 'Meta removida.', id });
  });

  // ---------- History (Preserved) ----------
  router.get('/history', (req: Request, res: Response) => {
    const rawGran =
      typeof req.query.granularity === 'string' ? req.query.granularity : 'daily';
    const granularity: HistoryGranularity = VALID_GRANULARITIES.has(
      rawGran as HistoryGranularity
    )
      ? (rawGran as HistoryGranularity)
      : 'daily';

    const rawPlat = typeof req.query.platform === 'string' ? req.query.platform : 'all';
    const platform: PlatformId | 'all' =
      rawPlat === 'all' || VALID_PLATFORMS.has(rawPlat as PlatformId)
        ? (rawPlat as PlatformId | 'all')
        : 'all';

    const days =
      typeof req.query.days === 'string' && Number(req.query.days) > 0
        ? Math.min(Number(req.query.days), 730)
        : undefined;

    res.json(getHistoryData({ granularity, platform, days }));
  });

  // ---------- Video Tracking (Preserved + Facebook) ----------
  router.get('/videos', (req: Request, res: Response) => {
    const rawPlat = typeof req.query.platform === 'string' ? req.query.platform : undefined;
    const platform =
      rawPlat && VALID_VIDEO_PLATFORMS.has(rawPlat as VideoPlatformId)
        ? (rawPlat as VideoPlatformId)
        : undefined;

    if (rawPlat && rawPlat !== 'all' && !platform) {
      res.status(400).json({
        error: 'Parâmetro "platform" inválido para vídeos. Use: instagram, tiktok, youtube ou facebook.',
      });
      return;
    }

    const videos = listContentVideos(platform);
    res.json({ count: videos.length, videos });
  });

  router.post('/videos/resolve-url', async (req: Request, res: Response) => {
    const body = req.body as { url?: unknown } | undefined;
    if (!body || typeof body.url !== 'string' || !body.url.trim()) {
      res.status(400).json({ error: 'Informe uma URL no campo "url".' });
      return;
    }

    const resolved = await resolveVideoUrl(body.url);
    res.json(resolved);
  });

  router.post('/videos', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Corpo JSON inválido.' });
      return;
    }

    const url = typeof body.url === 'string' ? body.url.trim() : '';
    const rawPlatform = typeof body.platform === 'string' ? body.platform : undefined;
    if (rawPlatform && !VALID_VIDEO_PLATFORMS.has(rawPlatform as VideoPlatformId)) {
      res.status(400).json({
        error: 'Plataforma inválida para vídeo. Use: instagram, tiktok, youtube ou facebook.',
      });
      return;
    }

    if (!url && !rawPlatform) {
      res.status(400).json({
        error: 'Informe a plataforma ou cole o link do vídeo para identificação automática.',
      });
      return;
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title && !url) {
      res.status(400).json({ error: 'Informe o título ou a URL do conteúdo.' });
      return;
    }

    const numKeys = [
      'views',
      'reach',
      'likes',
      'comments',
      'shares',
      'saves',
      'duration_seconds',
      'affiliate_clicks',
      'affiliate_orders',
      'affiliate_commission',
    ] as const;

    const nums: Record<string, number> = {};
    for (const key of numKeys) {
      const parsed = parseNonNegativeNumber(body[key], 0);
      if (parsed === null) {
        res.status(400).json({ error: `Campo "${key}" deve ser um número >= 0.` });
        return;
      }
      nums[key] = parsed;
    }

    const created = await createContentVideo({
      platform: rawPlatform as VideoPlatformId | undefined,
      content_type:
        typeof body.content_type === 'string' &&
        VALID_CONTENT_TYPES.has(body.content_type as ContentType)
          ? (body.content_type as ContentType)
          : undefined,
      url: url || null,
      external_id: typeof body.external_id === 'string' ? body.external_id : null,
      channel_handle: typeof body.channel_handle === 'string' ? body.channel_handle : null,
      thumbnail_url: typeof body.thumbnail_url === 'string' ? body.thumbnail_url : null,
      title,
      published_at: typeof body.published_at === 'string' ? body.published_at : undefined,
      views: nums.views,
      reach: nums.reach,
      likes: nums.likes,
      comments: nums.comments,
      shares: nums.shares,
      saves: nums.saves,
      duration_seconds: nums.duration_seconds,
      affiliate_clicks: nums.affiliate_clicks,
      affiliate_orders: nums.affiliate_orders,
      affiliate_commission: nums.affiliate_commission,
      notes: typeof body.notes === 'string' ? body.notes : null,
      source:
        body.source === 'manual' || body.source === 'opencode-api'
          ? body.source
          : 'opencode-api',
    });

    res.status(201).json({
      message: 'Conteúdo registrado com sucesso.',
      video: created,
    });
  });

  router.put('/videos/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID de vídeo inválido.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Corpo JSON inválido.' });
      return;
    }

    const numKeys = [
      'views',
      'reach',
      'likes',
      'comments',
      'shares',
      'saves',
      'duration_seconds',
      'affiliate_clicks',
      'affiliate_orders',
      'affiliate_commission',
    ] as const;

    const nums: Record<string, number | undefined> = {};
    for (const key of numKeys) {
      if (body[key] !== undefined) {
        const parsed = parseNonNegativeNumber(body[key], 0);
        if (parsed === null) {
          res.status(400).json({ error: `Campo "${key}" deve ser um número >= 0.` });
          return;
        }
        nums[key] = parsed;
      }
    }

    const updated = updateContentVideo(id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      content_type:
        typeof body.content_type === 'string' &&
        VALID_CONTENT_TYPES.has(body.content_type as ContentType)
          ? (body.content_type as ContentType)
          : undefined,
      url: body.url === null || typeof body.url === 'string' ? body.url : undefined,
      channel_handle:
        body.channel_handle === null || typeof body.channel_handle === 'string'
          ? body.channel_handle
          : undefined,
      published_at: typeof body.published_at === 'string' ? body.published_at : undefined,
      views: nums.views,
      reach: nums.reach,
      likes: nums.likes,
      comments: nums.comments,
      shares: nums.shares,
      saves: nums.saves,
      duration_seconds: nums.duration_seconds,
      affiliate_clicks: nums.affiliate_clicks,
      affiliate_orders: nums.affiliate_orders,
      affiliate_commission: nums.affiliate_commission,
      notes: body.notes === null || typeof body.notes === 'string' ? body.notes : undefined,
      source:
        body.source === 'manual' || body.source === 'opencode-api'
          ? body.source
          : 'opencode-api',
    });

    if (!updated) {
      res.status(404).json({ error: 'Conteúdo não encontrado.' });
      return;
    }

    res.json({
      message: 'Métricas do vídeo atualizadas.',
      video: updated,
    });
  });

  router.delete('/videos/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const deleted = deleteContentVideo(id);
    if (!deleted) {
      res.status(404).json({ error: 'Conteúdo não encontrado.' });
      return;
    }

    res.json({ message: 'Conteúdo removido.', id });
  });

  // ---------- STUDIO OS: Products & Product Mining ----------
  router.get('/products', (req: Request, res: Response) => {
    const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
    const perfParam = typeof req.query.performance === 'string' ? req.query.performance : 'all';

    const products = listProducts({
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      platform: typeof req.query.platform === 'string' ? req.query.platform : undefined,
      status:
        statusParam === 'all' || VALID_PRODUCT_STATUSES.has(statusParam as ProductStatus)
          ? (statusParam as ProductStatus | 'all')
          : 'all',
      minPrice:
        typeof req.query.minPrice === 'string' && req.query.minPrice !== ''
          ? Number(req.query.minPrice)
          : undefined,
      maxPrice:
        typeof req.query.maxPrice === 'string' && req.query.maxPrice !== ''
          ? Number(req.query.maxPrice)
          : undefined,
      minCommission:
        typeof req.query.minCommission === 'string' && req.query.minCommission !== ''
          ? Number(req.query.minCommission)
          : undefined,
      performance:
        perfParam === 'selling' || perfParam === 'no_sales' ? perfParam : 'all',
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });

    res.json({ count: products.length, products });
  });

  router.get('/products/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID de produto inválido.' });
      return;
    }
    const detail = getProductDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    res.json(detail);
  });

  router.post('/products', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Corpo JSON inválido.' });
      return;
    }
    if (typeof body.title !== 'string' || body.title.trim().length < 2) {
      res.status(400).json({ error: 'Nome do produto é obrigatório.' });
      return;
    }

    const source =
      typeof body.source === 'string' ? body.source : 'manual';
    if (source === 'opencode-api' && !getAgentPermissions().allow_create_products) {
      res.status(403).json({
        error: 'Criação de produtos pelo OpenCode está desativada.',
        code: 'AGENT_PERMISSION_DENIED',
      });
      return;
    }

    const price = parseNonNegativeNumber(body.price, 0);
    const commissionRate = parseNonNegativeNumber(body.commission_rate, 0);
    if (price === null || commissionRate === null) {
      res.status(400).json({ error: 'Preço e comissão devem ser números válidos >= 0.' });
      return;
    }

    const product = createProduct({
      external_product_id:
        typeof body.external_product_id === 'string' ? body.external_product_id : null,
      platform: typeof body.platform === 'string' ? body.platform : 'shopee',
      title: body.title,
      description: typeof body.description === 'string' ? body.description : null,
      image_url: typeof body.image_url === 'string' ? body.image_url : null,
      category: typeof body.category === 'string' ? body.category : null,
      seller_name: typeof body.seller_name === 'string' ? body.seller_name : null,
      rating:
        body.rating !== undefined && body.rating !== null && body.rating !== ''
          ? Number(body.rating)
          : null,
      review_count: parseNonNegativeNumber(body.review_count, 0) ?? 0,
      price,
      promo_price:
        body.promo_price !== undefined && body.promo_price !== null && body.promo_price !== ''
          ? parseNonNegativeNumber(body.promo_price, 0)
          : null,
      commission_rate: commissionRate,
      original_url: typeof body.original_url === 'string' ? body.original_url : null,
      affiliate_url: typeof body.affiliate_url === 'string' ? body.affiliate_url : null,
      status:
        typeof body.status === 'string' && VALID_PRODUCT_STATUSES.has(body.status as ProductStatus)
          ? (body.status as ProductStatus)
          : 'active',
      notes: typeof body.notes === 'string' ? body.notes : null,
      source,
    });

    res.status(201).json({ message: 'Produto cadastrado com sucesso.', product });
  });

  router.put('/products/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Corpo JSON inválido.' });
      return;
    }

    const updated = updateProduct(id, {
      external_product_id:
        body.external_product_id === null || typeof body.external_product_id === 'string'
          ? body.external_product_id
          : undefined,
      platform: typeof body.platform === 'string' ? body.platform : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
      description:
        body.description === null || typeof body.description === 'string'
          ? body.description
          : undefined,
      image_url:
        body.image_url === null || typeof body.image_url === 'string'
          ? body.image_url
          : undefined,
      category:
        body.category === null || typeof body.category === 'string' ? body.category : undefined,
      seller_name:
        body.seller_name === null || typeof body.seller_name === 'string'
          ? body.seller_name
          : undefined,
      rating:
        body.rating === null
          ? null
          : body.rating !== undefined
            ? Number(body.rating)
            : undefined,
      review_count:
        body.review_count !== undefined
          ? (parseNonNegativeNumber(body.review_count, 0) ?? 0)
          : undefined,
      price:
        body.price !== undefined ? (parseNonNegativeNumber(body.price, 0) ?? 0) : undefined,
      promo_price:
        body.promo_price === null
          ? null
          : body.promo_price !== undefined
            ? parseNonNegativeNumber(body.promo_price, 0)
            : undefined,
      commission_rate:
        body.commission_rate !== undefined
          ? (parseNonNegativeNumber(body.commission_rate, 0) ?? 0)
          : undefined,
      original_url:
        body.original_url === null || typeof body.original_url === 'string'
          ? body.original_url
          : undefined,
      affiliate_url:
        body.affiliate_url === null || typeof body.affiliate_url === 'string'
          ? body.affiliate_url
          : undefined,
      status:
        typeof body.status === 'string' && VALID_PRODUCT_STATUSES.has(body.status as ProductStatus)
          ? (body.status as ProductStatus)
          : undefined,
      notes: body.notes === null || typeof body.notes === 'string' ? body.notes : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }

    res.json({ message: 'Produto atualizado.', product: updated });
  });

  router.delete('/products/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const deleted = deleteProduct(id);
    if (!deleted) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    res.json({ message: 'Produto removido.', id });
  });

  router.post('/products/:id/performance', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID de produto inválido.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const snapshot = recordProductPerformance(id, {
      recorded_at: typeof body.recorded_at === 'string' ? body.recorded_at : undefined,
      clicks: parseNonNegativeNumber(body.clicks, 0) ?? 0,
      orders: parseNonNegativeNumber(body.orders, 0) ?? 0,
      units_sold:
        body.units_sold !== undefined
          ? (parseNonNegativeNumber(body.units_sold, 0) ?? 0)
          : undefined,
      revenue: parseNonNegativeNumber(body.revenue, 0) ?? 0,
      commission: parseNonNegativeNumber(body.commission, 0) ?? 0,
      source: typeof body.source === 'string' ? body.source : 'manual',
    });

    if (!snapshot) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }

    res.status(201).json({ message: 'Desempenho registrado.', snapshot });
  });

  // Mining candidates
  router.get('/mining', (_req: Request, res: Response) => {
    const candidates = listMiningCandidates();
    res.json({ count: candidates.length, candidates });
  });

  router.post('/mining', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body.title !== 'string' || body.title.trim().length < 2) {
      res.status(400).json({ error: 'Informe o nome/título do produto candidato.' });
      return;
    }

    const candidate = createMiningCandidate({
      title: body.title,
      platform: typeof body.platform === 'string' ? body.platform : 'shopee',
      source_url: typeof body.source_url === 'string' ? body.source_url : null,
      category: typeof body.category === 'string' ? body.category : null,
      seller_name: typeof body.seller_name === 'string' ? body.seller_name : null,
      price: parseNonNegativeNumber(body.price, 0) ?? 0,
      promo_price:
        body.promo_price !== undefined && body.promo_price !== null && body.promo_price !== ''
          ? parseNonNegativeNumber(body.promo_price, 0)
          : null,
      estimated_commission_rate:
        parseNonNegativeNumber(body.estimated_commission_rate, 0) ?? 0,
      rating:
        body.rating !== undefined && body.rating !== null && body.rating !== ''
          ? Number(body.rating)
          : null,
      reviews_count: parseNonNegativeNumber(body.reviews_count, 0) ?? 0,
      demand_notes: typeof body.demand_notes === 'string' ? body.demand_notes : null,
      competition_notes:
        typeof body.competition_notes === 'string' ? body.competition_notes : null,
    });

    res.status(201).json({ message: 'Candidato salvo na mineração.', candidate });
  });

  router.put('/mining/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = updateMiningCandidateStatus(id, {
      status:
        typeof body.status === 'string' &&
        VALID_MINING_STATUSES.has(body.status as MiningCandidateStatus)
          ? (body.status as MiningCandidateStatus)
          : undefined,
      ai_recommendation:
        body.ai_recommendation === null || typeof body.ai_recommendation === 'string'
          ? body.ai_recommendation
          : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Candidato não encontrado.' });
      return;
    }
    res.json({ message: 'Candidato atualizado.', candidate: updated });
  });

  router.post('/mining/:id/promote', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const result = promoteMiningCandidateToProduct(id);
    if (!result) {
      res.status(404).json({ error: 'Candidato não encontrado.' });
      return;
    }
    res.status(201).json({
      message: 'Produto promovido para o catálogo ativo.',
      ...result,
    });
  });

  router.delete('/mining/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const deleted = deleteMiningCandidate(id);
    if (!deleted) {
      res.status(404).json({ error: 'Candidato não encontrado.' });
      return;
    }
    res.json({ message: 'Candidato removido.', id });
  });

  // ---------- STUDIO OS: Content Pipeline ----------
  router.get('/content', (req: Request, res: Response) => {
    const stageParam = typeof req.query.stage === 'string' ? req.query.stage : 'all';
    const sectionParam =
      typeof req.query.section_type === 'string' ? req.query.section_type : 'all';

    const items = listContentPipelineItems({
      stage:
        stageParam === 'all' || VALID_PIPELINE_STAGES.has(stageParam as ContentPipelineStage)
          ? (stageParam as ContentPipelineStage | 'all')
          : 'all',
      section_type:
        sectionParam === 'all' ||
        VALID_PIPELINE_SECTIONS.has(sectionParam as ContentHubSectionKey)
          ? (sectionParam as ContentHubSectionKey | 'all')
          : 'all',
      platform: typeof req.query.platform === 'string' ? req.query.platform : undefined,
    });

    res.json({ count: items.length, items });
  });

  router.post('/content', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body.title !== 'string' || body.title.trim().length < 2) {
      res.status(400).json({ error: 'Título do conteúdo é obrigatório.' });
      return;
    }

    const source = typeof body.source === 'string' ? body.source : 'manual';
    if (source === 'opencode-api' && !getAgentPermissions().allow_create_content) {
      res.status(403).json({
        error: 'Criação de conteúdo pelo OpenCode está desativada.',
        code: 'AGENT_PERMISSION_DENIED',
      });
      return;
    }

    const targetPlatforms = normalizeTargetPlatforms(
      body.target_platforms,
      typeof body.platform === 'string' ? body.platform : 'instagram'
    );

    const item = createContentPipelineItem({
      stage:
        typeof body.stage === 'string' &&
        VALID_PIPELINE_STAGES.has(body.stage as ContentPipelineStage)
          ? (body.stage as ContentPipelineStage)
          : 'idea',
      section_type:
        typeof body.section_type === 'string' &&
        VALID_PIPELINE_SECTIONS.has(body.section_type as ContentHubSectionKey)
          ? (body.section_type as ContentHubSectionKey)
          : 'ideas',
      platform: targetPlatforms[0] ?? 'instagram',
      target_platforms: targetPlatforms,
      title: body.title,
      hook_notes: typeof body.hook_notes === 'string' ? body.hook_notes : null,
      description: typeof body.description === 'string' ? body.description : null,
      caption: typeof body.caption === 'string' ? body.caption : null,
      hashtags: typeof body.hashtags === 'string' ? body.hashtags : null,
      script_body: typeof body.script_body === 'string' ? body.script_body : null,
      asset_url: typeof body.asset_url === 'string' ? body.asset_url : null,
      published_url: typeof body.published_url === 'string' ? body.published_url : null,
      scheduled_for: typeof body.scheduled_for === 'string' ? body.scheduled_for : null,
      linked_video_id:
        typeof body.linked_video_id === 'number' ? body.linked_video_id : null,
      linked_product_id:
        typeof body.linked_product_id === 'number' ? body.linked_product_id : null,
      source,
    });

    res.status(201).json({ message: 'Item adicionado à central de conteúdo.', item });
  });

  router.post('/content/generate-caption', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      res.status(400).json({ error: 'Informe o título ou tema do vídeo para gerar a legenda.' });
      return;
    }

    const targets = normalizeTargetPlatforms(
      body.target_platforms,
      typeof body.platform === 'string' ? body.platform : 'instagram'
    );

    const generated = await generateContentCaptionWithAi({
      title,
      hook_notes: typeof body.hook_notes === 'string' ? body.hook_notes : null,
      script_body: typeof body.script_body === 'string' ? body.script_body : null,
      target_platforms: targets,
      linked_product_id:
        typeof body.linked_product_id === 'number' ? body.linked_product_id : null,
    });

    res.json(generated);
  });

  router.post('/content/:id/approve-publish', requireAdminGuard(), async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const result = await approveAndPublishContent(id);
    if (!result) {
      res.status(404).json({ error: 'Conteúdo não encontrado.' });
      return;
    }
    res.json(result);
  });

  router.put('/content/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = updateContentPipelineItem(id, {
      stage:
        typeof body.stage === 'string' &&
        VALID_PIPELINE_STAGES.has(body.stage as ContentPipelineStage)
          ? (body.stage as ContentPipelineStage)
          : undefined,
      section_type:
        typeof body.section_type === 'string' &&
        VALID_PIPELINE_SECTIONS.has(body.section_type as ContentHubSectionKey)
          ? (body.section_type as ContentHubSectionKey)
          : undefined,
      platform: typeof body.platform === 'string' ? body.platform : undefined,
      target_platforms: Array.isArray(body.target_platforms)
        ? normalizeTargetPlatforms(body.target_platforms)
        : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
      hook_notes:
        body.hook_notes === null || typeof body.hook_notes === 'string'
          ? body.hook_notes
          : undefined,
      description:
        body.description === null || typeof body.description === 'string'
          ? body.description
          : undefined,
      caption:
        body.caption === null || typeof body.caption === 'string' ? body.caption : undefined,
      hashtags:
        body.hashtags === null || typeof body.hashtags === 'string'
          ? body.hashtags
          : undefined,
      script_body:
        body.script_body === null || typeof body.script_body === 'string'
          ? body.script_body
          : undefined,
      asset_url:
        body.asset_url === null || typeof body.asset_url === 'string'
          ? body.asset_url
          : undefined,
      published_url:
        body.published_url === null || typeof body.published_url === 'string'
          ? body.published_url
          : undefined,
      scheduled_for:
        body.scheduled_for === null || typeof body.scheduled_for === 'string'
          ? body.scheduled_for
          : undefined,
      linked_product_id:
        body.linked_product_id === null || typeof body.linked_product_id === 'number'
          ? body.linked_product_id
          : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: 'Item não encontrado.' });
      return;
    }

    res.json({ message: 'Conteúdo atualizado.', item: updated });
  });

  router.delete('/content/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const deleted = deleteContentPipelineItem(id);
    if (!deleted) {
      res.status(404).json({ error: 'Item não encontrado.' });
      return;
    }
    res.json({ message: 'Conteúdo removido.', id });
  });

  // ---------- STUDIO OS: Sales, Audience & Reports ----------
  router.get('/sales', (req: Request, res: Response) => {
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : undefined;
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : undefined;
    const days =
      typeof req.query.days === 'string' && Number(req.query.days) > 0
        ? Math.min(Number(req.query.days), 730)
        : undefined;

    res.json(getSalesDashboardData({ from, to, days: from || to ? undefined : (days ?? 30) }));
  });

  router.get('/audience', (req: Request, res: Response) => {
    const days =
      typeof req.query.days === 'string' && Number(req.query.days) > 0
        ? Math.min(Number(req.query.days), 365)
        : 30;
    res.json(getAudienceOverview(days));
  });

  router.get('/reports', (req: Request, res: Response) => {
    const rawType = typeof req.query.type === 'string' ? req.query.type : 'weekly';
    const reportType: StudioReportType = VALID_REPORT_TYPES.has(rawType as StudioReportType)
      ? (rawType as StudioReportType)
      : 'weekly';
    const days =
      typeof req.query.days === 'string' && Number(req.query.days) > 0
        ? Math.min(Number(req.query.days), 365)
        : 30;

    res.json(generateStudioReport(reportType, days));
  });

  // ---------- STUDIO OS: Central de IA (NVIDIA API + Persistent Memory) ----------
  router.get('/ai/models', async (_req: Request, res: Response) => {
    const result = await listAvailableNvidiaModels();
    res.json(result);
  });

  router.get('/ai/config', (_req: Request, res: Response) => {
    res.json({ config: getAiProviderConfig() });
  });

  router.put(
    '/ai/config',
    requireAdminGuard({ sensitive: true }),
    (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = saveAiProviderConfig({
        base_url: typeof body.base_url === 'string' ? body.base_url : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        api_key: typeof body.api_key === 'string' ? body.api_key : undefined,
        clear_api_key: body.clear_api_key === true,
      });

      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ message: 'Configuração de IA salva no servidor.', config: result.config });
    }
  );

  router.post('/ai/test', requireAdminGuard(), async (_req: Request, res: Response) => {
    const result = await testNvidiaConnection();
    res.json(result);
  });

  router.get('/ai/context', (_req: Request, res: Response) => {
    res.json(getAiContextProfile());
  });

  router.put('/ai/context', requireAdminGuard(), (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = updateAiContextProfile({
      operation_name:
        typeof body.operation_name === 'string' ? body.operation_name : undefined,
      operation_goal:
        typeof body.operation_goal === 'string' ? body.operation_goal : undefined,
      platforms_summary:
        typeof body.platforms_summary === 'string' ? body.platforms_summary : undefined,
      commercial_rules:
        typeof body.commercial_rules === 'string' ? body.commercial_rules : undefined,
      content_strategy:
        typeof body.content_strategy === 'string' ? body.content_strategy : undefined,
      preferences: typeof body.preferences === 'string' ? body.preferences : undefined,
      ai_responsibilities:
        typeof body.ai_responsibilities === 'string'
          ? body.ai_responsibilities
          : undefined,
    });
    res.json({ message: 'Memória persistente atualizada.', ...updated });
  });

  router.get('/ai/analyses', (req: Request, res: Response) => {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) || 20 : 20;
    const analyses = listAiAnalyses(limit);
    res.json({ count: analyses.length, analyses });
  });

  router.post('/ai/analyze', requireAdminGuard(), async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawType =
      typeof body.analysis_type === 'string' ? body.analysis_type : 'commercial';
    if (!VALID_AI_ANALYSIS_TYPES.has(rawType as AiAnalysisType)) {
      res.status(400).json({ error: 'Tipo de análise inválido.' });
      return;
    }

    const result = await runNvidiaAnalysis(
      rawType as AiAnalysisType,
      typeof body.question === 'string' ? body.question : undefined
    );

    if (!result.ok) {
      res.status(400).json({
        error: result.error,
        analysis: result.analysis,
      });
      return;
    }

    res.status(201).json({
      message: 'Análise estratégica concluída.',
      analysis: result.analysis,
    });
  });

  router.get('/ai/decisions', (req: Request, res: Response) => {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) || 30 : 30;
    const decisions = listAiDecisions(limit);
    res.json({ count: decisions.length, decisions });
  });

  router.post('/ai/decisions', requireAdminGuard(), (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (
      typeof body.title !== 'string' ||
      !body.title.trim() ||
      typeof body.decision_text !== 'string' ||
      !body.decision_text.trim()
    ) {
      res.status(400).json({ error: 'Informe título e texto da decisão.' });
      return;
    }

    const decision = createAiDecision({
      title: body.title,
      category: typeof body.category === 'string' ? body.category : 'geral',
      decision_text: body.decision_text,
      outcome_notes: typeof body.outcome_notes === 'string' ? body.outcome_notes : null,
      analysis_id: typeof body.analysis_id === 'number' ? body.analysis_id : null,
    });
    res.status(201).json({ message: 'Decisão registrada na memória.', decision });
  });

  // ---------- STUDIO OS: OpenCode Local Agent API & Automations ----------
  router.get('/agent/status', requireAgentGuard(), (_req: Request, res: Response) => {
    res.json(getAgentStatusPayload());
  });

  router.get('/agent/permissions', (_req: Request, res: Response) => {
    res.json({ permissions: getAgentPermissions() });
  });

  router.put(
    '/agent/permissions',
    requireAdminGuard({ sensitive: true }),
    (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const updated = updateAgentPermissions({
        allow_read_metrics:
          typeof body.allow_read_metrics === 'boolean' ? body.allow_read_metrics : undefined,
        allow_write_metrics:
          typeof body.allow_write_metrics === 'boolean' ? body.allow_write_metrics : undefined,
        allow_create_products:
          typeof body.allow_create_products === 'boolean'
            ? body.allow_create_products
            : undefined,
        allow_create_content:
          typeof body.allow_create_content === 'boolean'
            ? body.allow_create_content
            : undefined,
        allow_browser_tasks:
          typeof body.allow_browser_tasks === 'boolean' ? body.allow_browser_tasks : undefined,
        require_approval_for_sensitive:
          typeof body.require_approval_for_sensitive === 'boolean'
            ? body.require_approval_for_sensitive
            : undefined,
      });
      res.json({ message: 'Permissões do agente atualizadas.', permissions: updated });
    }
  );

  router.get('/agent/tasks', requireAgentGuard('allow_read_metrics'), (req: Request, res: Response) => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status =
      rawStatus === 'all' || VALID_TASK_STATUSES.has(rawStatus as AgentTaskStatus)
        ? (rawStatus as AgentTaskStatus | 'all')
        : 'all';
    const tasks = listAgentTasks(status);
    res.json({ count: tasks.length, tasks });
  });

  router.get(
    '/agent/tasks/:id',
    requireAgentGuard('allow_read_metrics'),
    (req: Request, res: Response) => {
      const task = getAgentTaskByIdOrCode(req.params.id);
      if (!task) {
        res.status(404).json({ error: 'Tarefa não encontrada.' });
        return;
      }
      res.json({ task });
    }
  );

  router.post('/agent/tasks', requireAdminGuard(), (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.title !== 'string' || body.title.trim().length < 2) {
      res.status(400).json({ error: 'Título da tarefa é obrigatório.' });
      return;
    }

    const task = createAgentTask({
      title: body.title,
      description: typeof body.description === 'string' ? body.description : '',
      task_type:
        typeof body.task_type === 'string' && VALID_TASK_TYPES.has(body.task_type as AgentTaskType)
          ? (body.task_type as AgentTaskType)
          : 'custom_checklist',
      priority:
        typeof body.priority === 'string' &&
        VALID_TASK_PRIORITIES.has(body.priority as AgentTaskPriority)
          ? (body.priority as AgentTaskPriority)
          : 'medium',
      payload:
        body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
          ? (body.payload as Record<string, unknown>)
          : null,
      requires_approval: typeof body.requires_approval === 'boolean' ? body.requires_approval : undefined,
      source: typeof body.source === 'string' ? body.source : 'manual',
      linked_product_id:
        typeof body.linked_product_id === 'number' ? body.linked_product_id : null,
      linked_content_id:
        typeof body.linked_content_id === 'number' ? body.linked_content_id : null,
    });

    res.status(201).json({ message: 'Tarefa enfileirada para o OpenCode.', task });
  });

  router.post(
    '/agent/tasks/:id/approve',
    requireAdminGuard({ sensitive: true }),
    (req: Request, res: Response) => {
      const body = (req.body ?? {}) as { approved?: unknown };
      const approved = body.approved !== false;
      const task = approveAgentTask(req.params.id, approved);
      if (!task) {
        res.status(404).json({ error: 'Tarefa não encontrada.' });
        return;
      }
      res.json({
        message: approved ? 'Tarefa aprovada e liberada.' : 'Tarefa recusada.',
        task,
      });
    }
  );

  router.post('/agent/tasks/:id/status', requireAgentGuard(), (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (
      typeof body.status !== 'string' ||
      !VALID_TASK_STATUSES.has(body.status as AgentTaskStatus)
    ) {
      res.status(400).json({ error: 'Status de tarefa inválido.' });
      return;
    }

    const result = updateAgentTaskStatus(
      req.params.id,
      body.status as AgentTaskStatus,
      typeof body.error_message === 'string' ? body.error_message : undefined,
      typeof body.source === 'string' ? body.source : 'opencode-api'
    );

    if (!result.ok) {
      res.status(result.code).json({ error: result.error });
      return;
    }

    res.json({ message: 'Status da tarefa atualizado.', task: result.task });
  });

  router.post('/agent/tasks/:id/result', requireAgentGuard(), (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const status =
      body.status === 'failed' || body.status === 'completed' ? body.status : 'completed';

    const result = submitAgentTaskResult(req.params.id, {
      result: body.result ?? body,
      status,
      error_message: typeof body.error_message === 'string' ? body.error_message : null,
    });

    if (!result.ok) {
      res.status(result.code).json({ error: result.error });
      return;
    }

    res.json({ message: 'Resultado da tarefa registrado.', task: result.task });
  });

  router.delete('/agent/tasks/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const deleted = deleteAgentTask(id);
    if (!deleted) {
      res.status(404).json({ error: 'Tarefa não encontrada.' });
      return;
    }
    res.json({ message: 'Tarefa removida.', id });
  });

  // Scheduled Automations
  router.get('/automations', (_req: Request, res: Response) => {
    const automations = listScheduledAutomations();
    res.json({ count: automations.length, automations });
  });

  router.post('/automations', requireAdminGuard(), (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (
      typeof body.title !== 'string' ||
      !body.title.trim() ||
      typeof body.scheduled_for !== 'string' ||
      !body.scheduled_for.trim()
    ) {
      res.status(400).json({ error: 'Informe título e data/hora agendada.' });
      return;
    }

    const automation = createScheduledAutomation({
      title: body.title,
      description: typeof body.description === 'string' ? body.description : null,
      schedule_type:
        typeof body.schedule_type === 'string' &&
        VALID_SCHEDULE_TYPES.has(body.schedule_type as ScheduleType)
          ? (body.schedule_type as ScheduleType)
          : 'custom',
      scheduled_for: body.scheduled_for,
      priority:
        typeof body.priority === 'string' &&
        VALID_TASK_PRIORITIES.has(body.priority as AgentTaskPriority)
          ? (body.priority as AgentTaskPriority)
          : 'medium',
      linked_product_id:
        typeof body.linked_product_id === 'number' ? body.linked_product_id : null,
      linked_content_id:
        typeof body.linked_content_id === 'number' ? body.linked_content_id : null,
      linked_task_id: typeof body.linked_task_id === 'number' ? body.linked_task_id : null,
    });

    res.status(201).json({ message: 'Agendamento criado.', automation });
  });

  router.put('/automations/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const body = (req.body ?? {}) as { status?: unknown };
    if (
      body.status !== 'scheduled' &&
      body.status !== 'completed' &&
      body.status !== 'cancelled'
    ) {
      res.status(400).json({ error: 'Status inválido.' });
      return;
    }
    const updated = updateScheduledAutomationStatus(id, body.status);
    if (!updated) {
      res.status(404).json({ error: 'Agendamento não encontrado.' });
      return;
    }
    res.json({ message: 'Agendamento atualizado.', automation: updated });
  });

  router.delete('/automations/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const deleted = deleteScheduledAutomation(id);
    if (!deleted) {
      res.status(404).json({ error: 'Agendamento não encontrado.' });
      return;
    }
    res.json({ message: 'Agendamento removido.', id });
  });

  // ---------- STUDIO OS: Connected Social Channels & Official Credentials ----------
  router.get('/channels', (req: Request, res: Response) => {
    const rawPlat = typeof req.query.platform === 'string' ? req.query.platform : undefined;
    const platform =
      rawPlat && VALID_VIDEO_PLATFORMS.has(rawPlat as VideoPlatformId)
        ? (rawPlat as VideoPlatformId)
        : undefined;
    const channels = listSocialChannels(platform);
    const credentials = getSocialApiCredentialsStatus();
    res.json({ count: channels.length, channels, credentials });
  });

  router.get('/channels/credentials', (_req: Request, res: Response) => {
    res.json({ credentials: getSocialApiCredentialsStatus() });
  });

  router.put(
    '/channels/credentials',
    requireAdminGuard({ sensitive: true }),
    (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const plat = body.platform;
      if (plat !== 'youtube' && plat !== 'meta' && plat !== 'tiktok') {
        res.status(400).json({ error: 'Plataforma de credencial inválida (youtube, meta ou tiktok).' });
        return;
      }
      const credentials = saveSocialApiCredential({
        platform: plat,
        token: typeof body.token === 'string' ? body.token : undefined,
        clear: body.clear === true,
      });
      res.json({
        message: body.clear
          ? 'Credencial removida do servidor.'
          : 'Credencial salva com criptografia no servidor.',
        credentials,
      });
    }
  );

  router.post('/channels', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawInput =
      typeof body.url === 'string'
        ? body.url
        : typeof body.urlOrHandle === 'string'
          ? body.urlOrHandle
          : '';
    if (!rawInput.trim()) {
      res.status(400).json({ error: 'Informe a URL ou @arroba do canal.' });
      return;
    }

    const hintPlatform =
      typeof body.platform === 'string' && VALID_VIDEO_PLATFORMS.has(body.platform as VideoPlatformId)
        ? (body.platform as VideoPlatformId)
        : undefined;

    try {
      const result = await registerOrConnectSocialChannel({
        urlOrHandle: rawInput,
        platform: hintPlatform,
        channel_name: typeof body.channel_name === 'string' ? body.channel_name : undefined,
        external_channel_id:
          typeof body.external_channel_id === 'string' ? body.external_channel_id : null,
        notes: typeof body.notes === 'string' ? body.notes : null,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Não foi possível conectar o canal.',
      });
    }
  });

  router.post('/channels/youtube/oauth-sync', async (req: Request, res: Response) => {
    const customToken = req.headers['x-google-access-token'];
    let googleToken =
      typeof customToken === 'string' && customToken.trim() ? customToken.trim() : null;

    if (!googleToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const bearer = authHeader.slice(7).trim();
        if (bearer && bearer !== process.env.STUDIO_ADMIN_TOKEN) {
          googleToken = bearer;
        }
      }
    }

    if (!googleToken) {
      res.status(401).json({
        error: 'Autenticação Google ausente. Clique em "Entrar com Google" para conectar o YouTube.',
      });
      return;
    }

    const body = (req.body ?? {}) as { channelId?: unknown };
    const targetChannelId =
      typeof body.channelId === 'number' && Number.isInteger(body.channelId) && body.channelId > 0
        ? body.channelId
        : undefined;

    const result = await syncYouTubeChannelWithOAuth(googleToken, targetChannelId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      channel: result.channel,
      importedVideos: result.importedVideos,
      message: result.message,
    });
  });

  router.post('/channels/:id/sync', async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID de canal inválido.' });
      return;
    }

    const customGoogleToken = req.headers['x-google-access-token'];
    let googleToken =
      typeof customGoogleToken === 'string' && customGoogleToken.trim()
        ? customGoogleToken.trim()
        : null;

    if (!googleToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const bearer = authHeader.slice(7).trim();
        if (bearer && bearer !== process.env.STUDIO_ADMIN_TOKEN) {
          googleToken = bearer;
        }
      }
    }

    try {
      const result = await syncSocialChannel(id, googleToken);
      res.json(result);
    } catch (err) {
      if (err instanceof SyncHttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao sincronizar canal.',
      });
    }
  });

  router.post('/channels/:id/analyze', requireAdminGuard(), async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID de canal inválido.' });
      return;
    }
    const result = await analyzeSocialChannelWithAi(id);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({
      message: 'Análise do canal concluída pela IA.',
      analysis: result.analysis,
    });
  });

  router.delete('/channels/:id', requireAdminGuard(), (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const deleted = deleteSocialChannel(id);
    if (!deleted) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }
    res.json({ message: 'Canal removido.', id });
  });

  // ---------- Connectors, Modules & Unified Integrations Health ----------
  router.get('/connectors', (_req: Request, res: Response) => {
    res.json({
      connectors: listConnectors(),
      modules: listPlatformModules(),
    });
  });

  router.get('/modules', (_req: Request, res: Response) => {
    res.json({
      modules: listPlatformModules(),
    });
  });

  router.get('/integrations/overview', (_req: Request, res: Response) => {
    res.json(getIntegrationsOverview());
  });

  return router;
}
