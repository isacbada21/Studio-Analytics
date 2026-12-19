import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Layers,
  Lock,
  Play,
  ShieldCheck,
} from 'lucide-react';
import type {
  ConnectorCategory,
  IntegrationsOverviewResponse,
  PlatformConnectorInfo,
  PlatformModuleDescriptor,
  ServiceHealthLevel,
  UpdateLogRecord,
} from '../../shared/types.ts';
import {
  fetchConnectors,
  fetchHealth,
  fetchIntegrationsOverview,
  getAdminToken,
  setAdminToken,
} from '../services/api.ts';
import { formatDateTimeBR, formatSourceLabel } from '../utils/format.ts';

export type ApiSectionView =
  | 'all'
  | 'local-api'
  | 'connectors'
  | 'history'
  | 'status'
  | 'security';

interface ApiAndHistorySectionProps {
  logs: UpdateLogRecord[];
  view?: ApiSectionView;
  onTokenChanged?: () => void;
}

interface HealthPayload {
  status: string;
  service: string;
  version: string;
  database: { connected: boolean; path: string; totalSnapshots: number };
  timestamp: string;
}

const ENDPOINTS = [
  { method: 'GET', path: '/api/health', desc: 'Status do servidor Node.js e conexão SQLite.' },
  { method: 'GET', path: '/api/dashboard?period=30d', desc: 'Resumo geral, plataformas, comparativos e metas.' },
  { method: 'GET', path: '/api/metrics?platform=instagram', desc: 'Consulta snapshots persistidos por plataforma.' },
  { method: 'POST', path: '/api/metrics', desc: 'Registra novas métricas (respeita permissão OpenCode).' },
  { method: 'POST', path: '/api/metrics/batch', desc: 'Registra múltiplas plataformas em uma única requisição.' },
  { method: 'GET', path: '/api/products', desc: 'Lista catálogo de produtos com totais de vendas.' },
  { method: 'POST', path: '/api/products', desc: 'Cadastra produto (respeita permissão OpenCode).' },
  { method: 'GET', path: '/api/content', desc: 'Lista pipeline editorial (ideias, roteiros, publicações).' },
  { method: 'GET', path: '/api/agent/status', desc: 'Estado e fila do agente OpenCode.' },
  { method: 'GET', path: '/api/agent/tasks', desc: 'Lista tarefas pendentes, em execução ou concluídas.' },
  { method: 'POST', path: '/api/agent/tasks/:id/status', desc: 'OpenCode atualiza status da tarefa.' },
  { method: 'POST', path: '/api/agent/tasks/:id/result', desc: 'OpenCode envia resultado estruturado da tarefa.' },
  { method: 'GET', path: '/api/integrations/overview', desc: 'Painel unificado de saúde e logs de integração.' },
];

const CONNECTOR_CATEGORIES: Array<{
  key: ConnectorCategory;
  title: string;
  subtitle: string;
}> = [
  {
    key: 'automation',
    title: 'Automações e API local',
    subtitle: 'Canais ativos para operação local e agente OpenCode',
  },
  {
    key: 'commerce',
    title: 'Plataformas comerciais e afiliados',
    subtitle: 'Conectores preparados para vendas, comissões e inteligência de produtos',
  },
  {
    key: 'social',
    title: 'Redes sociais',
    subtitle: 'Conectores preparados para coleta automática de audiência e vídeos',
  },
];

function healthDotClass(level: ServiceHealthLevel): string {
  if (level === 'green') return 'bg-[#16A34A]';
  if (level === 'yellow') return 'bg-[#D97706]';
  return 'bg-[#DC2626]';
}

function healthLabel(level: ServiceHealthLevel): string {
  if (level === 'green') return 'Operacional';
  if (level === 'yellow') return 'Atenção / pendente';
  return 'Erro';
}

