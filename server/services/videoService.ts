import { getDb } from '../db/database.ts';
import type {
  ContentType,
  ContentVideoRecord,
  ResolvedVideoUrlInfo,
  UpdateSource,
  VideoPerformanceTier,
  VideoPlatformId,
} from '../../shared/types.ts';

interface RawContentVideoRow {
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
}

export function sanitizeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && trimmed.includes('.')) {
    trimmed = `https://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 2500): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveVideoUrl(rawUrl: string): Promise<ResolvedVideoUrlInfo> {
  const normalizedUrl = sanitizeExternalUrl(rawUrl);
  if (!normalizedUrl) {
    return {
      valid: false,
      normalizedUrl: null,
      platform: null,
      content_type: null,
      external_id: null,
      channel_handle: null,
      thumbnail_url: null,
      suggested_title: null,
      metadata_fetched: false,
      message: 'Cole uma URL válida (ex: https://www.youtube.com/watch?v=...).',
    };
  }

  const parsed = new URL(normalizedUrl);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  // 1. Instagram detection
  if (host === 'instagram.com' || host === 'instagr.am') {
    let contentType: ContentType = 'reel';
    let externalId: string | null = null;
    let channelHandle: string | null = null;

    if (segments[0] === 'reel' || segments[0] === 'reels') {
      contentType = 'reel';
      externalId = segments[1] ?? null;
    } else if (segments[0] === 'p') {
      contentType = 'post';
      externalId = segments[1] ?? null;
    } else if (
      segments.length >= 3 &&
      (segments[1] === 'reel' || segments[1] === 'reels' || segments[1] === 'p')
    ) {
      channelHandle = `@${segments[0]}`;
      contentType = segments[1] === 'p' ? 'post' : 'reel';
      externalId = segments[2] ?? null;
    }

    const typeLabel = contentType === 'post' ? 'Post' : 'Reels';
    return {
      valid: true,
      normalizedUrl,
      platform: 'instagram',
      content_type: contentType,
      external_id: externalId,
      channel_handle: channelHandle,
      thumbnail_url: null,
      suggested_title: externalId
        ? `Instagram ${typeLabel} (${externalId})`
        : `Instagram ${typeLabel}`,
      metadata_fetched: false,
      message:
        'Instagram identificado automaticamente. Preencha o título e as métricas de Alcance, Visualizações, Curtidas e Salvamentos.',
    };
  }

  // 2. TikTok detection + public oEmbed attempt (strictly allowlisted host)
  if (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    let externalId: string | null = null;
    let channelHandle: string | null = null;

    const handleSeg = segments.find((s) => s.startsWith('@'));
    if (handleSeg) {
      channelHandle = handleSeg;
    }
    const videoIdx = segments.indexOf('video');
    if (videoIdx !== -1 && segments[videoIdx + 1]) {
      externalId = segments[videoIdx + 1];
    } else if (segments[0] && (host === 'vm.tiktok.com' || host === 'vt.tiktok.com')) {
      externalId = segments[0];
    }

    let suggestedTitle: string | null = null;
    let thumbnailUrl: string | null = null;
    let metadataFetched = false;

    if (host === 'tiktok.com') {
      const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(
        normalizedUrl
      )}`;
      const json = (await fetchJsonWithTimeout(oembedUrl)) as {
        title?: string;
        author_name?: string;
        author_unique_id?: string;
        thumbnail_url?: string;
      } | null;
      if (json && typeof json.title === 'string' && json.title.trim()) {
        suggestedTitle = json.title.trim().slice(0, 180);
        metadataFetched = true;
      }
      if (json && typeof json.thumbnail_url === 'string') {
        thumbnailUrl = sanitizeExternalUrl(json.thumbnail_url);
      }
      if (json && typeof json.author_unique_id === 'string' && json.author_unique_id.trim()) {
        channelHandle = `@${json.author_unique_id.trim().replace(/^@/, '')}`;
      } else if (json && typeof json.author_name === 'string' && json.author_name.trim() && !channelHandle) {
        channelHandle = json.author_name.trim();
      }
    }

    return {
      valid: true,
      normalizedUrl,
      platform: 'tiktok',
      content_type: 'tiktok',
      external_id: externalId,
      channel_handle: channelHandle,
      thumbnail_url: thumbnailUrl,
      suggested_title:
        suggestedTitle ??
        (externalId ? `Vídeo TikTok (${externalId})` : 'Vídeo TikTok'),
      metadata_fetched: metadataFetched,
      message: metadataFetched
        ? 'TikTok identificado e título/perfil obtidos automaticamente.'
        : 'TikTok identificado automaticamente. Complete ou confirme os dados do vídeo.',
    };
  }

  // 3. YouTube detection + official public oEmbed attempt (strictly allowlisted host)
  if (host === 'youtube.com' || host === 'youtu.be') {
    let contentType: ContentType = 'youtube_video';
    let externalId: string | null = null;

    if (host === 'youtu.be') {
      externalId = segments[0] ?? null;
    } else if (segments[0] === 'shorts' && segments[1]) {
      contentType = 'youtube_short';
      externalId = segments[1];
    } else if (parsed.searchParams.get('v')) {
      externalId = parsed.searchParams.get('v');
    } else if (segments[0] === 'live' && segments[1]) {
      externalId = segments[1];
    }

    const oembedUrl = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
      normalizedUrl
    )}`;
    const json = (await fetchJsonWithTimeout(oembedUrl)) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    } | null;

    const metadataFetched = Boolean(json && typeof json.title === 'string' && json.title.trim());
    const suggestedTitle = metadataFetched
      ? String(json!.title).trim().slice(0, 180)
      : externalId
        ? `YouTube ${contentType === 'youtube_short' ? 'Shorts' : 'Vídeo'} (${externalId})`
        : 'Vídeo YouTube';
    const channelHandle =
      json && typeof json.author_name === 'string' && json.author_name.trim()
        ? json.author_name.trim()
        : null;
    const thumbnailUrl =
      sanitizeExternalUrl(json?.thumbnail_url) ??
      (externalId ? `https://i.ytimg.com/vi/${encodeURIComponent(externalId)}/mqdefault.jpg` : null);

    return {
      valid: true,
      normalizedUrl,
      platform: 'youtube',
      content_type: contentType,
      external_id: externalId,
      channel_handle: channelHandle,
      thumbnail_url: thumbnailUrl,
      suggested_title: suggestedTitle,
      metadata_fetched: metadataFetched,
      message: metadataFetched
        ? 'YouTube identificado e título/canal obtidos automaticamente.'
        : 'YouTube identificado automaticamente. Preencha os números do vídeo.',
    };
  }

  // 4. Facebook detection
  if (host === 'facebook.com' || host === 'fb.watch' || host === 'web.facebook.com') {
    const contentType: ContentType =
      segments.includes('reel') || segments.includes('reels') ? 'reel' : 'post';
    const externalId = segments[segments.length - 1] ?? null;

    return {
      valid: true,
      normalizedUrl,
      platform: 'facebook',
      content_type: contentType,
      external_id: externalId,
      channel_handle: null,
      thumbnail_url: null,
      suggested_title: externalId
        ? `Facebook ${contentType === 'reel' ? 'Reels' : 'Vídeo'} (${externalId})`
        : 'Conteúdo Facebook',
      metadata_fetched: false,
      message:
        'Facebook identificado automaticamente. Preencha o título e as métricas do conteúdo.',
    };
  }

  return {
    valid: false,
    normalizedUrl,
    platform: null,
    content_type: null,
    external_id: null,
    channel_handle: null,
    thumbnail_url: null,
    suggested_title: null,
    metadata_fetched: false,
    message:
      'Link não reconhecido como Instagram, TikTok, YouTube ou Facebook. Selecione a plataforma manualmente.',
  };
}

