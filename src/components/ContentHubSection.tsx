import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  FolderKanban,
  Hash,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AffiliateProductRecord,
  ContentApprovalStatus,
  ContentHubSectionKey,
  ContentPipelineItemRecord,
  ContentPipelineStage,
  ContentPublishTargetResult,
  ContentVideoRecord,
  SocialApiCredentialStatus,
  SocialChannelRecord,
  VideoPlatformId,
} from '../../shared/types.ts';
import {
  approveAndPublishContentRequest,
  createContentPipelineRequest,
  deleteContentPipelineRequest,
  fetchContentPipeline,
  fetchContentVideos,
  fetchProducts,
  fetchSocialChannels,
  generateContentCaptionRequest,
  updateContentPipelineRequest,
} from '../services/api.ts';
import { formatDateBR, safeExternalUrl } from '../utils/format.ts';

interface ContentHubSectionProps {
  section: ContentHubSectionKey;
  onDataChanged: () => void;
}

const SECTION_META: Record<
  ContentHubSectionKey,
  { title: string; subtitle: string; defaultStage: ContentPipelineStage }
> = {
  ideas: {
    title: 'Ideias de Conteúdo',
    subtitle: 'Capture ângulos, ganchos e oportunidades ligadas aos produtos antes da produção.',
    defaultStage: 'idea',
  },
  planning: {
    title: 'Planejamento Editorial',
    subtitle: 'Organize prioridades, formatos e produtos associados para a semana.',
    defaultStage: 'planning',
  },
  scripts: {
    title: 'Roteiros',
    subtitle: 'Estruture ganchos de abertura, demonstração do produto e chamada para ação.',
    defaultStage: 'script',
  },
  assets: {
    title: 'Imagens e Materiais',
    subtitle: 'Centralize referências visuais, capas, links de mídia e materiais de apoio.',
    defaultStage: 'production',
  },
  publications: {
    title: 'Publicações & Aprovação',
    subtitle:
      'Revise o vídeo, gere legenda com hashtags, escolha as redes de destino e clique em Aprovar e Postar.',
    defaultStage: 'ready',
  },
  calendar: {
    title: 'Calendário Editorial',
    subtitle: 'Linha do tempo cronológica de conteúdos agendados e publicados por rede.',
    defaultStage: 'scheduled',
  },
};

const STAGES: Array<{ value: ContentPipelineStage; label: string }> = [
  { value: 'idea', label: 'Ideia' },
  { value: 'planning', label: 'Planejamento' },
  { value: 'script', label: 'Roteiro' },
  { value: 'production', label: 'Em produção' },
  { value: 'ready', label: 'Pronto' },
  { value: 'scheduled', label: 'Agendado' },
  { value: 'published', label: 'Publicado' },
];

const NETWORKS: Array<{
  id: VideoPlatformId;
  label: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}> = [
  {
    id: 'instagram',
    label: 'Instagram',
    accentBg: 'bg-[#E1306C]/10',
    accentText: 'text-[#C12257]',
    accentBorder: 'border-[#E1306C]/35',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    accentBg: 'bg-[#1D1D1F]/10',
    accentText: 'text-[#1D1D1F]',
    accentBorder: 'border-[#1D1D1F]/35',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    accentBg: 'bg-[#FF0033]/10',
    accentText: 'text-[#D6002B]',
    accentBorder: 'border-[#FF0033]/35',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    accentBg: 'bg-[#1877F2]/10',
    accentText: 'text-[#1260C8]',
    accentBorder: 'border-[#1877F2]/35',
  },
];

function stageLabel(stage: ContentPipelineStage): string {
  return STAGES.find((s) => s.value === stage)?.label ?? stage;
}

function stageTextColor(stage: ContentPipelineStage): string {
  if (stage === 'published') return 'text-[#16A34A]';
  if (stage === 'scheduled' || stage === 'ready') return 'text-[#0071E3]';
  if (stage === 'production' || stage === 'script') return 'text-[#B45309]';
  return 'text-[#6E6E73]';
}

