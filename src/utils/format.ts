import type { PlatformId } from '../../shared/types.ts';

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR').format(Math.round(value));
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (value >= 10_000) {
    return `${(value / 1_000).toFixed(1).replace('.', ',')} mil`;
  }
  return formatNumber(value);
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPercent(value: number | null): string {
  if (value === null) return 'Sem base anterior';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1).replace('.', ',')}%`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeBR(isoTimestamp: string | null): string {
  if (!isoTimestamp) return 'Nunca atualizado';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatSourceLabel(source: string | null): string {
  switch (source) {
    case 'manual':
      return 'Atualização manual';
    case 'opencode-api':
      return 'API OpenCode';
    case 'demo':
      return 'Demonstração';
    case 'ai':
      return 'Inteligência Artificial';
    case 'mining':
      return 'Mineração';
    default:
      return source ?? 'Sistema';
  }
}

export function formatPlatformName(platform: PlatformId | 'all'): string {
  switch (platform) {
    case 'instagram':
      return 'Instagram';
    case 'tiktok':
      return 'TikTok';
    case 'youtube':
      return 'YouTube';
    case 'facebook':
      return 'Facebook';
    case 'shopee':
      return 'Shopee';
    case 'all':
      return 'Todas as plataformas';
  }
}

export const PLATFORM_COLORS: Record<PlatformId, string> = {
  instagram: '#E1306C',
  tiktok: '#1D1D1F',
  youtube: '#FF0033',
  facebook: '#1877F2',
  shopee: '#EE4D2D',
};

export function formatContentTypeLabel(type: string): string {
  switch (type) {
    case 'reel':
      return 'Reels';
    case 'post':
      return 'Post';
    case 'tiktok':
      return 'TikTok';
    case 'youtube_short':
      return 'Shorts';
    case 'youtube_video':
      return 'Vídeo';
    default:
      return 'Conteúdo';
  }
}

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

