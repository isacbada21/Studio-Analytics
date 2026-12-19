import React, { useEffect, useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ContentVideoRecord,
  DashboardResponse,
  HistoryGranularity,
  HistoryResponse,
  MetricRecord,
  PlatformId,
  VideoPlatformId,
} from '../../shared/types.ts';
import {
  fetchContentVideos,
  fetchHistory,
  fetchMetrics,
  removeMetric,
} from '../services/api.ts';
import {
  formatCompactNumber,
  formatContentTypeLabel,
  formatCurrencyBRL,
  formatDateBR,
  formatNumber,
  formatPlatformName,
  formatSourceLabel,
  PLATFORM_COLORS,
  safeExternalUrl,
} from '../utils/format.ts';
import { PerformanceVerdictBadge, VideoThumbnail } from './VideoTrackerSection.tsx';
import { SocialChannelPanel } from './SocialChannelPanel.tsx';

interface PlatformViewProps {
  platform: PlatformId;
  dashboard: DashboardResponse;
  onAddMetric: (platform: PlatformId) => void;
  onNavigateVideos: () => void;
  onNavigateProducts?: () => void;
  onDataChanged: () => void;
}

export const PlatformView: React.FC<PlatformViewProps> = ({
  platform,
  dashboard,
  onAddMetric,
  onNavigateVideos,
  onNavigateProducts,
  onDataChanged,
}) => {
  const [granularity, setGranularity] = useState<HistoryGranularity>('daily');
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [records, setRecords] = useState<MetricRecord[]>([]);
  const [platformVideos, setPlatformVideos] = useState<ContentVideoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const videosPromise =
      platform === 'shopee'
        ? Promise.resolve({ count: 0, videos: [] as ContentVideoRecord[] })
        : fetchContentVideos(platform as VideoPlatformId);

    Promise.all([
      fetchHistory({ granularity, platform, days: granularity === 'monthly' ? 365 : 60 }),
      fetchMetrics({ platform, limit: 25 }),
      videosPromise,
    ])
      .then(([histRes, metRes, vidRes]) => {
        if (!active) return;
        setHistory(histRes);
        setRecords(metRes.metrics);
        setPlatformVideos(vidRes.videos);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [platform, granularity, dashboard.lastUpdatedAt]);

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await removeMetric(id);
      onDataChanged();
    } finally {
      setDeletingId(null);
    }
  };

  const accentColor = PLATFORM_COLORS[platform];
  const primaryChartKey = platform === 'shopee' ? 'commission' : 'views';
  const primaryChartLabel =
    platform === 'shopee' ? 'Comissões (R$)' : 'Visualizações';

  const renderPlatformCards = () => {
    if (platform === 'instagram') {
      const ig = dashboard.platforms.instagram;
      return [
        { label: 'Seguidores', value: formatNumber(ig.followers) },
        { label: 'Novos seguidores', value: formatNumber(ig.new_followers) },
        { label: 'Alcance', value: formatNumber(ig.reach) },
        { label: 'Visualizações', value: formatNumber(ig.views) },
        { label: 'Curtidas', value: formatNumber(ig.likes) },
        { label: 'Comentários', value: formatNumber(ig.comments) },
      ];
    }
    if (platform === 'tiktok') {
      const tt = dashboard.platforms.tiktok;
      return [
        { label: 'Seguidores', value: formatNumber(tt.followers) },
        { label: 'Novos seguidores', value: formatNumber(tt.new_followers) },
        { label: 'Visualizações', value: formatNumber(tt.views) },
        { label: 'Curtidas', value: formatNumber(tt.likes) },
        { label: 'Compartilhamentos', value: formatNumber(tt.shares) },
        {
          label: 'Média / vídeo',
          value: `${formatNumber(tt.avg_views_per_video)} views · ${tt.engagement_rate
            .toFixed(1)
            .replace('.', ',')}% eng.`,
        },
      ];
    }
    if (platform === 'youtube') {
      const yt = dashboard.platforms.youtube;
      return [
        { label: 'Inscritos', value: formatNumber(yt.subscribers) },
        { label: 'Novos inscritos', value: formatNumber(yt.new_subscribers) },
        { label: 'Visualizações', value: formatNumber(yt.views) },
        { label: 'Curtidas', value: formatNumber(yt.likes) },
        { label: 'Vídeos publicados', value: formatNumber(yt.videos_published) },
        { label: 'Comentários', value: formatNumber(yt.comments) },
      ];
    }
    if (platform === 'facebook') {
      const fb = dashboard.platforms.facebook;
      return [
        { label: 'Seguidores', value: formatNumber(fb.followers) },
        { label: 'Novos seguidores', value: formatNumber(fb.new_followers) },
        { label: 'Alcance', value: formatNumber(fb.reach) },
        { label: 'Visualizações', value: formatNumber(fb.views) },
        { label: 'Curtidas', value: formatNumber(fb.likes) },
        { label: 'Compartilhamentos', value: formatNumber(fb.shares) },
      ];
    }
    const sp = dashboard.platforms.shopee;
    return [
      { label: 'Cliques', value: formatNumber(sp.clicks) },
      { label: 'Pedidos', value: formatNumber(sp.orders) },
      { label: 'Produtos vendidos', value: formatNumber(sp.products_sold) },
      { label: 'Comissão', value: formatCurrencyBRL(sp.commission) },
      { label: 'Receita gerada', value: formatCurrencyBRL(sp.revenue) },
      {
        label: 'Conversão · Comissão / pedido',
        value: `${sp.conversion_rate.toFixed(2).replace('.', ',')}% · ${formatCurrencyBRL(
          sp.avg_commission_per_order
        )}`,
      },
    ];
  };

  const cards = renderPlatformCards();

  return (
    <div className="space-y-6 animate-enter">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white rounded-2xl border border-black/[0.06] p-6">
        <div>
          <h2 className="text-xl font-semibold text-[#1D1D1F]">
            {platform === 'shopee'
              ? 'Dashboard de vendas — Shopee Afiliados'
              : formatPlatformName(platform)}
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5">
            {platform === 'shopee'
              ? 'Vendas, faturamento, comissões, pedidos e conversões · Dados persistidos no SQLite'
              : 'Acompanhamento individual no período selecionado · Dados persistidos no SQLite'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {platform === 'shopee' && onNavigateProducts && (
            <button
              type="button"
              onClick={onNavigateProducts}
              className="text-xs font-medium text-[#0071E3] hover:underline whitespace-nowrap"
            >
              Inteligência de produtos
            </button>
          )}
          <button
            type="button"
            onClick={() => onAddMetric(platform)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar {formatPlatformName(platform)}</span>
          </button>
        </div>
      </div>

      {/* Connected Channel & API Panel (Instagram, TikTok, YouTube, Facebook) */}
      {platform !== 'shopee' && (
        <SocialChannelPanel
          platform={platform as VideoPlatformId}
          onDataChanged={onDataChanged}
        />
      )}

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-2"
          >
            <div className="text-[13px] font-medium text-[#6E6E73]">{card.label}</div>
            <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Platform Historical Chart */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#1D1D1F]">
              Evolução de {primaryChartLabel.toLowerCase()} — {formatPlatformName(platform)}
            </h3>
            <p className="text-xs text-[#6E6E73]">
              Histórico {granularity === 'daily' ? 'diário' : granularity === 'weekly' ? 'semanal' : 'mensal'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl self-start sm:self-auto">
            {(
              [
                { key: 'daily', label: 'Diário' },
                { key: 'weekly', label: 'Semanal' },
                { key: 'monthly', label: 'Mensal' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setGranularity(opt.key)}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  granularity === opt.key
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[260px] w-full">
          {loading ? (
            <div className="h-full w-full rounded-xl bg-[#F5F5F7] animate-pulse" />
          ) : !history || history.series.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-[#6E6E73]">
              Sem registros suficientes para exibir o gráfico desta plataforma.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={history.series}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={`grad-${platform}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={accentColor} stopOpacity={0.18} />
                    <stop offset="95%" stopColor={accentColor} stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(0,0,0,0.06)"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#6E6E73' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#6E6E73' }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  tickFormatter={(v: number) =>
                    platform === 'shopee' ? `R$${v}` : formatCompactNumber(v)
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid rgba(0,0,0,0.08)',
                    borderRadius: '12px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [
                    platform === 'shopee'
                      ? formatCurrencyBRL(Number(value ?? 0))
                      : formatNumber(Number(value ?? 0)),
                    primaryChartLabel,
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey={primaryChartKey}
                  stroke={accentColor}
                  strokeWidth={2.2}
                  fill={`url(#grad-${platform})`}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Per-Video Performance Table (Instagram, TikTok, YouTube) */}
      {platform !== 'shopee' && (
        <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
          <div className="px-6 py-4 border-b border-black/[0.06] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                Desempenho por vídeo / conteúdo ({formatPlatformName(platform)})
              </h3>
              <p className="text-xs text-[#6E6E73]">
                Comparação individual com a média de {formatPlatformName(platform)} para identificar o que funcionou melhor
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateVideos}
              className="text-xs font-medium text-[#0071E3] hover:underline whitespace-nowrap self-start sm:self-auto"
            >
              Colar link ou gerenciar vídeos
            </button>
          </div>
          {platformVideos.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#6E6E73]">
              Nenhum vídeo registrado nesta rede ainda. Acesse &quot;Vídeos&quot; e cole o link para rastrear.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                    <th className="py-3 px-6 font-medium">Conteúdo</th>
                    <th className="py-3 px-3 font-medium text-right">Views</th>
                    {platform === 'instagram' && (
                      <>
                        <th className="py-3 px-3 font-medium text-right">Alcance</th>
                        <th className="py-3 px-3 font-medium text-right">Curtidas</th>
                        <th className="py-3 px-3 font-medium text-right">Salvam.</th>
                      </>
                    )}
                    {platform === 'tiktok' && (
                      <>
                        <th className="py-3 px-3 font-medium text-right">Curtidas</th>
                        <th className="py-3 px-3 font-medium text-right">Compart.</th>
                        <th className="py-3 px-3 font-medium text-right">Engaj.</th>
                      </>
                    )}
                    {(platform === 'youtube' || platform === 'facebook') && (
                      <>
                        <th className="py-3 px-3 font-medium text-right">Curtidas</th>
                        <th className="py-3 px-3 font-medium text-right">Coment.</th>
                        <th className="py-3 px-3 font-medium text-right">Engaj.</th>
                      </>
                    )}
                    <th className="py-3 px-6 font-medium">Avaliação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] text-sm">
                  {platformVideos.map((v) => {
                    const safeHref = safeExternalUrl(v.url);
                    return (
                      <tr key={v.id} className="hover:bg-[#F5F5F7]/50 transition-colors">
                        <td className="py-3 px-6">
                          <div className="flex items-center gap-3">
                            <VideoThumbnail
                              platform={v.platform}
                              thumbnailUrl={v.thumbnail_url}
                              title={v.title}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-medium text-[#1D1D1F]">
                                <span className="truncate">{v.title}</span>
                                {safeHref && (
                                  <a
                                    href={safeHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#86868B] hover:text-[#0071E3] shrink-0"
                                    title="Abrir link"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                              <div className="text-xs text-[#6E6E73] tabular-nums">
                                {formatContentTypeLabel(v.content_type)}
                                {v.channel_handle ? ` · ${v.channel_handle}` : ''}
                                {` · ${formatDateBR(v.published_at)}`}
                                {v.is_demo === 1 ? ' · Demo' : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold">
                          {formatNumber(v.views)}
                        </td>
                        {platform === 'instagram' && (
                          <>
                            <td className="py-3 px-3 text-right tabular-nums text-[#6E6E73]">
                              {formatNumber(v.reach)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#6E6E73]">
                              {formatNumber(v.likes)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#6E6E73]">
                              {formatNumber(v.saves)}
                            </td>
                          </>
                        )}
                        {platform === 'tiktok' && (
                          <>
                            <td className="py-3 px-3 text-right tabular-nums text-[#6E6E73]">
                              {formatNumber(v.likes)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#6E6E73]">
                              {formatNumber(v.shares)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-medium">
                              {v.engagement_rate.toFixed(1).replace('.', ',')}%
                            </td>
                          </>
                        )}
                        {(platform === 'youtube' || platform === 'facebook') && (
                          <>
                            <td className="py-3 px-3 text-right tabular-nums text-[#6E6E73]">
                              {formatNumber(v.likes)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#6E6E73]">
                              {formatNumber(v.comments)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-medium">
                              {v.engagement_rate.toFixed(1).replace('.', ',')}%
                            </td>
                          </>
                        )}
                        <td className="py-3 px-6">
                          <PerformanceVerdictBadge
                            tier={v.performance_tier}
                            reason={v.performance_reason}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Persisted Snapshot Records Table */}
      <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#1D1D1F]">
              Registros salvos ({formatPlatformName(platform)})
            </h3>
            <p className="text-xs text-[#6E6E73]">
              Últimos lançamentos persistidos com data e origem
            </p>
          </div>
        </div>

        {records.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6E6E73]">
            Nenhum registro salvo para esta plataforma. Clique em &quot;Registrar{' '}
            {formatPlatformName(platform)}&quot; para adicionar o primeiro.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                  <th className="py-3 px-6 font-medium">Data</th>
                  <th className="py-3 px-4 font-medium">Origem</th>
                  {platform === 'shopee' ? (
                    <>
                      <th className="py-3 px-4 font-medium text-right">Cliques</th>
                      <th className="py-3 px-4 font-medium text-right">Pedidos</th>
                      <th className="py-3 px-4 font-medium text-right">Comissão</th>
                      <th className="py-3 px-4 font-medium text-right">Receita</th>
                    </>
                  ) : (
                    <>
                      <th className="py-3 px-4 font-medium text-right">
                        {platform === 'youtube' ? 'Inscritos' : 'Seguidores'}
                      </th>
                      <th className="py-3 px-4 font-medium text-right">Visualizações</th>
                      <th className="py-3 px-4 font-medium text-right">Curtidas</th>
                      <th className="py-3 px-4 font-medium text-right">
                        {platform === 'tiktok'
                          ? 'Compart.'
                          : platform === 'instagram' || platform === 'facebook'
                            ? 'Alcance'
                            : 'Vídeos'}
                      </th>
                    </>
                  )}
                  <th className="py-3 px-6 font-medium text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] text-sm">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#F5F5F7]/50 transition-colors">
                    <td className="py-3 px-6 tabular-nums font-medium text-[#1D1D1F]">
                      {formatDateBR(rec.recorded_at)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6E6E73]">
                      {formatSourceLabel(rec.source)}
                    </td>
                    {platform === 'shopee' ? (
                      <>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatNumber(rec.clicks)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatNumber(rec.orders)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium text-[#16A34A]">
                          {formatCurrencyBRL(rec.commission)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatCurrencyBRL(rec.revenue)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatNumber(rec.followers)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium">
                          {formatNumber(rec.views)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatNumber(rec.likes)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {platform === 'tiktok'
                            ? formatNumber(rec.shares)
                            : platform === 'instagram' || platform === 'facebook'
                              ? formatNumber(rec.reach)
                              : formatNumber(rec.posts_count)}
                        </td>
                      </>
                    )}
                    <td className="py-3 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(rec.id)}
                        disabled={deletingId === rec.id}
                        className="p-1.5 rounded-lg text-[#86868B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors"
                        title="Remover registro"
                        aria-label={`Remover registro de ${formatDateBR(rec.recorded_at)}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
