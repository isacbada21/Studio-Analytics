import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Link2,
  LogOut,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiAnalysisRecord,
  SocialApiCredentialStatus,
  SocialChannelRecord,
  VideoPlatformId,
} from '../../shared/types.ts';
import {
  analyzeSocialChannelRequest,
  ApiRequestError,
  connectSocialChannelRequest,
  createAgentTaskRequest,
  deleteSocialChannelRequest,
  fetchSocialChannels,
  saveSocialCredentialRequest,
  syncSocialChannelRequest,
  syncYouTubeWithGoogleOAuthRequest,
} from '../services/api.ts';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
  googleSignInForYouTube,
  googleSignOut,
  initGoogleAuth,
} from '../services/googleAuth.ts';
import {
  formatDateTimeBR,
  formatNumber,
  formatPlatformName,
  safeExternalUrl,
} from '../utils/format.ts';
import { StructuredAiReportCard } from './StructuredAiReportCard.tsx';

interface SocialChannelPanelProps {
  platform: VideoPlatformId;
  onDataChanged: () => void;
}

export const SocialChannelPanel: React.FC<SocialChannelPanelProps> = ({
  platform,
  onDataChanged,
}) => {
  const [channels, setChannels] = useState<SocialChannelRecord[]>([]);
  const [credentials, setCredentials] = useState<SocialApiCredentialStatus[]>([]);
  const [loading, setLoading] = useState(true);

  const [urlInput, setUrlInput] = useState('');
  const [externalIdInput, setExternalIdInput] = useState('');
  const [connecting, setConnecting] = useState(false);

  const [showApiConfig, setShowApiConfig] = useState(false);
  const [apiTokenInput, setApiTokenInput] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [analysis, setAnalysis] = useState<AiAnalysisRecord | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(() => getGoogleAccessToken());
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);

  const credPlatform: 'youtube' | 'meta' | 'tiktok' =
    platform === 'youtube' ? 'youtube' : platform === 'tiktok' ? 'tiktok' : 'meta';

  const loadChannels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSocialChannels(platform);
      setChannels(res.channels);
      setCredentials(res.credentials);
    } finally {
      setLoading(false);
    }
  }, [platform]);

  useEffect(() => {
    setAnalysis(null);
    setFeedback(null);
    loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (platform !== 'youtube') return;
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
      },
      (user) => {
        setGoogleUser(user);
        setGoogleToken(getGoogleAccessToken());
      }
    );
    return unsubscribe;
  }, [platform]);

  const activeCred = credentials.find((c) => c.platform === credPlatform);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setConnecting(true);
    setFeedback(null);
    try {
      const res = await connectSocialChannelRequest({
        urlOrHandle: urlInput.trim(),
        platform,
        external_channel_id: externalIdInput.trim() || null,
      });
      setUrlInput('');
      setExternalIdInput('');
      setFeedback({ ok: true, text: res.message });
      await loadChannels();
      onDataChanged();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao conectar canal.',
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleGoogleYouTubeConnect = async () => {
    setSigningInGoogle(true);
    setFeedback(null);
    try {
      const { user, accessToken } = await googleSignInForYouTube();
      setGoogleUser(user);
      setGoogleToken(accessToken);

      setSyncingGoogle(true);
      const res = await syncYouTubeWithGoogleOAuthRequest(accessToken);
      setFeedback({ ok: true, text: res.message });
      await loadChannels();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        clearGoogleAccessToken();
        setGoogleToken(null);
      }
      setFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível concluir o login com o Google. Libere pop-ups e tente novamente.',
      });
    } finally {
      setSigningInGoogle(false);
      setSyncingGoogle(false);
    }
  };

  const handleGoogleYouTubeSync = async () => {
    const token = googleToken ?? getGoogleAccessToken();
    if (!token) {
      await handleGoogleYouTubeConnect();
      return;
    }
    setSyncingGoogle(true);
    setFeedback(null);
    try {
      const res = await syncYouTubeWithGoogleOAuthRequest(token);
      setFeedback({ ok: true, text: res.message });
      await loadChannels();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        clearGoogleAccessToken();
        setGoogleToken(null);
      }
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao sincronizar conta Google.',
      });
    } finally {
      setSyncingGoogle(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleSignOut();
    setGoogleUser(null);
    setGoogleToken(null);
    setFeedback({ ok: true, text: 'Conta Google desconectada desta sessão.' });
  };

  const handleSync = async (id: number) => {
    setSyncingId(id);
    setFeedback(null);
    try {
      const liveToken =
        platform === 'youtube' ? (googleToken ?? getGoogleAccessToken()) : null;
      const res = await syncSocialChannelRequest(id, liveToken);
      setFeedback({
        ok: res.channel.last_sync_status !== 'error',
        text: res.message,
      });
      await loadChannels();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        clearGoogleAccessToken();
        setGoogleToken(null);
      }
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao sincronizar canal.',
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleAnalyzeChannel = async (id: number) => {
    setAnalyzingId(id);
    setFeedback(null);
    try {
      const res = await analyzeSocialChannelRequest(id);
      setAnalysis(res.analysis);
      setFeedback({ ok: true, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao analisar canal com IA.',
      });
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleDelegateOpenCode = async (ch: SocialChannelRecord) => {
    setFeedback(null);
    try {
      await createAgentTaskRequest({
        title: `Coletar métricas e vídeos de ${ch.channel_name} (${formatPlatformName(ch.platform)})`,
        description: `Verificar canal ${ch.channel_url} (${ch.channel_handle ?? ''}) e atualizar visualizações, seguidores e desempenho de vídeos no STUDIO OS.`,
        task_type: 'collect_metrics',
        priority: 'high',
        payload: {
          platform: ch.platform,
          channel_id: ch.id,
          channel_url: ch.channel_url,
          external_channel_id: ch.external_channel_id,
        },
      });
      setFeedback({
        ok: true,
        text: 'Tarefa enviada para a fila do OpenCode.',
      });
      onDataChanged();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao criar tarefa OpenCode.',
      });
    }
  };

  const handleDeleteChannel = async (id: number) => {
    await deleteSocialChannelRequest(id);
    await loadChannels();
    onDataChanged();
  };

  const handleSaveCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiTokenInput.trim()) return;
    setSavingCred(true);
    setFeedback(null);
    try {
      const res = await saveSocialCredentialRequest({
        platform: credPlatform,
        token: apiTokenInput.trim(),
      });
      setCredentials(res.credentials);
      setApiTokenInput('');
      setShowApiConfig(false);
      setFeedback({ ok: true, text: res.message });
      if (channels[0]) {
        await handleSync(channels[0].id);
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao salvar credencial.',
      });
    } finally {
      setSavingCred(false);
    }
  };

  const handleClearCredential = async () => {
    setSavingCred(true);
    try {
      const res = await saveSocialCredentialRequest({
        platform: credPlatform,
        clear: true,
      });
      setCredentials(res.credentials);
      setFeedback({ ok: true, text: res.message });
    } finally {
      setSavingCred(false);
    }
  };

  const placeholderUrl =
    platform === 'youtube'
      ? 'https://www.youtube.com/@seucanal ou /channel/UC...'
      : platform === 'instagram'
        ? 'https://www.instagram.com/seuperfil'
        : platform === 'tiktok'
          ? 'https://www.tiktok.com/@seuperfil'
          : 'https://www.facebook.com/suapagina';

  const credentialLabel =
    platform === 'youtube'
      ? 'YouTube Data API v3 Key'
      : platform === 'tiktok'
        ? 'TikTok API Token'
        : 'Meta Graph API Access Token (Instagram / Facebook)';

  return (
    <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-[#1D1D1F]">
            Canal conectado &amp; Integração — {formatPlatformName(platform)}
          </h3>
          <p className="text-xs text-[#6E6E73]">
            {platform === 'youtube'
              ? 'Entre com sua conta Google em 1 clique para conectar automaticamente seu canal e vídeos do YouTube, ou cole um link público.'
              : 'Cadastre o perfil/página da rede, conecte sua credencial oficial (se disponível) ou acione o OpenCode e a IA para analisar este canal.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowApiConfig((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors self-start sm:self-auto ${
            activeCred?.configured
              ? 'bg-[#16A34A]/8 text-[#15803D] border-[#16A34A]/20'
              : 'bg-[#F5F5F7] text-[#1D1D1F] border-black/[0.08] hover:border-black/[0.2]'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>
            {activeCred?.configured
              ? `API ativa (${activeCred.masked_preview})`
              : platform === 'youtube'
                ? 'API Key opcional'
                : `Conectar API ${platform === 'tiktok' ? 'TikTok' : 'Meta'}`}
          </span>
        </button>
      </div>

      {/* 1-Click Official Google Sign-In for YouTube */}
      {platform === 'youtube' && (
        <div className="rounded-xl border border-black/[0.08] bg-[#F5F5F7]/70 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {googleToken && googleUser ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                {googleUser.photoURL ? (
                  <img
                    src={googleUser.photoURL}
                    alt={googleUser.displayName ?? 'Conta Google'}
                    className="w-9 h-9 rounded-full border border-black/[0.08] shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-white border border-black/[0.08] flex items-center justify-center text-xs font-semibold text-[#1D1D1F] shrink-0">
                    G
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F] truncate">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                    <span className="truncate">
                      Google conectado: {googleUser.displayName || googleUser.email}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6E6E73] truncate">
                    {googleUser.email} · Acesso somente leitura ao seu canal YouTube
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleGoogleYouTubeSync}
                  disabled={syncingGoogle}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D1D1F] hover:bg-[#333336] disabled:opacity-50 rounded-xl"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingGoogle ? 'animate-spin' : ''}`} />
                  <span>{syncingGoogle ? 'Sincronizando...' : 'Sincronizar meu YouTube'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] bg-white border border-black/[0.08] rounded-xl"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Desconectar</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#1D1D1F]">
                  Conexão direta com sua conta Google
                </div>
                <p className="text-[11px] text-[#6E6E73]">
                  {googleUser
                    ? `Sessão Google (${googleUser.email}) precisa ser renovada para puxar seus inscritos e vídeos automaticamente.`
                    : 'Sem buscar chave manual: faça login com o Google e o STUDIO OS importa seu canal, inscritos, visualizações e vídeos.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoogleYouTubeConnect}
                disabled={signingInGoogle || syncingGoogle}
                className="gsi-material-button inline-flex items-center justify-center gap-2.5 px-4 py-2 bg-white hover:bg-[#F8F9FA] active:bg-[#F1F3F4] text-[#1F1F1F] text-xs font-medium border border-[#747775]/40 rounded-xl shadow-xs transition-colors disabled:opacity-50 shrink-0"
              >
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="w-4 h-4 shrink-0 block"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>
                  {signingInGoogle || syncingGoogle
                    ? 'Conectando Google...'
                    : googleUser
                      ? 'Reconectar com Google'
                      : 'Entrar com Google'}
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Optional Official API Key Configuration Drawer */}
      {showApiConfig && (
        <form
          onSubmit={handleSaveCredential}
          className="bg-[#F5F5F7] rounded-xl p-4 space-y-3 border border-black/[0.06]"
        >
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#1D1D1F]">
              {credentialLabel}
            </label>
            {activeCred?.configured && activeCred.source === 'server_vault' && (
              <button
                type="button"
                onClick={handleClearCredential}
                disabled={savingCred}
                className="text-xs text-[#DC2626] hover:underline"
              >
                Remover chave salva
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#6E6E73]">
            Guardada com criptografia AES-256-GCM somente no servidor local (nunca vai para o navegador).
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              autoComplete="off"
              value={apiTokenInput}
              onChange={(e) => setApiTokenInput(e.target.value)}
              placeholder={
                activeCred?.configured
                  ? `Chave atual: ${activeCred.masked_preview} (cole outra para substituir)`
                  : 'Cole sua chave/token oficial aqui...'
              }
              className="flex-1 px-3.5 py-2 text-xs bg-white border border-black/[0.12] rounded-xl font-mono"
            />
            <button
              type="submit"
              disabled={savingCred || !apiTokenInput.trim()}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D1D1F] hover:bg-[#333336] disabled:opacity-50 rounded-xl whitespace-nowrap"
            >
              {savingCred ? 'Salvando...' : 'Salvar e sincronizar'}
            </button>
          </div>
        </form>
      )}

      {/* Connect Channel Form */}
      <form onSubmit={handleConnect} className="flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <Link2 className="w-4 h-4 text-[#86868B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={placeholderUrl}
            className="w-full pl-9 pr-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
          />
        </div>
        {(platform === 'instagram' || platform === 'facebook') && (
          <input
            type="text"
            value={externalIdInput}
            onChange={(e) => setExternalIdInput(e.target.value)}
            placeholder="ID da conta/página (opcional p/ Meta API)"
            className="md:w-64 px-3.5 py-2 text-xs border border-black/[0.12] rounded-xl font-mono"
          />
        )}
        <button
          type="submit"
          disabled={connecting || !urlInput.trim()}
          className="px-4 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 rounded-xl whitespace-nowrap"
        >
          {connecting ? 'Conectando...' : channels.length > 0 ? 'Adicionar outro canal' : 'Conectar canal'}
        </button>
      </form>

      {feedback && (
        <div
          className={`text-xs px-3.5 py-2.5 rounded-xl space-y-1.5 ${
            feedback.ok
              ? 'bg-[#16A34A]/10 text-[#15803D]'
              : 'bg-[#DC2626]/10 text-[#DC2626]'
          }`}
        >
          <p>{feedback.text}</p>
          {!feedback.ok &&
            /https:\/\/console\.developers\.google\.com\/apis\/[^\s)]+/.test(feedback.text) && (
              <a
                href={
                  /https:\/\/console\.developers\.google\.com\/apis\/[^\s)]+/.exec(
                    feedback.text
                  )?.[0]
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold underline"
              >
                <span>Abrir Google Cloud para ativar YouTube Data API v3</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
        </div>
      )}

      {/* Registered Channels List */}
      {!loading && channels.length > 0 && (
        <div className="space-y-3 pt-1">
          {channels.map((ch) => {
            const safeUrl = safeExternalUrl(ch.channel_url);
            const safeAvatar = safeExternalUrl(ch.avatar_url);
            return (
              <div
                key={ch.id}
                className="rounded-xl border border-black/[0.08] bg-[#F5F5F7]/60 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {safeAvatar ? (
                    <img
                      src={safeAvatar}
                      alt={ch.channel_name}
                      className="w-11 h-11 rounded-full object-cover border border-black/[0.08] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-white border border-black/[0.08] flex items-center justify-center text-sm font-semibold text-[#1D1D1F] shrink-0">
                      {ch.channel_name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#1D1D1F] truncate">
                        {ch.channel_name}
                      </span>
                      {ch.channel_handle && (
                        <span className="text-xs text-[#6E6E73]">{ch.channel_handle}</span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md ${
                          ch.api_connected
                            ? 'bg-[#16A34A]/10 text-[#15803D]'
                            : ch.last_sync_status === 'synced'
                              ? 'bg-[#0071E3]/10 text-[#0071E3]'
                              : ch.last_sync_status === 'error'
                                ? 'bg-[#DC2626]/10 text-[#DC2626]'
                                : 'bg-black/[0.06] text-[#6E6E73]'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          {ch.api_connected
                            ? 'API Oficial conectada'
                            : ch.last_sync_status === 'synced'
                              ? 'Feed público sincronizado'
                              : 'Aguardando API / OpenCode'}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E6E73] mt-1 tabular-nums">
                      {ch.subscribers_count > 0 && (
                        <span>
                          <strong className="text-[#1D1D1F]">
                            {formatNumber(ch.subscribers_count)}
                          </strong>{' '}
                          {ch.platform === 'youtube' ? 'inscritos' : 'seguidores'}
                        </span>
                      )}
                      {ch.total_views > 0 && (
                        <span>
                          <strong className="text-[#1D1D1F]">
                            {formatNumber(ch.total_views)}
                          </strong>{' '}
                          views
                        </span>
                      )}
                      {ch.videos_count > 0 && (
                        <span>
                          <strong className="text-[#1D1D1F]">
                            {formatNumber(ch.videos_count)}
                          </strong>{' '}
                          vídeos/posts
                        </span>
                      )}
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0071E3] hover:underline"
                        >
                          <span>Abrir canal</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {ch.last_synced_at && (
                        <span className="text-[11px]">
                          Sincronizado em {formatDateTimeBR(ch.last_synced_at)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSync(ch.id)}
                    disabled={syncingId === ch.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-black/[0.1] hover:border-black/[0.2] rounded-xl text-[#1D1D1F]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncingId === ch.id ? 'animate-spin' : ''}`}
                    />
                    <span>{syncingId === ch.id ? 'Sincronizando...' : 'Sincronizar'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAnalyzeChannel(ch.id)}
                    disabled={analyzingId === ch.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1D1D1F] hover:bg-[#333336] text-white rounded-xl"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{analyzingId === ch.id ? 'Analisando...' : 'Analisar com IA'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelegateOpenCode(ch)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-black/[0.1] hover:border-black/[0.2] rounded-xl text-[#1D1D1F]"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>OpenCode</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteChannel(ch.id)}
                    className="p-1.5 text-[#86868B] hover:text-[#DC2626] rounded-lg"
                    title="Remover canal"
                    aria-label="Remover canal"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Organized AI Analysis Report for this Channel */}
      {analysis && (
        <StructuredAiReportCard
          analysis={analysis}
          compact
          onDismiss={() => setAnalysis(null)}
          onSendToOpenCode={async (rec) => {
            await createAgentTaskRequest({
              title: `Executar plano IA: ${rec.prompt_summary.slice(0, 75)}`,
              description: rec.recommendations.slice(0, 1200),
              task_type: 'custom_checklist',
              priority: 'high',
            });
            setFeedback({
              ok: true,
              text: 'Recomendações enviadas para a fila do OpenCode.',
            });
            onDataChanged();
          }}
        />
      )}
    </div>
  );
};
