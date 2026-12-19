import React from 'react';
import { Bot, CheckCircle2, Compass, Lightbulb, Sparkles, X } from 'lucide-react';
import type { AiAnalysisRecord } from '../../shared/types.ts';
import { formatDateTimeBR, formatNumber } from '../utils/format.ts';

interface StructuredAiReportCardProps {
  analysis: AiAnalysisRecord;
  onSendToOpenCode?: (analysis: AiAnalysisRecord) => void;
  onDismiss?: () => void;
  compact?: boolean;
}

function parseBulletItems(raw: string): string[] {
  if (!raw) return [];
  const lines = raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[•\-*]|\d+[.)])\s*/, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .trim()
    )
    .filter(Boolean);

  return lines.length > 0 ? lines : [raw.trim()];
}

export const StructuredAiReportCard: React.FC<StructuredAiReportCardProps> = ({
  analysis,
  onSendToOpenCode,
  onDismiss,
  compact = false,
}) => {
  const facts = parseBulletItems(analysis.confirmed_facts);
  const hypotheses = parseBulletItems(analysis.hypotheses);
  const recommendations = parseBulletItems(analysis.recommendations);

  return (
    <div className="bg-white rounded-2xl border border-black/[0.08] shadow-xs overflow-hidden min-w-0 animate-enter">
      {/* Header */}
      <div className="px-5 py-4 bg-[#F5F5F7]/70 border-b border-black/[0.06] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#0071E3] shrink-0" />
            <h4 className="text-sm font-semibold text-[#1D1D1F] truncate">
              {analysis.prompt_summary}
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#6E6E73] tabular-nums">
            <span>{formatDateTimeBR(analysis.created_at)}</span>
            <span>·</span>
            <span className="font-mono">{analysis.model}</span>
            {analysis.latency_ms > 0 && (
              <>
                <span>·</span>
                <span>{analysis.latency_ms} ms</span>
              </>
            )}
            {analysis.tokens_used > 0 && (
              <>
                <span>·</span>
                <span>{formatNumber(analysis.tokens_used)} tokens</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {analysis.status === 'success' && onSendToOpenCode && (
            <button
              type="button"
              onClick={() => onSendToOpenCode(analysis)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-black/[0.1] hover:border-black/[0.2] text-[#1D1D1F] rounded-xl transition-colors"
            >
              <Bot className="w-3.5 h-3.5 text-[#0071E3]" />
              <span>Enviar plano ao OpenCode</span>
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="p-1.5 text-[#6E6E73] hover:text-[#1D1D1F] bg-white border border-black/[0.08] rounded-xl"
              title="Fechar análise"
              aria-label="Fechar análise"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {analysis.status === 'error' ? (
        <div className="p-5">
          <p className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3.5 py-2.5 rounded-xl break-words">
            {analysis.error_message || 'Falha ao gerar análise.'}
          </p>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 lg:grid-cols-3 gap-4 ${
            compact ? 'p-4' : 'p-5'
          } min-w-0`}
        >
          {/* Fatos Confirmados */}
          <div className="rounded-xl bg-[#F5F5F7]/75 border border-black/[0.05] p-4 space-y-3 min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-[#16A34A]/12 text-[#15803D] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-semibold text-[#1D1D1F]">
                Fatos confirmados
              </span>
            </div>
            <ul className="space-y-2 text-xs text-[#3A3A3C] leading-relaxed">
              {facts.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] mt-1.5 shrink-0" />
                  <span className="break-words min-w-0">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Hipóteses */}
          <div className="rounded-xl bg-[#F5F5F7]/75 border border-black/[0.05] p-4 space-y-3 min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-[#D97706]/12 text-[#B45309] flex items-center justify-center shrink-0">
                <Lightbulb className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-semibold text-[#1D1D1F]">
                Hipóteses
              </span>
            </div>
            <ul className="space-y-2 text-xs text-[#3A3A3C] leading-relaxed">
              {hypotheses.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D97706] mt-1.5 shrink-0" />
                  <span className="break-words min-w-0">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Recomendações Práticas */}
          <div className="rounded-xl bg-[#0071E3]/[0.04] border border-[#0071E3]/15 p-4 space-y-3 min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-[#0071E3]/12 text-[#0071E3] flex items-center justify-center shrink-0">
                <Compass className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-semibold text-[#1D1D1F]">
                Recomendações práticas
              </span>
            </div>
            <ol className="space-y-2.5 text-xs text-[#1D1D1F] leading-relaxed">
              {recommendations.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-md bg-white border border-[#0071E3]/25 text-[#0071E3] text-[11px] font-semibold flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="break-words min-w-0">{item}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
};
