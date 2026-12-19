import type {
  AffiliateProductRecord,
  AgentPermissionsRecord,
  AgentTaskPriority,
  AgentTaskRecord,
  AgentTaskStatus,
  AgentTaskType,
  AiAnalysisRecord,
  AiAnalysisType,
  AiContextProfileRecord,
  AiDecisionRecord,
  AiProviderConfigView,
  AudienceOverviewResponse,
  ContentHubSectionKey,
  ContentPipelineItemRecord,
  ContentPipelineStage,
  ContentPublishTargetResult,
  ContentType,
  ContentVideoRecord,
  DashboardResponse,
  GoalMetricKey,
  GoalRecord,
  HistoryGranularity,
  HistoryResponse,
  IntegrationsOverviewResponse,
  MetricRecord,
  MiningCandidateStatus,
  PeriodFilter,
  PlatformConnectorInfo,
  PlatformId,
  PlatformModuleDescriptor,
  ProductMiningCandidateRecord,
  ProductPerformanceSnapshotRecord,
  ProductStatus,
  ResolvedVideoUrlInfo,
  SalesDashboardResponse,
  ScheduleType,
  ScheduledAutomationRecord,
  SocialApiCredentialStatus,
  SocialChannelRecord,
  StudioReportResponse,
  StudioReportType,
  VideoPlatformId,
} from '../../shared/types.ts';

let adminBearerToken: string | null = null;

export function setAdminToken(token: string | null): void {
  adminBearerToken = token && token.trim() ? token.trim() : null;
}

export function getAdminToken(): string | null {
  return adminBearerToken;
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  url: string,
  options?: RequestInit & { confirmSensitive?: boolean }
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string> | undefined),
  };

  if (adminBearerToken) {
    headers.Authorization = `Bearer ${adminBearerToken}`;
  }
  if (options?.confirmSensitive) {
    headers['X-Studio-Confirm'] = 'true';
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errObj = data as { error?: string; message?: string; code?: string };
    const message =
      typeof errObj.error === 'string' && errObj.error.trim()
        ? errObj.error
        : typeof errObj.message === 'string' && errObj.message.trim()
          ? errObj.message
          : `Erro HTTP ${response.status}`;
    throw new ApiRequestError(message, response.status, errObj.code);
  }
  return data as T;
}

// ---------- Core Dashboard, Metrics, Goals & Videos (Preserved) ----------

export function fetchDashboard(period: PeriodFilter): Promise<DashboardResponse> {
  return requestJson<DashboardResponse>(`/api/dashboard?period=${encodeURIComponent(period)}`);
}

export function fetchHistory(params: {
  granularity: HistoryGranularity;
  platform: PlatformId | 'all';
  days?: number;
}): Promise<HistoryResponse> {
  const search = new URLSearchParams({
    granularity: params.granularity,
    platform: params.platform,
  });
  if (params.days) {
    search.set('days', String(params.days));
  }
  return requestJson<HistoryResponse>(`/api/history?${search.toString()}`);
}

export function fetchMetrics(params: {
  platform?: PlatformId;
  limit?: number;
}): Promise<{ count: number; metrics: MetricRecord[] }> {
  const search = new URLSearchParams();
  if (params.platform) search.set('platform', params.platform);
  if (params.limit) search.set('limit', String(params.limit));
  return requestJson<{ count: number; metrics: MetricRecord[] }>(
    `/api/metrics?${search.toString()}`
  );
}

export interface SaveMetricPayload {
  platform: PlatformId;
  recorded_at: string;
  followers?: number;
  new_followers?: number;
  reach?: number;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  posts_count?: number;
  video_avg_views?: number;
  video_engagement_rate?: number;
  clicks?: number;
  orders?: number;
  products_sold?: number;
  commission?: number;
  revenue?: number;
  notes?: string;
  source?: 'manual' | 'opencode-api';
  video?: {
    title: string;
    published_at?: string;
    views?: number;
    likes?: number;
    shares?: number;
    comments?: number;
    duration_seconds?: number;
  };
}

export function saveMetric(
  payload: SaveMetricPayload
): Promise<{ message: string; metric: MetricRecord }> {
  return requestJson<{ message: string; metric: MetricRecord }>('/api/metrics', {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: payload.source ?? 'manual' }),
  });
}

export function removeMetric(id: number): Promise<{ message: string }> {
  return requestJson<{ message: string }>(`/api/metrics/${id}`, {
    method: 'DELETE',
  });
}

