import { getDb } from '../db/database.ts';
import {
  callNvidiaChatCompletions,
  clearEncryptedSecret,
  parseAiStructuredSections,
  resolveEncryptedSecret,
  saveEncryptedSecret,
} from './aiService.ts';
import { listContentVideos, sanitizeExternalUrl } from './videoService.ts';
import { syncAutoGoals } from './analyticsService.ts';
import type {
  AiAnalysisRecord,
  SocialApiCredentialStatus,
  SocialChannelRecord,
  SocialChannelSyncMode,
  VideoPlatformId,
} from '../../shared/types.ts';

const ALLOWED_PUBLIC_FETCH_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.googleapis.com',
  'graph.facebook.com',
  'instagram.com',
  'www.instagram.com',
  'tiktok.com',
  'www.tiktok.com',
  'facebook.com',
  'www.facebook.com',
]);

interface RawSocialChannelRow {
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
  api_connected: number;
  last_synced_at: string | null;
  last_sync_status: 'synced' | 'partial' | 'pending' | 'error';
  last_sync_message: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export class SyncHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function formatChannelRow(row: RawSocialChannelRow): SocialChannelRecord {
  return {
    ...row,
    api_connected: row.api_connected === 1,
  };
}

function upsertOfficialSocialSnapshot(params: {
  platform: VideoPlatformId;
  todayStr: string;
  followers: number;
  views: number;
  likes: number;
  comments: number;
  postsCount: number;
  notePrefix: string;
  note: string;
  nowIso: string;
}): void {
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT id FROM metrics_snapshots
       WHERE platform = ? AND recorded_at = ? AND notes LIKE ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(params.platform, params.todayStr, `${params.notePrefix}%`) as { id: number } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE metrics_snapshots
       SET followers = ?, views = ?, likes = ?, comments = ?, posts_count = ?, notes = ?
       WHERE id = ?`
    ).run(
      params.followers,
      params.views,
      params.likes,
      params.comments,
      params.postsCount,
      params.note,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO metrics_snapshots (
        platform, recorded_at, followers, new_followers, reach, views, likes,
        comments, shares, posts_count, video_avg_views, video_engagement_rate,
        clicks, orders, products_sold, commission, revenue, notes, source, is_demo, created_at
      ) VALUES (?, ?, ?, 0, 0, ?, ?, ?, 0, ?, 0, 0, 0, 0, 0, 0, 0, ?, 'manual', 0, ?)`
    ).run(
      params.platform,
      params.todayStr,
      params.followers,
      params.views,
      params.likes,
      params.comments,
      params.postsCount,
      params.note,
      params.nowIso
    );
  }
}

function assertSafeAllowlistedUrl(urlString: string): URL {
  const parsed = new URL(urlString);
  if (parsed.protocol !== 'https:') {
    throw new Error('Somente URLs HTTPS permitidas.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_PUBLIC_FETCH_HOSTS.has(host)) {
    throw new Error(`Host não permitido para consulta externa: ${host}`);
  }
  return parsed;
}

async function fetchTextAllowlisted(urlString: string, timeoutMs = 7000): Promise<string | null> {
  try {
    const parsed = assertSafeAllowlistedUrl(urlString);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; StudioOS/2.0; +http://localhost:3000)',
          Accept: 'text/html,application/xml,text/xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8',
        },
      });
      if (!response.ok) return null;
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

async function fetchJsonAllowlisted<T>(
  urlString: string,
  headers: Record<string, string> = {},
  timeoutMs = 7000
): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const parsed = assertSafeAllowlistedUrl(urlString);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/json', ...headers },
      });
      const data = (await response.json().catch(() => null)) as T | null;
      return { ok: response.ok, status: response.status, data };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function parseIsoDurationSeconds(iso: string | undefined): number {
  if (!iso) return 0;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const mins = Number(match[2] ?? 0);
  const secs = Number(match[3] ?? 0);
  return hours * 3600 + mins * 60 + secs;
}

