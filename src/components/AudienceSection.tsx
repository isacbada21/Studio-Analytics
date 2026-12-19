import React, { useEffect, useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';
import type { AudienceOverviewResponse } from '../../shared/types.ts';
import { fetchAudienceOverview } from '../services/api.ts';
import {
  formatContentTypeLabel,
  formatNumber,
  formatPlatformName,
} from '../utils/format.ts';

export const AudienceSection: React.FC = () => {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<AudienceOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchAudienceOverview(days)
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [days]);

  return (
    <div className="space-y-6 animate-enter">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1D1D1F]">
            Clientes e Audiência (Dados Agregados)
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5">
            Engajamento por canal, origem de cliques em afiliados e correlação conteúdo × conversão.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl self-start sm:self-auto">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                days === d
                  ? 'bg-white text-[#1D1D1F] shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              {d} dias
            </button>
          ))}
        </div>
      </div>

      {loading || !data ? (
        <div className="h-44 bg-white rounded-2xl border border-black/[0.06] animate-pulse" />
      ) : (
        <>
          {/* Privacy Notice */}
          <div className="bg-white rounded-2xl border border-black/[0.06] px-5 py-3.5 flex items-start gap-2.5 text-xs text-[#6E6E73]">
            <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
            <span>{data.privacyNotice}</span>
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1">
              <div className="text-xs text-[#6E6E73]">Audiência consolidada</div>
              <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                {formatNumber(data.total_audience)}
              </div>
              <div className="text-xs text-[#16A34A] tabular-nums">
                +{formatNumber(data.audience_growth_period)} no período
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1">
              <div className="text-xs text-[#6E6E73]">Engajamento médio</div>
              <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                {data.avg_engagement_rate.toFixed(2).replace('.', ',')}%
              </div>
              <div className="text-xs text-[#6E6E73] tabular-nums">
                {formatNumber(data.total_interactions)} interações
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1">
              <div className="text-xs text-[#6E6E73]">Cliques em links</div>
              <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                {formatNumber(data.total_affiliate_clicks)}
              </div>
              <div className="text-xs text-[#6E6E73] tabular-nums">
                {formatNumber(data.total_affiliate_orders)} pedidos gerados
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1">
              <div className="text-xs text-[#6E6E73]">Conversão clique → pedido</div>
              <div className="text-2xl font-semibold text-[#0071E3] tabular-nums font-display">
                {data.click_to_order_rate.toFixed(2).replace('.', ',')}%
              </div>
              <div className="text-xs text-[#6E6E73]">Tráfego agregado</div>
            </div>
          </div>

          {/* Channel Audience Table */}
          <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
            <div className="px-6 py-4 border-b border-black/[0.06]">
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                Comportamento da audiência por canal
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                    <th className="py-3 px-6 font-medium">Canal</th>
                    <th className="py-3 px-4 font-medium text-right">Audiência</th>
                    <th className="py-3 px-4 font-medium text-right">Crescimento</th>
                    <th className="py-3 px-4 font-medium text-right">Views</th>
                    <th className="py-3 px-4 font-medium text-right">Taxa engaj.</th>
                    <th className="py-3 px-6 font-medium text-right">Cliques atribuídos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {data.channelBreakdown.map((ch) => (
                    <tr key={ch.platform}>
                      <td className="py-3 px-6 font-medium text-[#1D1D1F]">{ch.label}</td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {formatNumber(ch.audience)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#16A34A]">
                        +{formatNumber(ch.new_audience)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {formatNumber(ch.views)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {ch.engagement_rate.toFixed(2).replace('.', ',')}%
                      </td>
                      <td className="py-3 px-6 text-right tabular-nums font-medium">
                        {formatNumber(ch.affiliate_clicks)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Content Formats Interest */}
          <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
            <div className="px-6 py-4 border-b border-black/[0.06]">
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                Formatos que mais geram interesse e cliques
              </h3>
            </div>
            {data.contentInterests.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6E6E73]">
                <Users className="w-6 h-6 text-[#86868B] mx-auto mb-2" />
                Cadastre vídeos rastreados para correlacionar formatos e cliques de afiliado.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                      <th className="py-3 px-6 font-medium">Rede / Formato</th>
                      <th className="py-3 px-4 font-medium text-right">Conteúdos</th>
                      <th className="py-3 px-4 font-medium text-right">Média de views</th>
                      <th className="py-3 px-4 font-medium text-right">Engajamento</th>
                      <th className="py-3 px-4 font-medium text-right">Cliques</th>
                      <th className="py-3 px-6 font-medium text-right">Pedidos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {data.contentInterests.map((ci) => (
                      <tr key={`${ci.platform}-${ci.content_type}`}>
                        <td className="py-3 px-6 font-medium text-[#1D1D1F]">
                          {formatPlatformName(ci.platform)} · {formatContentTypeLabel(ci.content_type)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatNumber(ci.items_count)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatNumber(ci.avg_views)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {ci.avg_engagement_rate.toFixed(1).replace('.', ',')}%
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatNumber(ci.affiliate_clicks)}
                        </td>
                        <td className="py-3 px-6 text-right tabular-nums font-medium text-[#16A34A]">
                          {formatNumber(ci.affiliate_orders)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
