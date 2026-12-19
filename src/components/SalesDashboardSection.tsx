import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, TrendingDown, TrendingUp } from 'lucide-react';
import type { SalesDashboardResponse } from '../../shared/types.ts';
import { fetchSalesDashboard } from '../services/api.ts';
import {
  formatCurrencyBRL,
  formatDateBR,
  formatNumber,
  formatPercent,
} from '../utils/format.ts';

interface SalesDashboardSectionProps {
  onAddShopeeMetric: () => void;
  onNavigateProducts: () => void;
}

export const SalesDashboardSection: React.FC<SalesDashboardSectionProps> = ({
  onAddShopeeMetric,
  onNavigateProducts,
}) => {
  const [preset, setPreset] = useState<'7' | '30' | '90' | 'custom'>('30');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<SalesDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const res =
        preset === 'custom' && fromDate && toDate
          ? await fetchSalesDashboard({ from: fromDate, to: toDate })
          : await fetchSalesDashboard({ days: Number(preset === 'custom' ? 30 : preset) });
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [preset, fromDate, toDate]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const s = data?.summary;
  const cmp = data?.comparison;

  const renderDelta = (val: number | null | undefined) => {
    if (val === null || val === undefined) {
      return <span className="text-[11px] text-[#86868B]">Sem comparação anterior</span>;
    }
    const positive = val >= 0;
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums ${
          positive ? 'text-[#16A34A]' : 'text-[#DC2626]'
        }`}
      >
        {positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
        {formatPercent(val)} vs período anterior
      </span>
    );
  };

  return (
    <div className="space-y-6 animate-enter">
      {/* Header + Period Filters */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1D1D1F]">
            Painel Comercial e Vendas
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5">
            Pedidos, faturamento, comissões, conversão e ranking comercial de produtos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl">
            {(
              [
                { k: '7', label: '7 dias' },
                { k: '30', label: '30 dias' },
                { k: '90', label: '90 dias' },
                { k: 'custom', label: 'Personalizado' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setPreset(opt.k)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  preset === opt.k
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-black/[0.12] rounded-xl tabular-nums"
              />
              <span className="text-xs text-[#86868B]">até</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>
          )}

          <button
            type="button"
            onClick={onAddShopeeMetric}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar vendas</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      {loading || !s ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 bg-white rounded-2xl border border-black/[0.06] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1.5">
              <div className="text-xs text-[#6E6E73]">Comissões acumuladas</div>
              <div className="text-2xl font-semibold text-[#16A34A] tabular-nums font-display">
                {formatCurrencyBRL(s.commission)}
              </div>
              {renderDelta(cmp?.commission_change)}
            </div>

            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1.5">
              <div className="text-xs text-[#6E6E73]">Receita gerada</div>
              <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                {formatCurrencyBRL(s.revenue)}
              </div>
              {renderDelta(cmp?.revenue_change)}
            </div>

            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1.5">
              <div className="text-xs text-[#6E6E73]">Pedidos ({formatNumber(s.products_sold)} itens)</div>
              <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                {formatNumber(s.orders)}
              </div>
              {renderDelta(cmp?.orders_change)}
            </div>

            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1.5">
              <div className="text-xs text-[#6E6E73]">Cliques & Conversão</div>
              <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                {s.conversion_rate.toFixed(2).replace('.', ',')}%
              </div>
              <div className="text-[11px] text-[#6E6E73] tabular-nums">
                {formatNumber(s.clicks)} cliques · Ticket {formatCurrencyBRL(s.avg_ticket)}
              </div>
            </div>
          </div>

          {/* Commission Chart */}
          <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                Evolução de comissões no período
              </h3>
              <p className="text-xs text-[#6E6E73]">
                {data?.from && data?.to
                  ? `${formatDateBR(data.from)} até ${formatDateBR(data.to)}`
                  : 'Série histórica consolidada'}
              </p>
            </div>
            <div className="h-[260px] w-full">
              {data.series.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-[#6E6E73]">
                  Sem registros comerciais no intervalo selecionado.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="salesGreen" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#16A34A" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#16A34A" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.06)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6E6E73' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#6E6E73' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v: number) => `R$${v}`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid rgba(0,0,0,0.08)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [formatCurrencyBRL(Number(value ?? 0)), 'Comissão']}
                    />
                    <Area
                      type="monotone"
                      dataKey="commission"
                      stroke="#16A34A"
                      strokeWidth={2.2}
                      fill="url(#salesGreen)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Best vs Worst Products */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#1D1D1F]">
                    Produtos que mais vendem
                  </h3>
                  <p className="text-xs text-[#6E6E73]">Ordenado por comissão acumulada</p>
                </div>
                <button
                  type="button"
                  onClick={onNavigateProducts}
                  className="text-xs font-medium text-[#0071E3] hover:underline"
                >
                  Ver catálogo
                </button>
              </div>
              {data.topProducts.length === 0 ? (
                <p className="text-xs text-[#6E6E73]">
                  Registre vendas por produto no catálogo para acompanhar o ranking.
                </p>
              ) : (
                <div className="divide-y divide-black/[0.05]">
                  {data.topProducts.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#1D1D1F] truncate">
                          {p.title}
                        </div>
                        <div className="text-xs text-[#6E6E73] tabular-nums">
                          {formatNumber(p.total_orders)} pedidos · {formatNumber(p.total_clicks)}{' '}
                          cliques ({p.conversion_rate.toFixed(1)}%)
                        </div>
                      </div>
                      <div className="text-sm font-semibold text-[#16A34A] tabular-nums shrink-0">
                        {formatCurrencyBRL(p.total_commission)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-[#1D1D1F]">
                  Produtos sem vendas ou baixa conversão
                </h3>
                <p className="text-xs text-[#6E6E73]">
                  Itens ativos para revisar gancho, oferta ou substituir
                </p>
              </div>
              {data.lowPerformingProducts.length === 0 ? (
                <p className="text-xs text-[#6E6E73]">
                  Nenhum produto ativo com baixa conversão detectado.
                </p>
              ) : (
                <div className="divide-y divide-black/[0.05]">
                  {data.lowPerformingProducts.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#1D1D1F] truncate">
                          {p.title}
                        </div>
                        <div className="text-xs text-[#6E6E73] tabular-nums">
                          {formatNumber(p.total_clicks)} cliques · {formatNumber(p.total_orders)}{' '}
                          pedidos
                        </div>
                      </div>
                      <div className="text-xs font-medium text-[#DC2626] tabular-nums shrink-0">
                        {p.conversion_rate.toFixed(1)}% conv.
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