function parseChannelInput(
  rawInput: string,
  hintPlatform?: VideoPlatformId
): {
  platform: VideoPlatformId;
  channelUrl: string;
  handle: string | null;
  externalChannelId: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Informe a URL ou o @arroba do canal.');
  }

  // Direct @handle input when platform is known
  if (!trimmed.includes('/') && !trimmed.includes('.')) {
    const cleanHandle = `@${trimmed.replace(/^@/, '')}`;
    const targetPlatform = hintPlatform ?? 'youtube';
    const baseUrls: Record<VideoPlatformId, string> = {
      youtube: `https://www.youtube.com/${cleanHandle}`,
      instagram: `https://www.instagram.com/${cleanHandle.replace(/^@/, '')}/`,
      tiktok: `https://www.tiktok.com/${cleanHandle}`,
      facebook: `https://www.facebook.com/${cleanHandle.replace(/^@/, '')}`,
    };
    return {
      platform: targetPlatform,
      channelUrl: baseUrls[targetPlatform],
      handle: cleanHandle,
      externalChannelId: null,
    };
  }

  const sanitized = sanitizeExternalUrl(trimmed);
  if (!sanitized) {
    throw new Error('URL inválida. Cole um link válido do YouTube, Instagram, TikTok ou Facebook.');
  }
  const parsed = new URL(sanitized);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtube.com' || host === 'youtu.be') {
    let channelUrl = `https://www.youtube.com${parsed.pathname}`;
    let handle: string | null = null;
    let externalId: string | null = null;

    if (segments[0] === 'channel' && segments[1]) {
      externalId = segments[1];
      channelUrl = `https://www.youtube.com/channel/${externalId}`;
    } else if (segments[0]?.startsWith('@')) {
      handle = segments[0];
      channelUrl = `https://www.youtube.com/${handle}`;
    } else if ((segments[0] === 'c' || segments[0] === 'user') && segments[1]) {
      handle = `@${segments[1]}`;
      channelUrl = `https://www.youtube.com/${segments[0]}/${segments[1]}`;
    } else {
      channelUrl = parsed.origin + parsed.pathname;
    }

    return {
      platform: 'youtube',
      channelUrl: channelUrl.replace(/\/+$/, ''),
      handle,
      externalChannelId: externalId,
    };
  }

  if (host === 'instagram.com' || host === 'instagr.am') {
    const slug = segments[0] && !['reel', 'reels', 'p', 'stories'].includes(segments[0])
      ? segments[0].replace(/^@/, '')
      : null;
    return {
      platform: 'instagram',
      channelUrl: slug
        ? `https://www.instagram.com/${slug}/`
        : `https://www.instagram.com${parsed.pathname}`,
      handle: slug ? `@${slug}` : null,
      externalChannelId: null,
    };
  }

  if (host === 'tiktok.com') {
    const handleSeg = segments.find((s) => s.startsWith('@'));
    const clean = handleSeg ?? (segments[0] ? `@${segments[0].replace(/^@/, '')}` : null);
    return {
      platform: 'tiktok',
      channelUrl: clean
        ? `https://www.tiktok.com/${clean}`
        : `https://www.tiktok.com${parsed.pathname}`,
      handle: clean,
      externalChannelId: null,
    };
  }

  if (host === 'facebook.com' || host === 'fb.watch') {
    const pageSlug = segments[0] && segments[0] !== 'profile.php' ? segments[0] : null;
    const fbId = parsed.searchParams.get('id');
    return {
      platform: 'facebook',
      channelUrl: `https://www.facebook.com${parsed.pathname}${fbId ? `?id=${fbId}` : ''}`,
      handle: pageSlug ? `@${pageSlug}` : null,
      externalChannelId: fbId,
    };
  }

  if (hintPlatform) {
    return {
      platform: hintPlatform,
      channelUrl: sanitized,
      handle: null,
      externalChannelId: null,
    };
  }

  throw new Error(
    'Plataforma não reconhecida pelo link. Use URLs do YouTube, Instagram, TikTok ou Facebook.'
  );
}

// ---------- Social Connector Credentials (Encrypted in server_secrets) ----------

export function getSocialApiCredentialsStatus(): SocialApiCredentialStatus[] {
  const yt = resolveEncryptedSecret('youtube_api_key', 'YOUTUBE_API_KEY');
  const meta = resolveEncryptedSecret('meta_access_token', 'META_ACCESS_TOKEN');
  const tt = resolveEncryptedSecret('tiktok_access_token', 'TIKTOK_ACCESS_TOKEN');

  return [
    {
      platform: 'youtube',
      configured: Boolean(yt.key),
      masked_preview: yt.masked,
      source: yt.source,
      updated_at: yt.updated_at,
    },
    {
      platform: 'meta',
      configured: Boolean(meta.key),
      masked_preview: meta.masked,
      source: meta.source,
      updated_at: meta.updated_at,
    },
    {
      platform: 'tiktok',
      configured: Boolean(tt.key),
      masked_preview: tt.masked,
      source: tt.source,
      updated_at: tt.updated_at,
    },
  ];
}

export function saveSocialApiCredential(input: {
  platform: 'youtube' | 'meta' | 'tiktok';
  token?: string;
  clear?: boolean;
}): SocialApiCredentialStatus[] {
  const keyMap = {
    youtube: 'youtube_api_key',
    meta: 'meta_access_token',
    tiktok: 'tiktok_access_token',
  } as const;

  const secretKey = keyMap[input.platform];
  const db = getDb();
  const nowIso = new Date().toISOString();

  if (input.clear) {
    clearEncryptedSecret(secretKey);
    db.prepare(
      'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      input.platform === 'meta' ? 'instagram' : input.platform,
      'clear_social_credential',
      'manual',
      `Credencial oficial de ${input.platform} removida do cofre local`,
      nowIso
    );
  } else if (input.token && input.token.trim()) {
    saveEncryptedSecret(secretKey, input.token.trim());
    db.prepare(
      'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      input.platform === 'meta' ? 'instagram' : input.platform,
      'save_social_credential',
      'manual',
      `Credencial oficial de ${input.platform} salva com criptografia no servidor`,
      nowIso
    );
  }

  return getSocialApiCredentialsStatus();
}

// ---------- YouTube Public Resolution + Official API Sync ----------

