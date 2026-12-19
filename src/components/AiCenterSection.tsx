import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiAnalysisRecord,
  AiAnalysisType,
  AiDecisionRecord,
  AiProviderConfigView,
} from '../../shared/types.ts';
import {
  createAgentTaskRequest,
  createAiDecisionRequest,
  fetchAiAnalyses,
  fetchAiConfig,
  fetchAiContext,
  fetchAiDecisions,
  fetchAiModels,
  runAiAnalysisRequest,
  saveAiConfigRequest,
  saveAiContextRequest,
  testAiConnectionRequest,
} from '../services/api.ts';
import { formatNumber } from '../utils/format.ts';
import { StructuredAiReportCard } from './StructuredAiReportCard.tsx';

interface AiCenterSectionProps {
  view: 'center' | 'memory' | 'config';
  onDataChanged: () => void;
  onNavigateView: (view: 'center' | 'memory' | 'config') => void;
}

const ANALYSIS_MODES: Array<{ type: AiAnalysisType; label: string; desc: string }> = [
  {
    type: 'commercial',
    label: 'Análise comercial',
    desc: 'Avalia produtos que mais vendem, zero-venda e oportunidades de margem.',
  },
  {
    type: 'content',
    label: 'Análise de conteúdo',
    desc: 'Identifica formatos e vídeos com maior alcance e cliques atribuídos.',
  },
  {
    type: 'product_mining',
    label: 'Mineração de produtos',
    desc: 'Compara candidatos em avaliação para recomendar o próximo foco.',
  },
  {
    type: 'daily_report',
    label: 'Resumo diário inteligente',
    desc: 'Consolida os fatos do dia e sugere ajustes rápidos.',
  },
  {
    type: 'weekly_report',
    label: 'Relatório semanal inteligente',
    desc: 'Analisa a evolução dos últimos 7 dias entre redes e vendas.',
  },
  {
    type: 'monthly_report',
    label: 'Relatório mensal estratégico',
    desc: 'Visão de 30 dias com prioridades para o próximo ciclo.',
  },
];

const DEFAULT_NVIDIA_MODELS: Array<{
  id: string;
  label: string;
  recommended?: boolean;
}> = [
  {
    id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    label: 'NVIDIA Nemotron 3.5 Lightning 30B (Recomendado)',
    recommended: true,
  },
  {
    id: 'nvidia/nemotron-3.5-bolt-e4b',
    label: 'NVIDIA Nemotron 3.5 Bolt (Ultrarrápido)',
    recommended: true,
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    label: 'NVIDIA Nemotron 3.5 Super 120B',
  },
  {
    id: 'qwen/qwen4-35b-a3b',
    label: 'Qwen 4 35B',
  },
  {
    id: 'google/gemma-3-12b-it',
    label: 'Google Gemma 3 12B',
  },
];

