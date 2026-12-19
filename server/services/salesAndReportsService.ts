import { getDb } from '../db/database.ts';
import { listProducts } from './productService.ts';
import { listContentVideos } from './videoService.ts';
import type {
  AudienceOverviewResponse,
  ContentType,
  MetricRecord,
  PlatformId,
  SalesDashboardResponse,
  StudioReportResponse,
  StudioReportType,
  VideoPlatformId,
} from '../../shared/types.ts';

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function pctDiff(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export function getSalesDashboardData(options: {
  from?: string;
  to?: string;
  days?: number;
} = {}): SalesDashboardResponse {
  const db = getDb();

  let fromDate = options.from;
  let toDate = options.to;

  if (!fromDate && !toDate && options.days) {
    const end = new Date();
    end.setUTCHours(12, 0, 0, 0);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (options.days - 1));
    fromDate = toDateStr(start);
    toDate = toDateStr(end);
  }

  const conditions: string[] = [`platform = 'shopee'`];
  const params: string[] = [];
  if (fromDate) {
    conditions.push('recorded_at >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    conditions.push('recorded_at <= ?');
    params.push(toDate);
  }
  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const agg = db
    .prepare(
      `SELECT
        COALESCE(SUM(clicks), 0) as clicks,
        COALESCE(SUM(orders), 0) as orders,
        COALESCE(SUM(products_sold), 0) as products_sold,
        COALESCE(SUM(revenue), 0) as revenue,
        COALESCE(SUM(commission), 0) as commission
      FROM metrics_snapshots ${whereClause}`
    )
    .get(...params) as {
    clicks: number;
    orders: number;
    products_sold: number;
    revenue: number;
    commission: number;
  };

  // Previous period comparison when bounded
  let prevAgg = { clicks: 0, orders: 0, revenue: 0, commission: 0 };
  let hasPrev = false;
  if (fromDate && toDate) {
    const dFrom = new Date(`${fromDate}T12:00:00Z`);
    const dTo = new Date(`${toDate}T12:00:00Z`);
    const spanDays = Math.max(
      1,
      Math.round((dTo.getTime() - dFrom.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );
    const prevTo = new Date(dFrom);
    prevTo.setUTCDate(prevTo.getUTCDate() - 1);
    const prevFrom = new Date(prevTo);
    prevFrom.setUTCDate(prevFrom.getUTCDate() - (spanDays - 1));

    prevAgg = db
      .prepare(
        `SELECT
          COALESCE(SUM(clicks), 0) as clicks,
          COALESCE(SUM(orders), 0) as orders,
          COALESCE(SUM(revenue), 0) as revenue,
          COALESCE(SUM(commission), 0) as commission
        FROM metrics_snapshots
        WHERE platform = 'shopee' AND recorded_at >= ? AND recorded_at <= ?`
      )
      .get(toDateStr(prevFrom), toDateStr(prevTo)) as typeof prevAgg;
    hasPrev = true;
  }

  const seriesRows = db
    .prepare(
      `SELECT
        recorded_at as date,
        COALESCE(SUM(orders), 0) as orders,
        COALESCE(SUM(revenue), 0) as revenue,
        COALESCE(SUM(commission), 0) as commission,
        COALESCE(SUM(clicks), 0) as clicks
      FROM metrics_snapshots ${whereClause}
      GROUP BY recorded_at
      ORDER BY recorded_at ASC`
    )
    .all(...params) as Array<{
    date: string;
    orders: number;
    revenue: number;
    commission: number;
    clicks: number;
  }>;

  const series = seriesRows.map((r) => {
    const [, mm, dd] = r.date.split('-');
    return {
      date: r.date,
      label: `${dd}/${mm}`,
      orders: Number(r.orders) || 0,
      revenue: Number(Number(r.revenue || 0).toFixed(2)),
      commission: Number(Number(r.commission || 0).toFixed(2)),
      clicks: Number(r.clicks) || 0,
    };
  });

  const recentSnapshots = db
    .prepare(
      `SELECT * FROM metrics_snapshots ${whereClause} ORDER BY recorded_at DESC, id DESC LIMIT 20`
    )
    .all(...params) as MetricRecord[];

  const allProducts = listProducts({ status: 'active' });
  const topProducts = [...allProducts]
    .filter((p) => p.total_orders > 0 || p.total_commission > 0)
    .sort((a, b) => b.total_commission - a.total_commission || b.total_orders - a.total_orders)
    .slice(0, 6);

  const lowPerformingProducts = [...allProducts]
    .filter((p) => p.total_orders === 0 || (p.total_clicks >= 15 && p.conversion_rate < 1))
    .sort((a, b) => a.total_orders - b.total_orders || b.total_clicks - a.total_clicks)
    .slice(0, 6);

  const clicks = Number(agg.clicks) || 0;
  const orders = Number(agg.orders) || 0;
  const productsSold = Number(agg.products_sold) || 0;
  const revenue = Number(Number(agg.revenue || 0).toFixed(2));
  const commission = Number(Number(agg.commission || 0).toFixed(2));

  return {
    from: fromDate ?? null,
    to: toDate ?? null,
    summary: {
      clicks,
      orders,
      products_sold: productsSold,
      revenue,
      commission,
      conversion_rate: clicks > 0 ? Number(((orders / clicks) * 100).toFixed(2)) : 0,
      avg_ticket: orders > 0 ? Number((revenue / orders).toFixed(2)) : 0,
      avg_commission_per_order:
        orders > 0 ? Number((commission / orders).toFixed(2)) : 0,
    },
    comparison: {
      orders_change: hasPrev ? pctDiff(orders, prevAgg.orders) : null,
      revenue_change: hasPrev ? pctDiff(revenue, prevAgg.revenue) : null,
      commission_change: hasPrev ? pctDiff(commission, prevAgg.commission) : null,
      clicks_change: hasPrev ? pctDiff(clicks, prevAgg.clicks) : null,
    },
    series,
    topProducts,
    lowPerformingProducts,
    recentSnapshots,
  };
}

export function getAudienceOverview(days = 30): AudienceOverviewResponse {
  const db = getDb();
  const cutoff = new Date();
  cutoff.setUTCHours(12, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - (days - 1));
  const fromDate = toDateStr(cutoff);

  const socialPlatforms: Array<{ id: PlatformId; label: string }> = [
    { id: 'instagram', label: 'Instagram' },
    { id: 'tiktok', label: 'TikTok' },
    { id: 'youtube', label: 'YouTube' },
    { id: 'facebook', label: 'Facebook' },
  ];

  const videos = listContentVideos();

  let totalAudience = 0;
  let audienceGrowth = 0;
  let totalViews = 0;
  let totalInteractions = 0;

  const channelBreakdown = socialPlatforms.map((plat) => {
    const latestRow = db
      .prepare(
        `SELECT followers FROM metrics_snapshots WHERE platform = ? ORDER BY recorded_at DESC, id DESC LIMIT 1`
      )
      .get(plat.id) as { followers: number } | undefined;

    const sums = db
      .prepare(
        `SELECT
          COALESCE(SUM(new_followers), 0) as new_followers,
          COALESCE(SUM(views), 0) as views,
          COALESCE(SUM(likes + comments + shares), 0) as interactions
        FROM metrics_snapshots
        WHERE platform = ? AND recorded_at >= ?`
      )
      .get(plat.id, fromDate) as {
      new_followers: number;
      views: number;
      interactions: number;
    };

    const audience = Number(latestRow?.followers ?? 0);
    const views = Number(sums.views) || 0;
    const interactions = Number(sums.interactions) || 0;
    const affiliateClicks = videos
      .filter((v) => v.platform === plat.id)
      .reduce((acc, v) => acc + v.affiliate_clicks, 0);

    totalAudience += audience;
    audienceGrowth += Number(sums.new_followers) || 0;
    totalViews += views;
    totalInteractions += interactions;

    return {
      platform: plat.id,
      label: plat.label,
      audience,
      new_audience: Number(sums.new_followers) || 0,
      views,
      interactions,
      engagement_rate:
        views > 0 ? Number(((interactions / views) * 100).toFixed(2)) : 0,
      affiliate_clicks: affiliateClicks,
    };
  });

  const shopeeSums = db
    .prepare(
      `SELECT COALESCE(SUM(clicks), 0) as clicks, COALESCE(SUM(orders), 0) as orders
       FROM metrics_snapshots WHERE platform = 'shopee' AND recorded_at >= ?`
    )
    .get(fromDate) as { clicks: number; orders: number };

  const totalClicks = Number(shopeeSums.clicks) || 0;
  const totalOrders = Number(shopeeSums.orders) || 0;

  // Group content interests by platform + content_type
  const groupMap = new Map<
    string,
    {
      platform: VideoPlatformId;
      content_type: ContentType;
      items: number;
      views: number;
      engSum: number;
      clicks: number;
      orders: number;
    }
  >();

  for (const v of videos) {
    const key = `${v.platform}:${v.content_type}`;
    const existing = groupMap.get(key) ?? {
      platform: v.platform,
      content_type: v.content_type,
      items: 0,
      views: 0,
      engSum: 0,
      clicks: 0,
      orders: 0,
    };
    existing.items += 1;
    existing.views += v.views;
    existing.engSum += v.engagement_rate;
    existing.clicks += v.affiliate_clicks;
    existing.orders += v.affiliate_orders;
    groupMap.set(key, existing);
  }

  const contentInterests = Array.from(groupMap.values())
    .map((g) => ({
      platform: g.platform,
      content_type: g.content_type,
      items_count: g.items,
      avg_views: g.items > 0 ? Math.round(g.views / g.items) : 0,
      avg_engagement_rate:
        g.items > 0 ? Number((g.engSum / g.items).toFixed(2)) : 0,
      affiliate_clicks: g.clicks,
      affiliate_orders: g.orders,
    }))
    .sort((a, b) => b.avg_views - a.avg_views);

  return {
    total_audience: totalAudience,
    audience_growth_period: audienceGrowth,
    total_views: totalViews,
    total_interactions: totalInteractions,
    avg_engagement_rate:
      totalViews > 0
        ? Number(((totalInteractions / totalViews) * 100).toFixed(2))
        : 0,
    total_affiliate_clicks: totalClicks,
    total_affiliate_orders: totalOrders,
    click_to_order_rate:
      totalClicks > 0 ? Number(((totalOrders / totalClicks) * 100).toFixed(2)) : 0,
    channelBreakdown,
    contentInterests,
    privacyNotice:
      'Análise baseada exclusivamente em métricas agregadas de audiência, cliques e conversões persistidas no SQLite. Nenhum dado pessoal de compradores é coletado ou simulado.',
  };
}

export function generateStudioReport(
  reportType: StudioReportType,
  days = 30
): StudioReportResponse {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const end = new Date();
  end.setUTCHours(12, 0, 0, 0);
  const start = new Date(end);
  const effectiveDays =
    reportType === 'daily' ? 1 : reportType === 'weekly' ? 7 : reportType === 'monthly' ? 30 : days;
  start.setUTCDate(start.getUTCDate() - (effectiveDays - 1));
  const fromDate = toDateStr(start);
  const toDate = toDateStr(end);

  const prevEnd = new Date(start);
  prevEnd.setUTCDate(prevEnd.getUTCDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setUTCDate(prevStart.getUTCDate() - (effectiveDays - 1));

  const currentTotals = db
    .prepare(
      `SELECT
        COALESCE(SUM(views), 0) as views,
        COALESCE(SUM(new_followers), 0) as new_followers,
        COALESCE(SUM(likes + comments + shares), 0) as interactions,
        COALESCE(SUM(orders), 0) as orders,
        COALESCE(SUM(commission), 0) as commission,
        COALESCE(SUM(revenue), 0) as revenue
      FROM metrics_snapshots WHERE recorded_at >= ? AND recorded_at <= ?`
    )
    .get(fromDate, toDate) as {
    views: number;
    new_followers: number;
    interactions: number;
    orders: number;
    commission: number;
    revenue: number;
  };

  const prevTotals = db
    .prepare(
      `SELECT
        COALESCE(SUM(views), 0) as views,
        COALESCE(SUM(new_followers), 0) as new_followers,
        COALESCE(SUM(orders), 0) as orders,
        COALESCE(SUM(commission), 0) as commission
      FROM metrics_snapshots WHERE recorded_at >= ? AND recorded_at <= ?`
    )
    .get(toDateStr(prevStart), toDateStr(prevEnd)) as {
    views: number;
    new_followers: number;
    orders: number;
    commission: number;
  };

  const highlights = [
    {
      label: 'Visualizações',
      value: new Intl.NumberFormat('pt-BR').format(currentTotals.views),
      changePercent: pctDiff(currentTotals.views, prevTotals.views),
    },
    {
      label: 'Novos seguidores',
      value: new Intl.NumberFormat('pt-BR').format(currentTotals.new_followers),
      changePercent: pctDiff(currentTotals.new_followers, prevTotals.new_followers),
    },
    {
      label: 'Pedidos',
      value: new Intl.NumberFormat('pt-BR').format(currentTotals.orders),
      changePercent: pctDiff(currentTotals.orders, prevTotals.orders),
    },
    {
      label: 'Comissões',
      value: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
        currentTotals.commission
      ),
      changePercent: pctDiff(currentTotals.commission, prevTotals.commission),
    },
  ];

  if (reportType === 'product') {
    const products = listProducts();
    return {
      reportType,
      generatedAt: nowIso,
      periodLabel: `Catálogo consolidado (${products.length} produtos)`,
      highlights,
      columns: [
        { key: 'title', label: 'Produto' },
        { key: 'platform', label: 'Plataforma' },
        { key: 'clicks', label: 'Cliques', align: 'right' },
        { key: 'orders', label: 'Pedidos', align: 'right' },
        { key: 'conversion', label: 'Conversão', align: 'right' },
        { key: 'commission', label: 'Comissão (R$)', align: 'right' },
      ],
      rows: products.map((p) => ({
        title: p.title,
        platform: p.platform,
        clicks: p.total_clicks,
        orders: p.total_orders,
        conversion: `${p.conversion_rate.toFixed(1)}%`,
        commission: Number(p.total_commission.toFixed(2)),
      })),
      notes: 'Relatório calculado a partir de affiliate_products e product_performance_snapshots.',
    };
  }

  if (reportType === 'content') {
    const videos = listContentVideos();
    return {
      reportType,
      generatedAt: nowIso,
      periodLabel: `Conteúdos rastreados (${videos.length} itens)`,
      highlights,
      columns: [
        { key: 'title', label: 'Conteúdo' },
        { key: 'platform', label: 'Rede' },
        { key: 'views', label: 'Views', align: 'right' },
        { key: 'engagement', label: 'Engajamento', align: 'right' },
        { key: 'clicks', label: 'Cliques link', align: 'right' },
        { key: 'tier', label: 'Avaliação' },
      ],
      rows: videos.map((v) => ({
        title: v.title,
        platform: v.platform,
        views: v.views,
        engagement: `${v.engagement_rate.toFixed(1)}%`,
        clicks: v.affiliate_clicks,
        tier: v.performance_tier,
      })),
      notes: 'Relatório baseado nos vídeos e conteúdos salvos no SQLite.',
    };
  }

  if (reportType === 'platform' || reportType === 'commercial') {
    const rows = db
      .prepare(
        `SELECT
          platform,
          COALESCE(SUM(views), 0) as views,
          COALESCE(SUM(likes), 0) as likes,
          COALESCE(SUM(clicks), 0) as clicks,
          COALESCE(SUM(orders), 0) as orders,
          ROUND(COALESCE(SUM(revenue), 0), 2) as revenue,
          ROUND(COALESCE(SUM(commission), 0), 2) as commission
        FROM metrics_snapshots
        WHERE recorded_at >= ? AND recorded_at <= ?
        GROUP BY platform
        ORDER BY views DESC, commission DESC`
      )
      .all(fromDate, toDate) as Array<Record<string, string | number | null>>;

    return {
      reportType,
      generatedAt: nowIso,
      periodLabel: `${fromDate} até ${toDate}`,
      highlights,
      columns: [
        { key: 'platform', label: 'Canal' },
        { key: 'views', label: 'Visualizações', align: 'right' },
        { key: 'likes', label: 'Curtidas', align: 'right' },
        { key: 'clicks', label: 'Cliques', align: 'right' },
        { key: 'orders', label: 'Pedidos', align: 'right' },
        { key: 'commission', label: 'Comissão (R$)', align: 'right' },
      ],
      rows,
      notes: 'Comparativo direto dos registros persistidos por canal no período.',
    };
  }

  // daily, weekly, monthly chronological breakdown
  const rows = db
    .prepare(
      `SELECT
        recorded_at as date,
        COALESCE(SUM(views), 0) as views,
        COALESCE(SUM(new_followers), 0) as new_followers,
        COALESCE(SUM(clicks), 0) as clicks,
        COALESCE(SUM(orders), 0) as orders,
        ROUND(COALESCE(SUM(revenue), 0), 2) as revenue,
        ROUND(COALESCE(SUM(commission), 0), 2) as commission
      FROM metrics_snapshots
      WHERE recorded_at >= ? AND recorded_at <= ?
      GROUP BY recorded_at
      ORDER BY recorded_at DESC`
    )
    .all(fromDate, toDate) as Array<Record<string, string | number | null>>;

  return {
    reportType,
    generatedAt: nowIso,
    periodLabel: `${fromDate} até ${toDate}`,
    highlights,
    columns: [
      { key: 'date', label: 'Data' },
      { key: 'views', label: 'Visualizações', align: 'right' },
      { key: 'new_followers', label: 'Novos seg.', align: 'right' },
      { key: 'clicks', label: 'Cliques', align: 'right' },
      { key: 'orders', label: 'Pedidos', align: 'right' },
      { key: 'commission', label: 'Comissão (R$)', align: 'right' },
    ],
    rows,
    notes: 'Série consolidada com comparação automática em relação ao período anterior equivalente.',
  };
}
