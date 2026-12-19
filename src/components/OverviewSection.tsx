import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DashboardResponse,
  GrowthIndicator,
  HistoryGranularity,
  HistoryResponse,
  PlatformId,
} from '../../shared/types.ts';
import { fetchHistory } from '../services/api.ts';
import {
  formatCompactNumber,
  formatCurrencyBRL,
  formatDateTimeBR,
  formatNumber,
  formatPercent,
  formatPlatformName,
  formatSourceLabel,
} from '../utils/format.ts';

interface OverviewSectionProps {
  dashboard: DashboardResponse;
  onSelectPlatform: (platform: PlatformId) => void;
  onNavigateGoals: () => void;
  onNavigatePage?: (
    page:
      | 'products-catalog'
      | 'content-ideas'
      | 'agent-tasks'
      | 'ai-config'
      | 'ai-center'
      | 'integrations-history'
  ) => void;
}

type ChartMetricKey = 'views' | 'followers' | 'likes' | 'clicks' | 'commission';

const METRIC_OPTIONS: Array<{ key: ChartMetricKey; label: string; isCurrency?: boolean }> = [
  { key: 'views', label: 'Visualizações' },
  { key: 'followers', label: 'Seguidores' },
  { key: 'likes', label: 'Curtidas' },
  { key: 'clicks', label: 'Cliques' },
  { key: 'commission', label: 'Comissões', isCurrency: true },
];

const GRANULARITY_OPTIONS: Array<{ key: HistoryGranularity; label: string }> = [
  { key: 'daily', label: 'Diário' },
  { key: 'weekly', label: 'Semanal' },
  { key: 'monthly', label: 'Mensal' },
];

