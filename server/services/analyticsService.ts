import type Database from 'better-sqlite3';
import { getDb } from '../db/database.ts';
import type {
  DashboardResponse,
  GoalMetricKey,
  GoalRecord,
  GrowthIndicator,
  HistoryGranularity,
  HistoryPoint,
  HistoryResponse,
  MetricRecord,
  PeriodFilter,
  PlatformComparisonItem,
  PlatformId,
  TikTokVideoRecord,
  UpdateLogRecord,
  UpdateSource,
} from '../../shared/types.ts';

const VALID_PLATFORMS: readonly PlatformId[] = [
  'instagram',
  'tiktok',
  'youtube',
  'facebook',
  'shopee',
];

function toDateStr(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getPeriodDays(period: PeriodFilter): number | null {
  switch (period) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case 'all':
      return null;
  }
}

function buildGrowthIndicator(current: number, previous: number | null): GrowthIndicator {
  if (previous === null || previous === 0) {
    return {
      current,
      previous: previous ?? 0,
      percentChange: previous === 0 && current > 0 ? 100 : null,
      trend: current > 0 ? 'up' : 'neutral',
    };
  }
  const diff = ((current - previous) / Math.abs(previous)) * 100;
  const rounded = Number(diff.toFixed(1));
  return {
    current,
    previous,
    percentChange: rounded,
    trend: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'neutral',
  };
}

function getLatestFollowersByPlatform(
  db: Database.Database,
  upToDate?: string
): Record<PlatformId, number> {
  const result: Record<PlatformId, number> = {
    instagram: 0,
    tiktok: 0,
    youtube: 0,
    facebook: 0,
    shopee: 0,
  };

  for (const platform of VALID_PLATFORMS) {
    if (platform === 'shopee') continue;
    const row = upToDate
      ? (db
          .prepare(
            `SELECT followers FROM metrics_snapshots
             WHERE platform = ? AND recorded_at <= ?
             ORDER BY recorded_at DESC, id DESC LIMIT 1`
          )
          .get(platform, upToDate) as { followers: number } | undefined)
      : (db
          .prepare(
            `SELECT followers FROM metrics_snapshots
             WHERE platform = ?
             ORDER BY recorded_at DESC, id DESC LIMIT 1`
          )
          .get(platform) as { followers: number } | undefined);

    result[platform] = row ? Number(row.followers) : 0;
  }

  return result;
}

interface AggregatedSums {
  new_followers: number;
  reach: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  posts_count: number;
  clicks: number;
  orders: number;
  products_sold: number;
  commission: number;
  revenue: number;
}