async function resolveYouTubeChannelIdentity(
  channelUrl: string,
  knownChannelId: string | null,
  handle: string | null
): Promise<{
  channelId: string | null;
  channelName: string | null;
  handle: string | null;
  avatarUrl: string | null;
}> {
  let channelId = knownChannelId;
  let channelName: string | null = null;
  let resolvedHandle = handle;
  let avatarUrl: string | null = null;

  // 1. Try YouTube Data API v3 first if key is configured
  const ytKey = resolveEncryptedSecret('youtube_api_key', 'YOUTUBE_API_KEY').key;
  if (ytKey && (channelId || handle)) {
    const queryParam = channelId
      ? `id=${encodeURIComponent(channelId)}`
      : `forHandle=${encodeURIComponent(handle!.replace(/^@/, ''))}`;
    const apiRes = await fetchJsonAllowlisted<{
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          thumbnails?: { high?: { url?: string }; default?: { url?: string } };
        };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/channels?part=snippet&${queryParam}&key=${encodeURIComponent(
        ytKey
      )}`
    );
    const first = apiRes.data?.items?.[0];
    if (first) {
      channelId = first.id;
      channelName = first.snippet?.title?.trim() ?? null;
      if (first.snippet?.customUrl) {
        resolvedHandle = first.snippet.customUrl.startsWith('@')
          ? first.snippet.customUrl
          : `@${first.snippet.customUrl}`;
      }
      avatarUrl =
        first.snippet?.thumbnails?.high?.url ??
        first.snippet?.thumbnails?.default?.url ??
        null;
      return { channelId, channelName, handle: resolvedHandle, avatarUrl };
    }
  }

  // 2. Public channel page metadata fallback (YouTube allowlisted)
  const html = await fetchTextAllowlisted(channelUrl);
  if (html) {
    if (!channelId) {
      const idMatch =
        /"channelId":"(UC[a-zA-Z0-9_-]{20,})"/.exec(html) ??
        /<meta[^>]+itemprop="identifier"[^>]+content="(UC[a-zA-Z0-9_-]{20,})"/.exec(html) ??
        /https:\/\/www\.youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{20,})/.exec(html);
      if (idMatch?.[1]) {
        channelId = idMatch[1];
      }
    }

    const ogTitle =
      /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/.exec(html)?.[1] ??
      /<title>([^<]+)<\/title>/.exec(html)?.[1];
    if (ogTitle) {
      channelName = decodeXmlEntities(ogTitle.replace(/\s*-\s*YouTube\s*$/i, '').trim());
    }

    const ogImage = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/.exec(html)?.[1];
    if (ogImage) {
      avatarUrl = sanitizeExternalUrl(ogImage);
    }
  }

  return { channelId, channelName, handle: resolvedHandle, avatarUrl };
}

interface ParsedFeedVideo {
  externalId: string;
  title: string;
  url: string;
  publishedAt: string;
  thumbnailUrl: string;
  views: number;
  likes: number;
  comments: number;
  durationSeconds: number;
  isShort: boolean;
}

async function fetchYouTubeFeedVideos(channelId: string): Promise<{
  authorName: string | null;
  videos: ParsedFeedVideo[];
}> {
  const xml = await fetchTextAllowlisted(
    `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`
  );
  if (!xml) {
    return { authorName: null, videos: [] };
  }

  const channelTitleMatch = /<feed[\s\S]*?<title>([^<]+)<\/title>/.exec(xml);
  const authorName = channelTitleMatch?.[1]
    ? decodeXmlEntities(channelTitleMatch[1].trim())
    : null;

  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const videos: ParsedFeedVideo[] = [];

  for (const entry of entries.slice(0, 15)) {
    const videoId = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(entry)?.[1]?.trim();
    const rawTitle = /<title>([^<]+)<\/title>/.exec(entry)?.[1]?.trim();
    const publishedRaw = /<published>([^<]+)<\/published>/.exec(entry)?.[1]?.trim();
    const viewsRaw = /<media:statistics[^>]+views="(\d+)"/.exec(entry)?.[1];
    const thumbRaw = /<media:thumbnail[^>]+url="([^"]+)"/.exec(entry)?.[1];
    const linkHref = /<link[^>]+rel="alternate"[^>]+href="([^"]+)"/.exec(entry)?.[1];

    if (!videoId || !rawTitle) continue;
    const isShort = Boolean(linkHref && linkHref.includes('/shorts/'));
    videos.push({
      externalId: videoId,
      title: decodeXmlEntities(rawTitle).slice(0, 180),
      url: linkHref || `https://www.youtube.com/watch?v=${videoId}`,
      publishedAt: publishedRaw ? publishedRaw.slice(0, 10) : new Date().toISOString().slice(0, 10),
      thumbnailUrl: thumbRaw || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      views: viewsRaw ? Number(viewsRaw) || 0 : 0,
      likes: 0,
      comments: 0,
      durationSeconds: 0,
      isShort,
    });
  }

  return { authorName, videos };
}

function upsertChannelVideosIntoTracker(
  platform: VideoPlatformId,
  channelHandle: string | null,
  videos: ParsedFeedVideo[]
): number {
  const db = getDb();
  const nowIso = new Date().toISOString();
  let syncedCount = 0;

  const findExisting = db.prepare(
    `SELECT id, views, likes, comments, duration_seconds FROM content_videos
     WHERE platform = ? AND external_id = ? LIMIT 1`
  );
  const insertStmt = db.prepare(`
    INSERT INTO content_videos (
      platform, content_type, url, external_id, channel_handle, thumbnail_url,
      title, published_at, views, reach, likes, comments, shares, saves,
      duration_seconds, affiliate_clicks, affiliate_orders, affiliate_commission,
      notes, source, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, 0, ?, 0, 0, 0, ?, 'manual', 0, ?, ?)
  `);
  const updateStmt = db.prepare(`
    UPDATE content_videos
    SET title = ?, thumbnail_url = COALESCE(?, thumbnail_url),
        channel_handle = COALESCE(?, channel_handle),
        views = CASE WHEN ? > views THEN ? ELSE views END,
        likes = CASE WHEN ? > likes THEN ? ELSE likes END,
        comments = CASE WHEN ? > comments THEN ? ELSE comments END,
        duration_seconds = CASE WHEN ? > 0 THEN ? ELSE duration_seconds END,
        updated_at = ?
    WHERE id = ?
  `);

  const tx = db.transaction(() => {
    for (const v of videos) {
      const existing = findExisting.get(platform, v.externalId) as
        | { id: number; views: number; likes: number; comments: number; duration_seconds: number }
        | undefined;
      if (existing) {
        updateStmt.run(
          v.title,
          v.thumbnailUrl || null,
          channelHandle,
          v.views,
          v.views,
          v.likes,
          v.likes,
          v.comments,
          v.comments,
          v.durationSeconds,
          v.durationSeconds,
          nowIso,
          existing.id
        );
      } else {
        insertStmt.run(
          platform,
          v.isShort ? 'youtube_short' : 'youtube_video',
          v.url,
          v.externalId,
          channelHandle,
          v.thumbnailUrl || null,
          v.title,
          v.publishedAt,
          v.views,
          v.likes,
          v.comments,
          v.durationSeconds,
          'Importado automaticamente pelo canal conectado',
          nowIso,
          nowIso
        );
      }
      syncedCount++;
    }
  });

  tx();
  return syncedCount;
}

