import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  ExternalLink,
  Film,
  Instagram,
  Link2,
  Minus,
  Plus,
  Search,
  Share2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Video,
  Youtube,
} from 'lucide-react';
import type {
  ContentType,
  ContentVideoRecord,
  ResolvedVideoUrlInfo,
  VideoPerformanceTier,
  VideoPlatformId,
} from '../../shared/types.ts';
import {
  createVideoRequest,
  deleteVideoRequest,
  fetchContentVideos,
  resolveVideoUrlRequest,
  updateVideoRequest,
} from '../services/api.ts';
import {
  formatContentTypeLabel,
  formatCurrencyBRL,
  formatDateBR,
  formatNumber,
  formatPlatformName,
  safeExternalUrl,
} from '../utils/format.ts';

interface VideoTrackerSectionProps {
  onDataChanged: () => void;
}

const VIDEO_PLATFORMS: VideoPlatformId[] = ['instagram', 'tiktok', 'youtube', 'facebook'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultContentTypeFor(platform: VideoPlatformId): ContentType {
  if (platform === 'instagram' || platform === 'facebook') return 'reel';
  if (platform === 'tiktok') return 'tiktok';
  return 'youtube_video';
}

function quickDetectUrlClient(rawUrl: string): {
  platform: VideoPlatformId;
  content_type: ContentType;
  external_id: string | null;
  channel_handle: string | null;
  thumbnail_url: string | null;
  normalizedUrl: string;
} | null {
  let trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && trimmed.includes('.')) {
    trimmed = `https://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const segments = parsed.pathname.split('/').filter(Boolean);

    if (host === 'youtube.com' || host === 'youtu.be') {
      let contentType: ContentType = 'youtube_video';
      let externalId: string | null = null;
      if (host === 'youtu.be') externalId = segments[0] ?? null;
      else if (segments[0] === 'shorts' && segments[1]) {
        contentType = 'youtube_short';
        externalId = segments[1];
      } else if (parsed.searchParams.get('v')) {
        externalId = parsed.searchParams.get('v');
      } else if (segments[0] === 'live' && segments[1]) {
        externalId = segments[1];
      }
      return {
        platform: 'youtube',
        content_type: contentType,
        external_id: externalId,
        channel_handle: null,
        thumbnail_url: externalId
          ? `https://i.ytimg.com/vi/${encodeURIComponent(externalId)}/mqdefault.jpg`
          : null,
        normalizedUrl: parsed.toString(),
      };
    }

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
      return {
        platform: 'instagram',
        content_type: contentType,
        external_id: externalId,
        channel_handle: channelHandle,
        thumbnail_url: null,
        normalizedUrl: parsed.toString(),
      };
    }

    if (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
      const handleSeg = segments.find((s) => s.startsWith('@')) ?? null;
      const videoIdx = segments.indexOf('video');
      const externalId =
        videoIdx !== -1 && segments[videoIdx + 1]
          ? segments[videoIdx + 1]
          : segments[0] ?? null;
      return {
        platform: 'tiktok',
        content_type: 'tiktok',
        external_id: externalId,
        channel_handle: handleSeg,
        thumbnail_url: null,
        normalizedUrl: parsed.toString(),
      };
    }

    if (host === 'facebook.com' || host === 'fb.watch' || host === 'fb.com') {
      const isReel = segments.includes('reel') || segments.includes('reels');
      const externalId = segments[segments.length - 1] ?? null;
      return {
        platform: 'facebook',
        content_type: isReel ? 'reel' : 'post',
        external_id: externalId,
        channel_handle: null,
        thumbnail_url: null,
        normalizedUrl: parsed.toString(),
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function VideoThumbnail({
  platform,
  thumbnailUrl,
  title,
}: {
  platform: VideoPlatformId;
  thumbnailUrl: string | null;
  title: string;
}) {
  const [broken, setBroken] = useState(false);
  const safeThumb = safeExternalUrl(thumbnailUrl);

  const PlatformIcon =
    platform === 'instagram'
      ? Instagram
      : platform === 'tiktok'
        ? Video
        : platform === 'facebook'
          ? Share2
          : Youtube;

  const iconColor =
    platform === 'instagram'
      ? 'text-[#E1306C]'
      : platform === 'youtube'
        ? 'text-[#FF0033]'
        : platform === 'facebook'
          ? 'text-[#1877F2]'
          : 'text-[#1D1D1F]';

  if (safeThumb && !broken) {
    return (
      <div className="w-20 h-12 rounded-lg overflow-hidden bg-[#F5F5F7] border border-black/[0.06] shrink-0">
        <img
          src={safeThumb}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="w-20 h-12 rounded-lg bg-[#F5F5F7] border border-black/[0.06] flex items-center justify-center shrink-0">
      <PlatformIcon className={`w-5 h-5 ${iconColor}`} />
    </div>
  );
}

export function PerformanceVerdictBadge({
  tier,
  reason,
}: {
  tier: VideoPerformanceTier;
  reason: string;
}) {
  const config =
    tier === 'good'
      ? {
          label: 'Bom desempenho',
          boxClass: 'bg-[#16A34A]/8 border-[#16A34A]/20 text-[#15803D]',
          Icon: TrendingUp,
        }
      : tier === 'low'
        ? {
            label: 'Abaixo da média',
            boxClass: 'bg-[#DC2626]/8 border-[#DC2626]/20 text-[#B91C1C]',
            Icon: TrendingDown,
          }
        : tier === 'insufficient'
          ? {
              label: 'Aguardando métricas',
              boxClass: 'bg-[#F5F5F7] border-black/[0.08] text-[#6E6E73]',
              Icon: Minus,
            }
          : {
              label: 'Na média',
              boxClass: 'bg-[#D97706]/8 border-[#D97706]/20 text-[#B45309]',
              Icon: Minus,
            };

  const Icon = config.Icon;

  return (
    <div className="space-y-1">
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${config.boxClass}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{config.label}</span>
      </span>
      <div className="text-[11px] text-[#6E6E73] leading-snug">{reason}</div>
    </div>
  );
}

export const VideoTrackerSection: React.FC<VideoTrackerSectionProps> = ({
  onDataChanged,
}) => {
  const [videos, setVideos] = useState<ContentVideoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [platformFilter, setPlatformFilter] = useState<VideoPlatformId | 'all'>('all');
  const [tierFilter, setTierFilter] = useState<VideoPerformanceTier | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick URL paste & form state
  const [urlInput, setUrlInput] = useState('');
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolvedInfo, setResolvedInfo] = useState<ResolvedVideoUrlInfo | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<ContentVideoRecord | null>(null);

  const [platform, setPlatform] = useState<VideoPlatformId>('instagram');
  const [contentType, setContentType] = useState<ContentType>('reel');
  const [channelHandle, setChannelHandle] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [publishedAt, setPublishedAt] = useState(todayIso());
  const [views, setViews] = useState('');
  const [reach, setReach] = useState('');
  const [likes, setLikes] = useState('');
  const [comments, setComments] = useState('');
  const [shares, setShares] = useState('');
  const [saves, setSaves] = useState('');
  const [durationSeconds, setDurationSeconds] = useState('');
  const [affiliateClicks, setAffiliateClicks] = useState('');
  const [affiliateOrders, setAffiliateOrders] = useState('');
  const [affiliateCommission, setAffiliateCommission] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const lastResolvedUrlRef = useRef<string>('');

  const loadVideos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchContentVideos();
      setVideos(res.videos);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVideos();
  }, [loadVideos]);

  const resetFormFields = (nextPlat: VideoPlatformId = 'instagram') => {
    setEditingVideo(null);
    setPlatform(nextPlat);
    setContentType(defaultContentTypeFor(nextPlat));
    setChannelHandle('');
    setThumbnailUrl(null);
    setTitle('');
    setPublishedAt(todayIso());
    setViews('');
    setReach('');
    setLikes('');
    setComments('');
    setShares('');
    setSaves('');
    setDurationSeconds('');
    setAffiliateClicks('');
    setAffiliateOrders('');
    setAffiliateCommission('');
    setFormError(null);
  };

  const runUrlIdentification = useCallback(async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;

    setResolveError(null);
    setFormError(null);
    setEditingVideo(null);

    // 1. Instant client-side recognition so UI reacts in 0ms
    const instant = quickDetectUrlClient(trimmed);
    if (instant) {
      setPlatform(instant.platform);
      setContentType(instant.content_type);
      if (instant.channel_handle) setChannelHandle(instant.channel_handle);
      if (instant.thumbnail_url) setThumbnailUrl(instant.thumbnail_url);
      setPublishedAt(todayIso());
      setFormOpen(true);
    }

    // 2. Server-side enrichment (title, channel, oEmbed thumbnail)
    setResolving(true);
    try {
      const info = await resolveVideoUrlRequest(trimmed);
      setResolvedInfo(info);
      if (info.platform) {
        setPlatform(info.platform);
        setContentType(info.content_type ?? defaultContentTypeFor(info.platform));
      }
      if (info.channel_handle) setChannelHandle(info.channel_handle);
      if (info.thumbnail_url) setThumbnailUrl(info.thumbnail_url);
      if (info.suggested_title) setTitle(info.suggested_title);
      if (info.normalizedUrl) setUrlInput(info.normalizedUrl);
      setFormOpen(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao identificar o link.';
      setResolveError(msg);
      if (instant) {
        setFormOpen(true);
      }
    } finally {
      setResolving(false);
    }
  }, []);

  const handleResolveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runUrlIdentification(urlInput);
  };

  const handleUrlInputChange = (nextValue: string) => {
    setUrlInput(nextValue);
    setResolveError(null);
    const trimmed = nextValue.trim();
    const detected = quickDetectUrlClient(trimmed);
    if (detected && trimmed !== lastResolvedUrlRef.current && trimmed.length > 18) {
      lastResolvedUrlRef.current = trimmed;
      runUrlIdentification(trimmed);
    }
  };

  const openEditVideo = (video: ContentVideoRecord) => {
    setEditingVideo(video);
    setResolvedInfo(null);
    setResolveError(null);
    setUrlInput(video.url ?? '');
    setPlatform(video.platform);
    setContentType(video.content_type);
    setChannelHandle(video.channel_handle ?? '');
    setThumbnailUrl(video.thumbnail_url ?? null);
    setTitle(video.title);
    setPublishedAt(video.published_at);
    setViews(String(video.views));
    setReach(String(video.reach));
    setLikes(String(video.likes));
    setComments(String(video.comments));
    setShares(String(video.shares));
    setSaves(String(video.saves));
    setDurationSeconds(String(video.duration_seconds));
    setAffiliateClicks(String(video.affiliate_clicks));
    setAffiliateOrders(String(video.affiliate_orders));
    setAffiliateCommission(String(video.affiliate_commission));
    setFormError(null);
    setFormOpen(true);
  };

  const toNum = (val: string): number => {
    if (!val.trim()) return 0;
    const parsed = Number(val.replace(',', '.'));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !urlInput.trim()) {
      setFormError('Informe um título ou link do vídeo.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        platform,
        content_type: contentType,
        url: urlInput.trim() || null,
        external_id: resolvedInfo?.external_id ?? quickDetectUrlClient(urlInput)?.external_id ?? null,
        channel_handle: channelHandle.trim() || null,
        thumbnail_url: thumbnailUrl,
        title: title.trim() || resolvedInfo?.suggested_title || 'Vídeo sem título',
        published_at: publishedAt,
        views: toNum(views),
        reach: platform === 'instagram' ? toNum(reach) : 0,
        likes: toNum(likes),
        comments: toNum(comments),
        shares: platform === 'instagram' || platform === 'tiktok' ? toNum(shares) : 0,
        saves: platform === 'instagram' ? toNum(saves) : 0,
        duration_seconds: toNum(durationSeconds),
        affiliate_clicks: toNum(affiliateClicks),
        affiliate_orders: toNum(affiliateOrders),
        affiliate_commission: toNum(affiliateCommission),
      };

      if (editingVideo) {
        await updateVideoRequest(editingVideo.id, payload);
      } else {
        await createVideoRequest(payload);
      }

      setFormOpen(false);
      setUrlInput('');
      lastResolvedUrlRef.current = '';
      setResolvedInfo(null);
      resetFormFields(platform);
      await loadVideos();
      onDataChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar vídeo.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteVideoRequest(id);
    await loadVideos();
    onDataChanged();
  };

  const filteredVideos = videos.filter((v) => {
    if (platformFilter !== 'all' && v.platform !== platformFilter) return false;
    if (tierFilter !== 'all' && v.performance_tier !== tierFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchTitle = v.title.toLowerCase().includes(q);
      const matchHandle = (v.channel_handle ?? '').toLowerCase().includes(q);
      if (!matchTitle && !matchHandle) return false;
    }
    return true;
  });

  const goodCount = videos.filter((v) => v.performance_tier === 'good').length;
  const lowCount = videos.filter((v) => v.performance_tier === 'low').length;

  const visiblePlatforms: VideoPlatformId[] =
    platformFilter === 'all'
      ? VIDEO_PLATFORMS.filter((p) => filteredVideos.some((v) => v.platform === p))
      : [platformFilter];

  const instantPreview = quickDetectUrlClient(urlInput);

  return (
    <div className="space-y-6 animate-enter">
      {/* Platform Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {VIDEO_PLATFORMS.map((plat) => {
          const platItems = videos.filter((v) => v.platform === plat);
          const avg = platItems[0]?.platform_avg_views ?? 0;
          const best = platItems.reduce<ContentVideoRecord | null>(
            (top, cur) => (!top || cur.views > top.views ? cur : top),
            null
          );
          const Icon =
            plat === 'instagram'
              ? Instagram
              : plat === 'tiktok'
                ? Video
                : plat === 'facebook'
                  ? Share2
                  : Youtube;
          const iconColor =
            plat === 'instagram'
              ? 'text-[#E1306C]'
              : plat === 'youtube'
                ? 'text-[#FF0033]'
                : plat === 'facebook'
                  ? 'text-[#1877F2]'
                  : 'text-[#1D1D1F]';

          return (
            <button
              key={plat}
              type="button"
              onClick={() =>
                setPlatformFilter((prev) => (prev === plat ? 'all' : plat))
              }
              className={`text-left bg-white rounded-2xl border p-5 transition-colors space-y-2 ${
                platformFilter === plat
                  ? 'border-[#0071E3] ring-2 ring-[#0071E3]/15'
                  : 'border-black/[0.06] hover:border-black/[0.14]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#1D1D1F]">
                  <Icon className={`w-4 h-4 ${iconColor}`} />
                  {formatPlatformName(plat)}
                </span>
                <span className="text-xs text-[#6E6E73] tabular-nums">
                  {platItems.length} vídeos
                </span>
              </div>
              <div className="text-xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                {formatNumber(avg)} <span className="text-xs font-normal text-[#6E6E73]">views médias</span>
              </div>
              <div className="text-xs text-[#6E6E73] truncate">
                {best ? `Destaque: ${best.title}` : 'Nenhum vídeo cadastrado'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Link Detection & Quick Capture Card */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-[#1D1D1F]">
              Rastreio por Vídeo e Conteúdo
            </h2>
            <p className="text-xs text-[#6E6E73] mt-0.5 tabular-nums">
              Cole o link de um vídeo para identificar automaticamente ·{' '}
              {videos.length} rastreados ({goodCount} bons · {lowCount} abaixo da média)
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setUrlInput('');
              lastResolvedUrlRef.current = '';
              setResolvedInfo(null);
              setResolveError(null);
              resetFormFields(platformFilter === 'all' ? 'instagram' : platformFilter);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1D1D1F] bg-[#F5F5F7] hover:bg-black/[0.07] rounded-xl transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Cadastro manual</span>
          </button>
        </div>

        <form onSubmit={handleResolveSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-[#86868B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => handleUrlInputChange(e.target.value)}
              placeholder="Cole o link do YouTube, Instagram Reels ou TikTok (ex: https://www.youtube.com/watch?v=...)"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0071E3] focus:ring-2 focus:ring-[#0071E3]/20 rounded-xl focus:outline-none transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={resolving || !urlInput.trim()}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            {resolving ? 'Identificando...' : 'Identificar link'}
          </button>
        </form>

        {instantPreview && !formOpen && (
          <div className="text-xs text-[#6E6E73]">
            Detectado: <strong className="text-[#1D1D1F]">{formatPlatformName(instantPreview.platform)}</strong> ·{' '}
            {formatContentTypeLabel(instantPreview.content_type)}
            {instantPreview.external_id ? ` · ID ${instantPreview.external_id}` : ''}
          </div>
        )}

        {resolveError && (
          <p className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3.5 py-2.5 rounded-xl">
            {resolveError}
          </p>
        )}

        {/* Dynamic Per-Platform Form */}
        {formOpen && (
          <form
            onSubmit={handleSaveVideo}
            className="pt-4 border-t border-black/[0.06] space-y-4 animate-enter"
          >
            {/* Visual Identification Summary Strip */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-[#F5F5F7] p-4 rounded-xl">
              <VideoThumbnail
                platform={platform}
                thumbnailUrl={thumbnailUrl}
                title={title || 'Prévia do vídeo'}
              />
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#1D1D1F]">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      resolving
                        ? 'text-[#0071E3]'
                        : resolvedInfo?.valid === false
                          ? 'text-[#D97706]'
                          : 'text-[#16A34A]'
                    }`}
                  />
                  <span>
                    {resolving
                      ? `Identificando título e canal de ${formatPlatformName(platform)}...`
                      : resolvedInfo?.message ??
                        `${formatPlatformName(platform)} · ${formatContentTypeLabel(contentType)}`}
                  </span>
                </div>
                {(title || channelHandle) && (
                  <div className="text-xs text-[#6E6E73] truncate">
                    {channelHandle ? `${channelHandle} · ` : ''}
                    {title}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Plataforma
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[#F5F5F7] rounded-xl">
                  {VIDEO_PLATFORMS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setPlatform(p);
                        setContentType(defaultContentTypeFor(p));
                      }}
                      className={`py-1.5 text-xs font-medium rounded-lg transition-colors ${
                        platform === p
                          ? 'bg-white text-[#1D1D1F] shadow-xs'
                          : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                      }`}
                    >
                      {formatPlatformName(p)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Formato do conteúdo
                </label>
                <select
                  value={contentType}
                  onChange={(e) => setContentType(e.target.value as ContentType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
                >
                  {(platform === 'instagram' || platform === 'facebook') && (
                    <>
                      <option value="reel">Reels</option>
                      <option value="post">Post / Carrossel</option>
                    </>
                  )}
                  {platform === 'tiktok' && <option value="tiktok">Vídeo TikTok</option>}
                  {platform === 'youtube' && (
                    <>
                      <option value="youtube_video">Vídeo Longo</option>
                      <option value="youtube_short">YouTube Shorts</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Canal / @Perfil
                </label>
                <input
                  type="text"
                  placeholder="Ex: @studio.achados"
                  value={channelHandle}
                  onChange={(e) => setChannelHandle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Título ou tema do vídeo
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Reels organizador giratório na Shopee"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Publicado em
                </label>
                <input
                  type="date"
                  value={publishedAt}
                  onChange={(e) => setPublishedAt(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
                />
              </div>
            </div>

            {/* Platform-Specific Metrics */}
            <div>
              <p className="text-xs font-medium text-[#1D1D1F] mb-2">
                Métricas de {formatPlatformName(platform)} (você pode salvar com 0 e atualizar depois)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] text-[#6E6E73] mb-1">
                    Visualizações
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={views}
                    onChange={(e) => setViews(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                  />
                </div>

                {platform === 'instagram' && (
                  <div>
                    <label className="block text-[11px] text-[#6E6E73] mb-1">
                      Alcance
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={reach}
                      onChange={(e) => setReach(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-[#6E6E73] mb-1">Curtidas</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={likes}
                    onChange={(e) => setLikes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#6E6E73] mb-1">
                    Comentários
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                  />
                </div>

                {(platform === 'instagram' || platform === 'tiktok') && (
                  <div>
                    <label className="block text-[11px] text-[#6E6E73] mb-1">
                      Compartilhamentos
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={shares}
                      onChange={(e) => setShares(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                    />
                  </div>
                )}

                {platform === 'instagram' && (
                  <div>
                    <label className="block text-[11px] text-[#6E6E73] mb-1">
                      Salvamentos
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={saves}
                      onChange={(e) => setSaves(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                    />
                  </div>
                )}

                {(platform === 'tiktok' || platform === 'youtube') && (
                  <div>
                    <label className="block text-[11px] text-[#6E6E73] mb-1">
                      Duração (s)
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="30"
                      value={durationSeconds}
                      onChange={(e) => setDurationSeconds(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Optional Affiliate Attribution for the Video */}
            <div>
              <p className="text-xs font-medium text-[#1D1D1F] mb-2">
                Retorno de afiliado neste vídeo (opcional)
              </p>
              <div className="grid grid-cols-3 gap-3 max-w-lg">
                <div>
                  <label className="block text-[11px] text-[#6E6E73] mb-1">
                    Cliques Shopee
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={affiliateClicks}
                    onChange={(e) => setAffiliateClicks(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6E73] mb-1">Pedidos</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={affiliateOrders}
                    onChange={(e) => setAffiliateOrders(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6E73] mb-1">
                    Comissão (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={affiliateCommission}
                    onChange={(e) => setAffiliateCommission(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                  />
                </div>
              </div>
            </div>

            {formError && (
              <p className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3 py-2 rounded-lg">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/[0.06]">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] rounded-xl hover:bg-[#F5F5F7]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-60 rounded-xl"
              >
                {saving
                  ? 'Salvando...'
                  : editingVideo
                    ? 'Salvar atualização'
                    : 'Salvar vídeo no rastreio'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-black/[0.06] rounded-xl">
            {(['all', 'instagram', 'tiktok', 'youtube', 'facebook'] as const).map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatformFilter(plat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  platformFilter === plat
                    ? 'bg-[#1D1D1F] text-white'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {plat === 'all' ? 'Todas as redes' : formatPlatformName(plat)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-white border border-black/[0.06] rounded-xl">
            {(
              [
                { key: 'all', label: 'Todos' },
                { key: 'good', label: 'Bons' },
                { key: 'average', label: 'Na média' },
                { key: 'low', label: 'Abaixo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setTierFilter(opt.key)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  tierFilter === opt.key
                    ? 'bg-[#F5F5F7] text-[#1D1D1F]'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar título ou @perfil..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-black/[0.08] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/25"
          />
        </div>
      </div>

      {/* Organized Platform Video Tables */}
      {loading ? (
        <div className="h-48 bg-white rounded-2xl border border-black/[0.06] animate-pulse" />
      ) : visiblePlatforms.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-12 text-center space-y-2">
          <Film className="w-8 h-8 text-[#86868B] mx-auto" />
          <p className="text-sm font-medium text-[#1D1D1F]">
            Nenhum vídeo encontrado com esses filtros
          </p>
          <p className="text-xs text-[#6E6E73]">
            Cole o link de um vídeo acima para identificar o canal e acompanhar o desempenho individual.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {visiblePlatforms.map((plat) => {
            const platVideos = filteredVideos.filter((v) => v.platform === plat);
            if (platVideos.length === 0) return null;

            const avgViews = platVideos[0]?.platform_avg_views ?? 0;

            return (
              <div
                key={plat}
                className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-black/[0.06] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#1D1D1F]">
                      {formatPlatformName(plat)}
                    </h3>
                    <p className="text-xs text-[#6E6E73] tabular-nums">
                      {platVideos.length} conteúdos · Média da plataforma:{' '}
                      {formatNumber(avgViews)} views por vídeo
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                        <th className="py-3 px-6 font-medium">Conteúdo / Canal</th>
                        <th className="py-3 px-3 font-medium text-right">Views</th>
                        {plat === 'instagram' && (
                          <>
                            <th className="py-3 px-3 font-medium text-right">Alcance</th>
                            <th className="py-3 px-3 font-medium text-right">Curtidas</th>
                            <th className="py-3 px-3 font-medium text-right">Salvam.</th>
                          </>
                        )}
                        {plat === 'tiktok' && (
                          <>
                            <th className="py-3 px-3 font-medium text-right">Curtidas</th>
                            <th className="py-3 px-3 font-medium text-right">Compart.</th>
                            <th className="py-3 px-3 font-medium text-right">Engaj.</th>
                          </>
                        )}
                        {(plat === 'youtube' || plat === 'facebook') && (
                          <>
                            <th className="py-3 px-3 font-medium text-right">Curtidas</th>
                            <th className="py-3 px-3 font-medium text-right">Coment.</th>
                            <th className="py-3 px-3 font-medium text-right">Engaj.</th>
                          </>
                        )}
                        <th className="py-3 px-3 font-medium text-right">Afiliado</th>
                        <th className="py-3 px-4 font-medium">Avaliação</th>
                        <th className="py-3 px-6 font-medium text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05] text-sm">
                      {platVideos.map((v) => {
                        const safeHref = safeExternalUrl(v.url);
                        return (
                          <tr
                            key={v.id}
                            className="hover:bg-[#F5F5F7]/45 transition-colors align-middle"
                          >
                            <td className="py-3.5 px-6 max-w-sm">
                              <div className="flex items-center gap-3">
                                <VideoThumbnail
                                  platform={v.platform}
                                  thumbnailUrl={v.thumbnail_url}
                                  title={v.title}
                                />
                                <div className="min-w-0">
                                  <div className="font-medium text-[#1D1D1F] leading-snug line-clamp-2">
                                    {v.title}
                                  </div>
                                  <div className="text-xs text-[#6E6E73] mt-0.5 tabular-nums truncate">
                                    {formatContentTypeLabel(v.content_type)}
                                    {v.channel_handle ? ` · ${v.channel_handle}` : ''}
                                    {` · ${formatDateBR(v.published_at)}`}
                                    {v.is_demo === 1 ? ' · Demo' : ''}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-3 text-right tabular-nums font-semibold text-[#1D1D1F]">
                              {formatNumber(v.views)}
                            </td>

                            {plat === 'instagram' && (
                              <>
                                <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                                  {formatNumber(v.reach)}
                                </td>
                                <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                                  {formatNumber(v.likes)}
                                </td>
                                <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                                  {formatNumber(v.saves)}
                                </td>
                              </>
                            )}

                            {plat === 'tiktok' && (
                              <>
                                <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                                  {formatNumber(v.likes)}
                                </td>
                                <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                                  {formatNumber(v.shares)}
                                </td>
                                <td className="py-3.5 px-3 text-right tabular-nums font-medium">
                                  {v.engagement_rate.toFixed(1).replace('.', ',')}%
                                </td>
                              </>
                            )}

                            {(plat === 'youtube' || plat === 'facebook') && (
                              <>
                                <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                                  {formatNumber(v.likes)}
                                </td>
                                <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                                  {formatNumber(v.comments)}
                                </td>
                                <td className="py-3.5 px-3 text-right tabular-nums font-medium">
                                  {v.engagement_rate.toFixed(1).replace('.', ',')}%
                                </td>
                              </>
                            )}

                            <td className="py-3.5 px-3 text-right tabular-nums text-xs">
                              {v.affiliate_clicks > 0 || v.affiliate_orders > 0 ? (
                                <div>
                                  <div className="font-medium text-[#16A34A]">
                                    {formatCurrencyBRL(v.affiliate_commission)}
                                  </div>
                                  <div className="text-[#6E6E73]">
                                    {formatNumber(v.affiliate_clicks)} clq ·{' '}
                                    {formatNumber(v.affiliate_orders)} ped
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[#86868B]">—</span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 min-w-[210px]">
                              <PerformanceVerdictBadge
                                tier={v.performance_tier}
                                reason={v.performance_reason}
                              />
                            </td>

                            <td className="py-3.5 px-6 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {safeHref && (
                                  <a
                                    href={safeHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-1.5 rounded-lg text-[#86868B] hover:text-[#0071E3] hover:bg-[#0071E3]/10 transition-colors"
                                    title="Abrir link original"
                                    aria-label={`Abrir link de ${v.title}`}
                                  >
                                    <ExternalLink className="w-4 h-4" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditVideo(v)}
                                  className="p-1.5 rounded-lg text-[#86868B] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
                                  title="Atualizar métricas do vídeo"
                                  aria-label={`Atualizar ${v.title}`}
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(v.id)}
                                  className="p-1.5 rounded-lg text-[#86868B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors"
                                  title="Remover vídeo"
                                  aria-label={`Remover ${v.title}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