function sumMetrics(
  db: Database.Database,
  options: { platform?: PlatformId; fromDate?: string; toDate?: string }
): AggregatedSums {
  const conditions: string[] = [];
  const params: Array<string> = [];

  if (options.platform) {
    conditions.push('platform = ?');
    params.push(options.platform);
  }
  if (options.fromDate) {
    conditions.push('recorded_at >= ?');
    params.push(options.fromDate);
  }
  if (options.toDate) {
    conditions.push('recorded_at <= ?');
    params.push(options.toDate);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const row = db
    .prepare(
      `SELECT
        COALESCE(SUM(new_followers), 0) as new_followers,
        COALESCE(SUM(reach), 0) as reach,
        COALESCE(SUM(views), 0) as views,
        COALESCE(SUM(likes), 0) as likes,
        COALESCE(SUM(comments), 0) as comments,
        COALESCE(SUM(shares), 0) as shares,
        COALESCE(SUM(posts_count), 0) as posts_count,
        COALESCE(SUM(clicks), 0) as clicks,
        COALESCE(SUM(orders), 0) as orders,
        COALESCE(SUM(products_sold), 0) as products_sold,
        COALESCE(SUM(commission), 0) as commission,
        COALESCE(SUM(revenue), 0) as revenue
      FROM metrics_snapshots ${whereClause}`
    )
    .get(...params) as AggregatedSums;

  return {
    new_followers: Number(row.new_followers) || 0,
    reach: Number(row.reach) || 0,
    views: Number(row.views) || 0,
    likes: Number(row.likes) || 0,
    comments: Number(row.comments) || 0,
    shares: Number(row.shares) || 0,
    posts_count: Number(row.posts_count) || 0,
    clicks: Number(row.clicks) || 0,
    orders: Number(row.orders) || 0,
    products_sold: Number(row.products_sold) || 0,
    commission: Number(Number(row.commission || 0).toFixed(2)),
    revenue: Number(Number(row.revenue || 0).toFixed(2)),
  };
}

export function syncAutoGoals(): void {
  const db = getDb();
  const goals = db
    .prepare('SELECT * FROM goals WHERE auto_sync = 1')
    .all() as GoalRecord[];

  const latestFollowers = getLatestFollowersByPlatform(db);
  const updateStmt = db.prepare(
    `UPDATE goals SET current_value = ?, status = ?, updated_at = ? WHERE id = ?`
  );
  const nowIso = new Date().toISOString();

  for (const goal of goals) {
    if (goal.metric_key === 'custom') continue;

    let computedValue = 0;
    const targetPlatform = goal.platform === 'all' ? undefined : goal.platform;

    if (goal.metric_key === 'followers') {
      if (targetPlatform) {
        computedValue = latestFollowers[targetPlatform] ?? 0;
      } else {
        computedValue =
          latestFollowers.instagram +
          latestFollowers.tiktok +
          latestFollowers.youtube +
          latestFollowers.facebook;
      }
    } else {
      const sums = sumMetrics(db, { platform: targetPlatform });
      switch (goal.metric_key as GoalMetricKey) {
        case 'views':
          computedValue = sums.views;
          break;
        case 'new_followers':
          computedValue = sums.new_followers;
          break;
        case 'posts_count':
          computedValue = sums.posts_count;
          break;
        case 'clicks':
          computedValue = sums.clicks;
          break;
        case 'orders':
          computedValue = sums.orders;
          break;
        case 'commission':
          computedValue = sums.commission;
          break;
        case 'revenue':
          computedValue = sums.revenue;
          break;
        case 'likes':
          computedValue = sums.likes;
          break;
        default:
          computedValue = goal.current_value;
      }
    }

    let nextStatus = goal.status;
    if (goal.status !== 'paused') {
      nextStatus = computedValue >= goal.target_value ? 'completed' : 'active';
    }

    updateStmt.run(computedValue, nextStatus, nowIso, goal.id);
  }
}

export function getDashboardData(period: PeriodFilter = '30d'): DashboardResponse {
  const db = getDb();
  syncAutoGoals();

  const days = getPeriodDays(period);
  const today = new Date();
  today.setUTCHours(12, 0, 0, 0);

  let currentFrom: string | undefined;
  let prevFrom: string | undefined;
  let prevTo: string | undefined;

  if (days !== null) {
    const startCurrent = new Date(today);
    startCurrent.setUTCDate(startCurrent.getUTCDate() - (days - 1));
    currentFrom = toDateStr(startCurrent);

    const endPrev = new Date(startCurrent);
    endPrev.setUTCDate(endPrev.getUTCDate() - 1);
    prevTo = toDateStr(endPrev);

    const startPrev = new Date(endPrev);
    startPrev.setUTCDate(startPrev.getUTCDate() - (days - 1));
    prevFrom = toDateStr(startPrev);
  }

  const currentTotals = sumMetrics(db, { fromDate: currentFrom });
  const prevTotals =
    prevFrom && prevTo ? sumMetrics(db, { fromDate: prevFrom, toDate: prevTo }) : null;

  const latestFollowers = getLatestFollowersByPlatform(db);
  const totalFollowersNow =
    latestFollowers.instagram +
    latestFollowers.tiktok +
    latestFollowers.youtube +
    latestFollowers.facebook;

  let prevFollowersTotal: number | null = null;
  if (prevTo) {
    const prevFollowersByPlat = getLatestFollowersByPlatform(db, prevTo);
    const sumPrev =
      prevFollowersByPlat.instagram +
      prevFollowersByPlat.tiktok +
      prevFollowersByPlat.youtube +
      prevFollowersByPlat.facebook;
    if (sumPrev > 0) {
      prevFollowersTotal = sumPrev;
    }
  }

  const igCurrent = sumMetrics(db, { platform: 'instagram', fromDate: currentFrom });
  const igPrev =
    prevFrom && prevTo
      ? sumMetrics(db, { platform: 'instagram', fromDate: prevFrom, toDate: prevTo })
      : null;

  const ttCurrent = sumMetrics(db, { platform: 'tiktok', fromDate: currentFrom });
  const ttPrev =
    prevFrom && prevTo
      ? sumMetrics(db, { platform: 'tiktok', fromDate: prevFrom, toDate: prevTo })
      : null;

  const ytCurrent = sumMetrics(db, { platform: 'youtube', fromDate: currentFrom });
  const ytPrev =
    prevFrom && prevTo
      ? sumMetrics(db, { platform: 'youtube', fromDate: prevFrom, toDate: prevTo })
      : null;

  const fbCurrent = sumMetrics(db, { platform: 'facebook', fromDate: currentFrom });
  const fbPrev =
    prevFrom && prevTo
      ? sumMetrics(db, { platform: 'facebook', fromDate: prevFrom, toDate: prevTo })
      : null;

  const spCurrent = sumMetrics(db, { platform: 'shopee', fromDate: currentFrom });
  const spPrev =
    prevFrom && prevTo
      ? sumMetrics(db, { platform: 'shopee', fromDate: prevFrom, toDate: prevTo })
      : null;

  const ttVideos = db
    .prepare(
      `SELECT * FROM tiktok_videos ORDER BY published_at DESC, id DESC LIMIT 10`
    )
    .all() as TikTokVideoRecord[];

  const goals = db
    .prepare(`SELECT * FROM goals ORDER BY status ASC, id ASC`)
    .all() as GoalRecord[];

  const recentLogs = db
    .prepare(`SELECT * FROM update_logs ORDER BY id DESC LIMIT 15`)
    .all() as UpdateLogRecord[];

  const demoMetricsRow = db
    .prepare(`SELECT COUNT(*) as total FROM metrics_snapshots WHERE is_demo = 1`)
    .get() as { total: number };

  const demoVideosRow = db
    .prepare(`SELECT COUNT(*) as total FROM content_videos WHERE is_demo = 1`)
    .get() as { total: number };

  const demoGoalsRow = db
    .prepare(`SELECT COUNT(*) as total FROM goals WHERE is_demo = 1`)
    .get() as { total: number };

  const demoCountRow = {
    total: demoMetricsRow.total + demoVideosRow.total + demoGoalsRow.total,
  };

  const totalCountRow = db
    .prepare(`SELECT COUNT(*) as total FROM metrics_snapshots`)
    .get() as { total: number };

  const lastLog = db
    .prepare(`SELECT created_at, source FROM update_logs ORDER BY id DESC LIMIT 1`)
    .get() as { created_at: string; source: string } | undefined;

  const lastMetricRow = db
    .prepare(`SELECT created_at, source FROM metrics_snapshots ORDER BY id DESC LIMIT 1`)
    .get() as { created_at: string; source: string } | undefined;

  const lastUpdatedAt = lastMetricRow?.created_at ?? lastLog?.created_at ?? null;
  const lastUpdateSource = lastMetricRow?.source ?? lastLog?.source ?? null;

  const igGrowthViews = buildGrowthIndicator(igCurrent.views, igPrev?.views ?? null).percentChange;
  const ttGrowthViews = buildGrowthIndicator(ttCurrent.views, ttPrev?.views ?? null).percentChange;
  const ytGrowthViews = buildGrowthIndicator(ytCurrent.views, ytPrev?.views ?? null).percentChange;
  const fbGrowthViews = buildGrowthIndicator(fbCurrent.views, fbPrev?.views ?? null).percentChange;
  const spGrowthCommission = buildGrowthIndicator(
    spCurrent.commission,
    spPrev?.commission ?? null
  ).percentChange;

  const prevIgFollowers = prevTo
    ? getLatestFollowersByPlatform(db, prevTo).instagram
    : null;
  const igGrowthFollowers = buildGrowthIndicator(
    latestFollowers.instagram,
    prevIgFollowers
  ).percentChange;

  const ttAvgViewsPerVideo =
    ttCurrent.posts_count > 0
      ? Math.round(ttCurrent.views / ttCurrent.posts_count)
      : ttVideos.length > 0
        ? Math.round(
            ttVideos.reduce((acc, v) => acc + v.views, 0) / ttVideos.length
          )
        : 0;

  const ttEngagementRate =
    ttCurrent.views > 0
      ? Number(
          (
            ((ttCurrent.likes + ttCurrent.comments + ttCurrent.shares) /
              ttCurrent.views) *
            100
          ).toFixed(2)
        )
      : 0;

  const spConversionRate =
    spCurrent.clicks > 0
      ? Number(((spCurrent.orders / spCurrent.clicks) * 100).toFixed(2))
      : 0;

  const spAvgCommission =
    spCurrent.orders > 0
      ? Number((spCurrent.commission / spCurrent.orders).toFixed(2))
      : 0;

  const platformComparison: PlatformComparisonItem[] = [
    {
      platform: 'instagram',
      label: 'Instagram',
      views: igCurrent.views,
      followers: latestFollowers.instagram,
      likes: igCurrent.likes,
      engagement: igCurrent.likes + igCurrent.comments,
      posts: igCurrent.posts_count,
    },
    {
      platform: 'tiktok',
      label: 'TikTok',
      views: ttCurrent.views,
      followers: latestFollowers.tiktok,
      likes: ttCurrent.likes,
      engagement: ttCurrent.likes + ttCurrent.comments + ttCurrent.shares,
      posts: ttCurrent.posts_count,
    },
    {
      platform: 'youtube',
      label: 'YouTube',
      views: ytCurrent.views,
      followers: latestFollowers.youtube,
      likes: ytCurrent.likes,
      engagement: ytCurrent.likes + ytCurrent.comments,
      posts: ytCurrent.posts_count,
    },
    {
      platform: 'facebook',
      label: 'Facebook',
      views: fbCurrent.views,
      followers: latestFollowers.facebook,
      likes: fbCurrent.likes,
      engagement: fbCurrent.likes + fbCurrent.comments + fbCurrent.shares,
      posts: fbCurrent.posts_count,
    },
    {
      platform: 'shopee',
      label: 'Shopee',
      views: spCurrent.clicks,
      followers: spCurrent.orders,
      likes: spCurrent.products_sold,
      engagement: spCurrent.orders,
      posts: spCurrent.orders,
    },
  ];

  // STUDIO OS cross-module pulse counts
  const activeProductsRow = db
    .prepare(`SELECT COUNT(*) as total FROM affiliate_products WHERE status = 'active'`)
    .get() as { total: number };
  const totalProductsRow = db
    .prepare(`SELECT COUNT(*) as total FROM affiliate_products`)
    .get() as { total: number };
  const miningRow = db
    .prepare(`SELECT COUNT(*) as total FROM product_mining_candidates WHERE status = 'evaluating'`)
    .get() as { total: number };
  const publishedVideosRow = db
    .prepare(`SELECT COUNT(*) as total FROM content_videos`)
    .get() as { total: number };
  const pipelineRow = db
    .prepare(`SELECT COUNT(*) as total FROM content_pipeline_items`)
    .get() as { total: number };
  const pendingTasksRow = db
    .prepare(`SELECT COUNT(*) as total FROM agent_tasks WHERE status IN ('pending', 'in_progress', 'awaiting_approval')`)
    .get() as { total: number };
  const scheduledAutomationsRow = db
    .prepare(`SELECT COUNT(*) as total FROM scheduled_automations WHERE status = 'scheduled'`)
    .get() as { total: number };
  const aiConfigRow = db
    .prepare(`SELECT last_status FROM ai_provider_configs WHERE provider_id = 'nvidia'`)
    .get() as { last_status: 'connected' | 'not_configured' | 'error' } | undefined;

  return {
    period,
    lastUpdatedAt,
    lastUpdateSource,
    hasDemoData: demoCountRow.total > 0,
    totalRecords: totalCountRow.total,
    overview: {
      total_views: buildGrowthIndicator(currentTotals.views, prevTotals?.views ?? null),
      total_followers: buildGrowthIndicator(totalFollowersNow, prevFollowersTotal),
      new_followers: buildGrowthIndicator(
        currentTotals.new_followers,
        prevTotals?.new_followers ?? null
      ),
      likes: buildGrowthIndicator(currentTotals.likes, prevTotals?.likes ?? null),
      comments: buildGrowthIndicator(
        currentTotals.comments,
        prevTotals?.comments ?? null
      ),
      posts_published: buildGrowthIndicator(
        currentTotals.posts_count,
        prevTotals?.posts_count ?? null
      ),
      link_clicks: buildGrowthIndicator(
        currentTotals.clicks,
        prevTotals?.clicks ?? null
      ),
      sales: buildGrowthIndicator(currentTotals.orders, prevTotals?.orders ?? null),
      commissions: buildGrowthIndicator(
        currentTotals.commission,
        prevTotals?.commission ?? null
      ),
    },
    operationSummary: {
      active_products: Number(activeProductsRow.total) || 0,
      total_products: Number(totalProductsRow.total) || 0,
      mining_candidates: Number(miningRow.total) || 0,
      published_contents: Number(publishedVideosRow.total) || 0,
      pipeline_items: Number(pipelineRow.total) || 0,
      pending_agent_tasks: Number(pendingTasksRow.total) || 0,
      scheduled_automations: Number(scheduledAutomationsRow.total) || 0,
      ai_status: aiConfigRow?.last_status ?? 'not_configured',
    },
    platforms: {
      instagram: {
        followers: latestFollowers.instagram,
        new_followers: igCurrent.new_followers,
        reach: igCurrent.reach,
        views: igCurrent.views,
        likes: igCurrent.likes,
        comments: igCurrent.comments,
        posts_count: igCurrent.posts_count,
        growth_views: igGrowthViews,
        growth_followers: igGrowthFollowers,
      },
      tiktok: {
        followers: latestFollowers.tiktok,
        new_followers: ttCurrent.new_followers,
        views: ttCurrent.views,
        likes: ttCurrent.likes,
        shares: ttCurrent.shares,
        comments: ttCurrent.comments,
        posts_count: ttCurrent.posts_count,
        avg_views_per_video: ttAvgViewsPerVideo,
        engagement_rate: ttEngagementRate,
        growth_views: ttGrowthViews,
        videos: ttVideos,
      },
      youtube: {
        subscribers: latestFollowers.youtube,
        new_subscribers: ytCurrent.new_followers,
        views: ytCurrent.views,
        likes: ytCurrent.likes,
        comments: ytCurrent.comments,
        videos_published: ytCurrent.posts_count,
        growth_views: ytGrowthViews,
      },
      facebook: {
        followers: latestFollowers.facebook,
        new_followers: fbCurrent.new_followers,
        reach: fbCurrent.reach,
        views: fbCurrent.views,
        likes: fbCurrent.likes,
        comments: fbCurrent.comments,
        shares: fbCurrent.shares,
        posts_count: fbCurrent.posts_count,
        growth_views: fbGrowthViews,
      },
      shopee: {
        clicks: spCurrent.clicks,
        orders: spCurrent.orders,
        products_sold: spCurrent.products_sold,
        commission: spCurrent.commission,
        revenue: spCurrent.revenue,
        conversion_rate: spConversionRate,
        avg_commission_per_order: spAvgCommission,
        growth_commission: spGrowthCommission,
      },
    },
    platformComparison,
    goals,
    recentLogs,
  };
}

function getBucketKeyAndLabel(
  dateStr: string,
  granularity: HistoryGranularity
): { bucket: string; label: string } {
  if (granularity === 'monthly') {
    const bucket = dateStr.slice(0, 7);
    const [year, month] = bucket.split('-');
    const monthNames = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ];
    const mIdx = Math.max(0, Math.min(11, Number(month) - 1));
    return { bucket, label: `${monthNames[mIdx]}/${year.slice(2)}` };
  }

  if (granularity === 'weekly') {
    const date = new Date(`${dateStr}T12:00:00Z`);
    const dayOfWeek = date.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(date);
    monday.setUTCDate(date.getUTCDate() + diffToMonday);
    const bucket = toDateStr(monday);
    const [, mm, dd] = bucket.split('-');
    return { bucket, label: `Sem ${dd}/${mm}` };
  }

  const [, mm, dd] = dateStr.split('-');
  return { bucket: dateStr, label: `${dd}/${mm}` };
}