function TrendDisplay({ indicator }: { indicator: GrowthIndicator }) {
  if (indicator.percentChange === null) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-[#6E6E73]">
        <Minus className="w-3.5 h-3.5" />
        <span>Sem base anterior</span>
      </span>
    );
  }

  const isUp = indicator.trend === 'up';
  const isDown = indicator.trend === 'down';

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium tabular-nums ${
        isUp ? 'text-[#16A34A]' : isDown ? 'text-[#DC2626]' : 'text-[#6E6E73]'
      }`}
    >
      {isUp ? (
        <TrendingUp className="w-3.5 h-3.5" />
      ) : isDown ? (
        <TrendingDown className="w-3.5 h-3.5" />
      ) : (
        <Minus className="w-3.5 h-3.5" />
      )}
      <span>{formatPercent(indicator.percentChange)}</span>
      <span className="text-[#86868B] font-normal">vs período anterior</span>
    </span>
  );
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  dashboard,
  onSelectPlatform,
  onNavigateGoals,
  onNavigatePage,
}) => {
  const [chartMetric, setChartMetric] = useState<ChartMetricKey>('views');
  const [granularity, setGranularity] = useState<HistoryGranularity>('daily');
  const [chartPlatform, setChartPlatform] = useState<PlatformId | 'all'>('all');
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingHistory(true);
    fetchHistory({
      granularity,
      platform: chartPlatform,
      days: granularity === 'monthly' ? 365 : granularity === 'weekly' ? 120 : 45,
    })
      .then((res) => {
        if (active) setHistory(res);
      })
      .catch(() => {
        // handled cleanly via empty chart state
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, [granularity, chartPlatform, dashboard.lastUpdatedAt]);

  const { overview, platforms, platformComparison, goals, operationSummary, recentLogs } =
    dashboard;

  const kpiItems: Array<{
    id: string;
    label: string;
    value: string;
    indicator: GrowthIndicator;
  }> = [
    {
      id: 'total_views',
      label: 'Total de visualizações',
      value: formatNumber(overview.total_views.current),
      indicator: overview.total_views,
    },
    {
      id: 'total_followers',
      label: 'Total de seguidores',
      value: formatNumber(overview.total_followers.current),
      indicator: overview.total_followers,
    },
    {
      id: 'new_followers',
      label: 'Novos seguidores no período',
      value: formatNumber(overview.new_followers.current),
      indicator: overview.new_followers,
    },
    {
      id: 'likes',
      label: 'Curtidas',
      value: formatNumber(overview.likes.current),
      indicator: overview.likes,
    },
    {
      id: 'comments',
      label: 'Comentários',
      value: formatNumber(overview.comments.current),
      indicator: overview.comments,
    },
    {
      id: 'posts_published',
      label: 'Publicações realizadas',
      value: formatNumber(overview.posts_published.current),
      indicator: overview.posts_published,
    },
    {
      id: 'link_clicks',
      label: 'Cliques em links',
      value: formatNumber(overview.link_clicks.current),
      indicator: overview.link_clicks,
    },
    {
      id: 'sales',
      label: 'Vendas (Pedidos)',
      value: formatNumber(overview.sales.current),
      indicator: overview.sales,
    },
    {
      id: 'commissions',
      label: 'Comissões recebidas',
      value: formatCurrencyBRL(overview.commissions.current),
      indicator: overview.commissions,
    },
  ];

  const activeMetricConfig = METRIC_OPTIONS.find((m) => m.key === chartMetric)!;

  return (
    <div className="space-y-6 animate-enter">
      {/* STUDIO OS Operation Summary Bar */}
      {operationSummary && (
        <section
          aria-label="Resumo da operação"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <button
            type="button"
            onClick={() => onNavigatePage?.('products-catalog')}
            className="text-left bg-white rounded-2xl border border-black/[0.06] px-4 py-3.5 hover:border-black/[0.14] transition-colors"
          >
            <div className="text-[11px] font-medium text-[#6E6E73]">Produtos ativos</div>
            <div className="text-xl font-semibold text-[#1D1D1F] tabular-nums mt-0.5 font-display">
              {formatNumber(operationSummary.active_products)}
            </div>
            <div className="text-[11px] text-[#86868B]">Catálogo de afiliados</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePage?.('content-ideas')}
            className="text-left bg-white rounded-2xl border border-black/[0.06] px-4 py-3.5 hover:border-black/[0.14] transition-colors"
          >
            <div className="text-[11px] font-medium text-[#6E6E73]">Pipeline de conteúdo</div>
            <div className="text-xl font-semibold text-[#1D1D1F] tabular-nums mt-0.5 font-display">
              {formatNumber(operationSummary.published_contents)}{' '}
              <span className="text-xs font-normal text-[#6E6E73]">
                / {formatNumber(operationSummary.pipeline_items)}
              </span>
            </div>
            <div className="text-[11px] text-[#86868B]">Publicados / total na esteira</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePage?.('agent-tasks')}
            className="text-left bg-white rounded-2xl border border-black/[0.06] px-4 py-3.5 hover:border-black/[0.14] transition-colors"
          >
            <div className="text-[11px] font-medium text-[#6E6E73]">Tarefas OpenCode</div>
            <div className="text-xl font-semibold text-[#1D1D1F] tabular-nums mt-0.5 font-display">
              {formatNumber(operationSummary.pending_agent_tasks)}
            </div>
            <div className="text-[11px] text-[#86868B]">Pendentes ou aguardando aprovação</div>
          </button>

          <button
            type="button"
            onClick={() =>
              onNavigatePage?.(
                operationSummary.ai_status === 'not_configured' ? 'ai-config' : 'ai-center'
              )
            }
            className="text-left bg-white rounded-2xl border border-black/[0.06] px-4 py-3.5 hover:border-black/[0.14] transition-colors"
          >
            <div className="text-[11px] font-medium text-[#6E6E73]">Central de IA</div>
            <div
              className={`text-sm font-semibold mt-1 ${
                operationSummary.ai_status === 'connected'
                  ? 'text-[#16A34A]'
                  : operationSummary.ai_status === 'error'
                    ? 'text-[#DC2626]'
                    : 'text-[#B45309]'
              }`}
            >
              {operationSummary.ai_status === 'connected'
                ? 'NVIDIA API conectada'
                : operationSummary.ai_status === 'error'
                  ? 'Erro na última chamada'
                  : 'Aguardando API Key'}
            </div>
            <div className="text-[11px] text-[#86868B] mt-0.5">
              {operationSummary.ai_status === 'connected'
                ? 'Análises e memória prontas'
                : 'Configurar na Central de IA'}
            </div>
          </button>
        </section>
      )}

      {/* 9-KPI Overview Grid */}
      <section aria-label="Indicadores gerais">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {kpiItems.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-black/[0.06] p-5 flex flex-col justify-between gap-3 transition-colors hover:border-black/[0.12]"
            >
              <span className="text-[13px] font-medium text-[#6E6E73]">{item.label}</span>
              <div className="text-[28px] leading-tight font-semibold tracking-tight text-[#1D1D1F] tabular-nums font-display">
                {item.value}
              </div>
              <TrendDisplay indicator={item.indicator} />
            </div>
          ))}
        </div>
      </section>

      {/* Main Charts Row */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Evolution Line/Area Chart */}
        <div className="xl:col-span-2 bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col gap-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#1D1D1F]">
                Evolução das métricas
              </h2>
              <p className="text-xs text-[#6E6E73]">
                Série histórica persistida no SQLite ·{' '}
                {formatPlatformName(chartPlatform)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl">
                {METRIC_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setChartMetric(opt.key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      chartMetric === opt.key
                        ? 'bg-white text-[#1D1D1F] shadow-xs'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl">
                {GRANULARITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setGranularity(opt.key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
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
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-black/[0.05] pb-3">
            {(['all', 'instagram', 'tiktok', 'youtube', 'facebook', 'shopee'] as const).map(
              (plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setChartPlatform(plat)}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    chartPlatform === plat
                      ? 'bg-[#1D1D1F] text-white'
                      : 'text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
                  }`}
                >
                  {plat === 'all' ? 'Todas' : formatPlatformName(plat)}
                </button>
              )
            )}
          </div>

          <div className="h-[290px] w-full">
            {loadingHistory ? (
              <div className="h-full w-full rounded-xl bg-[#F5F5F7] animate-pulse" />
            ) : !history || history.series.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-sm text-[#6E6E73]">
                <p>Nenhum registro histórico disponível para os filtros selecionados.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={history.series}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="appleBlueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0071E3" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#0071E3" stopOpacity={0.0} />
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
                    minTickGap={20}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6E6E73' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                    tickFormatter={(val: number) =>
                      activeMetricConfig.isCurrency
                        ? `R$${val}`
                        : formatCompactNumber(val)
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
                    formatter={(value) => {
                      const num = Number(value ?? 0);
                      return [
                        activeMetricConfig.isCurrency
                          ? formatCurrencyBRL(num)
                          : formatNumber(num),
                        activeMetricConfig.label,
                      ];
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={chartMetric}
                    stroke="#0071E3"
                    strokeWidth={2.2}
                    fill="url(#appleBlueFill)"
                    activeDot={{ r: 5, fill: '#0071E3', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Vertical Bar Chart: Platform Comparison */}
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#1D1D1F]">
              Comparativo por plataforma
            </h2>
            <p className="text-xs text-[#6E6E73]">
              Visualizações / cliques e engajamento no período
            </p>
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={platformComparison}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(0,0,0,0.06)"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: '#1D1D1F' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#6E6E73' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => formatCompactNumber(v)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid rgba(0,0,0,0.08)',
                    borderRadius: '12px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                    fontSize: '12px',
                  }}
                  formatter={(value, name) => [
                    formatNumber(Number(value ?? 0)),
                    name === 'views' ? 'Visualizações / Cliques' : 'Interações / Pedidos',
                  ]}
                />
                <Bar
                  dataKey="views"
                  name="views"
                  fill="#0071E3"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={36}
                />
                <Bar
                  dataKey="engagement"
                  name="engagement"
                  fill="#1D1D1F"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-between text-xs text-[#6E6E73] pt-2 border-t border-black/[0.05]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0071E3]" />
              Visualizações / Cliques
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#1D1D1F]" />
              Interações / Pedidos
            </span>
          </div>
        </div>
      </section>

      {/* Platforms Summary + Active Goals */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Platform Quick Breakdown */}
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#1D1D1F]">
                Desempenho por canal
              </h2>
              <p className="text-xs text-[#6E6E73]">
                Clique em qualquer canal para ver métricas completas
              </p>
            </div>
          </div>

          <div className="divide-y divide-black/[0.05]">
            <button
              type="button"
              onClick={() => onSelectPlatform('instagram')}
              className="w-full py-3.5 flex items-center justify-between text-left hover:bg-[#F5F5F7]/60 -mx-2 px-2 rounded-xl transition-colors"
            >
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F]">Instagram</div>
                <div className="text-xs text-[#6E6E73] tabular-nums">
                  {formatNumber(platforms.instagram.followers)} seguidores · Alcance{' '}
                  {formatNumber(platforms.instagram.reach)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-[#1D1D1F]">
                    {formatNumber(platforms.instagram.views)} views
                  </div>
                  <div className="text-xs text-[#6E6E73]">
                    {formatNumber(platforms.instagram.likes)} curtidas
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#86868B]" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectPlatform('tiktok')}
              className="w-full py-3.5 flex items-center justify-between text-left hover:bg-[#F5F5F7]/60 -mx-2 px-2 rounded-xl transition-colors"
            >
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F]">TikTok</div>
                <div className="text-xs text-[#6E6E73] tabular-nums">
                  {formatNumber(platforms.tiktok.followers)} seguidores ·{' '}
                  {formatNumber(platforms.tiktok.shares)} compartilhamentos
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-[#1D1D1F]">
                    {formatNumber(platforms.tiktok.views)} views
                  </div>
                  <div className="text-xs text-[#6E6E73]">
                    Engajamento {platforms.tiktok.engagement_rate.toFixed(1).replace('.', ',')}%
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#86868B]" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectPlatform('youtube')}
              className="w-full py-3.5 flex items-center justify-between text-left hover:bg-[#F5F5F7]/60 -mx-2 px-2 rounded-xl transition-colors"
            >
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F]">YouTube</div>
                <div className="text-xs text-[#6E6E73] tabular-nums">
                  {formatNumber(platforms.youtube.subscribers)} inscritos ·{' '}
                  {formatNumber(platforms.youtube.videos_published)} vídeos
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-[#1D1D1F]">
                    {formatNumber(platforms.youtube.views)} views
                  </div>
                  <div className="text-xs text-[#6E6E73]">
                    {formatNumber(platforms.youtube.likes)} curtidas
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#86868B]" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectPlatform('facebook')}
              className="w-full py-3.5 flex items-center justify-between text-left hover:bg-[#F5F5F7]/60 -mx-2 px-2 rounded-xl transition-colors"
            >
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F]">Facebook</div>
                <div className="text-xs text-[#6E6E73] tabular-nums">
                  {formatNumber(platforms.facebook.followers)} seguidores · Alcance{' '}
                  {formatNumber(platforms.facebook.reach)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-[#1D1D1F]">
                    {formatNumber(platforms.facebook.views)} views
                  </div>
                  <div className="text-xs text-[#6E6E73]">
                    {formatNumber(platforms.facebook.likes)} curtidas
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#86868B]" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectPlatform('shopee')}
              className="w-full py-3.5 flex items-center justify-between text-left hover:bg-[#F5F5F7]/60 -mx-2 px-2 rounded-xl transition-colors"
            >
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F]">Shopee Afiliados</div>
                <div className="text-xs text-[#6E6E73] tabular-nums">
                  {formatNumber(platforms.shopee.clicks)} cliques ·{' '}
                  {formatNumber(platforms.shopee.orders)} pedidos
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-[#16A34A]">
                    {formatCurrencyBRL(platforms.shopee.commission)}
                  </div>
                  <div className="text-xs text-[#6E6E73]">
                    Receita {formatCurrencyBRL(platforms.shopee.revenue)}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#86868B]" />
              </div>
            </button>
          </div>
        </div>

        {/* Goals Preview */}
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#1D1D1F]">
                  Metas em acompanhamento
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  Progresso atualizado automaticamente com o banco local
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateGoals}
                className="text-xs font-medium text-[#0071E3] hover:underline whitespace-nowrap"
              >
                Gerenciar metas
              </button>
            </div>

            {goals.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#6E6E73]">
                Nenhuma meta cadastrada ainda.
              </div>
            ) : (
              <div className="space-y-4">
                {goals.slice(0, 4).map((goal) => {
                  const pct = Math.min(
                    100,
                    Math.round((goal.current_value / Math.max(goal.target_value, 1)) * 100)
                  );
                  const completed = goal.status === 'completed' || pct >= 100;

                  return (
                    <div key={goal.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium text-[#1D1D1F] truncate">
                          {goal.title}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-[#6E6E73] shrink-0">
                          {goal.metric_key === 'commission' || goal.metric_key === 'revenue'
                            ? `${formatCurrencyBRL(goal.current_value)} / ${formatCurrencyBRL(goal.target_value)}`
                            : `${formatNumber(goal.current_value)} / ${formatNumber(goal.target_value)}`}{' '}
                          ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#F5F5F7] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            completed ? 'bg-[#16A34A]' : 'bg-[#0071E3]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Recent Activities */}
      <section className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1D1D1F]">Atividades recentes</h2>
            <p className="text-xs text-[#6E6E73]">
              Últimas ações de métricas, produtos, conteúdo, IA e agente OpenCode
            </p>
          </div>
          {onNavigatePage && (
            <button
              type="button"
              onClick={() => onNavigatePage('integrations-history')}
              className="text-xs font-medium text-[#0071E3] hover:underline whitespace-nowrap"
            >
              Ver histórico completo
            </button>
          )}
        </div>

        {recentLogs.length === 0 ? (
          <p className="text-xs text-[#6E6E73]">Nenhuma atividade registrada ainda.</p>
        ) : (
          <div className="divide-y divide-black/[0.05]">
            {recentLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs"
              >
                <div className="text-[#1D1D1F] truncate">{log.summary}</div>
                <div className="text-[#86868B] tabular-nums shrink-0">
                  {formatSourceLabel(log.source)} · {formatDateTimeBR(log.created_at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
