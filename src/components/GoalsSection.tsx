import React, { useState } from 'react';
import { CheckCircle2, Edit3, Plus, Target, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GoalMetricKey, GoalRecord, PlatformId } from '../../shared/types.ts';
import {
  createGoalRequest,
  deleteGoalRequest,
  updateGoalRequest,
} from '../services/api.ts';
import {
  formatCurrencyBRL,
  formatDateBR,
  formatNumber,
  formatPlatformName,
} from '../utils/format.ts';

interface GoalsSectionProps {
  goals: GoalRecord[];
  onChanged: () => void;
}

const METRIC_KEY_OPTIONS: Array<{
  key: GoalMetricKey;
  label: string;
  defaultUnit: string;
}> = [
  { key: 'views', label: 'Visualizações acumuladas', defaultUnit: 'visualizações' },
  { key: 'followers', label: 'Seguidores / Inscritos totais', defaultUnit: 'seguidores' },
  { key: 'new_followers', label: 'Novos seguidores', defaultUnit: 'novos seguidores' },
  { key: 'posts_count', label: 'Publicações / Vídeos', defaultUnit: 'publicações' },
  { key: 'clicks', label: 'Cliques em links', defaultUnit: 'cliques' },
  { key: 'orders', label: 'Pedidos / Vendas', defaultUnit: 'vendas' },
  { key: 'commission', label: 'Comissão (R$)', defaultUnit: 'R$' },
  { key: 'revenue', label: 'Receita gerada (R$)', defaultUnit: 'R$' },
  { key: 'likes', label: 'Curtidas', defaultUnit: 'curtidas' },
  { key: 'custom', label: 'Progresso manual personalizado', defaultUnit: 'unidades' },
];

