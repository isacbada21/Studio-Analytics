export type PlatformId = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'shopee';

export type UpdateSource = 'manual' | 'opencode-api' | 'demo' | 'ai';

export type PeriodFilter = '7d' | '30d' | '90d' | 'all';

export type HistoryGranularity = 'daily' | 'weekly' | 'monthly';

export type GoalMetricKey =
  | 'views'
  | 'followers'
  | 'new_followers'
  | 'posts_count'
  | 'clicks'
  | 'orders'
  | 'commission'
  | 'revenue'
  | 'likes'
  | 'custom';

export interface MetricRecord {
  id: number;
  platform: PlatformId;
  recorded_at: string;
  followers: number;
  new_followers: number;
  reach: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  posts_count: number;
  video_avg_views: number;
  video_engagement_rate: number;
  clicks: number;
  orders: number;
  products_sold: number;
  commission: number;
  revenue: number;
  notes: string | null;
  source: UpdateSource;
  is_demo: number;
  created_at: string;
}

export interface TikTokVideoRecord {
  id: number;
  title: string;
  published_at: string;
  views: number;
  likes: number;
  shares: number;
  comments: number;
  duration_seconds: number;
  source: UpdateSource;
  is_demo: number;
  created_at: string;
}

export type VideoPlatformId = 'instagram' | 'tiktok' | 'youtube' | 'facebook';

export type ContentType =
  | 'reel'
  | 'post'
  | 'tiktok'
  | 'youtube_video'
  | 'youtube_short';

export type VideoPerformanceTier = 'good' | 'average' | 'low' | 'insufficient';

export interface ContentVideoRecord {
  id: number;
  platform: VideoPlatformId;
  content_type: ContentType;
  url: string | null;
  external_id: string | null;
  channel_handle: string | null;
  thumbnail_url: string | null;
  title: string;
  published_at: string;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  duration_seconds: number;
  affiliate_clicks: number;
  affiliate_orders: number;
  affiliate_commission: number;
  notes: string | null;
  source: UpdateSource;
  is_demo: number;
  created_at: string;
  updated_at: string;
  engagement_rate: number;
  platform_avg_views: number;
  vs_average_percent: number | null;
  performance_tier: VideoPerformanceTier;
  performance_reason: string;
}

export interface ResolvedVideoUrlInfo {
  valid: boolean;
  normalizedUrl: string | null;
  platform: VideoPlatformId | null;
  content_type: ContentType | null;
  external_id: string | null;
  channel_handle: string | null;
  thumbnail_url: string | null;
  suggested_title: string | null;
  metadata_fetched: boolean;
  message: string;
}