function approvalBadgeMeta(status: ContentApprovalStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'published':
      return {
        label: 'Publicado',
        className: 'bg-[#16A34A]/10 text-[#15803D] border border-[#16A34A]/20',
      };
    case 'queued_opencode':
      return {
        label: 'Enviado ao OpenCode',
        className: 'bg-[#0071E3]/10 text-[#0071E3] border border-[#0071E3]/20',
      };
    case 'approved':
      return {
        label: 'Aprovado',
        className: 'bg-[#16A34A]/10 text-[#15803D] border border-[#16A34A]/20',
      };
    case 'error':
      return {
        label: 'Atenção no envio',
        className: 'bg-[#DC2626]/10 text-[#DC2626] border border-[#DC2626]/20',
      };
    default:
      return {
        label: 'Aguardando aprovação',
        className: 'bg-[#B45309]/10 text-[#B45309] border border-[#B45309]/20',
      };
  }
}

function extractYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return id || null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const shortsMatch = /\/shorts\/([^/?#]+)/.exec(parsed.pathname);
      if (shortsMatch?.[1]) return shortsMatch[1];
      const embedMatch = /\/embed\/([^/?#]+)/.exec(parsed.pathname);
      if (embedMatch?.[1]) return embedMatch[1];
    }
    return null;
  } catch {
    return null;
  }
}

function parsePublishResults(raw: string | null): ContentPublishTargetResult[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ContentPublishTargetResult[]) : [];
  } catch {
    return [];
  }
}

