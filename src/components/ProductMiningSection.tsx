import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Compass,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import type { ProductMiningCandidateRecord } from '../../shared/types.ts';
import {
  createAgentTaskRequest,
  createMiningCandidateRequest,
  deleteMiningCandidateRequest,
  fetchMiningCandidates,
  promoteMiningCandidateRequest,
  runAiAnalysisRequest,
  updateMiningCandidateRequest,
} from '../services/api.ts';
import { formatCurrencyBRL, formatNumber, safeExternalUrl } from '../utils/format.ts';

interface ProductMiningSectionProps {
  onDataChanged: () => void;
  onNavigateAiConfig: () => void;
  onNavigateCatalog: () => void;
}

export const ProductMiningSection: React.FC<ProductMiningSectionProps> = ({
  onDataChanged,
  onNavigateAiConfig,
  onNavigateCatalog,
}) => {
  const [candidates, setCandidates] = useState<ProductMiningCandidateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState('shopee');
  const [sourceUrl, setSourceUrl] = useState('');
  const [category, setCategory] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [price, setPrice] = useState('');
  const [promoPrice, setPromoPrice] = useState('');
  const [commissionRate, setCommissionRate] = useState('12');
  const [rating, setRating] = useState('4.8');
  const [reviewsCount, setReviewsCount] = useState('150');
  const [demandNotes, setDemandNotes] = useState('');
  const [competitionNotes, setCompetitionNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [aiResult, setAiResult] = useState<{
    confirmed_facts: string;
    hypotheses: string;
    recommendations: string;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchMiningCandidates();
      setCandidates(res.candidates);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createMiningCandidateRequest({
        title: title.trim(),
        platform,
        source_url: sourceUrl.trim() || null,
        category: category.trim() || null,
        seller_name: sellerName.trim() || null,
        price: Number(price || 0),
        promo_price: promoPrice.trim() ? Number(promoPrice) : null,
        estimated_commission_rate: Number(commissionRate || 0),
        rating: rating.trim() ? Number(rating) : null,
        reviews_count: Number(reviewsCount || 0),
        demand_notes: demandNotes.trim() || null,
        competition_notes: competitionNotes.trim() || null,
      });
      setFormOpen(false);
      setTitle('');
      setSourceUrl('');
      setDemandNotes('');
      setCompetitionNotes('');
      await loadCandidates();
      onDataChanged();
    } finally {
      setSaving(false);
    }
  };

  const handlePromote = async (id: number) => {
    const res = await promoteMiningCandidateRequest(id);
    setActionMessage(`"${res.product.title}" promovido para o Catálogo de Produtos.`);
    await loadCandidates();
    onDataChanged();
  };

  const handleDiscard = async (id: number) => {
    await updateMiningCandidateRequest(id, { status: 'discarded' });
    await loadCandidates();
  };

  const handleDelete = async (id: number) => {
    await deleteMiningCandidateRequest(id);
    await loadCandidates();
  };

  const handleSendToOpenCode = async (c: ProductMiningCandidateRecord) => {
    const res = await createAgentTaskRequest({
      title: `Pesquisar oportunidade: ${c.title}`,
      description: `Verificar preço atual, avaliação e comissão estimada de "${c.title}" (${c.platform})${
        c.source_url ? ` no link ${c.source_url}` : ''
      }.`,
      task_type: 'research_product',
      priority: 'medium',
    });
    setActionMessage(
      `Tarefa ${res.task.task_code} criada para o OpenCode (${res.task.status === 'awaiting_approval' ? 'aguardando aprovação' : 'pendente'}).`
    );
    onDataChanged();
  };

  const handleRunAiComparison = async () => {
    setAnalyzing(true);
    setAiError(null);
    try {
      const res = await runAiAnalysisRequest(
        'product_mining',
        'Compare os produtos candidatos em avaliação e priorize os mais promissores considerando margem, comissão e demanda.'
      );
      setAiResult({
        confirmed_facts: res.analysis.confirmed_facts,
        hypotheses: res.analysis.hypotheses,
        recommendations: res.analysis.recommendations,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Falha na análise de IA.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6 animate-enter">
      {/* Honest Integration Notice + Header */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[#1D1D1F]">
              Mineração e Pesquisa de Produtos
            </h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Compare margem, comissão estimada e reputação antes de promover produtos para produção de conteúdo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleRunAiComparison}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#F5F5F7] hover:bg-black/[0.07] text-[#1D1D1F] rounded-xl transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0071E3]" />
              <span>{analyzing ? 'Analisando...' : 'Avaliar com IA NVIDIA'}</span>
            </button>

            <button
              type="button"
              onClick={() => setFormOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Adicionar candidato</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#F5F5F7] px-4 py-3 text-xs text-[#6E6E73]">
          <strong className="text-[#1D1D1F]">Fonte de dados transparente:</strong> a Shopee Affiliate Open API ainda não está conectada. Nenhum scraping oculto é executado; você pode registrar links candidatos manualmente ou delegar pesquisas autorizadas ao OpenCode.
        </div>
      </div>

      {actionMessage && (
        <div className="bg-white rounded-2xl border border-[#16A34A]/25 px-5 py-3 flex items-center justify-between text-xs">
          <span className="text-[#15803D] font-medium">{actionMessage}</span>
          <button
            type="button"
            onClick={onNavigateCatalog}
            className="text-[#0071E3] font-medium hover:underline"
          >
            Abrir catálogo
          </button>
        </div>
      )}

      {aiError && (
        <div className="bg-white rounded-2xl border border-[#DC2626]/20 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <span className="text-[#DC2626]">{aiError}</span>
          <button
            type="button"
            onClick={onNavigateAiConfig}
            className="text-[#0071E3] font-medium hover:underline whitespace-nowrap"
          >
            Configurar NVIDIA API
          </button>
        </div>
      )}

      {aiResult && (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#1D1D1F]">
            Parecer da Central de IA sobre os candidatos
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            <div className="bg-[#F5F5F7] rounded-xl p-4 space-y-1.5">
              <div className="font-semibold text-[#1D1D1F]">Fatos confirmados</div>
              <div className="text-[#515154] whitespace-pre-line leading-relaxed">
                {aiResult.confirmed_facts}
              </div>
            </div>
            <div className="bg-[#F5F5F7] rounded-xl p-4 space-y-1.5">
              <div className="font-semibold text-[#B45309]">Hipóteses</div>
              <div className="text-[#515154] whitespace-pre-line leading-relaxed">
                {aiResult.hypotheses}
              </div>
            </div>
            <div className="bg-[#F5F5F7] rounded-xl p-4 space-y-1.5">
              <div className="font-semibold text-[#0071E3]">Recomendações</div>
              <div className="text-[#515154] whitespace-pre-line leading-relaxed">
                {aiResult.recommendations}
              </div>
            </div>
          </div>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleAddCandidate}
          className="bg-white rounded-2xl border border-black/[0.08] p-6 space-y-4 animate-enter"
        >
          <h3 className="text-base font-semibold text-[#1D1D1F]">
            Novo candidato para avaliação
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Nome do produto
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Aspirador Portátil Automotivo USB-C"
                className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Plataforma
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl"
              >
                <option value="shopee">Shopee</option>
                <option value="mercadolivre">Mercado Livre</option>
                <option value="amazon">Amazon</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Categoria
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Ex: Automotivo"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Preço (R$)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Preço promo (R$)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={promoPrice}
                onChange={(e) => setPromoPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Comissão estimada (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={commissionRate}
                onChange={(e) => setCommissionRate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Nota / Avaliações
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.1"
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                />
                <input
                  type="number"
                  min="0"
                  value={reviewsCount}
                  onChange={(e) => setReviewsCount(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Link do produto candidato
              </label>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://shopee.com.br/..."
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Observação de demanda
              </label>
              <input
                type="text"
                value={demandNotes}
                onChange={(e) => setDemandNotes(e.target.value)}
                placeholder="Ex: Produto visual para vídeo curto"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Concorrência / Loja
              </label>
              <input
                type="text"
                value={competitionNotes || sellerName}
                onChange={(e) => {
                  setCompetitionNotes(e.target.value);
                  setSellerName(e.target.value);
                }}
                placeholder="Ex: Loja oficial com estoque BR"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/[0.06]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm text-[#6E6E73] rounded-xl hover:bg-[#F5F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl"
            >
              {saving ? 'Salvando...' : 'Salvar candidato'}
            </button>
          </div>
        </form>
      )}

      {/* Candidates List */}
      {loading ? (
        <div className="h-44 bg-white rounded-2xl border border-black/[0.06] animate-pulse" />
      ) : candidates.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-12 text-center space-y-2">
          <Compass className="w-8 h-8 text-[#86868B] mx-auto" />
          <p className="text-sm font-medium text-[#1D1D1F]">
            Nenhum candidato na área de mineração
          </p>
          <p className="text-xs text-[#6E6E73]">
            Registre produtos potenciais para comparar comissão estimada por venda e decidir o que entra no catálogo.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                  <th className="py-3 px-6 font-medium">Candidato</th>
                  <th className="py-3 px-3 font-medium text-right">Preço</th>
                  <th className="py-3 px-3 font-medium text-right">Comissão est.</th>
                  <th className="py-3 px-3 font-medium text-right">Reputação</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Decisão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] text-sm">
                {candidates.map((c) => {
                  const effectivePrice = c.promo_price ?? c.price;
                  const estGain = (effectivePrice * c.estimated_commission_rate) / 100;
                  const safeLink = safeExternalUrl(c.source_url);
                  return (
                    <tr key={c.id} className="hover:bg-[#F5F5F7]/45 transition-colors">
                      <td className="py-3.5 px-6 max-w-sm">
                        <div className="flex items-center gap-1.5 font-medium text-[#1D1D1F]">
                          <span className="truncate">{c.title}</span>
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#86868B] hover:text-[#0071E3] shrink-0"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        <div className="text-xs text-[#6E6E73]">
                          <span className="capitalize">{c.platform}</span>
                          {c.category ? ` · ${c.category}` : ''}
                          {c.demand_notes ? ` · ${c.demand_notes}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        {formatCurrencyBRL(effectivePrice)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        <div className="font-semibold text-[#16A34A]">
                          {formatCurrencyBRL(estGain)}
                        </div>
                        <div className="text-[11px] text-[#6E6E73]">
                          {c.estimated_commission_rate.toFixed(1).replace('.', ',')}%
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-xs text-[#6E6E73]">
                        {c.rating !== null ? (
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 text-[#D97706]" />
                            {c.rating.toFixed(1)} ({formatNumber(c.reviews_count)})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-medium">
                        <span
                          className={
                            c.status === 'approved'
                              ? 'text-[#16A34A]'
                              : c.status === 'discarded'
                                ? 'text-[#DC2626]'
                                : 'text-[#0071E3]'
                          }
                        >
                          {c.status === 'approved'
                            ? 'Promovido'
                            : c.status === 'discarded'
                              ? 'Descartado'
                              : 'Em avaliação'}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {c.status === 'evaluating' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handlePromote(c.id)}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg"
                              >
                                Promover
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendToOpenCode(c)}
                                className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#0071E3] hover:bg-[#0071E3]/10"
                                title="Criar tarefa para OpenCode"
                              >
                                <Bot className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDiscard(c.id)}
                                className="px-2 py-1 text-xs text-[#6E6E73] hover:text-[#DC2626]"
                              >
                                Descartar
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(c.id)}
                            className="p-1.5 rounded-lg text-[#86868B] hover:text-[#DC2626]"
                            title="Remover"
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
      )}
    </div>
  );
};