export function getHistoryData(options: {
  granularity?: HistoryGranularity;
  platform?: PlatformId | 'all';
  days?: number;
}): HistoryResponse {
  const db = getDb();
  const granularity = options.granularity ?? 'daily';
  const platform = options.platform ?? 'all';
  const days = options.days ?? (granularity === 'monthly' ? 365 : granularity === 'weekly' ? 120 : 60);

  const cutoff = new Date();
  cutoff.setUTCHours(12, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  const cutoffStr = toDateStr(cutoff);

  const rows =
    platform === 'all'
      ? (db
          .prepare(
            `SELECT * FROM metrics_snapshots WHERE recorded_at >= ? ORDER BY recorded_at ASC, id ASC`
          )
          .all(cutoffStr) as MetricRecord[])
      : (db
          .prepare(
            `SELECT * FROM metrics_snapshots WHERE platform = ? AND recorded_at >= ? ORDER BY recorded_at ASC, id ASC`
          )
          .all(platform, cutoffStr) as MetricRecord[]);

  interface BucketAccumulator {
    bucket: string;
    label: string;
    followersByPlatform: Partial<Record<PlatformId, number>>;
    views: number;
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

  const map = new Map<string, BucketAccumulator>();

  for (const row of rows) {
    const { bucket, label } = getBucketKeyAndLabel(row.recorded_at, granularity);
    let acc = map.get(bucket);
    if (!acc) {
      acc = {
        bucket,
        label,
        followersByPlatform: {},
        views: 0,
        new_followers: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        clicks: 0,
        orders: 0,
        commission: 0,
        revenue: 0,
        posts_count: 0,
      };
      map.set(bucket, acc);
    }

    if (row.followers > 0) {
      acc.followersByPlatform[row.platform] = row.followers;
    }
    acc.views += row.views;
    acc.new_followers += row.new_followers;
    acc.likes += row.likes;
    acc.comments += row.comments;
    acc.shares += row.shares;
    acc.clicks += row.clicks;
    acc.orders += row.orders;
    acc.commission += row.commission;
    acc.revenue += row.revenue;
    acc.posts_count += row.posts_count;
  }

  // Carry forward last known followers per platform across buckets so line chart never dips to 0
  const runningFollowers: Record<PlatformId, number> = {
    instagram: 0,
    tiktok: 0,
    youtube: 0,
    facebook: 0,
    shopee: 0,
  };

  const series: HistoryPoint[] = Array.from(map.values())
    .sort((a, b) => a.bucket.localeCompare(b.bucket))
    .map((acc) => {
      for (const p of VALID_PLATFORMS) {
        if (acc.followersByPlatform[p] !== undefined) {
          runningFollowers[p] = acc.followersByPlatform[p]!;
        }
      }
      const totalFollowers =
        platform === 'all'
          ? runningFollowers.instagram +
            runningFollowers.tiktok +
            runningFollowers.youtube +
            runningFollowers.facebook
          : runningFollowers[platform];

      return {
        bucket: acc.bucket,
        label: acc.label,
        views: acc.views,
        followers: totalFollowers,
        new_followers: acc.new_followers,
        likes: acc.likes,
        comments: acc.comments,
        shares: acc.shares,
        clicks: acc.clicks,
        orders: acc.orders,
        commission: Number(acc.commission.toFixed(2)),
        revenue: Number(acc.revenue.toFixed(2)),
        posts_count: acc.posts_count,
      };
    });

  const logs =
    platform === 'all'
      ? (db.prepare(`SELECT * FROM update_logs ORDER BY id DESC LIMIT 40`).all() as UpdateLogRecord[])
      : (db
          .prepare(
            `SELECT * FROM update_logs WHERE platform = ? OR platform = 'all' ORDER BY id DESC LIMIT 40`
          )
          .all(platform) as UpdateLogRecord[]);

  return {
    granularity,
    platform,
    series,
    logs,
  };
}

export interface CreateMetricInput {
  platform: PlatformId;
  recorded_at?: string;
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
  notes?: string | null;
  source?: UpdateSource;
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

export function createMetricEntry(input: CreateMetricInput): MetricRecord {
  const db = getDb();
  const recordedAt =
    input.recorded_at && /^\d{4}-\d{2}-\d{2}$/.test(input.recorded_at)
      ? input.recorded_at
      : new Date().toISOString().slice(0, 10);

  const source: UpdateSource =
    input.source === 'manual' || input.source === 'opencode-api'
      ? input.source
      : 'opencode-api';

  const nowIso = new Date().toISOString();

  const insertMetric = db.prepare(`
    INSERT INTO metrics_snapshots (
      platform, recorded_at, followers, new_followers, reach, views, likes,
      comments, shares, posts_count, video_avg_views, video_engagement_rate,
      clicks, orders, products_sold, commission, revenue, notes, source, is_demo, created_at
    ) VALUES (
      @platform, @recorded_at, @followers, @new_followers, @reach, @views, @likes,
      @comments, @shares, @posts_count, @video_avg_views, @video_engagement_rate,
      @clicks, @orders, @products_sold, @commission, @revenue, @notes, @source, 0, @created_at
    )
  `);

  const insertVideo = db.prepare(`
    INSERT INTO tiktok_videos (
      title, published_at, views, likes, shares, comments, duration_seconds, source, is_demo, created_at
    ) VALUES (
      @title, @published_at, @views, @likes, @shares, @comments, @duration_seconds, @source, 0, @created_at
    )
  `);

  const insertLog = db.prepare(`
    INSERT INTO update_logs (platform, action, source, summary, created_at)
    VALUES (@platform, @action, @source, @summary, @created_at)
  `);

  const tx = db.transaction(() => {
    const info = insertMetric.run({
      platform: input.platform,
      recorded_at: recordedAt,
      followers: Math.max(0, Math.round(input.followers ?? 0)),
      new_followers: Math.max(0, Math.round(input.new_followers ?? 0)),
      reach: Math.max(0, Math.round(input.reach ?? 0)),
      views: Math.max(0, Math.round(input.views ?? 0)),
      likes: Math.max(0, Math.round(input.likes ?? 0)),
      comments: Math.max(0, Math.round(input.comments ?? 0)),
      shares: Math.max(0, Math.round(input.shares ?? 0)),
      posts_count: Math.max(0, Math.round(input.posts_count ?? 0)),
      video_avg_views: Math.max(0, Number(input.video_avg_views ?? 0)),
      video_engagement_rate: Math.max(0, Number(input.video_engagement_rate ?? 0)),
      clicks: Math.max(0, Math.round(input.clicks ?? 0)),
      orders: Math.max(0, Math.round(input.orders ?? 0)),
      products_sold: Math.max(0, Math.round(input.products_sold ?? 0)),
      commission: Math.max(0, Number((input.commission ?? 0).toFixed(2))),
      revenue: Math.max(0, Number((input.revenue ?? 0).toFixed(2))),
      notes: input.notes ? input.notes.slice(0, 500) : null,
      source,
      created_at: nowIso,
    });

    if (input.platform === 'tiktok' && input.video && input.video.title.trim()) {
      insertVideo.run({
        title: input.video.title.trim().slice(0, 200),
        published_at: input.video.published_at ?? recordedAt,
        views: Math.max(0, Math.round(input.video.views ?? input.views ?? 0)),
        likes: Math.max(0, Math.round(input.video.likes ?? input.likes ?? 0)),
        shares: Math.max(0, Math.round(input.video.shares ?? input.shares ?? 0)),
        comments: Math.max(0, Math.round(input.video.comments ?? input.comments ?? 0)),
        duration_seconds: Math.max(0, Math.round(input.video.duration_seconds ?? 30)),
        source,
        created_at: nowIso,
      });
    }

    const summaryParts: string[] = [];
    if ((input.views ?? 0) > 0) summaryParts.push(`${input.views} views`);
    if ((input.followers ?? 0) > 0) summaryParts.push(`${input.followers} seguidores/inscritos`);
    if ((input.clicks ?? 0) > 0) summaryParts.push(`${input.clicks} cliques`);
    if ((input.orders ?? 0) > 0) summaryParts.push(`${input.orders} pedidos`);
    if ((input.commission ?? 0) > 0) {
      summaryParts.push(`R$ ${Number(input.commission).toFixed(2)} comissão`);
    }
    const summaryText =
      summaryParts.length > 0
        ? `Registro em ${recordedAt}: ${summaryParts.join(', ')}`
        : `Métrica registrada para ${recordedAt}`;

    insertLog.run({
      platform: input.platform,
      action: 'insert_metric',
      source,
      summary: summaryText,
      created_at: nowIso,
    });

    return info.lastInsertRowid as number;
  });

  const createdId = tx();
  syncAutoGoals();

  return db
    .prepare('SELECT * FROM metrics_snapshots WHERE id = ?')
    .get(createdId) as MetricRecord;
}

export function listMetrics(options: {
  platform?: PlatformId;
  from?: string;
  to?: string;
  limit?: number;
  includeDemo?: boolean;
}): MetricRecord[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (options.platform) {
    conditions.push('platform = ?');
    params.push(options.platform);
  }
  if (options.from) {
    conditions.push('recorded_at >= ?');
    params.push(options.from);
  }
  if (options.to) {
    conditions.push('recorded_at <= ?');
    params.push(options.to);
  }
  if (options.includeDemo === false) {
    conditions.push('is_demo = 0');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.min(Math.max(1, options.limit ?? 100), 500);
  params.push(limit);

  return db
    .prepare(
      `SELECT * FROM metrics_snapshots ${whereClause} ORDER BY recorded_at DESC, id DESC LIMIT ?`
    )
    .all(...params) as MetricRecord[];
}

export function deleteMetricById(id: number): boolean {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, platform, recorded_at FROM metrics_snapshots WHERE id = ?')
    .get(id) as { id: number; platform: string; recorded_at: string } | undefined;

  if (!existing) return false;

  db.prepare('DELETE FROM metrics_snapshots WHERE id = ?').run(id);
  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    existing.platform,
    'delete_metric',
    'manual',
    `Registro #${existing.id} (${existing.recorded_at}) removido`,
    new Date().toISOString()
  );

  syncAutoGoals();
  return true;
}

export function clearDemoRecords(clearDemoGoals = true): {
  deletedMetrics: number;
  deletedVideos: number;
  deletedGoals: number;
} {
  const db = getDb();
  const tx = db.transaction(() => {
    const metricsRes = db.prepare('DELETE FROM metrics_snapshots WHERE is_demo = 1').run();
    const videosRes = db.prepare('DELETE FROM tiktok_videos WHERE is_demo = 1').run();
    const contentVideosRes = db.prepare('DELETE FROM content_videos WHERE is_demo = 1').run();
    const goalsRes = clearDemoGoals
      ? db.prepare('DELETE FROM goals WHERE is_demo = 1').run()
      : { changes: 0 };
    db.prepare("DELETE FROM update_logs WHERE source = 'demo'").run();

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'demo_seeded',
      'cleared'
    );
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'content_videos_seeded',
      'cleared'
    );

    const totalDeletedVideos = videosRes.changes + contentVideosRes.changes;

    db.prepare(
      'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      'all',
      'clear_demo',
      'manual',
      `Limpeza completa de demonstração (${metricsRes.changes} métricas, ${totalDeletedVideos} vídeos, ${goalsRes.changes} metas)`,
      new Date().toISOString()
    );

    return {
      deletedMetrics: metricsRes.changes,
      deletedVideos: totalDeletedVideos,
      deletedGoals: goalsRes.changes,
    };
  });

  const result = tx();
  syncAutoGoals();
  return result;
}

export function listGoals(): GoalRecord[] {
  const db = getDb();
  syncAutoGoals();
  return db.prepare('SELECT * FROM goals ORDER BY status ASC, id ASC').all() as GoalRecord[];
}

export interface CreateGoalInput {
  title: string;
  description?: string | null;
  platform?: PlatformId | 'all';
  metric_key?: GoalMetricKey;
  target_value: number;
  current_value?: number;
  unit?: string;
  deadline?: string | null;
  auto_sync?: boolean;
  source?: UpdateSource;
}

export function createGoal(input: CreateGoalInput): GoalRecord {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const autoSync = input.auto_sync === false ? 0 : 1;
  const currentValue = Math.max(0, Number(input.current_value ?? 0));
  const targetValue = Math.max(1, Number(input.target_value));
  const status = currentValue >= targetValue ? 'completed' : 'active';

  const info = db
    .prepare(
      `INSERT INTO goals (
        title, description, platform, metric_key, target_value, current_value,
        unit, deadline, auto_sync, status, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .run(
      input.title.trim().slice(0, 140),
      input.description ? input.description.trim().slice(0, 400) : null,
      input.platform ?? 'all',
      input.metric_key ?? 'custom',
      targetValue,
      currentValue,
      (input.unit ?? '').trim().slice(0, 40),
      input.deadline ?? null,
      autoSync,
      status,
      nowIso,
      nowIso
    );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    input.platform ?? 'all',
    'create_goal',
    input.source ?? 'manual',
    `Meta criada: "${input.title.trim()}" (${targetValue} ${input.unit ?? ''})`,
    nowIso
  );

  syncAutoGoals();
  return db
    .prepare('SELECT * FROM goals WHERE id = ?')
    .get(info.lastInsertRowid) as GoalRecord;
}

export interface UpdateGoalInput {
  title?: string;
  description?: string | null;
  platform?: PlatformId | 'all';
  metric_key?: GoalMetricKey;
  target_value?: number;
  current_value?: number;
  unit?: string;
  deadline?: string | null;
  auto_sync?: boolean;
  status?: 'active' | 'completed' | 'paused';
  source?: UpdateSource;
}

export function updateGoal(id: number, input: UpdateGoalInput): GoalRecord | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM goals WHERE id = ?').get(id) as
    | GoalRecord
    | undefined;
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const title = input.title !== undefined ? input.title.trim().slice(0, 140) : existing.title;
  const description =
    input.description !== undefined
      ? input.description
        ? input.description.trim().slice(0, 400)
        : null
      : existing.description;
  const platform = input.platform ?? existing.platform;
  const metricKey = input.metric_key ?? existing.metric_key;
  const targetValue =
    input.target_value !== undefined
      ? Math.max(1, Number(input.target_value))
      : existing.target_value;
  const currentValue =
    input.current_value !== undefined
      ? Math.max(0, Number(input.current_value))
      : existing.current_value;
  const unit = input.unit !== undefined ? input.unit.trim().slice(0, 40) : existing.unit;
  const deadline = input.deadline !== undefined ? input.deadline : existing.deadline;
  const autoSync =
    input.auto_sync !== undefined ? (input.auto_sync ? 1 : 0) : existing.auto_sync;

  let status = input.status ?? existing.status;
  if (input.status === undefined && status !== 'paused') {
    status = currentValue >= targetValue ? 'completed' : 'active';
  }

  db.prepare(
    `UPDATE goals SET
      title = ?, description = ?, platform = ?, metric_key = ?,
      target_value = ?, current_value = ?, unit = ?, deadline = ?,
      auto_sync = ?, status = ?, is_demo = 0, updated_at = ?
    WHERE id = ?`
  ).run(
    title,
    description,
    platform,
    metricKey,
    targetValue,
    currentValue,
    unit,
    deadline,
    autoSync,
    status,
    nowIso,
    id
  );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    platform,
    'update_goal',
    input.source ?? 'manual',
    `Meta atualizada: "${title}"`,
    nowIso
  );

  syncAutoGoals();
  return db.prepare('SELECT * FROM goals WHERE id = ?').get(id) as GoalRecord;
}

export function deleteGoal(id: number): boolean {
  const db = getDb();
  const existing = db.prepare('SELECT id, title, platform FROM goals WHERE id = ?').get(id) as
    | { id: number; title: string; platform: string }
    | undefined;
  if (!existing) return false;

  db.prepare('DELETE FROM goals WHERE id = ?').run(id);
  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    existing.platform,
    'delete_goal',
    'manual',
    `Meta removida: "${existing.title}"`,
    new Date().toISOString()
  );

  return true;
}
