import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileBarChart2, Sparkles } from 'lucide-react';
import type { StudioReportResponse, StudioReportType } from '../../shared/types.ts';
import { fetchStudioReport } from '../services/api.ts';
import { formatDateTimeBR, formatPercent } from '../utils/format.ts';

interface ReportsSectionProps {
  initialType?: StudioReportType;
  onNavigateAiReports: () => void;
}

const REPORT_TYPES: Array<{ id: StudioReportType; label: string }> = [
  { id: 'daily', label: 'Diário' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'monthly', label: 'Mensal' },
  { id: 'platform', label: 'Por plataforma' },
  { id: 'product', label: 'Por produto' },
  { id: 'content', label: 'Por conteúdo' },
  { id: 'commercial', label: 'Comercial' },
];

export const ReportsSection: React.FC<ReportsSectionProps> = ({
  initialType = 'weekly',
  onNavigateAiReports,
}) => {
  const [reportType, setReportType] = useState<StudioReportType>(initialType);
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<StudioReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchStudioReport(reportType, days);
      setReport(res);
    } finally {
      setLoading(false);
    }
  }, [reportType, days]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = () => {
    if (!report || report.rows.length === 0) return;
    const headers = report.columns.map((c) => c.label).join(';');
    const lines = report.rows.map((row) =>
      report.columns
        .map((col) => `"${String(row[col.key] ?? '').replace(/"/g, '""')}"`)
        .join(';')
    );
    const csv = [headers, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studio-os-relatorio-${report.reportType}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-enter">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[#1D1D1F]">Central de Relatórios</h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Consolidação diária, semanal, mensal, por canal, produto, conteúdo e comercial.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={onNavigateAiReports}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#F5F5F7] hover:bg-black/[0.07] text-[#1D1D1F] rounded-xl"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0071E3]" />
              <span>Interpretar com IA</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report || report.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D1D1F] hover:bg-[#333336] disabled:opacity-40 rounded-xl"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/[0.05]">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl">
            {REPORT_TYPES.map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => setReportType(rt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  reportType === rt.id
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>

          {(reportType === 'platform' || reportType === 'commercial') && (
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="px-3 py-1.5 text-xs bg-white border border-black/[0.08] rounded-xl"
            >
              <option value={7}>Últimos 7 dias</option>
              <option value={30}>Últimos 30 dias</option>
              <option value={90}>Últimos 90 dias</option>
            </select>
          )}
        </div>
      </div>

      {loading || !report ? (
        <div className="h-44 bg-white rounded-2xl border border-black/[0.06] animate-pulse" />
      ) : (
        <>
          {/* Highlights */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {report.highlights.map((h) => (
              <div
                key={h.label}
                className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-1"
              >
                <div className="text-xs text-[#6E6E73]">{h.label}</div>
                <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums font-display">
                  {h.value}
                </div>
                <div
                  className={`text-[11px] font-medium tabular-nums ${
                    h.changePercent === null
                      ? 'text-[#86868B]'
                      : h.changePercent >= 0
                        ? 'text-[#16A34A]'
                        : 'text-[#DC2626]'
                  }`}
                >
                  {h.changePercent === null
                    ? 'Sem base anterior'
                    : `${formatPercent(h.changePercent)} vs período anterior`}
                </div>
              </div>
            ))}
          </div>

          {/* Data Table */}
          <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
            <div className="px-6 py-4 border-b border-black/[0.06] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#1D1D1F]">
                  Detalhamento · {report.periodLabel}
                </h3>
                <p className="text-xs text-[#6E6E73]">{report.notes}</p>
              </div>
              <span className="text-[11px] text-[#86868B] tabular-nums">
                Gerado em {formatDateTimeBR(report.generatedAt)}
              </span>
            </div>

            {report.rows.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <FileBarChart2 className="w-8 h-8 text-[#86868B] mx-auto" />
                <p className="text-sm font-medium text-[#1D1D1F]">
                  Sem registros para compor este relatório
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                      {report.columns.map((col) => (
                        <th
                          key={col.key}
                          className={`py-3 px-6 font-medium ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {report.rows.map((row, i) => (
                      <tr key={i} className="hover:bg-[#F5F5F7]/45">
                        {report.columns.map((col) => (
                          <td
                            key={col.key}
                            className={`py-3 px-6 tabular-nums ${
                              col.align === 'right' ? 'text-right' : 'text-left font-medium'
                            }`}
                          >
                            {String(row[col.key] ?? '—')}
                          </td>
                        ))}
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