function enrichVideoPerformance(rows: RawContentVideoRow[]): ContentVideoRecord[] {
  const statsByPlatform = new Map<
    VideoPlatformId,
    { count: number; totalViews: number; avgViews: number; avgEngagement: number }
  >();

  for (const plat of ['instagram', 'tiktok', 'youtube', 'facebook'] as const) {
    const platRows = rows.filter((r) => r.platform === plat);
    if (platRows.length === 0) {
      statsByPlatform.set(plat, {
        count: 0,
        totalViews: 0,
        avgViews: 0,
        avgEngagement: 0,
      });
      continue;
    }
    const totalViews = platRows.reduce((s, r) => s + r.views, 0);
    const avgViews = totalViews / platRows.length;
    const totalEngRate = platRows.reduce((s, r) => {
      const interactions = r.likes + r.comments + r.shares + r.saves;
      return s + (r.views > 0 ? (interactions / r.views) * 100 : 0);
    }, 0);
    statsByPlatform.set(plat, {
      count: platRows.length,
      totalViews,
      avgViews,
      avgEngagement: totalEngRate / platRows.length,
    });
  }

  return rows.map((row) => {
    const interactions = row.likes + row.comments + row.shares + row.saves;
    const engagementRate =
      row.views > 0 ? Number(((interactions / row.views) * 100).toFixed(2)) : 0;
    const platStats = statsByPlatform.get(row.platform)!;
    const avgViews = Math.round(platStats.avgViews);

    let vsAveragePercent: number | null = null;
    if (platStats.count >= 2 && platStats.avgViews > 0) {
      vsAveragePercent = Number(
        (((row.views - platStats.avgViews) / platStats.avgViews) * 100).toFixed(1)
      );
    }

    let tier: VideoPerformanceTier = 'average';
    let reason = '';

    if (row.views === 0 && interactions === 0) {
      tier = 'insufficient';
      reason = 'Aguardando registro de visualizações e interações';
    } else if (platStats.count < 2) {
      if (engagementRate >= 8) {
        tier = 'good';
        reason = `Engajamento de ${engagementRate.toFixed(1).replace('.', ',')}% neste vídeo`;
      } else {
        tier = 'average';
        reason = `Engajamento de ${engagementRate.toFixed(1).replace('.', ',')}% · Adicione mais vídeos para comparar médias`;
      }
    } else if (
      row.views >= platStats.avgViews * 1.15 ||
      (row.views >= platStats.avgViews * 0.9 &&
        engagementRate >= platStats.avgEngagement * 1.2)
    ) {
      tier = 'good';
      const diffText =
        vsAveragePercent !== null
          ? `${vsAveragePercent >= 0 ? '+' : ''}${vsAveragePercent.toFixed(0)}% vs média`
          : '';
      reason = `Bom desempenho · ${diffText} · ${engagementRate.toFixed(1).replace('.', ',')}% engajamento`;
    } else if (row.views >= platStats.avgViews * 0.7) {
      tier = 'average';
      const diffText =
        vsAveragePercent !== null
          ? `${vsAveragePercent >= 0 ? '+' : ''}${vsAveragePercent.toFixed(0)}% vs média`
          : '';
      reason = `Na média do canal · ${diffText}`;
    } else {
      tier = 'low';
      const diffText =
        vsAveragePercent !== null
          ? `${vsAveragePercent.toFixed(0)}% vs média`
          : '';
      reason = `Abaixo da média · ${diffText} · Revise gancho ou retenção`;
    }

    return {
      ...row,
      engagement_rate: engagementRate,
      platform_avg_views: avgViews,
      vs_average_percent: vsAveragePercent,
      performance_tier: tier,
      performance_reason: reason,
    };
  });
}