export const GoalsSection: React.FC<GoalsSectionProps> = ({ goals, onChanged }) => {
  const [showForm, setShowForm] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalRecord | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [platform, setPlatform] = useState<PlatformId | 'all'>('all');
  const [metricKey, setMetricKey] = useState<GoalMetricKey>('views');
  const [targetValue, setTargetValue] = useState('10000');
  const [currentValue, setCurrentValue] = useState('0');
  const [unit, setUnit] = useState('visualizações');
  const [deadline, setDeadline] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openNewForm = () => {
    setEditingGoal(null);
    setTitle('');
    setDescription('');
    setPlatform('all');
    setMetricKey('views');
    setTargetValue('10000');
    setCurrentValue('0');
    setUnit('visualizações');
    setDeadline('');
    setAutoSync(true);
    setError(null);
    setShowForm(true);
  };

  const openEditForm = (goal: GoalRecord) => {
    setEditingGoal(goal);
    setTitle(goal.title);
    setDescription(goal.description ?? '');
    setPlatform(goal.platform);
    setMetricKey(goal.metric_key);
    setTargetValue(String(goal.target_value));
    setCurrentValue(String(goal.current_value));
    setUnit(goal.unit);
    setDeadline(goal.deadline ?? '');
    setAutoSync(goal.auto_sync === 1);
    setError(null);
    setShowForm(true);
  };

  const handleMetricKeyChange = (nextKey: GoalMetricKey) => {
    setMetricKey(nextKey);
    const found = METRIC_KEY_OPTIONS.find((o) => o.key === nextKey);
    if (found) {
      setUnit(found.defaultUnit);
    }
    if (nextKey === 'custom') {
      setAutoSync(false);
    } else {
      setAutoSync(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const targetNum = Number(targetValue);
      const currentNum = Number(currentValue || '0');
      if (!Number.isFinite(targetNum) || targetNum <= 0) {
        throw new Error('O valor alvo deve ser maior que zero.');
      }

      if (editingGoal) {
        await updateGoalRequest(editingGoal.id, {
          title,
          description: description || undefined,
          platform,
          metric_key: metricKey,
          target_value: targetNum,
          current_value: currentNum,
          unit,
          deadline: deadline || null,
          auto_sync: autoSync,
        });
      } else {
        await createGoalRequest({
          title,
          description: description || undefined,
          platform,
          metric_key: metricKey,
          target_value: targetNum,
          current_value: currentNum,
          unit,
          deadline: deadline || null,
          auto_sync: autoSync,
        });
      }

      setShowForm(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar meta.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteGoalRequest(id);
    onChanged();
  };

  const completedCount = goals.filter(
    (g) => g.status === 'completed' || g.current_value >= g.target_value
  ).length;
  const avgProgress =
    goals.length > 0
      ? Math.round(
          goals.reduce(
            (sum, g) =>
              sum + Math.min(100, (g.current_value / Math.max(g.target_value, 1)) * 100),
            0
          ) / goals.length
        )
      : 0;

  const chartData = goals.map((g) => ({
    name: g.title.length > 22 ? `${g.title.slice(0, 22)}...` : g.title,
    percent: Math.min(
      100,
      Math.round((g.current_value / Math.max(g.target_value, 1)) * 100)
    ),
    completed: g.status === 'completed' || g.current_value >= g.target_value,
  }));

  return (
    <div className="space-y-6 animate-enter">
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-black/[0.06] p-6">
        <div>
          <h2 className="text-xl font-semibold text-[#1D1D1F]">
            Metas e objetivos
          </h2>
          <p className="text-xs text-[#6E6E73] mt-0.5 tabular-nums">
            {goals.length} metas cadastradas · {completedCount} concluídas · Progresso médio de{' '}
            {avgProgress}%
          </p>
        </div>

        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Nova meta</span>
        </button>
      </div>

      {/* Create / Edit Goal Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-black/[0.08] p-6 space-y-4 animate-enter"
        >
          <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
            <h3 className="text-base font-semibold text-[#1D1D1F]">
              {editingGoal ? 'Editar meta' : 'Cadastrar nova meta'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-[#6E6E73] hover:text-[#1D1D1F]"
            >
              Fechar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Título da meta
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Alcançar 10 mil visualizações"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Plataforma
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PlatformId | 'all')}
                className="w-full px-3.5 py-2 text-sm bg-white border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
              >
                <option value="all">Todas as plataformas</option>
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube</option>
                <option value="facebook">Facebook</option>
                <option value="shopee">Shopee</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Métrica vinculada
              </label>
              <select
                value={metricKey}
                onChange={(e) => handleMetricKeyChange(e.target.value as GoalMetricKey)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
              >
                {METRIC_KEY_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Valor alvo
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Unidade
                </label>
                <input
                  type="text"
                  placeholder="Ex: visualizações"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Descrição (opcional)
              </label>
              <input
                type="text"
                placeholder="Contexto ou estratégia para esta meta"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Prazo (opcional)
                </label>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Valor atual {autoSync ? '(auto)' : ''}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  disabled={autoSync}
                  value={currentValue}
                  onChange={(e) => setCurrentValue(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums disabled:bg-[#F5F5F7] disabled:text-[#86868B]"
                />
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#1D1D1F] cursor-pointer">
            <input
              type="checkbox"
              checked={autoSync}
              disabled={metricKey === 'custom'}
              onChange={(e) => setAutoSync(e.target.checked)}
              className="rounded border-black/20 text-[#0071E3] focus:ring-[#0071E3]"
            />
            <span>
              Sincronizar progresso automaticamente com as métricas salvas no SQLite
            </span>
          </label>

          {error && (
            <p className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/[0.06]">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] rounded-xl hover:bg-[#F5F5F7] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-60 rounded-xl transition-colors"
            >
              {saving ? 'Salvando...' : editingGoal ? 'Salvar alterações' : 'Criar meta'}
            </button>
          </div>
        </form>
      )}

      {/* Goals Progress Chart */}
      {goals.length > 0 && (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[#1D1D1F]">
              Progresso comparativo das metas (%)
            </h3>
            <p className="text-xs text-[#6E6E73]">
              Percentual atingido em relação ao objetivo definido
            </p>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(0,0,0,0.06)"
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#6E6E73' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#6E6E73' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid rgba(0,0,0,0.08)',
                    borderRadius: '12px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [`${Number(value ?? 0)}%`, 'Concluído']}
                />
                <Bar dataKey="percent" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {chartData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={entry.completed ? '#16A34A' : '#0071E3'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Goals List */}
      {goals.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/[0.06] p-12 text-center space-y-3">
          <Target className="w-8 h-8 text-[#86868B] mx-auto" />
          <p className="text-sm font-medium text-[#1D1D1F]">
            Nenhuma meta cadastrada ainda
          </p>
          <p className="text-xs text-[#6E6E73]">
            Crie metas para acompanhar visualizações, seguidores, publicações ou vendas.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((goal) => {
            const pct = Math.min(
              100,
              Math.round((goal.current_value / Math.max(goal.target_value, 1)) * 100)
            );
            const isCompleted = goal.status === 'completed' || pct >= 100;
            const isCurrency =
              goal.metric_key === 'commission' || goal.metric_key === 'revenue';

            return (
              <div
                key={goal.id}
                className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs text-[#6E6E73]">
                      {formatPlatformName(goal.platform)}
                      {goal.deadline ? ` · Prazo ${formatDateBR(goal.deadline)}` : ''}
                      {goal.auto_sync === 1 ? ' · Sincronização automática' : ' · Manual'}
                    </div>
                    <h3 className="text-base font-semibold text-[#1D1D1F]">{goal.title}</h3>
                    {goal.description && (
                      <p className="text-xs text-[#6E6E73] leading-relaxed">
                        {goal.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(goal)}
                      className="p-1.5 rounded-lg text-[#86868B] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
                      title="Editar meta"
                      aria-label={`Editar ${goal.title}`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(goal.id)}
                      className="p-1.5 rounded-lg text-[#86868B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors"
                      title="Excluir meta"
                      aria-label={`Excluir ${goal.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between text-xs tabular-nums">
                    <span className="font-semibold text-[#1D1D1F]">
                      {isCurrency
                        ? formatCurrencyBRL(goal.current_value)
                        : formatNumber(goal.current_value)}{' '}
                      <span className="font-normal text-[#6E6E73]">
                        de{' '}
                        {isCurrency
                          ? formatCurrencyBRL(goal.target_value)
                          : `${formatNumber(goal.target_value)} ${goal.unit}`}
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        isCompleted ? 'text-[#16A34A]' : 'text-[#0071E3]'
                      }`}
                    >
                      {isCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {pct}% · {isCompleted ? 'Concluída' : 'Em andamento'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-[#F5F5F7] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isCompleted ? 'bg-[#16A34A]' : 'bg-[#0071E3]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