// ---------- Public Channel CRUD & Sync ----------

export function listSocialChannels(platform?: VideoPlatformId): SocialChannelRecord[] {
  const db = getDb();
  const rows = platform
    ? (db
        .prepare('SELECT * FROM social_channels WHERE platform = ? ORDER BY id DESC')
        .all(platform) as RawSocialChannelRow[])
    : (db
        .prepare('SELECT * FROM social_channels ORDER BY platform ASC, id DESC')
        .all() as RawSocialChannelRow[]);

  return rows.map(formatChannelRow);
}

export async function registerOrConnectSocialChannel(input: {
  urlOrHandle: string;
  platform?: VideoPlatformId;
  channel_name?: string;
  external_channel_id?: string | null;
  notes?: string | null;
}): Promise<{
  channel: SocialChannelRecord;
  importedVideos: number;
  message: string;
}> {
  const parsed = parseChannelInput(input.urlOrHandle, input.platform);
  const db = getDb();
  const nowIso = new Date().toISOString();

  let channelName =
    input.channel_name?.trim() ||
    parsed.handle?.replace(/^@/, '') ||
    `Canal ${parsed.platform}`;
  let channelHandle = parsed.handle;
  let externalChannelId = input.external_channel_id?.trim() || parsed.externalChannelId;
  let avatarUrl: string | null = null;

  if (parsed.platform === 'youtube') {
    const resolved = await resolveYouTubeChannelIdentity(
      parsed.channelUrl,
      externalChannelId,
      channelHandle
    );
    if (resolved.channelId) externalChannelId = resolved.channelId;
    if (resolved.channelName) channelName = resolved.channelName;
    if (resolved.handle) channelHandle = resolved.handle;
    if (resolved.avatarUrl) avatarUrl = resolved.avatarUrl;
  }

  const existing = db
    .prepare('SELECT * FROM social_channels WHERE platform = ? AND channel_url = ?')
    .get(parsed.platform, parsed.channelUrl) as RawSocialChannelRow | undefined;

  let channelIdDb: number;
  if (existing) {
    db.prepare(
      `UPDATE social_channels
       SET channel_name = ?, channel_handle = COALESCE(?, channel_handle),
           external_channel_id = COALESCE(?, external_channel_id),
           avatar_url = COALESCE(?, avatar_url),
           notes = COALESCE(?, notes),
           updated_at = ?
       WHERE id = ?`
    ).run(
      channelName,
      channelHandle,
      externalChannelId,
      avatarUrl,
      input.notes ?? null,
      nowIso,
      existing.id
    );
    channelIdDb = existing.id;
  } else {
    const info = db
      .prepare(
        `INSERT INTO social_channels (
          platform, channel_name, channel_handle, channel_url, external_channel_id,
          avatar_url, sync_mode, api_connected, last_sync_status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?, ?, ?)`
      )
      .run(
        parsed.platform,
        channelName,
        channelHandle,
        parsed.channelUrl,
        externalChannelId,
        avatarUrl,
        parsed.platform === 'youtube' ? 'url_public' : 'opencode',
        input.notes ?? null,
        nowIso,
        nowIso
      );
    channelIdDb = Number(info.lastInsertRowid);
  }

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    parsed.platform,
    'connect_channel',
    'manual',
    `Canal conectado em ${parsed.platform}: "${channelName}" (${parsed.channelUrl})`,
    nowIso
  );

  // Immediately run sync for the newly registered channel
  return await syncSocialChannel(channelIdDb);
}

export async function syncYouTubeChannelWithOAuth(
  accessToken: string,
  targetChannelId?: number
): Promise<
  | { ok: true; channel: SocialChannelRecord; importedVideos: number; message: string }
  | { ok: false; status: number; error: string }
