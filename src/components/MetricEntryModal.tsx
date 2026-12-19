import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { PlatformId } from '../../shared/types.ts';
import { saveMetric } from '../services/api.ts';
import { formatPlatformName } from '../utils/format.ts';

interface MetricEntryModalProps {
  isOpen: boolean;
  initialPlatform?: PlatformId;
  onClose: () => void;
  onSaved: () => void;
}

const PLATFORMS: PlatformId[] = ['instagram', 'tiktok', 'youtube', 'facebook', 'shopee'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const MetricEntryModal: React.FC<MetricEntryModalProps> = ({
  isOpen,
  initialPlatform = 'instagram',
  onClose,
  onSaved,
}) => {
  const [platform, setPlatform] = useState<PlatformId>(initialPlatform);
  const [recordedAt, setRecordedAt] = useState<string>(todayIso());
  const [followers, setFollowers] = useState('');
  const [newFollowers, setNewFollowers] = useState('');
  const [reach, setReach] = useState('');
  const [views, setViews] = useState('');
  const [likes, setLikes] = useState('');
  const [comments, setComments] = useState('');
  const [shares, setShares] = useState('');
  const [postsCount, setPostsCount] = useState('');
  const [clicks, setClicks] = useState('');
  const [orders, setOrders] = useState('');
  const [productsSold, setProductsSold] = useState('');
  const [commission, setCommission] = useState('');
  const [revenue, setRevenue] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [videoDuration, setVideoDuration] = useState('30');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPlatform(initialPlatform);
      setRecordedAt(todayIso());
      setError(null);
    }
  }, [isOpen, initialPlatform]);

  if (!isOpen) return null;

  const resetForm = () => {
    setFollowers('');
    setNewFollowers('');
    setReach('');
    setViews('');
    setLikes('');
    setComments('');
    setShares('');
    setPostsCount('');
    setClicks('');
    setOrders('');
    setProductsSold('');
    setCommission('');
    setRevenue('');
    setVideoTitle('');
    setVideoDuration('30');
    setNotes('');
  };

  const toNum = (val: string): number => {
    if (!val.trim()) return 0;
    const parsed = Number(val.replace(',', '.'));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const viewsNum = toNum(views);
      const likesNum = toNum(likes);
      const commentsNum = toNum(comments);
      const sharesNum = toNum(shares);

      await saveMetric({
        platform,
        recorded_at: recordedAt,
        followers: platform !== 'shopee' ? toNum(followers) : 0,
        new_followers: platform !== 'shopee' ? toNum(newFollowers) : 0,
        reach: platform === 'instagram' || platform === 'facebook' ? toNum(reach) : 0,
        views: platform !== 'shopee' ? viewsNum : 0,
        likes: platform !== 'shopee' ? likesNum : 0,
        comments: platform !== 'shopee' ? commentsNum : 0,
        shares: platform === 'tiktok' || platform === 'facebook' ? sharesNum : 0,
        posts_count: platform !== 'shopee' ? toNum(postsCount) : 0,
        video_engagement_rate:
          platform === 'tiktok' && viewsNum > 0
            ? Number((((likesNum + commentsNum + sharesNum) / viewsNum) * 100).toFixed(2))
            : 0,
        clicks: platform === 'shopee' ? toNum(clicks) : 0,
        orders: platform === 'shopee' ? toNum(orders) : 0,
        products_sold: platform === 'shopee' ? toNum(productsSold) : 0,
        commission: platform === 'shopee' ? toNum(commission) : 0,
        revenue: platform === 'shopee' ? toNum(revenue) : 0,
        notes: notes.trim() || undefined,
        source: 'manual',
        video:
          platform === 'tiktok' && videoTitle.trim()
            ? {
                title: videoTitle.trim(),
                published_at: recordedAt,
                views: viewsNum,
                likes: likesNum,
                shares: sharesNum,
                comments: commentsNum,
                duration_seconds: toNum(videoDuration) || 30,
              }
            : undefined,
      });

      resetForm();
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar métricas.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="metric-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white border border-black/[0.08] shadow-xl overflow-hidden animate-enter">
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.06]">
          <div>
            <h2 id="metric-modal-title" className="text-lg font-semibold text-[#1D1D1F]">
              Atualizar métricas
            </h2>
            <p className="text-xs text-[#6E6E73]">
              Os dados são gravados imediatamente no banco SQLite local.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
            aria-label="Fechar janela"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1.5">
                Plataforma
              </label>
              <div className="flex flex-wrap gap-1 p-1 bg-[#F5F5F7] rounded-xl">
                {PLATFORMS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlatform(p)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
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
              <label
                htmlFor="recorded-at-input"
                className="block text-xs font-medium text-[#6E6E73] mb-1.5"
              >
                Data do registro
              </label>
              <input
                id="recorded-at-input"
                type="date"
                value={recordedAt}
                onChange={(e) => setRecordedAt(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm bg-white border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3] tabular-nums"
              />
            </div>
          </div>

          {platform !== 'shopee' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  {platform === 'youtube' ? 'Inscritos totais' : 'Seguidores totais'}
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 1250"
                  value={followers}
                  onChange={(e) => setFollowers(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  {platform === 'youtube' ? 'Novos inscritos' : 'Novos seguidores'}
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 18"
                  value={newFollowers}
                  onChange={(e) => setNewFollowers(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              {(platform === 'instagram' || platform === 'facebook') && (
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    Alcance
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Ex: 890"
                    value={reach}
                    onChange={(e) => setReach(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Visualizações
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 1450"
                  value={views}
                  onChange={(e) => setViews(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Curtidas
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 142"
                  value={likes}
                  onChange={(e) => setLikes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Comentários
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 19"
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              {(platform === 'tiktok' || platform === 'facebook') && (
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    Compartilhamentos
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Ex: 24"
                    value={shares}
                    onChange={(e) => setShares(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  {platform === 'youtube' ? 'Vídeos publicados' : 'Publicações no dia'}
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 1"
                  value={postsCount}
                  onChange={(e) => setPostsCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Cliques em links
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 85"
                  value={clicks}
                  onChange={(e) => setClicks(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Pedidos
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 4"
                  value={orders}
                  onChange={(e) => setOrders(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Produtos vendidos
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex: 6"
                  value={productsSold}
                  onChange={(e) => setProductsSold(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Comissão (R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Ex: 34.50"
                  value={commission}
                  onChange={(e) => setCommission(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Receita gerada (R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Ex: 430.00"
                  value={revenue}
                  onChange={(e) => setRevenue(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>
            </div>
          )}

          {platform === 'tiktok' && (
            <div className="pt-4 border-t border-black/[0.06] space-y-3">
              <p className="text-xs font-medium text-[#1D1D1F]">
                Registrar vídeo publicado (opcional)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    placeholder="Título ou tema do vídeo no TikTok"
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    min="1"
                    placeholder="Duração (s)"
                    value={videoDuration}
                    onChange={(e) => setVideoDuration(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] mb-1">
              Observação (opcional)
            </label>
            <input
              type="text"
              placeholder="Ex: Vídeo sobre suporte articulado teve pico orgânico"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
            />
          </div>

          {error && (
            <p className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/[0.06]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] rounded-xl hover:bg-[#F5F5F7] transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap"
            >
              {submitting ? 'Salvando...' : 'Salvar registro'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