export function listContentVideos(platform?: VideoPlatformId): ContentVideoRecord[] {
  const db = getDb();
  // Always compute averages across all videos of each platform, then filter if requested
  const allRows = db
    .prepare(
      `SELECT * FROM content_videos ORDER BY published_at DESC, id DESC`
    )
    .all() as RawContentVideoRow[];

  const enriched = enrichVideoPerformance(allRows);
  return platform ? enriched.filter((v) => v.platform === platform) : enriched;
}

export interface CreateContentVideoInput {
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
  source?: UpdateSource;
}

export async function createContentVideo(
  input: CreateContentVideoInput
): Promise<ContentVideoRecord> {
  const db = getDb();
  const cleanUrl = sanitizeExternalUrl(input.url);
  let detected: ResolvedVideoUrlInfo | null = null;

  if (cleanUrl && (!input.platform || !input.external_id)) {
    detected = await resolveVideoUrl(cleanUrl);
  }

  const platform: VideoPlatformId =
    input.platform ?? detected?.platform ?? 'instagram';

  const defaultType: ContentType =
    platform === 'instagram'
      ? 'reel'
      : platform === 'tiktok'
        ? 'tiktok'
        : 'youtube_video';

  const contentType: ContentType =
    input.content_type ?? detected?.content_type ?? defaultType;

  const publishedAt =
    input.published_at && /^\d{4}-\d{2}-\d{2}$/.test(input.published_at)
      ? input.published_at
      : new Date().toISOString().slice(0, 10);

  const nowIso = new Date().toISOString();
  const source: UpdateSource =
    input.source === 'manual' || input.source === 'opencode-api'
      ? input.source
      : 'opencode-api';

  const title =
    input.title.trim().slice(0, 180) ||
    detected?.suggested_title ||
    `Conteúdo ${platform}`;

  const thumbnailUrl =
    sanitizeExternalUrl(input.thumbnail_url) ?? detected?.thumbnail_url ?? null;

  const info = db
    .prepare(
      `INSERT INTO content_videos (
        platform, content_type, url, external_id, channel_handle, thumbnail_url, title, published_at,
        views, reach, likes, comments, shares, saves, duration_seconds,
        affiliate_clicks, affiliate_orders, affiliate_commission, notes,
        source, is_demo, created_at, updated_at
      ) VALUES (
        @platform, @content_type, @url, @external_id, @channel_handle, @thumbnail_url, @title, @published_at,
        @views, @reach, @likes, @comments, @shares, @saves, @duration_seconds,
        @affiliate_clicks, @affiliate_orders, @affiliate_commission, @notes,
        @source, 0, @created_at, @updated_at
      )`
    )
    .run({
      platform,
      content_type: contentType,
      url: cleanUrl,
      external_id: (input.external_id ?? detected?.external_id ?? null)?.slice(0, 120) ?? null,
      channel_handle:
        (input.channel_handle ?? detected?.channel_handle ?? null)?.slice(0, 120) ?? null,
      thumbnail_url: thumbnailUrl,
      title,
      published_at: publishedAt,
      views: Math.max(0, Math.round(input.views ?? 0)),
      reach: Math.max(0, Math.round(input.reach ?? 0)),
      likes: Math.max(0, Math.round(input.likes ?? 0)),
      comments: Math.max(0, Math.round(input.comments ?? 0)),
      shares: Math.max(0, Math.round(input.shares ?? 0)),
      saves: Math.max(0, Math.round(input.saves ?? 0)),
      duration_seconds: Math.max(0, Math.round(input.duration_seconds ?? 0)),
      affiliate_clicks: Math.max(0, Math.round(input.affiliate_clicks ?? 0)),
      affiliate_orders: Math.max(0, Math.round(input.affiliate_orders ?? 0)),
      affiliate_commission: Math.max(0, Number((input.affiliate_commission ?? 0).toFixed(2))),
      notes: input.notes ? input.notes.trim().slice(0, 500) : null,
      source,
      created_at: nowIso,
      updated_at: nowIso,
    });

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    platform,
    'insert_video',
    source,
    `Conteúdo rastreado: "${title}" (${Math.round(input.views ?? 0)} views)`,
    nowIso
  );

  const createdId = Number(info.lastInsertRowid);
  const list = listContentVideos();
  return list.find((v) => v.id === createdId)!;
}