export const ApiAndHistorySection: React.FC<ApiAndHistorySectionProps> = ({
  logs,
  view = 'all',
  onTokenChanged,
}) => {
  const [connectors, setConnectors] = useState<PlatformConnectorInfo[]>([]);
  const [modules, setModules] = useState<PlatformModuleDescriptor[]>([]);
  const [overview, setOverview] = useState<IntegrationsOverviewResponse | null>(null);
  const [healthData, setHealthData] = useState<HealthPayload | null>(null);
  const [healthRaw, setHealthRaw] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tokenDraft, setTokenDraft] = useState(getAdminToken() ?? '');
  const [tokenSavedMsg, setTokenSavedMsg] = useState<string | null>(null);

  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const curlAgentExample = `curl -X GET ${originUrl}/api/agent/tasks \\
  -H "Authorization: Bearer SEU_OPENCODE_AGENT_TOKEN"`;

  const powershellMetricExample = `Invoke-RestMethod -Uri "${originUrl}/api/metrics" -Method Post -ContentType "application/json" -Body (@{
  platform = "shopee"
  recorded_at = "${new Date().toISOString().slice(0, 10)}"
  clicks = 95
  orders = 4
  products_sold = 5
  commission = 38.40
  revenue = 480.00
  source = "opencode-api"
} | ConvertTo-Json)`;

  const loadHealthAndOverview = async () => {
    setTesting(true);
    try {
      const [h, ov] = await Promise.all([fetchHealth(), fetchIntegrationsOverview()]);
      setHealthData(h);
      setHealthRaw(JSON.stringify(h, null, 2));
      setOverview(ov);
    } catch (err) {
      setHealthRaw(err instanceof Error ? err.message : 'Falha ao consultar /api/health');
    } finally {
      setTesting(false);
    }
  };

  useEffect(() => {
    if (view === 'all' || view === 'connectors') {
      fetchConnectors()
        .then((res) => {
          setConnectors(res.connectors);
          setModules(res.modules ?? []);
        })
        .catch(() => {});
    }
    if (view === 'status' || view === 'security') {
      loadHealthAndOverview();
    }
  }, [view]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleSaveSessionToken = (e: React.FormEvent) => {
    e.preventDefault();
    setAdminToken(tokenDraft);
    setTokenSavedMsg(
      tokenDraft.trim()
        ? 'Token aplicado nesta sessão em memória (não gravado em localStorage).'
        : 'Token de sessão limpo.'
    );
    onTokenChanged?.();
  };

  const showLocalApi = view === 'all' || view === 'local-api';
  const showConnectors = view === 'all' || view === 'connectors';
  const showHistory = view === 'all' || view === 'history';
  const showStatus = view === 'status';
  const showSecurity = view === 'security';

  return (
    <div className="space-y-6 animate-enter">
      {/* Unified Integrations Health & Monitoring */}
      {showStatus && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-[#1D1D1F]">
                  Monitoramento e Saúde das Integrações
                </h2>
                <p className="text-xs text-[#6E6E73] mt-0.5">
                  Separa estado do serviço, autenticação e disponibilidade real sem simular conexões.
                </p>
              </div>
              <button
                type="button"
                onClick={loadHealthAndOverview}
                disabled={testing}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1D1D1F] hover:bg-[#333336] rounded-xl transition-colors whitespace-nowrap self-start sm:self-auto"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{testing ? 'Verificando...' : 'Atualizar diagnóstico'}</span>
              </button>
            </div>

            {overview && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[#6E6E73]">
                      <th className="py-2.5 pr-4 font-medium">Serviço</th>
                      <th className="py-2.5 px-3 font-medium">Sinal</th>
                      <th className="py-2.5 px-3 font-medium">Serviço</th>
                      <th className="py-2.5 px-3 font-medium">Autenticação</th>
                      <th className="py-2.5 px-3 font-medium">Disponibilidade</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Latência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {overview.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#1D1D1F]">{item.name}</div>
                          <div className="text-[11px] text-[#86868B]">{item.notes}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#1D1D1F]">
                            <span
                              className={`w-2 h-2 rounded-full ${healthDotClass(item.health)}`}
                            />
                            {healthLabel(item.health)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[#1D1D1F]">{item.service_status}</td>
                        <td className="py-3 px-3 text-[#6E6E73]">{item.auth_status}</td>
                        <td className="py-3 px-3 text-[#6E6E73]">{item.availability}</td>
                        <td className="py-3 pl-3 text-right tabular-nums text-[#6E6E73]">
                          {item.latency_ms !== null ? `${item.latency_ms} ms` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {healthData && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div className="rounded-xl bg-[#F5F5F7] p-4 space-y-1">
                  <div className="text-xs text-[#6E6E73]">Plataforma</div>
                  <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#16A34A]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {healthData.service} v{healthData.version}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#F5F5F7] p-4 space-y-1">
                  <div className="text-xs text-[#6E6E73]">Banco SQLite</div>
                  <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D1D1F] tabular-nums">
                    <Database className="w-4 h-4 text-[#0071E3]" />
                    <span>{healthData.database.totalSnapshots} snapshots</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#F5F5F7] p-4 space-y-1">
                  <div className="text-xs text-[#6E6E73]">Última checagem</div>
                  <div className="text-sm font-semibold text-[#1D1D1F] tabular-nums">
                    {formatDateTimeBR(healthData.timestamp)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {overview && overview.recentErrors.length > 0 && (
            <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-3">
              <h3 className="text-sm font-semibold text-[#1D1D1F]">
                Alertas e erros recentes de integração
              </h3>
              <div className="divide-y divide-black/[0.05] text-xs">
                {overview.recentErrors.map((err) => (
                  <div key={err.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-semibold uppercase text-[#DC2626] mr-2">
                        {err.service}
                      </span>
                      <span className="text-[#1D1D1F]">{err.message}</span>
                    </div>
                    <span className="text-[#86868B] tabular-nums shrink-0">
                      {formatDateTimeBR(err.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Security & Access Controls */}
      {showSecurity && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#16A34A]" />
              <div>
                <h2 className="text-xl font-semibold text-[#1D1D1F]">
                  Segurança, Segredos e Acessos
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  Arquitetura de proteção local do STUDIO OS no Node.js.
                </p>
              </div>
            </div>

            {overview && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div className="bg-[#F5F5F7] rounded-xl p-4 space-y-1">
                  <div className="text-[#6E6E73]">Isolamento de chaves</div>
                  <div className="font-semibold text-[#16A34A]">
                    Chaves criptografadas apenas no servidor
                  </div>
                  <div className="text-[#6E6E73]">
                    Nenhuma API Key secreta é enviada ao frontend.
                  </div>
                </div>
                <div className="bg-[#F5F5F7] rounded-xl p-4 space-y-1">
                  <div className="text-[#6E6E73]">Execução de comandos</div>
                  <div className="font-semibold text-[#16A34A]">
                    Bloqueada na API HTTP
                  </div>
                  <div className="text-[#6E6E73]">
                    OpenCode recebe apenas tarefas estruturadas com aprovação opcional.
                  </div>
                </div>
                <div className="bg-[#F5F5F7] rounded-xl p-4 space-y-1">
                  <div className="text-[#6E6E73]">Tokens opcionais (.env)</div>
                  <div className="font-semibold text-[#1D1D1F]">
                    Admin:{' '}
                    {overview.security.admin_token_configured ? 'Ativo' : 'Local aberto'} ·
                    Agente:{' '}
                    {overview.security.agent_token_configured ? 'Ativo' : 'Local aberto'}
                  </div>
                  <div className="text-[#6E6E73]">
                    Configure STUDIO_ADMIN_TOKEN e OPENCODE_AGENT_TOKEN para proteger rotas.
                  </div>
                </div>
              </div>
            )}

            <form
              onSubmit={handleSaveSessionToken}
              className="pt-4 border-t border-black/[0.06] space-y-3 max-w-xl"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                <Lock className="w-3.5 h-3.5 text-[#0071E3]" />
                <span>Desbloquear sessão administrativa (se STUDIO_ADMIN_TOKEN estiver ativo)</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                  placeholder="Informe o STUDIO_ADMIN_TOKEN apenas se configurado no .env"
                  className="flex-1 px-3 py-2 text-xs border border-black/[0.12] rounded-xl font-mono"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1D1D1F] rounded-xl whitespace-nowrap"
                >
                  Aplicar na sessão
                </button>
              </div>
              {tokenSavedMsg && (
                <p className="text-xs text-[#16A34A]">{tokenSavedMsg}</p>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Local OpenCode API Section */}
      {showLocalApi && (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-[#1D1D1F]">
                API Local do STUDIO OS & OpenCode
              </h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">
                Base ativa em <span className="font-mono text-[#1D1D1F]">{originUrl}/api</span> ·
                Todas as rotas suportam leitura e gravação persistida em SQLite.
              </p>
            </div>

            <button
              type="button"
              onClick={loadHealthAndOverview}
              disabled={testing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1D1D1F] hover:bg-[#333336] rounded-xl transition-colors whitespace-nowrap self-start sm:self-auto"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{testing ? 'Consultando...' : 'Testar GET /api/health'}</span>
            </button>
          </div>

          {healthRaw && (
            <pre className="p-4 rounded-xl bg-[#F5F5F7] text-xs font-mono text-[#1D1D1F] overflow-x-auto border border-black/[0.06]">
              {healthRaw}
            </pre>
          )}

          <div className="overflow-x-auto border-t border-black/[0.06] pt-4">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                  <th className="py-2.5 pr-4 font-medium">Método</th>
                  <th className="py-2.5 px-4 font-medium">Endpoint</th>
                  <th className="py-2.5 pl-4 font-medium">Função</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] text-xs">
                {ENDPOINTS.map((ep) => (
                  <tr key={`${ep.method}-${ep.path}`}>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-[#0071E3]">
                      {ep.method}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#1D1D1F]">{ep.path}</td>
                    <td className="py-2.5 pl-4 text-[#6E6E73]">{ep.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#1D1D1F]">
                  Consultar tarefas do OpenCode (cURL)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('curl', curlAgentExample)}
                  className="inline-flex items-center gap-1 text-xs text-[#0071E3] hover:underline"
                >
                  {copiedId === 'curl' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-[#F5F5F7] text-[11px] font-mono text-[#1D1D1F] overflow-x-auto leading-relaxed">
                {curlAgentExample}
              </pre>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#1D1D1F]">
                  Enviar métricas Shopee (PowerShell Windows)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('ps', powershellMetricExample)}
                  className="inline-flex items-center gap-1 text-xs text-[#0071E3] hover:underline"
                >
                  {copiedId === 'ps' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-[#F5F5F7] text-[11px] font-mono text-[#1D1D1F] overflow-x-auto leading-relaxed">
                {powershellMetricExample}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Modular Architecture & Connectors Readiness */}
      {showConnectors && (
        <div className="space-y-6">
          {modules.length > 0 && (
            <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-5">
              <div>
                <h2 className="text-xl font-semibold text-[#1D1D1F]">
                  Arquitetura modular do STUDIO OS
                </h2>
                <p className="text-xs text-[#6E6E73] mt-0.5">
                  Todos os 6 pilares operam sobre o mesmo banco SQLite local com contratos preparados para APIs oficiais.
                </p>
              </div>

              <div className="divide-y divide-black/[0.05]">
                {modules.map((mod) => (
                  <div
                    key={mod.id}
                    className="py-4 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono text-[#86868B] tabular-nums">
                          0{mod.order}.
                        </span>
                        <span className="text-sm font-semibold text-[#1D1D1F]">
                          {mod.title}
                        </span>
                        <span aria-hidden="true" className="text-[#D2D2D7]">
                          ·
                        </span>
                        <span className="text-xs text-[#6E6E73]">{mod.description}</span>
                      </div>
                      <div className="text-xs text-[#6E6E73] leading-relaxed">
                        <span className="font-medium text-[#1D1D1F]">Ativo hoje:</span>{' '}
                        {mod.todaySupport}
                      </div>
                      <div className="text-[11px] font-mono text-[#86868B]">
                        Tabelas SQLite: {mod.preparedTables.join(', ')}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
                      {mod.status === 'active' ? (
                        <span className="inline-flex items-center gap-1.5 text-[#16A34A]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Ativo</span>
                        </span>
                      ) : mod.status === 'partial' ? (
                        <span className="inline-flex items-center gap-1.5 text-[#0071E3]">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Ativo + preparado</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#6E6E73]">
                          <Layers className="w-3.5 h-3.5" />
                          <span>Estrutura preparada</span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {CONNECTOR_CATEGORIES.map((category) => {
            const categoryItems = connectors.filter((c) => c.category === category.key);
            if (categoryItems.length === 0) return null;

            return (
              <div
                key={category.key}
                className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4"
              >
                <div>
                  <h3 className="text-base font-semibold text-[#1D1D1F]">
                    {category.title}
                  </h3>
                  <p className="text-xs text-[#6E6E73] mt-0.5">{category.subtitle}</p>
                </div>

                <div className="divide-y divide-black/[0.05]">
                  {categoryItems.map((c) => (
                    <div
                      key={c.id}
                      className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-medium text-[#1D1D1F]">
                          {c.name}{' '}
                          <span aria-hidden="true" className="text-[#D2D2D7]">
                            ·
                          </span>{' '}
                          <span className="font-normal text-[#6E6E73]">
                            {c.officialApiName}
                          </span>
                        </div>
                        <div className="text-xs text-[#6E6E73]">{c.notes}</div>
                        <div className="text-[11px] font-mono text-[#86868B]">
                          Destino: {c.dataContract.join(', ')}
                        </div>
                      </div>

                      <div className="text-xs whitespace-nowrap shrink-0 pt-0.5">
                        {c.status === 'active' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#16A34A]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ativo agora</span>
                          </span>
                        ) : (
                          <span className="text-[#86868B]">Aguardando credenciais</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Audit / Update Logs */}
      {showHistory && (
        <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
          <div className="px-6 py-4 border-b border-black/[0.06]">
            <h2 className="text-xl font-semibold text-[#1D1D1F]">
              Histórico de logs e auditoria
            </h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Registro cronológico de ações manuais, IA e chamadas do agente OpenCode
            </p>
          </div>

          {logs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#6E6E73]">
              Nenhuma atualização registrada ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[12px] text-[#6E6E73]">
                    <th className="py-3 px-6 font-medium">Data e hora</th>
                    <th className="py-3 px-4 font-medium">Canal</th>
                    <th className="py-3 px-4 font-medium">Origem</th>
                    <th className="py-3 px-6 font-medium">Resumo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] text-xs">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F5F5F7]/50 transition-colors">
                      <td className="py-3 px-6 tabular-nums text-[#6E6E73] whitespace-nowrap">
                        {formatDateTimeBR(log.created_at)}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#1D1D1F] capitalize">
                        {log.platform === 'all' ? 'Geral' : log.platform}
                      </td>
                      <td className="py-3 px-4 text-[#6E6E73]">
                        {formatSourceLabel(log.source)}
                      </td>
                      <td className="py-3 px-6 text-[#1D1D1F]">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