export const AiCenterSection: React.FC<AiCenterSectionProps> = ({
  view,
  onDataChanged,
  onNavigateView,
}) => {
  const [config, setConfig] = useState<AiProviderConfigView | null>(null);
  const [analyses, setAnalyses] = useState<AiAnalysisRecord[]>([]);
  const [decisions, setDecisions] = useState<AiDecisionRecord[]>([]);
  const [availableModels, setAvailableModels] = useState(DEFAULT_NVIDIA_MODELS);
  const [modelsSource, setModelsSource] = useState<'live' | 'curated'>('curated');
  const [loadingModels, setLoadingModels] = useState(false);

  // Run analysis state
  const [analysisType, setAnalysisType] = useState<AiAnalysisType>('commercial');
  const [question, setQuestion] = useState('');
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [analysisFeedback, setAnalysisFeedback] = useState<string | null>(null);

  // Config form state
  const [baseUrl, setBaseUrl] = useState('https://integrate.api.nvidia.com/v1');
  const [model, setModel] = useState('nvidia/nemotron-3.5-lightning-30b-a3b');
  const [enabled, setEnabled] = useState(true);
  const [newApiKey, setNewApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [configStatusMsg, setConfigStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Memory form state
  const [opName, setOpName] = useState('');
  const [opGoal, setOpGoal] = useState('');
  const [platformsSummary, setPlatformsSummary] = useState('');
  const [commercialRules, setCommercialRules] = useState('');
  const [contentStrategy, setContentStrategy] = useState('');
  const [preferences, setPreferences] = useState('');
  const [aiResponsibilities, setAiResponsibilities] = useState('');
  const [mdPath, setMdPath] = useState('');
  const [mdPreview, setMdPreview] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);
  const [memoryMsg, setMemoryMsg] = useState<string | null>(null);

  // New decision input
  const [decTitle, setDecTitle] = useState('');
  const [decText, setDecText] = useState('');

  const loadAll = useCallback(async () => {
    const [cfgRes, ctxRes, anaRes, decRes] = await Promise.all([
      fetchAiConfig(),
      fetchAiContext(),
      fetchAiAnalyses(15),
      fetchAiDecisions(20),
    ]);

    setConfig(cfgRes.config);
    setBaseUrl(cfgRes.config.base_url);
    setModel(cfgRes.config.model);
    setEnabled(cfgRes.config.enabled);

    setOpName(ctxRes.profile.operation_name);
    setOpGoal(ctxRes.profile.operation_goal);
    setPlatformsSummary(ctxRes.profile.platforms_summary);
    setCommercialRules(ctxRes.profile.commercial_rules);
    setContentStrategy(ctxRes.profile.content_strategy);
    setPreferences(ctxRes.profile.preferences);
    setAiResponsibilities(ctxRes.profile.ai_responsibilities);
    setMdPath(ctxRes.markdownPath);
    setMdPreview(ctxRes.markdownPreview);

    setAnalyses(anaRes.analyses);
    setDecisions(decRes.decisions);
  }, []);

  const loadAvailableModels = useCallback(async () => {
    setLoadingModels(true);
    try {
      const res = await fetchAiModels();
      if (res.models.length > 0) {
        setAvailableModels(res.models);
        setModelsSource(res.source);
      }
    } finally {
      setLoadingModels(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    loadAvailableModels();
  }, [loadAll, loadAvailableModels]);

  const handleRunAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunningAnalysis(true);
    setAnalysisFeedback(null);
    try {
      await runAiAnalysisRequest(analysisType, question.trim() || undefined);
      setQuestion('');
      await loadAll();
      onDataChanged();
    } catch (err) {
      setAnalysisFeedback(
        err instanceof Error ? err.message : 'Erro ao executar análise.'
      );
      await loadAll();
    } finally {
      setRunningAnalysis(false);
    }
  };

  const handleCreateTaskFromRecommendation = async (rec: AiAnalysisRecord) => {
    await createAgentTaskRequest({
      title: `Executar plano da IA: ${rec.prompt_summary.slice(0, 80)}`,
      description: rec.recommendations.slice(0, 1200),
      task_type: 'custom_checklist',
      priority: 'high',
    });
    setAnalysisFeedback('Tarefa criada na fila do OpenCode a partir da recomendação.');
    onDataChanged();
  };

  const handleSaveConfig = async (e: React.FormEvent, alsoTest = true) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigStatusMsg(null);
    try {
      const cleanedModel = model.trim() || 'nvidia/nemotron-3.5-lightning-30b-a3b';
      const res = await saveAiConfigRequest({
        base_url: baseUrl.trim() || 'https://integrate.api.nvidia.com/v1',
        model: cleanedModel,
        enabled,
        api_key: newApiKey.trim() || undefined,
      });
      setConfig(res.config);
      setNewApiKey('');
      await loadAvailableModels();

      if (alsoTest) {
        if (!res.config.has_api_key) {
          setConfigStatusMsg({
            ok: false,
            text: 'Modelo salvo, mas falta colar sua chave NVIDIA (começa com "nvapi-") no Passo 1 para testar.',
          });
        } else {
          const testRes = await testAiConnectionRequest();
          setConfig(testRes.config);
          setConfigStatusMsg({
            ok: testRes.ok,
            text: testRes.ok
              ? `Tudo pronto! ${testRes.message}`
              : `Configuração salva, mas o teste retornou: ${testRes.message}`,
          });
        }
      } else {
        setConfigStatusMsg({
          ok: true,
          text: 'Configurações salvas no cofre criptografado do servidor.',
        });
      }
      onDataChanged();
    } catch (err) {
      setConfigStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao salvar configuração.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleClearKey = async () => {
    setSavingConfig(true);
    try {
      const res = await saveAiConfigRequest({ clear_api_key: true });
      setConfig(res.config);
      setConfigStatusMsg({
        ok: true,
        text: 'Chave removida do cofre local.',
      });
      onDataChanged();
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConfigStatusMsg(null);
    try {
      const cleanedModel = model.trim() || 'nvidia/nemotron-3.5-lightning-30b-a3b';
      const cleanedBase = baseUrl.trim() || 'https://integrate.api.nvidia.com/v1';
      const hasPendingChanges =
        Boolean(newApiKey.trim()) ||
        (config !== null &&
          (cleanedModel !== config.model ||
            cleanedBase !== config.base_url ||
            enabled !== config.enabled));

      let currentHasKey = Boolean(config?.has_api_key);
      if (hasPendingChanges) {
        const saved = await saveAiConfigRequest({
          base_url: cleanedBase,
          model: cleanedModel,
          enabled,
          api_key: newApiKey.trim() || undefined,
        });
        setConfig(saved.config);
        setNewApiKey('');
        currentHasKey = saved.config.has_api_key;
        await loadAvailableModels();
      }

      if (!currentHasKey) {
        setConfigStatusMsg({
          ok: false,
          text: 'Cole sua chave NVIDIA (começa com "nvapi-") no Passo 1 antes de testar a conexão.',
        });
        return;
      }

      const res = await testAiConnectionRequest();
      setConfig(res.config);
      setConfigStatusMsg({ ok: res.ok, text: res.message });
      onDataChanged();
    } catch (err) {
      setConfigStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Falha no teste de conexão.',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMemory(true);
    setMemoryMsg(null);
    try {
      const res = await saveAiContextRequest({
        operation_name: opName,
        operation_goal: opGoal,
        platforms_summary: platformsSummary,
        commercial_rules: commercialRules,
        content_strategy: contentStrategy,
        preferences,
        ai_responsibilities: aiResponsibilities,
      });
      setMdPreview(res.markdownPreview);
      setMemoryMsg('Memória persistente salva no SQLite e sincronizada em Markdown.');
    } finally {
      setSavingMemory(false);
    }
  };

  const handleAddDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decTitle.trim() || !decText.trim()) return;
    await createAiDecisionRequest({
      title: decTitle.trim(),
      decision_text: decText.trim(),
      category: 'estrategia',
    });
    setDecTitle('');
    setDecText('');
    await loadAll();
  };

  return (
    <div className="space-y-6 animate-enter">
      {/* Top Sub-Navigation */}
      <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1D1D1F]">
            Central de IA — Estratégia e Memória
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5">
            Provedor NVIDIA API isolado no servidor · Separa fatos confirmados, hipóteses e recomendações.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl self-start sm:self-auto">
          {(
            [
              { id: 'center', label: 'Análises', Icon: Sparkles },
              { id: 'memory', label: 'Memória', Icon: Brain },
              { id: 'config', label: 'NVIDIA API', Icon: Cpu },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigateView(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                view === id
                  ? 'bg-white text-[#1D1D1F] shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* VIEW 1: ANÁLISES INTELIGENTES */}
      {view === 'center' && (
        <div className="space-y-6">
          {config && !config.has_api_key && (
            <div className="bg-white rounded-2xl border border-[#D97706]/25 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-[#6E6E73]">
                <strong className="text-[#1D1D1F]">NVIDIA API não configurada:</strong> defina{' '}
                <code className="font-mono text-[#1D1D1F]">NVIDIA_API_KEY</code> no servidor ou cadastre a chave na aba{' '}
                <strong>NVIDIA API</strong> para executar análises reais.
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('config')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D1D1F] rounded-xl whitespace-nowrap self-start sm:self-auto"
              >
                Configurar agora
              </button>
            </div>
          )}

          <form
            onSubmit={handleRunAnalysis}
            className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                Executar nova análise com contexto enxuto
              </h3>
              {config && (
                <span className="text-xs text-[#6E6E73] font-mono">{config.model}</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {ANALYSIS_MODES.map((m) => (
                <button
                  key={m.type}
                  type="button"
                  onClick={() => setAnalysisType(m.type)}
                  className={`text-left p-3.5 rounded-xl border transition-colors ${
                    analysisType === m.type
                      ? 'border-[#0071E3] bg-[#0071E3]/4'
                      : 'border-black/[0.08] hover:border-black/[0.16]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1D1D1F]">{m.label}</div>
                  <div className="text-[11px] text-[#6E6E73] mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Pergunta ou foco específico (opcional — ex: Quais vídeos converteram mais cliques?)"
                className="flex-1 px-3.5 py-2.5 text-sm bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0071E3] rounded-xl focus:outline-none"
              />
              <button
                type="submit"
                disabled={runningAnalysis}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-60 rounded-xl whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>{runningAnalysis ? 'Analisando...' : 'Gerar análise'}</span>
              </button>
            </div>

            {analysisFeedback && (
              <p className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3 py-2 rounded-lg">
                {analysisFeedback}
              </p>
            )}
          </form>

          {/* Analyses History */}
          <div className="space-y-4">
            {analyses.length === 0 ? (
              <div className="bg-white rounded-2xl border border-black/[0.06] p-10 text-center text-xs text-[#6E6E73]">
                Nenhuma análise gerada ainda. Configure sua chave NVIDIA API e execute a primeira análise acima.
              </div>
            ) : (
              analyses.map((a) => (
                <StructuredAiReportCard
                  key={a.id}
                  analysis={a}
                  onSendToOpenCode={handleCreateTaskFromRecommendation}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: MEMÓRIA PERSISTENTE */}
      {view === 'memory' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSaveMemory}
            className="lg:col-span-2 bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                Memória Externa Persistente da Operação
              </h3>
              <p className="text-xs text-[#6E6E73]">
                Salva no SQLite e espelhada em <code className="font-mono">{mdPath}</code> para orientar a IA sem enviar todo o banco.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Nome da operação
                </label>
                <input
                  type="text"
                  value={opName}
                  onChange={(e) => setOpName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Plataformas prioritárias
                </label>
                <input
                  type="text"
                  value={platformsSummary}
                  onChange={(e) => setPlatformsSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Objetivo principal
              </label>
              <textarea
                rows={2}
                value={opGoal}
                onChange={(e) => setOpGoal(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Regras comerciais e critérios de comissão
              </label>
              <textarea
                rows={2}
                value={commercialRules}
                onChange={(e) => setCommercialRules(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Estratégia de conteúdo
              </label>
              <textarea
                rows={2}
                value={contentStrategy}
                onChange={(e) => setContentStrategy(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Preferências do operador
                </label>
                <textarea
                  rows={2}
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Responsabilidades da IA
                </label>
                <textarea
                  rows={2}
                  value={aiResponsibilities}
                  onChange={(e) => setAiResponsibilities(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl"
                />
              </div>
            </div>

            {memoryMsg && (
              <p className="text-xs text-[#16A34A] font-medium">{memoryMsg}</p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingMemory}
                className="px-5 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl"
              >
                {savingMemory ? 'Salvando...' : 'Salvar memória persistente'}
              </button>
            </div>
          </form>

          <div className="space-y-4">
            {/* Decisions Log */}
            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#1D1D1F]">
                Registro de decisões ({decisions.length})
              </h3>
              <form onSubmit={handleAddDecision} className="space-y-2">
                <input
                  type="text"
                  value={decTitle}
                  onChange={(e) => setDecTitle(e.target.value)}
                  placeholder="Título da decisão"
                  className="w-full px-3 py-1.5 text-xs border border-black/[0.12] rounded-xl"
                />
                <textarea
                  rows={2}
                  value={decText}
                  onChange={(e) => setDecText(e.target.value)}
                  placeholder="O que foi decidido e por quê..."
                  className="w-full px-3 py-1.5 text-xs border border-black/[0.12] rounded-xl"
                />
                <button
                  type="submit"
                  className="w-full py-1.5 text-xs font-medium bg-[#1D1D1F] text-white rounded-xl"
                >
                  Registrar decisão
                </button>
              </form>

              <div className="divide-y divide-black/[0.05] max-h-60 overflow-y-auto">
                {decisions.map((d) => (
                  <div key={d.id} className="py-2.5 space-y-0.5 text-xs">
                    <div className="font-semibold text-[#1D1D1F]">{d.title}</div>
                    <div className="text-[#6E6E73]">{d.decision_text}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Markdown Context Preview */}
            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-2">
              <div className="text-xs font-semibold text-[#1D1D1F]">
                Prévia de studio-os-context.md
              </div>
              <pre className="text-[11px] font-mono text-[#515154] bg-[#F5F5F7] p-3 rounded-xl overflow-x-auto max-h-64 whitespace-pre-wrap">
                {mdPreview}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: CONFIGURAÇÃO NVIDIA API */}
      {view === 'config' && config && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => handleSaveConfig(e, true)}
            className="lg:col-span-2 bg-white rounded-2xl border border-black/[0.06] p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-black/[0.06] pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#1D1D1F]">
                  Configurar NVIDIA API em 3 passos
                </h3>
                <p className="text-xs text-[#6E6E73]">
                  Você mesmo configura aqui em segundos · A chave fica criptografada no servidor.
                </p>
              </div>
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConn || savingConfig}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D1D1F] hover:bg-[#333336] disabled:opacity-50 rounded-xl self-start sm:self-auto"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{testingConn ? 'Testando...' : 'Testar conexão'}</span>
              </button>
            </div>

            {/* Guided 3-step summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="bg-[#F5F5F7] rounded-xl p-3">
                <div className="font-semibold text-[#1D1D1F]">1. Cole a API Key</div>
                <div className="text-[#6E6E73] text-[11px] mt-0.5">
                  Chave da sua conta NVIDIA (começa com <span className="font-mono">nvapi-</span>).
                </div>
              </div>
              <div className="bg-[#F5F5F7] rounded-xl p-3">
                <div className="font-semibold text-[#1D1D1F]">2. Escolha o modelo</div>
                <div className="text-[#6E6E73] text-[11px] mt-0.5">
                  Basta clicar no botão recomendado abaixo.
                </div>
              </div>
              <div className="bg-[#F5F5F7] rounded-xl p-3">
                <div className="font-semibold text-[#1D1D1F]">3. Salvar e testar</div>
                <div className="text-[#6E6E73] text-[11px] mt-0.5">
                  Um clique já salva e valida a resposta ao vivo.
                </div>
              </div>
            </div>

            {/* Step 1: API Key */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#1D1D1F]">
                  Passo 1 · Sua chave NVIDIA API Key
                </label>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                    config.has_api_key
                      ? 'bg-[#16A34A]/10 text-[#15803D]'
                      : 'bg-[#D97706]/10 text-[#B45309]'
                  }`}
                >
                  {config.has_api_key
                    ? `Chave salva (${config.masked_api_key})`
                    : 'Nenhuma chave salva ainda'}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    placeholder={
                      config.has_api_key
                        ? `Já configurada (${config.masked_api_key}) — cole outra só se quiser trocar`
                        : 'Cole aqui sua chave nvapi-...'
                    }
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-black/[0.12] rounded-xl font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6E6E73] hover:text-[#1D1D1F]"
                    title={showApiKey ? 'Ocultar chave' : 'Mostrar chave digitada'}
                    aria-label={showApiKey ? 'Ocultar chave' : 'Mostrar chave digitada'}
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {config.key_source === 'server_vault' && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs text-[#DC2626] bg-[#DC2626]/8 rounded-xl"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover chave</span>
                  </button>
                )}
              </div>
            </div>

            {/* Step 2: Model Quick Picker */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#1D1D1F]">
                  Passo 2 · Escolha o modelo de IA (clique em um abaixo)
                </label>
                <button
                  type="button"
                  onClick={loadAvailableModels}
                  disabled={loadingModels}
                  className="text-[11px] font-medium text-[#0071E3] hover:underline"
                >
                  {loadingModels
                    ? 'Atualizando catálogo...'
                    : `Atualizar lista (${modelsSource === 'live' ? 'ao vivo' : 'padrão'})`}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {availableModels.slice(0, 5).map((m) => {
                  const active = model === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModel(m.id)}
                      className={`px-3 py-2 text-xs rounded-xl border transition-colors text-left ${
                        active
                          ? 'bg-[#0071E3] text-white border-[#0071E3] font-medium'
                          : 'bg-[#F5F5F7] text-[#1D1D1F] border-black/[0.08] hover:border-black/[0.2]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {/(decision-8b|embed|guard|nvclip|detector|gliner|translate)/i.test(model) && (
                <div className="rounded-xl border border-[#D97706]/30 bg-[#D97706]/8 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2 text-[#92400E]">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      O modelo <code className="font-mono font-semibold">{model}</code> não aceita chamadas de chat/análise na NVIDIA e retorna erro. Use o modelo recomendado de chat.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModel('nvidia/nemotron-3.5-lightning-30b-a3b')}
                    className="px-3 py-1.5 bg-[#1D1D1F] text-white text-xs font-medium rounded-lg whitespace-nowrap self-start sm:self-auto"
                  >
                    Usar Nemotron 3.5 Lightning 30B
                  </button>
                </div>
              )}

              <div>
                <select
                  value={availableModels.some((m) => m.id === model) ? model : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setShowAdvanced(true);
                    } else {
                      setModel(e.target.value);
                    }
                  }}
                  className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl bg-white"
                >
                  {availableModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                  <option value="__custom__">Outro modelo personalizado...</option>
                </select>
              </div>
            </div>

            {/* Optional Advanced Toggle */}
            <div className="border border-black/[0.06] rounded-xl px-4 py-2.5 bg-[#F5F5F7]/50">
              <button
                type="button"
                onClick={() => setShowAdvanced((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F]"
              >
                <span>Opções avançadas (ID manual do modelo e URL do servidor)</span>
                {showAdvanced ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {showAdvanced && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 mt-2.5 border-t border-black/[0.06]">
                  <div>
                    <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                      ID exato do modelo na API
                    </label>
                    <input
                      type="text"
                      required
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="ex: nvidia/nemotron-3.5-lightning-30b-a3b"
                      className="w-full px-3 py-2 text-xs border border-black/[0.12] rounded-xl font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                      URL do serviço (HTTPS)
                    </label>
                    <input
                      type="url"
                      required
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-black/[0.12] rounded-xl font-mono bg-white"
                    />
                  </div>
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#1D1D1F] cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="rounded border-black/20"
              />
              <span>Habilitar chamadas estratégicas da Central de IA</span>
            </label>

            {configStatusMsg && (
              <p
                className={`text-xs px-3.5 py-2.5 rounded-xl ${
                  configStatusMsg.ok
                    ? 'text-[#15803D] bg-[#16A34A]/10'
                    : 'text-[#DC2626] bg-[#DC2626]/10'
                }`}
              >
                {configStatusMsg.text}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-black/[0.06]">
              <button
                type="button"
                disabled={savingConfig || testingConn}
                onClick={(e) => handleSaveConfig(e, false)}
                className="px-4 py-2 text-xs font-medium text-[#1D1D1F] bg-[#F5F5F7] hover:bg-black/[0.07] rounded-xl"
              >
                Apenas salvar
              </button>
              <button
                type="submit"
                disabled={savingConfig || testingConn}
                className="px-5 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 rounded-xl"
              >
                {savingConfig ? 'Salvando e testando...' : 'Salvar e testar conexão'}
              </button>
            </div>
          </form>

          {/* Status & Telemetry Card */}
          <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#1D1D1F]">Estado e Uso</h3>

            <div className="space-y-3 text-xs">
              <div className="bg-[#F5F5F7] rounded-xl p-3.5 space-y-1">
                <div className="text-[#6E6E73]">Status da conexão</div>
                <div
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    config.last_status === 'connected'
                      ? 'text-[#16A34A]'
                      : config.last_status === 'error'
                        ? 'text-[#DC2626]'
                        : 'text-[#B45309]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {config.last_status === 'connected'
                      ? 'Conectado'
                      : config.last_status === 'error'
                        ? 'Erro'
                        : 'Não configurado'}
                  </span>
                </div>
              </div>

              <div className="bg-[#F5F5F7] rounded-xl p-3.5 space-y-1">
                <div className="text-[#6E6E73]">Origem da credencial</div>
                <div className="font-medium text-[#1D1D1F]">
                  {config.key_source === 'env'
                    ? 'Variável de ambiente (.env)'
                    : config.key_source === 'server_vault'
                      ? 'Cofre criptografado SQLite'
                      : 'Nenhuma chave configurada'}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#F5F5F7] rounded-xl p-3.5">
                  <div className="text-[#6E6E73]">Requisições</div>
                  <div className="text-lg font-semibold text-[#1D1D1F] tabular-nums">
                    {formatNumber(config.total_requests)}
                  </div>
                </div>
                <div className="bg-[#F5F5F7] rounded-xl p-3.5">
                  <div className="text-[#6E6E73]">Tokens</div>
                  <div className="text-lg font-semibold text-[#1D1D1F] tabular-nums">
                    {formatNumber(config.total_tokens)}
                  </div>
                </div>
              </div>

              {config.last_latency_ms !== null && (
                <div className="text-[#6E6E73] tabular-nums">
                  Última latência: {config.last_latency_ms} ms
                </div>
              )}

              {config.last_error && (
                <div className="text-[#DC2626] bg-[#DC2626]/8 p-2.5 rounded-lg">
                  {config.last_error}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