export interface UpdateContentVideoInput {
  title?: string;
  content_type?: ContentType;
  url?: string | null;
  channel_handle?: string | null;
  thumbnail_url?: string | null;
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
  source?: UpdateSource;
}

export function updateContentVideo(
  id: number,
  input: UpdateContentVideoInput
): ContentVideoRecord | null {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM content_videos WHERE id = ?')
    .get(id) as RawContentVideoRow | undefined;

  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const source: UpdateSource =
    input.source === 'manual' || input.source === 'opencode-api'
      ? input.source
      : 'opencode-api';

  const title =
    input.title !== undefined ? input.title.trim().slice(0, 180) || existing.title : existing.title;
  const cleanUrl =
    input.url !== undefined ? sanitizeExternalUrl(input.url) : existing.url;

  const cleanThumbnail =
    input.thumbnail_url !== undefined
      ? sanitizeExternalUrl(input.thumbnail_url)
      : existing.thumbnail_url;

  db.prepare(
    `UPDATE content_videos SET
      title = ?, content_type = ?, url = ?, channel_handle = ?, thumbnail_url = ?, published_at = ?,
      views = ?, reach = ?, likes = ?, comments = ?, shares = ?, saves = ?,
      duration_seconds = ?, affiliate_clicks = ?, affiliate_orders = ?, affiliate_commission = ?,
      notes = ?, source = ?, is_demo = 0, updated_at = ?
    WHERE id = ?`
  ).run(
    title,
    input.content_type ?? existing.content_type,
    cleanUrl,
    input.channel_handle !== undefined ? input.channel_handle : existing.channel_handle,
    cleanThumbnail,
    input.published_at && /^\d{4}-\d{2}-\d{2}$/.test(input.published_at)
      ? input.published_at
      : existing.published_at,
    input.views !== undefined ? Math.max(0, Math.round(input.views)) : existing.views,
    input.reach !== undefined ? Math.max(0, Math.round(input.reach)) : existing.reach,
    input.likes !== undefined ? Math.max(0, Math.round(input.likes)) : existing.likes,
    input.comments !== undefined ? Math.max(0, Math.round(input.comments)) : existing.comments,
    input.shares !== undefined ? Math.max(0, Math.round(input.shares)) : existing.shares,
    input.saves !== undefined ? Math.max(0, Math.round(input.saves)) : existing.saves,
    input.duration_seconds !== undefined
      ? Math.max(0, Math.round(input.duration_seconds))
      : existing.duration_seconds,
    input.affiliate_clicks !== undefined
      ? Math.max(0, Math.round(input.affiliate_clicks))
      : existing.affiliate_clicks,
    input.affiliate_orders !== undefined
      ? Math.max(0, Math.round(input.affiliate_orders))
      : existing.affiliate_orders,
    input.affiliate_commission !== undefined
      ? Math.max(0, Number(input.affiliate_commission.toFixed(2)))
      : existing.affiliate_commission,
    input.notes !== undefined ? input.notes : existing.notes,
    source,
    nowIso,
    id
  );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    existing.platform,
    'update_video',
    source,
    `Métricas do vídeo atualizadas: "${title}"`,
    nowIso
  );

  const list = listContentVideos();
  return list.find((v) => v.id === id) ?? null;
}

export function deleteContentVideo(id: number): boolean {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, title, platform FROM content_videos WHERE id = ?')
    .get(id) as { id: number; title: string; platform: string } | undefined;

  if (!existing) return false;

  db.prepare('DELETE FROM content_videos WHERE id = ?').run(id);
  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    existing.platform,
    'delete_video',
    'manual',
    `Vídeo removido: "${existing.title}"`,
    new Date().toISOString()
  );

  return true;
}