export function clearDemoMetrics(clearGoals = false): Promise<{
  message: string;
  deletedMetrics: number;
  deletedVideos: number;
  deletedGoals: number;
}> {
  return requestJson(`/api/metrics/demo?clearGoals=${clearGoals ? 'true' : 'false'}`, {
    method: 'DELETE',
    confirmSensitive: true,
  });
}

export interface SaveGoalPayload {
  title: string;
  description?: string;
  platform: PlatformId | 'all';
  metric_key: GoalMetricKey;
  target_value: number;
  current_value?: number;
  unit: string;
  deadline?: string | null;
  auto_sync: boolean;
}

export function createGoalRequest(
  payload: SaveGoalPayload
): Promise<{ message: string; goal: GoalRecord }> {
  return requestJson<{ message: string; goal: GoalRecord }>('/api/goals', {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function updateGoalRequest(
  id: number,
  payload: Partial<SaveGoalPayload> & { status?: 'active' | 'completed' | 'paused' }
): Promise<{ message: string; goal: GoalRecord }> {
  return requestJson<{ message: string; goal: GoalRecord }>(`/api/goals/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function deleteGoalRequest(id: number): Promise<{ message: string }> {
  return requestJson<{ message: string }>(`/api/goals/${id}`, {
    method: 'DELETE',
  });
}

export function fetchConnectors(): Promise<{
  connectors: PlatformConnectorInfo[];
  modules?: PlatformModuleDescriptor[];
}> {
  return requestJson<{
    connectors: PlatformConnectorInfo[];
    modules?: PlatformModuleDescriptor[];
  }>('/api/connectors');
}

export function fetchPlatformModules(): Promise<{
  modules: PlatformModuleDescriptor[];
}> {
  return requestJson<{ modules: PlatformModuleDescriptor[] }>('/api/modules');
}

export function fetchHealth(): Promise<{
  status: string;
  service: string;
  version: string;
  database: { connected: boolean; path: string; totalSnapshots: number };
  timestamp: string;
}> {
  return requestJson('/api/health');
}

export function fetchContentVideos(
  platform?: VideoPlatformId
): Promise<{ count: number; videos: ContentVideoRecord[] }> {
  const qs = platform ? `?platform=${encodeURIComponent(platform)}` : '';
  return requestJson<{ count: number; videos: ContentVideoRecord[] }>(`/api/videos${qs}`);
}

export function resolveVideoUrlRequest(url: string): Promise<ResolvedVideoUrlInfo> {
  return requestJson<ResolvedVideoUrlInfo>('/api/videos/resolve-url', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export interface SaveVideoPayload {
  platform?: VideoPlatformId;
  content_type?: ContentType;
  url?: string | null;
  external_id?: string | null;
  channel_handle?: string | null;
  thumbnail_url?: string | null;
  title: string;
  published_at?: string;
  views?: number;
  reach?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  duration_seconds?: number;
  affiliate_clicks?: number;
  affiliate_orders?: number;
  affiliate_commission?: number;
  notes?: string | null;
}

export function createVideoRequest(
  payload: SaveVideoPayload
): Promise<{ message: string; video: ContentVideoRecord }> {
  return requestJson<{ message: string; video: ContentVideoRecord }>('/api/videos', {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function updateVideoRequest(
  id: number,
  payload: Partial<SaveVideoPayload>
): Promise<{ message: string; video: ContentVideoRecord }> {
  return requestJson<{ message: string; video: ContentVideoRecord }>(`/api/videos/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function deleteVideoRequest(id: number): Promise<{ message: string }> {
  return requestJson<{ message: string }>(`/api/videos/${id}`, {
    method: 'DELETE',
  });
}

// ---------- STUDIO OS: Products & Mining ----------

export interface ProductQueryParams {
  category?: string;
  platform?: string;
  status?: ProductStatus | 'all';
  minPrice?: string;
  maxPrice?: string;
  minCommission?: string;
  performance?: 'all' | 'selling' | 'no_sales';
  search?: string;
}

export function fetchProducts(
  params: ProductQueryParams = {}
): Promise<{ count: number; products: AffiliateProductRecord[] }> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '' && v !== 'all') {
      qs.set(k, String(v));
    }
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(`/api/products${suffix}`);
}

export function fetchProductDetail(id: number): Promise<{
  product: AffiliateProductRecord;
  snapshots: ProductPerformanceSnapshotRecord[];
}> {
  return requestJson(`/api/products/${id}`);
}

export interface SaveProductPayload {
  external_product_id?: string | null;
  platform?: string;
  title: string;
  description?: string | null;
  image_url?: string | null;
  category?: string | null;
  seller_name?: string | null;
  rating?: number | null;
  review_count?: number;
  price?: number;
  promo_price?: number | null;
  commission_rate?: number;
  original_url?: string | null;
  affiliate_url?: string | null;
  status?: ProductStatus;
  notes?: string | null;
}

export function createProductRequest(
  payload: SaveProductPayload
): Promise<{ message: string; product: AffiliateProductRecord }> {
  return requestJson('/api/products', {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function updateProductRequest(
  id: number,
  payload: Partial<SaveProductPayload>
): Promise<{ message: string; product: AffiliateProductRecord }> {
  return requestJson(`/api/products/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteProductRequest(id: number): Promise<{ message: string }> {
  return requestJson(`/api/products/${id}`, { method: 'DELETE' });
}

export function recordProductPerformanceRequest(
  productId: number,
  payload: {
    recorded_at?: string;
    clicks: number;
    orders: number;
    units_sold?: number;
    revenue: number;
    commission: number;
  }
): Promise<{ message: string; snapshot: ProductPerformanceSnapshotRecord }> {
  return requestJson(`/api/products/${productId}/performance`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function fetchMiningCandidates(): Promise<{
  count: number;
  candidates: ProductMiningCandidateRecord[];
}> {
  return requestJson('/api/mining');
}

export function createMiningCandidateRequest(payload: {
  title: string;
  platform?: string;
  source_url?: string | null;
  category?: string | null;
  seller_name?: string | null;
  price?: number;
  promo_price?: number | null;
  estimated_commission_rate?: number;
  rating?: number | null;
  reviews_count?: number;
  demand_notes?: string | null;
  competition_notes?: string | null;
}): Promise<{ message: string; candidate: ProductMiningCandidateRecord }> {
  return requestJson('/api/mining', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMiningCandidateRequest(
  id: number,
  payload: { status?: MiningCandidateStatus; ai_recommendation?: string | null }
): Promise<{ message: string; candidate: ProductMiningCandidateRecord }> {
  return requestJson(`/api/mining/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function promoteMiningCandidateRequest(id: number): Promise<{
  message: string;
  candidate: ProductMiningCandidateRecord;
  product: AffiliateProductRecord;
}> {
  return requestJson(`/api/mining/${id}/promote`, { method: 'POST' });
}

export function deleteMiningCandidateRequest(id: number): Promise<{ message: string }> {
  return requestJson(`/api/mining/${id}`, { method: 'DELETE' });
}

// ---------- STUDIO OS: Content Pipeline ----------

export function fetchContentPipeline(params: {
  stage?: ContentPipelineStage | 'all';
  section_type?: ContentHubSectionKey | 'all';
  platform?: string;
} = {}): Promise<{ count: number; items: ContentPipelineItemRecord[] }> {
  const qs = new URLSearchParams();
  if (params.stage && params.stage !== 'all') qs.set('stage', params.stage);
  if (params.section_type && params.section_type !== 'all')
    qs.set('section_type', params.section_type);
  if (params.platform && params.platform !== 'all') qs.set('platform', params.platform);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(`/api/content${suffix}`);
}

export interface SaveContentPipelinePayload {
  stage?: ContentPipelineStage;
  section_type?: ContentHubSectionKey;
  platform?: string;
  target_platforms?: VideoPlatformId[];
  title: string;
  hook_notes?: string | null;
  description?: string | null;
  caption?: string | null;
  hashtags?: string | null;
  script_body?: string | null;
  asset_url?: string | null;
  published_url?: string | null;
  scheduled_for?: string | null;
  linked_video_id?: number | null;
  linked_product_id?: number | null;
}

export function createContentPipelineRequest(
  payload: SaveContentPipelinePayload
): Promise<{ message: string; item: ContentPipelineItemRecord }> {
  return requestJson('/api/content', {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function updateContentPipelineRequest(
  id: number,
  payload: Partial<SaveContentPipelinePayload>
): Promise<{ message: string; item: ContentPipelineItemRecord }> {
  return requestJson(`/api/content/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function generateContentCaptionRequest(payload: {
  title: string;
  hook_notes?: string | null;
  script_body?: string | null;
  target_platforms?: VideoPlatformId[];
  linked_product_id?: number | null;
}): Promise<{
  caption: string;
  hashtags: string;
  generated_by: 'nvidia' | 'template';
}> {
  return requestJson('/api/content/generate-caption', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function approveAndPublishContentRequest(id: number): Promise<{
  item: ContentPipelineItemRecord;
  results: ContentPublishTargetResult[];
  createdTasks: AgentTaskRecord[];
  message: string;
}> {
  return requestJson(`/api/content/${id}/approve-publish`, {
    method: 'POST',
  });
}

export function deleteContentPipelineRequest(id: number): Promise<{ message: string }> {
  return requestJson(`/api/content/${id}`, { method: 'DELETE' });
}

// ---------- STUDIO OS: Sales, Audience & Reports ----------

export function fetchSalesDashboard(params: {
  from?: string;
  to?: string;
  days?: number;
} = {}): Promise<SalesDashboardResponse> {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.days) qs.set('days', String(params.days));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(`/api/sales${suffix}`);
}

export function fetchAudienceOverview(days = 30): Promise<AudienceOverviewResponse> {
  return requestJson(`/api/audience?days=${days}`);
}

export function fetchStudioReport(
  type: StudioReportType,
  days = 30
): Promise<StudioReportResponse> {
  return requestJson(`/api/reports?type=${encodeURIComponent(type)}&days=${days}`);
}

// ---------- STUDIO OS: Central de IA & Memória ----------

export function fetchAiModels(): Promise<{
  models: Array<{ id: string; label: string; recommended?: boolean }>;
  source: 'live' | 'curated';
}> {
  return requestJson('/api/ai/models');
}

export function fetchAiConfig(): Promise<{ config: AiProviderConfigView }> {
  return requestJson('/api/ai/config');
}

export function saveAiConfigRequest(payload: {
  base_url?: string;
  model?: string;
  enabled?: boolean;
  api_key?: string;
  clear_api_key?: boolean;
}): Promise<{ message: string; config: AiProviderConfigView }> {
  return requestJson('/api/ai/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
    confirmSensitive: true,
  });
}

export function testAiConnectionRequest(): Promise<{
  ok: boolean;
  message: string;
  latencyMs: number;
  config: AiProviderConfigView;
}> {
  return requestJson('/api/ai/test', { method: 'POST' });
}

export function fetchAiContext(): Promise<{
  profile: AiContextProfileRecord;
  markdownPath: string;
  markdownPreview: string;
}> {
  return requestJson('/api/ai/context');
}

export function saveAiContextRequest(
  payload: Partial<Omit<AiContextProfileRecord, 'id' | 'updated_at'>>
): Promise<{
  message: string;
  profile: AiContextProfileRecord;
  markdownPath: string;
  markdownPreview: string;
}> {
  return requestJson('/api/ai/context', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function fetchAiAnalyses(
  limit = 20
): Promise<{ count: number; analyses: AiAnalysisRecord[] }> {
  return requestJson(`/api/ai/analyses?limit=${limit}`);
}

export function runAiAnalysisRequest(
  analysis_type: AiAnalysisType,
  question?: string
): Promise<{ message: string; analysis: AiAnalysisRecord }> {
  return requestJson('/api/ai/analyze', {
    method: 'POST',
    body: JSON.stringify({ analysis_type, question }),
  });
}

export function fetchAiDecisions(
  limit = 30
): Promise<{ count: number; decisions: AiDecisionRecord[] }> {
  return requestJson(`/api/ai/decisions?limit=${limit}`);
}

export function createAiDecisionRequest(payload: {
  title: string;
  category?: string;
  decision_text: string;
  outcome_notes?: string | null;
  analysis_id?: number | null;
}): Promise<{ message: string; decision: AiDecisionRecord }> {
  return requestJson('/api/ai/decisions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------- STUDIO OS: OpenCode Agent, Automations & Health ----------

export function fetchAgentStatus(): Promise<{
  service: string;
  agent: string;
  status: 'online' | 'restricted';
  permissions: AgentPermissionsRecord;
  queue: {
    pending: number;
    in_progress: number;
    awaiting_approval: number;
    completed: number;
    failed: number;
  };
  last_agent_activity: string | null;
  timestamp: string;
}> {
  return requestJson('/api/agent/status');
}

export function fetchAgentPermissions(): Promise<{
  permissions: AgentPermissionsRecord;
}> {
  return requestJson('/api/agent/permissions');
}

export function saveAgentPermissionsRequest(
  payload: Partial<Omit<AgentPermissionsRecord, 'updated_at'>>
): Promise<{ message: string; permissions: AgentPermissionsRecord }> {
  return requestJson('/api/agent/permissions', {
    method: 'PUT',
    body: JSON.stringify(payload),
    confirmSensitive: true,
  });
}

export function fetchAgentTasks(
  status: AgentTaskStatus | 'all' = 'all'
): Promise<{ count: number; tasks: AgentTaskRecord[] }> {
  return requestJson(`/api/agent/tasks?status=${encodeURIComponent(status)}`);
}

export function createAgentTaskRequest(payload: {
  title: string;
  description: string;
  task_type: AgentTaskType;
  priority: AgentTaskPriority;
  payload?: Record<string, unknown> | null;
  requires_approval?: boolean;
  linked_product_id?: number | null;
  linked_content_id?: number | null;
}): Promise<{ message: string; task: AgentTaskRecord }> {
  return requestJson('/api/agent/tasks', {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: 'manual' }),
  });
}

export function approveAgentTaskRequest(
  id: number,
  approved: boolean
): Promise<{ message: string; task: AgentTaskRecord }> {
  return requestJson(`/api/agent/tasks/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ approved }),
    confirmSensitive: true,
  });
}

export function deleteAgentTaskRequest(id: number): Promise<{ message: string }> {
  return requestJson(`/api/agent/tasks/${id}`, { method: 'DELETE' });
}

export function fetchAutomations(): Promise<{
  count: number;
  automations: ScheduledAutomationRecord[];
}> {
  return requestJson('/api/automations');
}

export function createAutomationRequest(payload: {
  title: string;
  description?: string | null;
  schedule_type: ScheduleType;
  scheduled_for: string;
  priority: AgentTaskPriority;
  linked_product_id?: number | null;
  linked_content_id?: number | null;
  linked_task_id?: number | null;
}): Promise<{ message: string; automation: ScheduledAutomationRecord }> {
  return requestJson('/api/automations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAutomationStatusRequest(
  id: number,
  status: 'scheduled' | 'completed' | 'cancelled'
): Promise<{ message: string; automation: ScheduledAutomationRecord }> {
  return requestJson(`/api/automations/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
}

export function deleteAutomationRequest(id: number): Promise<{ message: string }> {
  return requestJson(`/api/automations/${id}`, { method: 'DELETE' });
}

export function fetchIntegrationsOverview(): Promise<IntegrationsOverviewResponse> {
  return requestJson('/api/integrations/overview');
}

// ---------- STUDIO OS: Social Channels & Credentials ----------

export function fetchSocialChannels(platform?: VideoPlatformId): Promise<{
  count: number;
  channels: SocialChannelRecord[];
  credentials: SocialApiCredentialStatus[];
}> {
  const q = platform ? `?platform=${encodeURIComponent(platform)}` : '';
  return requestJson(`/api/channels${q}`);
}

export function connectSocialChannelRequest(payload: {
  urlOrHandle: string;
  platform?: VideoPlatformId;
  channel_name?: string;
  external_channel_id?: string | null;
}): Promise<{
  channel: SocialChannelRecord;
  importedVideos: number;
  message: string;
}> {
  return requestJson('/api/channels', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function syncSocialChannelRequest(
  id: number,
  googleAccessToken?: string | null
): Promise<{
  channel: SocialChannelRecord;
  importedVideos: number;
  message: string;
}> {
  const headers: Record<string, string> = {};
  if (googleAccessToken) {
    headers['X-Google-Access-Token'] = googleAccessToken;
    if (!adminBearerToken) {
      headers.Authorization = `Bearer ${googleAccessToken}`;
    }
  }
  return requestJson(`/api/channels/${id}/sync`, {
    method: 'POST',
    headers,
  });
}

export function syncYouTubeWithGoogleOAuthRequest(
  googleAccessToken: string,
  channelId?: number
): Promise<{
  channel: SocialChannelRecord;
  importedVideos: number;
  message: string;
}> {
  const headers: Record<string, string> = {
    'X-Google-Access-Token': googleAccessToken,
  };
  if (!adminBearerToken) {
    headers.Authorization = `Bearer ${googleAccessToken}`;
  }
  return requestJson('/api/channels/youtube/oauth-sync', {
    method: 'POST',
    headers,
    body: JSON.stringify(channelId ? { channelId } : {}),
  });
}

export function analyzeSocialChannelRequest(id: number): Promise<{
  message: string;
  analysis: AiAnalysisRecord;
}> {
  return requestJson(`/api/channels/${id}/analyze`, { method: 'POST' });
}

export function deleteSocialChannelRequest(id: number): Promise<{ message: string }> {
  return requestJson(`/api/channels/${id}`, { method: 'DELETE' });
}

export function saveSocialCredentialRequest(payload: {
  platform: 'youtube' | 'meta' | 'tiktok';
  token?: string;
  clear?: boolean;
}): Promise<{ message: string; credentials: SocialApiCredentialStatus[] }> {
  return requestJson('/api/channels/credentials', {
    method: 'PUT',
    body: JSON.stringify(payload),
    confirmSensitive: true,
  });
}