export const ContentHubSection: React.FC<ContentHubSectionProps> = ({
  section,
  onDataChanged,
}) => {
  const [items, setItems] = useState<ContentPipelineItemRecord[]>([]);
  const [products, setProducts] = useState<AffiliateProductRecord[]>([]);
  const [videos, setVideos] = useState<ContentVideoRecord[]>([]);
  const [channels, setChannels] = useState<SocialChannelRecord[]>([]);
  const [credentials, setCredentials] = useState<SocialApiCredentialStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<ContentPipelineStage | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentPipelineItemRecord | null>(null);
  const [title, setTitle] = useState('');
  const [targetPlatforms, setTargetPlatforms] = useState<VideoPlatformId[]>(['instagram']);
  const [stage, setStage] = useState<ContentPipelineStage>(SECTION_META[section].defaultStage);
  const [hookNotes, setHookNotes] = useState('');
  const [description, setDescription] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [scriptBody, setScriptBody] = useState('');
  const [assetUrl, setAssetUrl] = useState('');
  const [publishedUrl, setPublishedUrl] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [linkedProductId, setLinkedProductId] = useState<string>('');
  const [linkedVideoId, setLinkedVideoId] = useState<number | null>(null);
  const [generatingCaptionForm, setGeneratingCaptionForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [generatingItemId, setGeneratingItemId] = useState<number | null>(null);

  const meta = SECTION_META[section];

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [contentRes, prodRes, vidRes, chanRes] = await Promise.all([
        fetchContentPipeline(),
        fetchProducts(),
        fetchContentVideos().catch(() => ({ count: 0, videos: [] as ContentVideoRecord[] })),
        fetchSocialChannels().catch(() => ({
          count: 0,
          channels: [] as SocialChannelRecord[],
          credentials: [] as SocialApiCredentialStatus[],
        })),
      ]);
      setItems(contentRes.items);
      setProducts(prodRes.products);
      setVideos(vidRes.videos);
      setChannels(chanRes.channels);
      setCredentials(chanRes.credentials);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setFormOpen(false);
    setEditingItem(null);
    setStage(SECTION_META[section].defaultStage);
    setActionBanner(null);
  }, [section]);

  const openCreate = () => {
    setEditingItem(null);
    setTitle('');
    setTargetPlatforms(['instagram']);
    setStage(meta.defaultStage);
    setHookNotes('');
    setDescription('');
    setCaption('');
    setHashtags('');
    setScriptBody('');
    setAssetUrl('');
    setPublishedUrl('');
    setScheduledFor('');
    setLinkedProductId('');
    setLinkedVideoId(null);
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (item: ContentPipelineItemRecord) => {
    setEditingItem(item);
    setTitle(item.title);
    setTargetPlatforms(
      item.target_platforms && item.target_platforms.length > 0
        ? item.target_platforms
        : [(item.platform as VideoPlatformId) || 'instagram']
    );
    setStage(item.stage);
    setHookNotes(item.hook_notes ?? '');
    setDescription(item.description ?? '');
    setCaption(item.caption ?? '');
    setHashtags(item.hashtags ?? '');
    setScriptBody(item.script_body ?? '');
    setAssetUrl(item.asset_url ?? '');
    setPublishedUrl(item.published_url ?? '');
    setScheduledFor(item.scheduled_for ?? '');
    setLinkedProductId(item.linked_product_id ? String(item.linked_product_id) : '');
    setLinkedVideoId(item.linked_video_id ?? null);
    setError(null);
    setFormOpen(true);
  };

  const toggleFormPlatform = (netId: VideoPlatformId) => {
    setTargetPlatforms((prev) => {
      if (prev.includes(netId)) {
        if (prev.length === 1) return prev;
        return prev.filter((p) => p !== netId);
      }
      return [...prev, netId];
    });
  };

  const handleImportVideo = (videoIdStr: string) => {
    if (!videoIdStr) {
      setLinkedVideoId(null);
      return;
    }
    const v = videos.find((item) => item.id === Number(videoIdStr));
    if (!v) return;
    setLinkedVideoId(v.id);
    if (!title.trim()) setTitle(v.title);
    if (!assetUrl.trim() && v.url) setAssetUrl(v.url);
    setTargetPlatforms([v.platform]);
  };

  const handleGenerateCaptionForm = async () => {
    if (title.trim().length < 2) {
      setError('Digite o título do vídeo antes de gerar a legenda automática.');
      return;
    }
    setGeneratingCaptionForm(true);
    setError(null);
    try {
      const res = await generateContentCaptionRequest({
        title: title.trim(),
        hook_notes: hookNotes.trim() || null,
        script_body: scriptBody.trim() || description.trim() || null,
        target_platforms: targetPlatforms,
        linked_product_id: linkedProductId ? Number(linkedProductId) : null,
      });
      setCaption(res.caption);
      setHashtags(res.hashtags);
      setActionBanner({
        type: 'info',
        text:
          res.generated_by === 'nvidia'
            ? 'Legenda e hashtags geradas com IA NVIDIA de acordo com o vídeo.'
            : 'Legenda e hashtags geradas automaticamente com base no título e redes selecionadas.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível gerar a legenda.');
    } finally {
      setGeneratingCaptionForm(false);
    }
  };

  const persistFormItem = async (approveImmediately: boolean) => {
    if (title.trim().length < 2) {
      setError('Informe um título com pelo menos 2 caracteres.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        section_type: editingItem?.section_type ?? section,
        stage: approveImmediately ? 'ready' : stage,
        platform: targetPlatforms[0] ?? 'instagram',
        target_platforms: targetPlatforms,
        title: title.trim(),
        hook_notes: hookNotes.trim() || null,
        description: description.trim() || null,
        caption: caption.trim() || null,
        hashtags: hashtags.trim() || null,
        script_body: scriptBody.trim() || null,
        asset_url: assetUrl.trim() || null,
        published_url: publishedUrl.trim() || null,
        scheduled_for: scheduledFor.trim() || null,
        linked_video_id: linkedVideoId,
        linked_product_id: linkedProductId ? Number(linkedProductId) : null,
      };

      const saved = editingItem
        ? await updateContentPipelineRequest(editingItem.id, payload)
        : await createContentPipelineRequest(payload);

      if (approveImmediately) {
        const pubRes = await approveAndPublishContentRequest(saved.item.id);
        setActionBanner({ type: 'success', text: pubRes.message });
      } else {
        setActionBanner({
          type: 'success',
          text: editingItem ? 'Conteúdo atualizado.' : 'Conteúdo salvo na fila.',
        });
      }

      setFormOpen(false);
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar item.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistFormItem(false);
  };

  const handleStageQuickChange = async (
    item: ContentPipelineItemRecord,
    nextStage: ContentPipelineStage
  ) => {
    await updateContentPipelineRequest(item.id, { stage: nextStage });
    await loadData();
    onDataChanged();
  };

  const handleCardTogglePlatform = async (
    item: ContentPipelineItemRecord,
    netId: VideoPlatformId
  ) => {
    const current = item.target_platforms?.length
      ? item.target_platforms
      : [(item.platform as VideoPlatformId) || 'instagram'];

    if (current.includes(netId) && current.length === 1) {
      setActionBanner({
        type: 'info',
        text: 'Mantenha pelo menos 1 rede selecionada para saber para onde o vídeo vai.',
      });
      return;
    }

    const next = current.includes(netId)
      ? current.filter((p) => p !== netId)
      : [...current, netId];

    await updateContentPipelineRequest(item.id, {
      platform: next[0],
      target_platforms: next,
    });
    await loadData();
    onDataChanged();
  };

  const handleCardGenerateCaption = async (item: ContentPipelineItemRecord) => {
    setGeneratingItemId(item.id);
    setActionBanner(null);
    try {
      const generated = await generateContentCaptionRequest({
        title: item.title,
        hook_notes: item.hook_notes,
        script_body: item.script_body || item.description,
        target_platforms: item.target_platforms,
        linked_product_id: item.linked_product_id,
      });

      await updateContentPipelineRequest(item.id, {
        caption: generated.caption,
        hashtags: generated.hashtags,
      });

      setActionBanner({
        type: 'success',
        text: `Legenda e hashtags atualizadas para "${item.title}".`,
      });
      await loadData();
      onDataChanged();
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao gerar legenda automática.',
      });
    } finally {
      setGeneratingItemId(null);
    }
  };

  const handleApproveAndPublish = async (item: ContentPipelineItemRecord) => {
    setApprovingId(item.id);
    setActionBanner(null);
    try {
      let currentItem = item;
      if (!item.caption?.trim() || !item.hashtags?.trim()) {
        const gen = await generateContentCaptionRequest({
          title: item.title,
          hook_notes: item.hook_notes,
          script_body: item.script_body || item.description,
          target_platforms: item.target_platforms,
          linked_product_id: item.linked_product_id,
        });
        const upd = await updateContentPipelineRequest(item.id, {
          caption: item.caption?.trim() || gen.caption,
          hashtags: item.hashtags?.trim() || gen.hashtags,
        });
        currentItem = upd.item;
      }

      const res = await approveAndPublishContentRequest(currentItem.id);
      setActionBanner({
        type: 'success',
        text: res.message,
      });
      await loadData();
      onDataChanged();
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao aprovar publicação.',
      });
    } finally {
      setApprovingId(null);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteContentPipelineRequest(id);
    await loadData();
    onDataChanged();
  };

  const visibleItems = items.filter((item) => {
    if (section === 'scripts') {
      if (item.section_type !== 'scripts' && item.stage !== 'script' && !item.script_body) {
        return false;
      }
    } else if (section === 'assets') {
      if (item.section_type !== 'assets' && !item.asset_url) {
        return false;
      }
    } else if (section === 'publications') {
      if (
        item.section_type !== 'publications' &&
        item.stage !== 'published' &&
        item.stage !== 'ready' &&
        item.stage !== 'scheduled'
      ) {
        return false;
      }
    } else if (section === 'calendar') {
      if (!item.scheduled_for && item.stage !== 'scheduled' && item.stage !== 'published') {
        return false;
      }
    } else if (section === 'planning') {
      if (
        item.section_type !== 'planning' &&
        item.stage !== 'planning' &&
        item.stage !== 'production'
      ) {
        return false;
      }
    }

    if (stageFilter !== 'all' && item.stage !== stageFilter) return false;
    if (platformFilter !== 'all') {
      const hasPlatform =
        item.platform === platformFilter ||
        item.target_platforms?.includes(platformFilter as VideoPlatformId);
      if (!hasPlatform) return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hit =
        item.title.toLowerCase().includes(q) ||
        (item.linked_product_title ?? '').toLowerCase().includes(q) ||
        (item.hook_notes ?? '').toLowerCase().includes(q) ||
        (item.caption ?? '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const metaConfigured = Boolean(credentials.find((c) => c.platform === 'meta')?.configured);

  return (
    <div className="space-y-6 animate-enter">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-[#1D1D1F]">{meta.title}</h2>
          <p className="text-xs text-[#6E6E73] mt-0.5 leading-relaxed">{meta.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Novo conteúdo</span>
        </button>
      </div>

      {/* Network Delivery Readiness Strip */}
      {section === 'publications' && (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {NETWORKS.map((net) => {
            const connectedChannel = channels.find((c) => c.platform === net.id);
            const isMetaDirect =
              (net.id === 'instagram' || net.id === 'facebook') &&
              metaConfigured &&
              Boolean(connectedChannel?.external_channel_id);

            let modeLabel = 'Postagem automática via OpenCode';
            if (isMetaDirect) {
              modeLabel = 'Publicação direta via Meta API';
            } else if (net.id === 'youtube' && connectedChannel) {
              modeLabel = `Canal ${connectedChannel.channel_name} · OpenCode`;
            }

            return (
              <div
                key={net.id}
                className="rounded-xl bg-[#F5F5F7]/75 border border-black/[0.05] px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1D1D1F] truncate">{net.label}</p>
                  <p className="text-[11px] text-[#6E6E73] truncate">{modeLabel}</p>
                </div>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isMetaDirect || connectedChannel ? 'bg-[#16A34A]' : 'bg-[#0071E3]'
                  }`}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Action Feedback Banner */}
      {actionBanner && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs border flex items-center justify-between gap-3 ${
            actionBanner.type === 'success'
              ? 'bg-[#16A34A]/8 border-[#16A34A]/20 text-[#15803D]'
              : actionBanner.type === 'error'
                ? 'bg-[#DC2626]/8 border-[#DC2626]/20 text-[#DC2626]'
                : 'bg-[#0071E3]/8 border-[#0071E3]/20 text-[#0071E3]'
          }`}
        >
          <span className="leading-relaxed">{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-[11px] font-medium underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-black/[0.08] p-6 space-y-5 animate-enter"
        >
          <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
            <h3 className="text-base font-semibold text-[#1D1D1F]">
              {editingItem ? 'Editar publicação / conteúdo' : `Adicionar em ${meta.title}`}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs text-[#6E6E73] hover:text-[#1D1D1F]"
            >
              Fechar
            </button>
          </div>

          {/* Optional Video Picker */}
          {videos.length > 0 && !editingItem && (
            <div className="bg-[#F5F5F7]/75 rounded-xl p-3.5 border border-black/[0.05] flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#1D1D1F] shrink-0">
                <Film className="w-4 h-4 text-[#0071E3]" />
                <span>Puxar vídeo cadastrado:</span>
              </div>
              <select
                value={linkedVideoId ?? ''}
                onChange={(e) => handleImportVideo(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-black/[0.1] rounded-lg"
              >
                <option value="">Selecionar vídeo sincronizado (opcional)...</option>
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    [{v.platform.toUpperCase()}] {v.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Two-Column Organized Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Side: Video & Metadata */}
            <div className="lg:col-span-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Título do vídeo / conteúdo
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Mundo Alegria — A Dança do Jacaré"
                  className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    Status na esteira
                  </label>
                  <select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as ContentPipelineStage)}
                    className="w-full px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl"
                  >
                    {STAGES.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    Data programada
                  </label>
                  <input
                    type="date"
                    value={scheduledFor.slice(0, 10)}
                    onChange={(e) => setScheduledFor(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Link do vídeo / arquivo ou thumbnail (opcional)
                </label>
                <input
                  type="url"
                  placeholder="https://... (.mp4, YouTube, Drive ou imagem)"
                  value={assetUrl}
                  onChange={(e) => setAssetUrl(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    Produto associado
                  </label>
                  <select
                    value={linkedProductId}
                    onChange={(e) => setLinkedProductId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl"
                  >
                    <option value="">Sem produto vinculado</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    Link publicado (se já postado)
                  </label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={publishedUrl}
                    onChange={(e) => setPublishedUrl(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Gancho / ideia principal
                </label>
                <input
                  type="text"
                  value={hookNotes}
                  onChange={(e) => setHookNotes(e.target.value)}
                  placeholder="Ex: Mostrar o momento mais divertido nos primeiros 2 segundos"
                  className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
                />
              </div>
            </div>

            {/* Right Side: Auto Caption, Hashtags & Script */}
            <div className="lg:col-span-6 space-y-4">
              <div className="rounded-xl bg-[#F5F5F7]/70 border border-black/[0.06] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#1D1D1F]">
                    Legenda automática &amp; Hashtags
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateCaptionForm}
                    disabled={generatingCaptionForm}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0071E3] bg-white hover:bg-[#0071E3]/8 border border-[#0071E3]/25 rounded-lg transition-colors disabled:opacity-60"
                  >
                    {generatingCaptionForm ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {generatingCaptionForm ? 'Gerando...' : 'Gerar legenda + #hashtags'}
                    </span>
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Clique em 'Gerar legenda + #hashtags' ou escreva a legenda do post..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-black/[0.1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
                />

                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                    Hashtags do vídeo
                  </label>
                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    placeholder="#infantil #musica #shorts #instagram"
                    className="w-full px-3.5 py-2 text-xs text-[#0071E3] font-medium bg-white border border-black/[0.1] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Roteiro / observações detalhadas (opcional)
                </label>
                <textarea
                  rows={3}
                  value={scriptBody || description}
                  onChange={(e) => {
                    setScriptBody(e.target.value);
                    setDescription(e.target.value);
                  }}
                  placeholder="Escreva cenas, falas, cortes ou orientações..."
                  className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
                />
              </div>
            </div>
          </div>

          {/* Bottom Target Networks Row inside Form */}
          <div className="pt-3 border-t border-black/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#1D1D1F] mr-1">
                Para onde vai:
              </span>
              {NETWORKS.map((net) => {
                const selected = targetPlatforms.includes(net.id);
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => toggleFormPlatform(net.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      selected
                        ? `${net.accentBg} ${net.accentText} ${net.accentBorder}`
                        : 'bg-white text-[#6E6E73] border-black/[0.1] hover:bg-[#F5F5F7]'
                    }`}
                  >
                    {selected ? `✓ ${net.label}` : net.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3 py-2 rounded-lg">{error}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-black/[0.06]">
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
              className="px-4 py-2 text-sm font-medium text-[#1D1D1F] bg-[#F5F5F7] hover:bg-black/[0.08] disabled:opacity-60 rounded-xl"
            >
              {saving ? 'Salvando...' : editingItem ? 'Salvar alterações' : 'Salvar rascunho'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistFormItem(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 rounded-xl"
            >
              <Send className="w-4 h-4" />
              <span>{saving ? 'Enviando...' : 'Salvar, Aprovar e Postar'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filters Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as ContentPipelineStage | 'all')}
            className="px-3 py-2 text-xs font-medium bg-white border border-black/[0.08] rounded-xl"
          >
            <option value="all">Todos os status</option>
            {STAGES.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>

          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-black/[0.08] rounded-xl"
          >
            <option value="all">Todas as redes</option>
            <option value="instagram">Instagram</option>
            <option value="tiktok">TikTok</option>
            <option value="youtube">YouTube</option>
            <option value="facebook">Facebook</option>
          </select>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar título, legenda ou produto..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-black/[0.08] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/25"
          />
        </div>
      </div>

      {/* Organized Side-by-Side Content Cards */}
      {loading ? (
        <div className="h-44 bg-white rounded-2xl border border-black/[0.06] animate-pulse" />
      ) : visibleItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-12 text-center space-y-2">
          {section === 'calendar' ? (
            <Calendar className="w-8 h-8 text-[#86868B] mx-auto" />
          ) : section === 'scripts' ? (
            <FileText className="w-8 h-8 text-[#86868B] mx-auto" />
          ) : (
            <FolderKanban className="w-8 h-8 text-[#86868B] mx-auto" />
          )}
          <p className="text-sm font-medium text-[#1D1D1F]">
            Nenhum conteúdo nesta visão ainda
          </p>
          <p className="text-xs text-[#6E6E73]">
            Clique em &quot;Novo conteúdo&quot; para montar o vídeo, gerar legenda e aprovar a postagem.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const safeAsset = safeExternalUrl(item.asset_url);
            const safePub = safeExternalUrl(item.published_url);
            const linkedVideo = item.linked_video_id
              ? videos.find((v) => v.id === item.linked_video_id)
              : undefined;
            const ytId =
              extractYouTubeId(safeAsset) ||
              extractYouTubeId(safePub) ||
              extractYouTubeId(linkedVideo?.url);
            const isDirectVideoFile = Boolean(
              safeAsset && /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(safeAsset)
            );
            const isImageFile = Boolean(
              safeAsset && /\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i.test(safeAsset)
            );
            const thumbUrl = ytId
              ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
              : safeExternalUrl(linkedVideo?.thumbnail_url);

            const approvalMeta = approvalBadgeMeta(item.approval_status);
            const targetList =
              item.target_platforms && item.target_platforms.length > 0
                ? item.target_platforms
                : [(item.platform as VideoPlatformId) || 'instagram'];
            const publishResults = parsePublishResults(item.publish_results_json);
            const isApproving = approvingId === item.id;
            const isGeneratingCaption = generatingItemId === item.id;

            return (
              <article
                key={item.id}
                className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-4 hover:border-black/[0.12] transition-colors"
              >
                {/* Upper Side-by-Side Row: Left = Video & Info | Right = Legenda & Hashtags */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Left Side: Media Preview & Core Details */}
                  <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-4 min-w-0">
                    <div className="w-full sm:w-52 lg:w-full shrink-0">
                      {isDirectVideoFile && safeAsset ? (
                        <video
                          controls
                          preload="metadata"
                          src={safeAsset}
                          className="w-full aspect-video rounded-xl bg-black/5 border border-black/[0.06] object-cover"
                        />
                      ) : isImageFile && safeAsset ? (
                        <img
                          src={safeAsset}
                          alt={item.title}
                          className="w-full aspect-video rounded-xl bg-[#F5F5F7] border border-black/[0.06] object-cover"
                        />
                      ) : thumbUrl ? (
                        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#F5F5F7] border border-black/[0.06]">
                          <img
                            src={thumbUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                          {(safeAsset || safePub) && (
                            <a
                              href={safePub || safeAsset || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white/95 text-[#1D1D1F] rounded-lg border border-black/[0.08] hover:bg-white"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Abrir vídeo</span>
                            </a>
                          )}
                        </div>
                      ) : (
                        <div className="w-full aspect-video rounded-xl bg-[#F5F5F7] border border-black/[0.05] flex flex-col items-center justify-center gap-1.5 text-center px-4">
                          <Film className="w-6 h-6 text-[#86868B]" />
                          <span className="text-[11px] text-[#6E6E73]">
                            {safeAsset ? 'Material vinculado' : 'Sem prévia de mídia anexada'}
                          </span>
                          {(safeAsset || safePub) && (
                            <a
                              href={safePub || safeAsset || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0071E3] hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Abrir link</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 font-medium rounded-md ${approvalMeta.className}`}
                        >
                          {item.approval_status === 'published' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>{approvalMeta.label}</span>
                        </span>
                        <span className={`font-semibold ${stageTextColor(item.stage)}`}>
                          {stageLabel(item.stage)}
                        </span>
                        {item.scheduled_for && (
                          <span className="text-[#6E6E73] tabular-nums">
                            · {formatDateBR(item.scheduled_for)}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-semibold text-[#1D1D1F] leading-snug break-words">
                        {item.title}
                      </h3>

                      {item.linked_product_title && (
                        <p className="text-xs font-medium text-[#0071E3]">
                          Produto: {item.linked_product_title}
                        </p>
                      )}

                      {item.hook_notes && (
                        <p className="text-xs text-[#6E6E73] leading-relaxed break-words">
                          <span className="font-medium text-[#1D1D1F]">Gancho:</span>{' '}
                          {item.hook_notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right Side: Organized Auto-Caption + Hashtags Box */}
                  <div className="lg:col-span-7 rounded-xl bg-[#F5F5F7]/75 border border-black/[0.05] p-4 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5">
                      <span className="text-xs font-semibold text-[#1D1D1F]">
                        Legenda &amp; Hashtags para Publicação
                      </span>
                      <button
                        type="button"
                        disabled={isGeneratingCaption}
                        onClick={() => handleCardGenerateCaption(item)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#0071E3] bg-white hover:bg-[#0071E3]/8 border border-[#0071E3]/25 rounded-lg transition-colors disabled:opacity-60"
                      >
                        {isGeneratingCaption ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isGeneratingCaption
                            ? 'Gerando...'
                            : item.caption
                              ? 'Regerar legenda'
                              : 'Gerar legenda automática'}
                        </span>
                      </button>
                    </div>

                    {item.caption ? (
                      <p className="text-sm text-[#1D1D1F] whitespace-pre-line leading-relaxed break-words">
                        {item.caption}
                      </p>
                    ) : (
                      <p className="text-xs text-[#6E6E73] italic">
                        Nenhuma legenda definida ainda. Clique em &quot;Gerar legenda automática&quot; ou aprove direto para gerar antes do envio.
                      </p>
                    )}

                    {item.hashtags ? (
                      <div className="flex items-start gap-1.5 pt-1 text-xs font-medium text-[#0071E3] break-words">
                        <Hash className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{item.hashtags}</span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#86868B]">
                        Hashtags serão preenchidas automaticamente de acordo com o vídeo.
                      </p>
                    )}

                    {(item.script_body || item.description) && (
                      <div className="pt-2 border-t border-black/[0.06] text-xs text-[#6E6E73] leading-relaxed line-clamp-3 break-words">
                        <span className="font-medium text-[#1D1D1F]">Roteiro/Notas:</span>{' '}
                        {item.script_body || item.description}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Row ("Fileirinha embaixo"): Target Platforms + 1-Click Approve & Post */}
                <div className="pt-3.5 border-t border-black/[0.06] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#6E6E73] mr-1">
                        Vai para:
                      </span>
                      {NETWORKS.map((net) => {
                        const active = targetList.includes(net.id);
                        return (
                          <button
                            key={net.id}
                            type="button"
                            onClick={() => handleCardTogglePlatform(item, net.id)}
                            title={
                              active
                                ? `Remover ${net.label} desta postagem`
                                : `Incluir ${net.label} nesta postagem`
                            }
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                              active
                                ? `${net.accentBg} ${net.accentText} ${net.accentBorder}`
                                : 'bg-white text-[#86868B] border-black/[0.08] hover:text-[#1D1D1F]'
                            }`}
                          >
                            {active ? `✓ ${net.label}` : net.label}
                          </button>
                        );
                      })}
                    </div>

                    {publishResults.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6E6E73]">
                        {publishResults.map((res, idx) => (
                          <span key={`${res.platform}-${idx}`}>
                            <span className="font-semibold text-[#1D1D1F] capitalize">
                              {res.platform}:
                            </span>{' '}
                            {res.status === 'published'
                              ? 'Publicado via Meta API'
                              : res.task_code
                                ? `OpenCode (${res.task_code})`
                                : res.message}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isApproving}
                      onClick={() => handleApproveAndPublish(item)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-colors disabled:opacity-60 ${
                        item.approval_status === 'pending_approval'
                          ? 'bg-[#16A34A] hover:bg-[#15803D] text-white'
                          : 'bg-[#0071E3] hover:bg-[#0077ED] text-white'
                      }`}
                    >
                      {isApproving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isApproving
                          ? 'Aprovando e postando...'
                          : item.approval_status === 'pending_approval'
                            ? 'Aprovar e Postar'
                            : 'Postar novamente'}
                      </span>
                    </button>

                    <select
                      value={item.stage}
                      onChange={(e) =>
                        handleStageQuickChange(item, e.target.value as ContentPipelineStage)
                      }
                      aria-label={`Alterar status de ${item.title}`}
                      className="px-2.5 py-2 text-xs bg-[#F5F5F7] border border-black/[0.06] rounded-xl"
                    >
                      {STAGES.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="p-2 rounded-xl text-[#86868B] hover:text-[#1D1D1F] hover:bg-[#F5F5F7]"
                      title="Editar"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="p-2 rounded-xl text-[#86868B] hover:text-[#DC2626] hover:bg-[#DC2626]/10"
                      title="Excluir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