export interface GoalRecord {
  id: number;
  title: string;
  description: string | null;
  platform: PlatformId | 'all';
  metric_key: GoalMetricKey;
  target_value: number;
  current_value: number;
  unit: string;
  deadline: string | null;
  auto_sync: number;
  status: 'active' | 'completed' | 'paused';
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface UpdateLogRecord {
  id: number;
  platform: string;
  action: string;
  source: string;
  summary: string;
  created_at: string;
}

export interface GrowthIndicator {
  current: number;
  previous: number;
  percentChange: number | null;
  trend: 'up' | 'down' | 'neutral';
}

export interface OverviewSummary {
  total_views: GrowthIndicator;
  total_followers: GrowthIndicator;
  new_followers: GrowthIndicator;
  likes: GrowthIndicator;
  comments: GrowthIndicator;
  posts_published: GrowthIndicator;
  link_clicks: GrowthIndicator;
  sales: GrowthIndicator;
  commissions: GrowthIndicator;
}

export interface InstagramSummary {
  followers: number;
  new_followers: number;
  reach: number;
  views: number;
  likes: number;
  comments: number;
  posts_count: number;
  growth_views: number | null;
  growth_followers: number | null;
}

export interface TikTokSummary {
  followers: number;
  new_followers: number;
  views: number;
  likes: number;
  shares: number;
  comments: number;
  posts_count: number;
  avg_views_per_video: number;
  engagement_rate: number;
  growth_views: number | null;
  videos: TikTokVideoRecord[];
}

export interface YouTubeSummary {
  subscribers: number;
  new_subscribers: number;
  views: number;
  likes: number;
  comments: number;
  videos_published: number;
  growth_views: number | null;
}

export interface FacebookSummary {
  followers: number;
  new_followers: number;
  reach: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  posts_count: number;
  growth_views: number | null;
}

export interface ShopeeSummary {
  clicks: number;
  orders: number;
  products_sold: number;
  commission: number;
  revenue: number;
  conversion_rate: number;
  avg_commission_per_order: number;
  growth_commission: number | null;
}

export interface PlatformComparisonItem {
  platform: PlatformId;
  label: string;
  views: number;
  followers: number;
  likes: number;
  engagement: number;
  posts: number;
}

export interface OperationPulseSummary {
  active_products: number;
  total_products: number;
  mining_candidates: number;
  published_contents: number;
  pipeline_items: number;
  pending_agent_tasks: number;
  scheduled_automations: number;
  ai_status: 'connected' | 'not_configured' | 'error';
}

export interface DashboardResponse {
  period: PeriodFilter;
  lastUpdatedAt: string | null;
  lastUpdateSource: string | null;
  hasDemoData: boolean;
  totalRecords: number;
  overview: OverviewSummary;
  operationSummary: OperationPulseSummary;
  platforms: {
    instagram: InstagramSummary;
    tiktok: TikTokSummary;
    youtube: YouTubeSummary;
    facebook: FacebookSummary;
    shopee: ShopeeSummary;
  };
  platformComparison: PlatformComparisonItem[];
  goals: GoalRecord[];
  recentLogs: UpdateLogRecord[];
}

export interface HistoryPoint {
  bucket: string;
  label: string;
  views: number;
  followers: number;
  new_followers: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  orders: number;
  commission: number;
  revenue: number;
  posts_count: number;
}

export interface HistoryResponse {
  granularity: HistoryGranularity;
  platform: PlatformId | 'all';
  series: HistoryPoint[];
  logs: UpdateLogRecord[];
}

export type ModuleDomainId =
  | 'overview'
  | 'sales'
  | 'products'
  | 'social'
  | 'content'
  | 'integrations'
  | 'ai'
  | 'automation';

export type ConnectorCategory = 'automation' | 'commerce' | 'social' | 'ai';

export interface PlatformConnectorInfo {
  id: string;
  name: string;
  category: ConnectorCategory;
  officialApiName: string;
  status: 'active' | 'not_configured';
  targetModule: ModuleDomainId;
  capabilities: string[];
  dataContract: string[];
  documentationUrl: string;
  notes: string;
}

export interface PlatformModuleDescriptor {
  id: ModuleDomainId;
  order: number;
  title: string;
  description: string;
  status: 'active' | 'partial' | 'prepared';
  todaySupport: string;
  futureCapability: string;
  preparedTables: string[];
}

// ---------- STUDIO OS: Products & Mining ----------

export type ProductStatus = 'active' | 'paused' | 'archived';

export interface AffiliateProductRecord {
  id: number;
  external_product_id: string | null;
  platform: string;
  title: string;
  description: string | null;
  image_url: string | null;
  category: string | null;
  seller_name: string | null;
  rating: number | null;
  review_count: number;
  price: number;
  promo_price: number | null;
  commission_rate: number;
  original_url: string | null;
  affiliate_url: string | null;
  status: ProductStatus;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  // Aggregated metrics from product_performance_snapshots
  total_clicks: number;
  total_orders: number;
  total_units_sold: number;
  total_revenue: number;
  total_commission: number;
  conversion_rate: number;
  linked_contents_count: number;
}

export interface ProductPerformanceSnapshotRecord {
  id: number;
  product_id: number;
  recorded_at: string;
  clicks: number;
  orders: number;
  units_sold: number;
  revenue: number;
  commission: number;
  source: string;
  created_at: string;
}

export type MiningCandidateStatus = 'evaluating' | 'approved' | 'discarded';

export interface ProductMiningCandidateRecord {
  id: number;
  title: string;
  platform: string;
  source_url: string | null;
  category: string | null;
  seller_name: string | null;
  price: number;
  promo_price: number | null;
  estimated_commission_rate: number;
  rating: number | null;
  reviews_count: number;
  demand_notes: string | null;
  competition_notes: string | null;
  status: MiningCandidateStatus;
  ai_recommendation: string | null;
  converted_product_id: number | null;
  created_at: string;
  updated_at: string;
}

// ---------- STUDIO OS: Content Hub ----------

export type ContentPipelineStage =
  | 'idea'
  | 'planning'
  | 'script'
  | 'production'
  | 'ready'
  | 'scheduled'
  | 'published';

export type ContentHubSectionKey =
  | 'ideas'
  | 'planning'
  | 'scripts'
  | 'assets'
  | 'publications'
  | 'calendar';

export type ContentApprovalStatus =
  | 'pending_approval'
  | 'approved'
  | 'queued_opencode'
  | 'published'
  | 'error';

export interface ContentPublishTargetResult {
  platform: VideoPlatformId;
  method: 'meta_api' | 'opencode';
  status: 'published' | 'queued' | 'error';
  message: string;
  external_url?: string | null;
  task_code?: string | null;
}

export interface ContentPipelineItemRecord {
  id: number;
  stage: ContentPipelineStage;
  section_type: ContentHubSectionKey;
  platform: string;
  target_platforms: VideoPlatformId[];
  title: string;
  hook_notes: string | null;
  description: string | null;
  caption: string | null;
  hashtags: string | null;
  script_body: string | null;
  asset_url: string | null;
  published_url: string | null;
  scheduled_for: string | null;
  approval_status: ContentApprovalStatus;
  approved_at: string | null;
  publish_results_json: string | null;
  linked_video_id: number | null;
  linked_product_id: number | null;
  linked_product_title: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

// ---------- STUDIO OS: Sales, Audience & Reports ----------

export interface SalesDashboardResponse {
  from: string | null;
  to: string | null;
  summary: {
    clicks: number;
    orders: number;
    products_sold: number;
    revenue: number;
    commission: number;
    conversion_rate: number;
    avg_ticket: number;
    avg_commission_per_order: number;
  };
  comparison: {
    orders_change: number | null;
    revenue_change: number | null;
    commission_change: number | null;
    clicks_change: number | null;
  };
  series: Array<{
    date: string;
    label: string;
    orders: number;
    revenue: number;
    commission: number;
    clicks: number;
  }>;
  topProducts: AffiliateProductRecord[];
  lowPerformingProducts: AffiliateProductRecord[];
  recentSnapshots: MetricRecord[];
}

export interface AudienceOverviewResponse {
  total_audience: number;
  audience_growth_period: number;
  total_views: number;
  total_interactions: number;
  avg_engagement_rate: number;
  total_affiliate_clicks: number;
  total_affiliate_orders: number;
  click_to_order_rate: number;
  channelBreakdown: Array<{
    platform: PlatformId;
    label: string;
    audience: number;
    new_audience: number;
    views: number;
    interactions: number;
    engagement_rate: number;
    affiliate_clicks: number;
  }>;
  contentInterests: Array<{
    platform: VideoPlatformId;
    content_type: ContentType;
    items_count: number;
    avg_views: number;
    avg_engagement_rate: number;
    affiliate_clicks: number;
    affiliate_orders: number;
  }>;
  privacyNotice: string;
}

export type StudioReportType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'platform'
  | 'product'
  | 'content'
  | 'commercial';

export interface StudioReportResponse {
  reportType: StudioReportType;
  generatedAt: string;
  periodLabel: string;
  highlights: Array<{
    label: string;
    value: string;
    changePercent: number | null;
  }>;
  rows: Array<Record<string, string | number | null>>;
  columns: Array<{ key: string; label: string; align?: 'left' | 'right' }>;
  notes: string;
}

// ---------- STUDIO OS: Central de IA & Memória ----------

export type AiAnalysisType =
  | 'commercial'
  | 'content'
  | 'daily_report'
  | 'weekly_report'
  | 'monthly_report'
  | 'product_mining';

export interface AiProviderConfigView {
  provider_id: 'nvidia';
  base_url: string;
  model: string;
  enabled: boolean;
  has_api_key: boolean;
  masked_api_key: string | null;
  key_source: 'env' | 'server_vault' | 'none';
  last_status: 'connected' | 'not_configured' | 'error';
  last_latency_ms: number | null;
  last_error: string | null;
  last_checked_at: string | null;
  total_requests: number;
  total_tokens: number;
  updated_at: string;
}

export interface AiContextProfileRecord {
  id: number;
  operation_name: string;
  operation_goal: string;
  platforms_summary: string;
  commercial_rules: string;
  content_strategy: string;
  preferences: string;
  ai_responsibilities: string;
  updated_at: string;
}

export interface AiAnalysisRecord {
  id: number;
  analysis_type: AiAnalysisType;
  provider: string;
  model: string;
  prompt_summary: string;
  confirmed_facts: string;
  hypotheses: string;
  recommendations: string;
  raw_response: string | null;
  tokens_used: number;
  latency_ms: number;
  status: 'success' | 'error';
  error_message: string | null;
  created_at: string;
}

export interface AiDecisionRecord {
  id: number;
  title: string;
  category: string;
  decision_text: string;
  outcome_notes: string | null;
  analysis_id: number | null;
  created_at: string;
}

// ---------- STUDIO OS: OpenCode Agent & Automations ----------

export type AgentTaskType =
  | 'research_product'
  | 'collect_metrics'
  | 'prepare_content'
  | 'check_links'
  | 'custom_checklist';

export type AgentTaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type AgentTaskStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'awaiting_approval';

export interface AgentPermissionsRecord {
  allow_read_metrics: boolean;
  allow_write_metrics: boolean;
  allow_create_products: boolean;
  allow_create_content: boolean;
  allow_browser_tasks: boolean;
  require_approval_for_sensitive: boolean;
  updated_at: string;
}

export interface AgentTaskRecord {
  id: number;
  task_code: string;
  title: string;
  description: string;
  task_type: AgentTaskType;
  priority: AgentTaskPriority;
  payload_json: string | null;
  requires_approval: number;
  status: AgentTaskStatus;
  result_json: string | null;
  error_message: string | null;
  source: string;
  linked_product_id: number | null;
  linked_content_id: number | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export type ScheduleType =
  | 'content_publish'
  | 'product_check'
  | 'metrics_sync'
  | 'report'
  | 'custom';

export interface ScheduledAutomationRecord {
  id: number;
  title: string;
  description: string | null;
  schedule_type: ScheduleType;
  scheduled_for: string;
  priority: AgentTaskPriority;
  status: 'scheduled' | 'completed' | 'cancelled';
  linked_product_id: number | null;
  linked_content_id: number | null;
  linked_task_id: number | null;
  created_at: string;
  updated_at: string;
}

// ---------- STUDIO OS: Integrations & Health Monitoring ----------

export type ServiceHealthLevel = 'green' | 'yellow' | 'red';

export interface IntegrationStatusItem {
  id: string;
  name: string;
  category: 'core' | 'ai' | 'agent' | 'commerce' | 'social';
  health: ServiceHealthLevel;
  service_status: string;
  auth_status: string;
  availability: string;
  last_request_at: string | null;
  latency_ms: number | null;
  last_error: string | null;
  notes: string;
}

export interface IntegrationLogRecord {
  id: number;
  service: string;
  status: 'ok' | 'warning' | 'error';
  latency_ms: number | null;
  message: string;
  created_at: string;
}

export interface IntegrationsOverviewResponse {
  items: IntegrationStatusItem[];
  recentErrors: IntegrationLogRecord[];
  security: {
    admin_token_configured: boolean;
    agent_token_configured: boolean;
    nvidia_key_configured: boolean;
    secrets_isolated_on_server: boolean;
    command_execution_blocked: boolean;
  };
}

// ---------- STUDIO OS: Connected Social Channels ----------

export type SocialChannelSyncMode = 'official_api' | 'url_public' | 'opencode' | 'manual';

export interface SocialChannelRecord {
  id: number;
  platform: VideoPlatformId;
  channel_name: string;
  channel_handle: string | null;
  channel_url: string;
  external_channel_id: string | null;
  avatar_url: string | null;
  subscribers_count: number;
  total_views: number;
  videos_count: number;
  sync_mode: SocialChannelSyncMode;
  api_connected: boolean;
  last_synced_at: string | null;
  last_sync_status: 'synced' | 'partial' | 'pending' | 'error';
  last_sync_message: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SocialApiCredentialStatus {
  platform: 'youtube' | 'meta' | 'tiktok';
  configured: boolean;
  masked_preview: string | null;
  source: 'env' | 'server_vault' | 'none';
  updated_at: string | null;
}