> {
  const token = accessToken.trim();
  if (!token || token.length > 4096 || /[\r\n\s]/.test(token)) {
    return { ok: false, status: 401, error: 'Token de acesso Google inválido.' };
  }

  const authHeaders = { Authorization: `Bearer ${token}` };
  const chRes = await fetchJsonAllowlisted<{
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: {
        relatedPlaylists?: {
          uploads?: string;
        };
      };
    }>;
    error?: { code?: number; message?: string };
  }>(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true',
    authHeaders
  );

  if (!chRes.ok) {
    if (chRes.status === 401) {
      return {
        ok: false,
        status: 401,
        error: 'Sua sessão do Google expirou. Clique em "Entrar com Google" para reconectar.',
      };
    }
    if (chRes.status === 403) {
      const rawMsg = chRes.data?.error?.message ?? '';
      const activationMatch =
        /https:\/\/console\.developers\.google\.com\/apis\/api\/youtube\.googleapis\.com\/overview\?project=\d+/.exec(
          rawMsg
        );
      if (
        activationMatch ||
        /has not been used in project|it is disabled/i.test(rawMsg)
      ) {
        const activateUrl =
          activationMatch?.[0] ??
          'https://console.developers.google.com/apis/library/youtube.googleapis.com';
        return {
          ok: false,
          status: 403,
          error: `Falta apenas 1 clique no Google Cloud para liberar a sincronização automática: ative a "YouTube Data API v3" em ${activateUrl} (aguarde 1-2 min e clique em "Sincronizar meu YouTube"). Enquanto isso, você já pode colar o link do seu canal abaixo para importar seus vídeos.`,
        };
      }
      return {
        ok: false,
        status: 403,
        error:
          rawMsg ||
          'Permissão insuficiente ou YouTube Data API não habilitada neste projeto.',
      };
    }
    return {
      ok: false,
      status: 502,
      error:
        chRes.data?.error?.message ||
        `Erro ao consultar YouTube Data API (HTTP ${chRes.status}).`,
    };
  }

  const first = chRes.data?.items?.[0];
  if (!first) {
    return {
      ok: false,
      status: 404,
      error:
        'Nenhum canal do YouTube encontrado nesta conta Google. Verifique se a conta selecionada possui um canal ativo.',
    };
  }

  const externalChannelId = first.id;
  const channelName = first.snippet?.title?.trim() || 'Meu Canal YouTube';
  const rawCustomUrl = first.snippet?.customUrl?.trim() || null;
  const channelHandle = rawCustomUrl
    ? rawCustomUrl.startsWith('@')
      ? rawCustomUrl
      : `@${rawCustomUrl}`
    : null;
  const channelUrl = channelHandle
    ? `https://www.youtube.com/${channelHandle}`
    : `https://www.youtube.com/channel/${externalChannelId}`;
  const avatarUrl =
    sanitizeExternalUrl(
      first.snippet?.thumbnails?.high?.url ??
        first.snippet?.thumbnails?.medium?.url ??
        first.snippet?.thumbnails?.default?.url ??
        ''
    ) ?? null;

  const subscribersCount = Number(first.statistics?.subscriberCount ?? 0) || 0;
  const totalViews = Number(first.statistics?.viewCount ?? 0) || 0;
  const videosCount = Number(first.statistics?.videoCount ?? 0) || 0;
  const uploadsPlaylistId = first.contentDetails?.relatedPlaylists?.uploads;

  // Fetch recent videos via uploads playlist + video statistics
  let videos: ParsedFeedVideo[] = [];
  if (uploadsPlaylistId) {
    const plRes = await fetchJsonAllowlisted<{
      items?: Array<{
        snippet?: {
          title?: string;
          publishedAt?: string;
          thumbnails?: {
            high?: { url?: string };
            medium?: { url?: string };
            default?: { url?: string };
          };
          resourceId?: { videoId?: string };
        };
        contentDetails?: { videoId?: string; videoPublishedAt?: string };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
        uploadsPlaylistId
      )}&maxResults=15`,
      authHeaders
    );

    const videoIds = (plRes.data?.items ?? [])
      .map((item) => item.contentDetails?.videoId || item.snippet?.resourceId?.videoId)
      .filter((vid): vid is string => Boolean(vid));

    if (videoIds.length > 0) {
      const vRes = await fetchJsonAllowlisted<{
        items?: Array<{
          id: string;
          snippet?: {
            title?: string;
            publishedAt?: string;
            thumbnails?: {
              high?: { url?: string };
              medium?: { url?: string };
              default?: { url?: string };
            };
          };
          statistics?: {
            viewCount?: string;
            likeCount?: string;
            commentCount?: string;
          };
          contentDetails?: { duration?: string };
        }>;
      }>(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(
          videoIds.join(',')
        )}`,
        authHeaders
      );

      videos = (vRes.data?.items ?? []).map((item) => {
        const durationSeconds = parseIsoDurationSeconds(item.contentDetails?.duration);
        const isShort = durationSeconds > 0 && durationSeconds <= 61;
        const thumb =
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`;

        return {
          externalId: item.id,
          title: (item.snippet?.title?.trim() || 'Vídeo sem título').slice(0, 180),
          url: isShort
            ? `https://www.youtube.com/shorts/${item.id}`
            : `https://www.youtube.com/watch?v=${item.id}`,
          publishedAt: (item.snippet?.publishedAt || new Date().toISOString()).slice(0, 10),
          thumbnailUrl: thumb,
          views: Number(item.statistics?.viewCount ?? 0) || 0,
          likes: Number(item.statistics?.likeCount ?? 0) || 0,
          comments: Number(item.statistics?.commentCount ?? 0) || 0,
          durationSeconds,
          isShort,
        };
      });
    }
  }

  if (videos.length === 0) {
    const feed = await fetchYouTubeFeedVideos(externalChannelId);
    videos = feed.videos;
  }

  const db = getDb();
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  const importedVideos =
    videos.length > 0
      ? upsertChannelVideosIntoTracker('youtube', channelHandle || channelName, videos)
      : 0;

  const sumLikes = videos.reduce((acc, v) => acc + v.likes, 0);
  const sumComments = videos.reduce((acc, v) => acc + v.comments, 0);

  upsertOfficialSocialSnapshot({
    platform: 'youtube',
    todayStr,
    followers: subscribersCount,
    views: totalViews,
    likes: sumLikes,
    comments: sumComments,
    postsCount: videosCount,
    notePrefix: 'Sincronizado via YouTube',
    note: `Sincronizado via Google OAuth (YouTube Data API v3 - ${channelName})`,
    nowIso,
  });
  syncAutoGoals();

  const message = `Conta Google conectada (${channelName}): ${subscribersCount.toLocaleString(
    'pt-BR'
  )} inscritos e ${importedVideos} vídeos sincronizados.`;

  let existing: RawSocialChannelRow | undefined;
  if (targetChannelId) {
    existing = db
      .prepare("SELECT * FROM social_channels WHERE id = ? AND platform = 'youtube'")
      .get(targetChannelId) as RawSocialChannelRow | undefined;
  }
  if (!existing) {
    existing = db
      .prepare("SELECT * FROM social_channels WHERE platform = 'youtube' AND external_channel_id = ?")
      .get(externalChannelId) as RawSocialChannelRow | undefined;
  }
  if (!existing) {
    existing = db
      .prepare("SELECT * FROM social_channels WHERE platform = 'youtube' AND channel_url = ?")
      .get(channelUrl) as RawSocialChannelRow | undefined;
  }

  let dbId: number;
  if (existing) {
    db.prepare(
      `UPDATE social_channels
       SET channel_name = ?, channel_handle = ?, channel_url = ?, external_channel_id = ?,
           avatar_url = ?, subscribers_count = ?, total_views = ?, videos_count = ?,
           sync_mode = 'official_api', api_connected = 1, last_synced_at = ?,
           last_sync_status = 'synced', last_sync_message = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      channelName,
      channelHandle,
      channelUrl,
      externalChannelId,
      avatarUrl,
      subscribersCount,
      totalViews,
      videosCount,
      nowIso,
      message,
      nowIso,
      existing.id
    );
    dbId = existing.id;
  } else {
    const info = db
      .prepare(
        `INSERT INTO social_channels (
          platform, channel_name, channel_handle, channel_url, external_channel_id,
          avatar_url, subscribers_count, total_views, videos_count, sync_mode,
          api_connected, last_synced_at, last_sync_status, last_sync_message,
          notes, created_at, updated_at
        ) VALUES ('youtube', ?, ?, ?, ?, ?, ?, ?, ?, 'official_api', 1, ?, 'synced', ?, ?, ?, ?)`
      )
      .run(
        channelName,
        channelHandle,
        channelUrl,
        externalChannelId,
        avatarUrl,
        subscribersCount,
        totalViews,
        videosCount,
        nowIso,
        message,
        'Conectado via login com Google',
        nowIso,
        nowIso
      );
    dbId = Number(info.lastInsertRowid);
  }

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    'youtube',
    'google_oauth_sync',
    'manual',
    `Canal YouTube conectado e sincronizado via Google OAuth: "${channelName}" (${importedVideos} vídeos)`,
    nowIso
  );

  const updated = db
    .prepare('SELECT * FROM social_channels WHERE id = ?')
    .get(dbId) as RawSocialChannelRow;

  return {
    ok: true,
    channel: formatChannelRow(updated),
    importedVideos,
    message,
  };
}

export async function syncSocialChannel(
  id: number,
  googleAccessToken?: string | null
): Promise<{
  channel: SocialChannelRecord;
  importedVideos: number;
  message: string;
}> {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM social_channels WHERE id = ?')
    .get(id) as RawSocialChannelRow | undefined;

  if (!row) {
    throw new Error('Canal não encontrado.');
  }

  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  // 1. YouTube Sync (Google OAuth Bearer token first, else Public Feed + Optional API Key)
  if (row.platform === 'youtube') {
    if (googleAccessToken && googleAccessToken.trim()) {
      const oauthRes = await syncYouTubeChannelWithOAuth(googleAccessToken, row.id);
      if (oauthRes.ok) {
        return {
          channel: oauthRes.channel,
          importedVideos: oauthRes.importedVideos,
          message: oauthRes.message,
        };
      }
      if (oauthRes.status === 401) {
        throw new SyncHttpError(oauthRes.error, 401);
      }
      // If a different non-401 error happened (e.g. different Google account without channel), surface clearly
      throw new SyncHttpError(oauthRes.error, oauthRes.status);
    }

    let channelId = row.external_channel_id;
    let channelName = row.channel_name;
    let channelHandle = row.channel_handle;
    let avatarUrl = row.avatar_url;

    if (!channelId) {
      const resolved = await resolveYouTubeChannelIdentity(
        row.channel_url,
        null,
        row.channel_handle
      );
      channelId = resolved.channelId;
      if (resolved.channelName) channelName = resolved.channelName;
      if (resolved.handle) channelHandle = resolved.handle;
      if (resolved.avatarUrl) avatarUrl = resolved.avatarUrl;
    }

    const ytKey = resolveEncryptedSecret('youtube_api_key', 'YOUTUBE_API_KEY').key;
    let subscribersCount = row.subscribers_count;
    let totalViews = row.total_views;
    let videosCount = row.videos_count;
    let feedVideos: ParsedFeedVideo[] = [];

    if (channelId) {
      const feed = await fetchYouTubeFeedVideos(channelId);
      if (feed.authorName && channelName.startsWith('Canal ')) {
        channelName = feed.authorName;
      }
      feedVideos = feed.videos;
    }

    let apiConnected = false;
    let syncMode: SocialChannelSyncMode = 'url_public';
    let syncStatus: 'synced' | 'partial' | 'pending' | 'error' =
      feedVideos.length > 0 ? 'synced' : 'partial';
    let message =
      feedVideos.length > 0
        ? `${feedVideos.length} vídeos reais importados do feed oficial do YouTube.`
        : 'Canal salvo. Cole a YouTube Data API Key ou informe a URL com /channel/UC... para sincronização completa.';

    if (ytKey && channelId) {
      const chRes = await fetchJsonAllowlisted<{
        items?: Array<{
          snippet?: {
            title?: string;
            customUrl?: string;
            thumbnails?: { high?: { url?: string } };
          };
          statistics?: {
            subscriberCount?: string;
            viewCount?: string;
            videoCount?: string;
          };
        }>;
      }>(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(
          channelId
        )}&key=${encodeURIComponent(ytKey)}`
      );

      const chItem = chRes.data?.items?.[0];
      if (chRes.ok && chItem) {
        apiConnected = true;
        syncMode = 'official_api';
        syncStatus = 'synced';
        channelName = chItem.snippet?.title?.trim() || channelName;
        if (chItem.snippet?.customUrl) {
          channelHandle = chItem.snippet.customUrl.startsWith('@')
            ? chItem.snippet.customUrl
            : `@${chItem.snippet.customUrl}`;
        }
        avatarUrl = chItem.snippet?.thumbnails?.high?.url || avatarUrl;
        subscribersCount = Number(chItem.statistics?.subscriberCount ?? subscribersCount) || 0;
        totalViews = Number(chItem.statistics?.viewCount ?? totalViews) || 0;
        videosCount = Number(chItem.statistics?.videoCount ?? videosCount) || 0;

        // Enrich latest videos with exact statistics from YouTube Data API v3
        if (feedVideos.length > 0) {
          const ids = feedVideos.map((v) => v.externalId).join(',');
          const vRes = await fetchJsonAllowlisted<{
            items?: Array<{
              id: string;
              statistics?: {
                viewCount?: string;
                likeCount?: string;
                commentCount?: string;
              };
              contentDetails?: { duration?: string };
            }>;
          }>(
            `https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails&id=${encodeURIComponent(
              ids
            )}&key=${encodeURIComponent(ytKey)}`
          );

          const statsMap = new Map(
            (vRes.data?.items ?? []).map((item) => [item.id, item])
          );
          for (const fv of feedVideos) {
            const st = statsMap.get(fv.externalId);
            if (st) {
              fv.views = Number(st.statistics?.viewCount ?? fv.views) || 0;
              fv.likes = Number(st.statistics?.likeCount ?? 0) || 0;
              fv.comments = Number(st.statistics?.commentCount ?? 0) || 0;
              fv.durationSeconds = parseIsoDurationSeconds(st.contentDetails?.duration);
              fv.isShort = fv.isShort || (fv.durationSeconds > 0 && fv.durationSeconds <= 61);
            }
          }
        }

        // Persist or update today's real YouTube metrics snapshot without duplicating on repeat syncs
        const sumLikes = feedVideos.reduce((acc, v) => acc + v.likes, 0);
        const sumComments = feedVideos.reduce((acc, v) => acc + v.comments, 0);
        upsertOfficialSocialSnapshot({
          platform: 'youtube',
          todayStr,
          followers: subscribersCount,
          views: totalViews,
          likes: sumLikes,
          comments: sumComments,
          postsCount: videosCount,
          notePrefix: 'Sincronizado via YouTube',
          note: `Sincronizado via YouTube Data API v3 (${channelName})`,
          nowIso,
        });
        syncAutoGoals();

        message = `Sincronizado via YouTube Data API v3: ${subscribersCount.toLocaleString(
          'pt-BR'
        )} inscritos, ${feedVideos.length} vídeos atualizados.`;
      } else if (!chRes.ok) {
        syncStatus = 'error';
        message = `YouTube Data API retornou HTTP ${chRes.status}. Verifique a YouTube API Key nas configurações do conector.`;
      }
    }

    const importedVideos =
      feedVideos.length > 0
        ? upsertChannelVideosIntoTracker('youtube', channelHandle || channelName, feedVideos)
        : 0;

    if (!apiConnected && videosCount === 0 && importedVideos > 0) {
      videosCount = importedVideos;
    }
    if (!apiConnected && totalViews === 0 && feedVideos.length > 0) {
      totalViews = feedVideos.reduce((acc, v) => acc + v.views, 0);
    }

    db.prepare(
      `UPDATE social_channels
       SET channel_name = ?, channel_handle = ?, external_channel_id = ?, avatar_url = ?,
           subscribers_count = ?, total_views = ?, videos_count = ?, sync_mode = ?,
           api_connected = ?, last_synced_at = ?, last_sync_status = ?, last_sync_message = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      channelName,
      channelHandle,
      channelId,
      avatarUrl,
      subscribersCount,
      totalViews,
      videosCount,
      syncMode,
      apiConnected ? 1 : 0,
      nowIso,
      syncStatus,
      message,
      nowIso,
      id
    );

    const updated = db
      .prepare('SELECT * FROM social_channels WHERE id = ?')
      .get(id) as RawSocialChannelRow;
    return { channel: formatChannelRow(updated), importedVideos, message };
  }

  // 2. Instagram & Facebook (Meta Graph API if configured + external_channel_id present)
  if (row.platform === 'instagram' || row.platform === 'facebook') {
    const metaToken = resolveEncryptedSecret('meta_access_token', 'META_ACCESS_TOKEN').key;
    if (metaToken && row.external_channel_id) {
      const fields =
        row.platform === 'instagram'
          ? 'username,name,followers_count,media_count,profile_picture_url'
          : 'name,followers_count,fan_count,picture{url}';
      const graphRes = await fetchJsonAllowlisted<{
        name?: string;
        username?: string;
        followers_count?: number;
        fan_count?: number;
        media_count?: number;
        profile_picture_url?: string;
        picture?: { data?: { url?: string } };
        error?: { message?: string };
      }>(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          row.external_channel_id
        )}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(metaToken)}`
      );

      if (graphRes.ok && graphRes.data) {
        const followers = Number(
          graphRes.data.followers_count ?? graphRes.data.fan_count ?? row.subscribers_count
        );
        const mediaCount = Number(graphRes.data.media_count ?? row.videos_count);
        const nextName = graphRes.data.name?.trim() || row.channel_name;
        const nextHandle = graphRes.data.username
          ? `@${graphRes.data.username}`
          : row.channel_handle;
        const avatar =
          graphRes.data.profile_picture_url ??
          graphRes.data.picture?.data?.url ??
          row.avatar_url;

        upsertOfficialSocialSnapshot({
          platform: row.platform,
          todayStr,
          followers,
          views: 0,
          likes: 0,
          comments: 0,
          postsCount: mediaCount,
          notePrefix: 'Sincronizado via Meta Graph API',
          note: `Sincronizado via Meta Graph API (${nextName})`,
          nowIso,
        });
        syncAutoGoals();

        const msg = `Sincronizado via Meta Graph API: ${followers.toLocaleString('pt-BR')} seguidores.`;
        db.prepare(
          `UPDATE social_channels
           SET channel_name = ?, channel_handle = ?, avatar_url = ?,
               subscribers_count = ?, videos_count = ?, sync_mode = 'official_api',
               api_connected = 1, last_synced_at = ?, last_sync_status = 'synced',
               last_sync_message = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          nextName,
          nextHandle,
          avatar,
          followers,
          mediaCount,
          nowIso,
          msg,
          nowIso,
          id
        );

        const updated = db
          .prepare('SELECT * FROM social_channels WHERE id = ?')
          .get(id) as RawSocialChannelRow;
        return { channel: formatChannelRow(updated), importedVideos: 0, message: msg };
      }

      const errMsg =
        graphRes.data?.error?.message ||
        `Meta Graph API retornou HTTP ${graphRes.status}. Verifique o Token Meta e o ID da conta/página.`;
      db.prepare(
        `UPDATE social_channels
         SET last_synced_at = ?, last_sync_status = 'error', last_sync_message = ?, updated_at = ?
         WHERE id = ?`
      ).run(nowIso, errMsg, nowIso, id);
      const updated = db
        .prepare('SELECT * FROM social_channels WHERE id = ?')
        .get(id) as RawSocialChannelRow;
      return { channel: formatChannelRow(updated), importedVideos: 0, message: errMsg };
    }
  }

  // Default honest state for Instagram/Facebook/TikTok without official token/ID configured yet
  const pendingMsg =
    row.platform === 'tiktok'
      ? 'Canal salvo. Conecte o OpenCode ou registre métricas manuais para acompanhar este perfil.'
      : 'Canal salvo. Configure o Token Meta + ID da conta ou delegue a coleta ao OpenCode.';

  db.prepare(
    `UPDATE social_channels
     SET last_synced_at = ?, last_sync_status = 'pending', last_sync_message = ?, updated_at = ?
     WHERE id = ?`
  ).run(nowIso, pendingMsg, nowIso, id);

  const updated = db
    .prepare('SELECT * FROM social_channels WHERE id = ?')
    .get(id) as RawSocialChannelRow;
  return { channel: formatChannelRow(updated), importedVideos: 0, message: pendingMsg };
}

export function deleteSocialChannel(id: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM social_channels WHERE id = ?').run(id);
  return res.changes > 0;
}

export async function analyzeSocialChannelWithAi(
  id: number
): Promise<{ ok: true; analysis: AiAnalysisRecord } | { ok: false; error: string }> {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM social_channels WHERE id = ?')
    .get(id) as RawSocialChannelRow | undefined;

  if (!row) {
    return { ok: false, error: 'Canal não encontrado.' };
  }

  const channel = formatChannelRow(row);
  const videos = listContentVideos(channel.platform).slice(0, 15);
  const latestMetrics = db
    .prepare(
      `SELECT recorded_at, followers, new_followers, reach, views, likes, comments, shares, posts_count
       FROM metrics_snapshots
       WHERE platform = ?
       ORDER BY recorded_at DESC, id DESC
       LIMIT 15`
    )
    .all(channel.platform);

  const promptContext = JSON.stringify({
    channel: {
      platform: channel.platform,
      name: channel.channel_name,
      handle: channel.channel_handle,
      url: channel.channel_url,
      subscribers_count: channel.subscribers_count,
      total_views: channel.total_views,
      videos_count: channel.videos_count,
      api_connected: channel.api_connected,
    },
    recent_videos: videos.map((v) => ({
      title: v.title,
      published_at: v.published_at,
      content_type: v.content_type,
      views: v.views,
      likes: v.likes,
      comments: v.comments,
      engagement_rate: v.engagement_rate,
      performance_tier: v.performance_tier,
      affiliate_clicks: v.affiliate_clicks,
      affiliate_orders: v.affiliate_orders,
    })),
    recent_metrics_snapshots: latestMetrics,
  });

  const systemPrompt = [
    'Você é o motor de inteligência estratégica do STUDIO OS analisando um canal social específico.',
    'Use EXCLUSIVAMENTE os dados fornecidos no JSON. Não invente métricas ausentes.',
    'Responda EXCLUSIVAMENTE em JSON válido (sem markdown fora do JSON e sem texto extra) com 3 chaves:',
    '1. "confirmed_facts": array de 3 a 6 strings curtas em Português sobre o desempenho real do canal e seus vídeos.',
    '2. "hypotheses": array de 3 a 5 strings em Português com possíveis explicações e padrões de audiência.',
    '3. "recommendations": array de 3 a 6 strings em Português com ações práticas imediatas para crescer o canal e engajar o público.',
    'Cada uma das 3 chaves DEVE ser um array de strings. Idioma: Português do Brasil.',
  ].join('\n');

  const res = await callNvidiaChatCompletions({
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `Analise este canal (${channel.platform} — ${channel.channel_name}):\n\n${promptContext}`,
      },
    ],
    maxTokens: 2200,
    temperature: 0.25,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  const parsed = parseAiStructuredSections(res.content);
  const nowIso = new Date().toISOString();
  const promptSummary = `Análise do canal ${channel.channel_name} (${channel.platform})`;

  const info = db
    .prepare(
      `INSERT INTO ai_analyses (
        analysis_type, provider, model, prompt_summary, confirmed_facts, hypotheses,
        recommendations, raw_response, tokens_used, latency_ms, status, error_message, created_at
      ) VALUES ('content', 'nvidia', ?, ?, ?, ?, ?, ?, ?, ?, 'success', NULL, ?)`
    )
    .run(
      res.model,
      promptSummary,
      parsed.confirmed_facts,
      parsed.hypotheses,
      parsed.recommendations,
      res.content,
      res.tokensUsed,
      res.latencyMs,
      nowIso
    );

  const analysis = db
    .prepare('SELECT * FROM ai_analyses WHERE id = ?')
    .get(info.lastInsertRowid) as AiAnalysisRecord;

  return { ok: true, analysis };
}
