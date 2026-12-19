import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  ExternalLink,
  Package,
  Plus,
  Search,
  Star,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  AffiliateProductRecord,
  ProductPerformanceSnapshotRecord,
  ProductStatus,
} from '../../shared/types.ts';
import {
  createProductRequest,
  deleteProductRequest,
  fetchProductDetail,
  fetchProducts,
  recordProductPerformanceRequest,
  updateProductRequest,
} from '../services/api.ts';
import {
  formatCurrencyBRL,
  formatDateBR,
  formatNumber,
  safeExternalUrl,
} from '../utils/format.ts';

interface ProductsSectionProps {
  onDataChanged: () => void;
}

export const ProductsSection: React.FC<ProductsSectionProps> = ({ onDataChanged }) => {
  const [products, setProducts] = useState<AffiliateProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [perfFilter, setPerfFilter] = useState<'all' | 'selling' | 'no_sales'>('all');
  const [minCommission, setMinCommission] = useState('');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<{
    product: AffiliateProductRecord;
    snapshots: ProductPerformanceSnapshotRecord[];
  } | null>(null);

  // Product Form
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AffiliateProductRecord | null>(null);
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState('shopee');
  const [category, setCategory] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [price, setPrice] = useState('');
  const [promoPrice, setPromoPrice] = useState('');
  const [commissionRate, setCommissionRate] = useState('10');
  const [rating, setRating] = useState('4.8');
  const [reviewCount, setReviewCount] = useState('0');
  const [imageUrl, setImageUrl] = useState('');
  const [originalUrl, setOriginalUrl] = useState('');
  const [affiliateUrl, setAffiliateUrl] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProductStatus>('active');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick performance snapshot form inside Product Detail
  const [perfClicks, setPerfClicks] = useState('');
  const [perfOrders, setPerfOrders] = useState('');
  const [perfRevenue, setPerfRevenue] = useState('');
  const [perfCommission, setPerfCommission] = useState('');
  const [savingPerf, setSavingPerf] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchProducts({
        platform: platformFilter,
        performance: perfFilter,
        minCommission,
        search,
      });
      setProducts(res.products);
    } finally {
      setLoading(false);
    }
  }, [platformFilter, perfFilter, minCommission, search]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const loadDetail = useCallback(async (id: number) => {
    const res = await fetchProductDetail(id);
    setDetailData(res);
  }, []);

  useEffect(() => {
    if (selectedId !== null) {
      loadDetail(selectedId);
    } else {
      setDetailData(null);
    }
  }, [selectedId, loadDetail]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setPlatform('shopee');
    setCategory('');
    setSellerName('');
    setPrice('');
    setPromoPrice('');
    setCommissionRate('10');
    setRating('4.8');
    setReviewCount('0');
    setImageUrl('');
    setOriginalUrl('');
    setAffiliateUrl('');
    setDescription('');
    setStatus('active');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (p: AffiliateProductRecord) => {
    setEditing(p);
    setTitle(p.title);
    setPlatform(p.platform);
    setCategory(p.category ?? '');
    setSellerName(p.seller_name ?? '');
    setPrice(String(p.price));
    setPromoPrice(p.promo_price !== null ? String(p.promo_price) : '');
    setCommissionRate(String(p.commission_rate));
    setRating(p.rating !== null ? String(p.rating) : '');
    setReviewCount(String(p.review_count));
    setImageUrl(p.image_url ?? '');
    setOriginalUrl(p.original_url ?? '');
    setAffiliateUrl(p.affiliate_url ?? '');
    setDescription(p.description ?? '');
    setStatus(p.status);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        title: title.trim(),
        platform,
        category: category.trim() || null,
        seller_name: sellerName.trim() || null,
        price: Number(price || 0),
        promo_price: promoPrice.trim() ? Number(promoPrice) : null,
        commission_rate: Number(commissionRate || 0),
        rating: rating.trim() ? Number(rating) : null,
        review_count: Number(reviewCount || 0),
        image_url: imageUrl.trim() || null,
        original_url: originalUrl.trim() || null,
        affiliate_url: affiliateUrl.trim() || null,
        description: description.trim() || null,
        status,
      };
      if (editing) {
        await updateProductRequest(editing.id, payload);
      } else {
        await createProductRequest(payload);
      }
      setFormOpen(false);
      await loadProducts();
      if (selectedId) await loadDetail(selectedId);
      onDataChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar produto.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteProductRequest(id);
    if (selectedId === id) setSelectedId(null);
    await loadProducts();
    onDataChanged();
  };

  const handleSavePerf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setSavingPerf(true);
    try {
      await recordProductPerformanceRequest(selectedId, {
        clicks: Number(perfClicks || 0),
        orders: Number(perfOrders || 0),
        revenue: Number(perfRevenue || 0),
        commission: Number(perfCommission || 0),
      });
      setPerfClicks('');
      setPerfOrders('');
      setPerfRevenue('');
      setPerfCommission('');
      await loadDetail(selectedId);
      await loadProducts();
      onDataChanged();
    } finally {
      setSavingPerf(false);
    }
  };

  if (detailData) {
    const p = detailData.product;
    const safeImg = safeExternalUrl(p.image_url);
    const safeOrig = safeExternalUrl(p.original_url);
    const safeAff = safeExternalUrl(p.affiliate_url);

    return (
      <div className="space-y-6 animate-enter">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar para o catálogo</span>
          </button>

          <button
            type="button"
            onClick={() => openEdit(p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-black/[0.08] rounded-xl hover:bg-[#F5F5F7]"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Editar produto</span>
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col md:flex-row gap-6">
          {safeImg ? (
            <img
              src={safeImg}
              alt={p.title}
              referrerPolicy="no-referrer"
              className="w-28 h-28 rounded-xl object-cover bg-[#F5F5F7] border border-black/[0.06] shrink-0"
            />
          ) : (
            <div className="w-28 h-28 rounded-xl bg-[#F5F5F7] border border-black/[0.06] flex items-center justify-center shrink-0">
              <Package className="w-8 h-8 text-[#86868B]" />
            </div>
          )}

          <div className="flex-1 space-y-2">
            <div className="text-xs text-[#6E6E73] capitalize">
              {p.platform}
              {p.category ? ` · ${p.category}` : ''}
              {p.seller_name ? ` · Loja: ${p.seller_name}` : ''}
            </div>
            <h2 className="text-xl font-semibold text-[#1D1D1F]">{p.title}</h2>
            {p.description && <p className="text-xs text-[#6E6E73]">{p.description}</p>}

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs tabular-nums">
              <span className="font-semibold text-[#1D1D1F]">
                {formatCurrencyBRL(p.promo_price ?? p.price)}
              </span>
              {p.promo_price !== null && p.promo_price < p.price && (
                <span className="line-through text-[#86868B]">
                  {formatCurrencyBRL(p.price)}
                </span>
              )}
              <span className="text-[#16A34A] font-medium">
                Comissão {p.commission_rate.toFixed(1).replace('.', ',')}%
              </span>
              {p.rating !== null && (
                <span className="inline-flex items-center gap-1 text-[#6E6E73]">
                  <Star className="w-3.5 h-3.5 text-[#D97706]" />
                  {p.rating.toFixed(1)} ({formatNumber(p.review_count)} avaliações)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              {safeAff && (
                <a
                  href={safeAff}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0071E3] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Link de afiliado</span>
                </a>
              )}
              {safeOrig && (
                <a
                  href={safeOrig}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#6E6E73] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Página original</span>
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Product Performance KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: 'Cliques', value: formatNumber(p.total_clicks) },
            { label: 'Pedidos', value: formatNumber(p.total_orders) },
            { label: 'Conversão', value: `${p.conversion_rate.toFixed(2).replace('.', ',')}%` },
            { label: 'Receita gerada', value: formatCurrencyBRL(p.total_revenue) },
            { label: 'Comissão acumulada', value: formatCurrencyBRL(p.total_commission) },
          ].map((k) => (
            <div key={k.label} className="bg-white rounded-2xl border border-black/[0.06] p-4">
              <div className="text-xs text-[#6E6E73]">{k.label}</div>
              <div className="text-xl font-semibold text-[#1D1D1F] tabular-nums mt-1 font-display">
                {k.value}
              </div>
            </div>
          ))}
        </div>

        {/* Record Product Snapshot */}
        <form
          onSubmit={handleSavePerf}
          className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#1D1D1F]">
            Registrar desempenho de vendas deste produto
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[11px] text-[#6E6E73] mb-1">Cliques</label>
              <input
                type="number"
                min="0"
                value={perfClicks}
                onChange={(e) => setPerfClicks(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#6E6E73] mb-1">Pedidos</label>
              <input
                type="number"
                min="0"
                value={perfOrders}
                onChange={(e) => setPerfOrders(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#6E6E73] mb-1">Receita (R$)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={perfRevenue}
                onChange={(e) => setPerfRevenue(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#6E6E73] mb-1">Comissão (R$)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={perfCommission}
                onChange={(e) => setPerfCommission(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={savingPerf}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl"
            >
              {savingPerf ? 'Salvando...' : 'Registrar'}
            </button>
          </div>
        </form>

        {/* Snapshot History */}
        <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
          <div className="px-6 py-4 border-b border-black/[0.06]">
            <h3 className="text-sm font-semibold text-[#1D1D1F]">
              Histórico do produto ({detailData.snapshots.length} registros)
            </h3>
          </div>
          {detailData.snapshots.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E6E73]">
              Nenhum registro individual lançado ainda para este produto.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[#6E6E73]">
                    <th className="py-3 px-6 font-medium">Data</th>
                    <th className="py-3 px-4 font-medium text-right">Cliques</th>
                    <th className="py-3 px-4 font-medium text-right">Pedidos</th>
                    <th className="py-3 px-4 font-medium text-right">Receita</th>
                    <th className="py-3 px-6 font-medium text-right">Comissão</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {detailData.snapshots.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-6 tabular-nums">{formatDateBR(s.recorded_at)}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{formatNumber(s.clicks)}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{formatNumber(s.orders)}</td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {formatCurrencyBRL(s.revenue)}
                      </td>
                      <td className="py-3 px-6 text-right tabular-nums font-medium text-[#16A34A]">
                        {formatCurrencyBRL(s.commission)}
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
  }

  return (
    <div className="space-y-6 animate-enter">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1D1D1F]">Catálogo de Produtos</h2>
          <p className="text-xs text-[#6E6E73] mt-0.5 tabular-nums">
            {products.length} produtos cadastrados · Preço, comissão %, avaliações, links e retorno acumulado
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Cadastrar produto</span>
        </button>
      </div>

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSaveProduct}
          className="bg-white rounded-2xl border border-black/[0.08] p-6 space-y-4 animate-enter"
        >
          <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
            <h3 className="text-base font-semibold text-[#1D1D1F]">
              {editing ? 'Editar produto' : 'Novo produto de afiliado'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs text-[#6E6E73] hover:text-[#1D1D1F]"
            >
              Fechar
            </button>
          </div>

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
                placeholder="Ex: Mini Impressora Térmica Bluetooth Portátil"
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
                <option value="tiktok-shop">TikTok Shop</option>
                <option value="outro">Outro</option>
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
                placeholder="Ex: Casa e Organização"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Preço normal (R$)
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
                Preço promocional (R$)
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
                Comissão (%)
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
                Vendedor / Loja
              </label>
              <input
                type="text"
                value={sellerName}
                onChange={(e) => setSellerName(e.target.value)}
                placeholder="Nome da loja"
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Nota (0 a 5)
              </label>
              <input
                type="number"
                min="0"
                max="5"
                step="0.1"
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Avaliações
              </label>
              <input
                type="number"
                min="0"
                value={reviewCount}
                onChange={(e) => setReviewCount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProductStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl"
              >
                <option value="active">Ativo</option>
                <option value="paused">Pausado</option>
                <option value="archived">Arquivado</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                URL da imagem
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                URL original do produto
              </label>
              <input
                type="url"
                value={originalUrl}
                onChange={(e) => setOriginalUrl(e.target.value)}
                placeholder="https://shopee.com.br/..."
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Link de afiliado
              </label>
              <input
                type="url"
                value={affiliateUrl}
                onChange={(e) => setAffiliateUrl(e.target.value)}
                placeholder="https://shope.ee/..."
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] mb-1">
              Descrição / ângulo comercial
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
            />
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
              className="px-4 py-2 text-sm text-[#6E6E73] hover:text-[#1D1D1F] rounded-xl hover:bg-[#F5F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-60 rounded-xl"
            >
              {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar produto'}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-black/[0.08] rounded-xl"
          >
            <option value="all">Todas as plataformas</option>
            <option value="shopee">Shopee</option>
            <option value="mercadolivre">Mercado Livre</option>
            <option value="amazon">Amazon</option>
          </select>

          <select
            value={perfFilter}
            onChange={(e) => setPerfFilter(e.target.value as 'all' | 'selling' | 'no_sales')}
            className="px-3 py-2 text-xs font-medium bg-white border border-black/[0.08] rounded-xl"
          >
            <option value="all">Todos os desempenhos</option>
            <option value="selling">Com vendas</option>
            <option value="no_sales">Sem vendas ainda</option>
          </select>

          <input
            type="number"
            min="0"
            value={minCommission}
            onChange={(e) => setMinCommission(e.target.value)}
            placeholder="Comissão mín. (%)"
            className="w-36 px-3 py-2 text-xs bg-white border border-black/[0.08] rounded-xl tabular-nums"
          />
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar produto, loja ou categoria..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-black/[0.08] rounded-xl"
          />
        </div>
      </div>

      {/* Product Catalog Grid / Table */}
      {loading ? (
        <div className="h-44 bg-white rounded-2xl border border-black/[0.06] animate-pulse" />
      ) : products.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-12 text-center space-y-2">
          <Package className="w-8 h-8 text-[#86868B] mx-auto" />
          <p className="text-sm font-medium text-[#1D1D1F]">Nenhum produto encontrado</p>
          <p className="text-xs text-[#6E6E73]">
            Cadastre produtos manualmente, promova da Mineração ou envie pelo OpenCode.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                  <th className="py-3 px-6 font-medium">Produto</th>
                  <th className="py-3 px-3 font-medium text-right">Preço</th>
                  <th className="py-3 px-3 font-medium text-right">Comissão %</th>
                  <th className="py-3 px-3 font-medium text-right">Cliques</th>
                  <th className="py-3 px-3 font-medium text-right">Pedidos</th>
                  <th className="py-3 px-3 font-medium text-right">Comissão R$</th>
                  <th className="py-3 px-6 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] text-sm">
                {products.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-[#F5F5F7]/45 transition-colors align-middle"
                  >
                    <td className="py-3.5 px-6 max-w-sm">
                      <button
                        type="button"
                        onClick={() => setSelectedId(p.id)}
                        className="text-left group"
                      >
                        <div className="font-medium text-[#1D1D1F] group-hover:text-[#0071E3] transition-colors line-clamp-1">
                          {p.title}
                        </div>
                        <div className="text-xs text-[#6E6E73] capitalize">
                          {p.platform}
                          {p.category ? ` · ${p.category}` : ''}
                          {p.seller_name ? ` · ${p.seller_name}` : ''}
                        </div>
                      </button>
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums">
                      {formatCurrencyBRL(p.promo_price ?? p.price)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-[#6E6E73]">
                      {p.commission_rate.toFixed(1).replace('.', ',')}%
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums">
                      {formatNumber(p.total_clicks)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums">
                      {formatNumber(p.total_orders)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums font-semibold text-[#16A34A]">
                      {formatCurrencyBRL(p.total_commission)}
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedId(p.id)}
                          className="p-1.5 rounded-lg text-[#86868B] hover:text-[#0071E3] hover:bg-[#0071E3]/10"
                          title="Detalhes e desempenho"
                        >
                          <TrendingUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-1.5 rounded-lg text-[#86868B] hover:text-[#1D1D1F] hover:bg-[#F5F5F7]"
                          title="Editar produto"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          className="p-1.5 rounded-lg text-[#86868B] hover:text-[#DC2626] hover:bg-[#DC2626]/10"
                          title="Remover produto"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
