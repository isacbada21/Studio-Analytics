import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  CalendarClock,
  Check,
  Plus,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AgentPermissionsRecord,
  AgentTaskPriority,
  AgentTaskRecord,
  AgentTaskStatus,
  AgentTaskType,
  ScheduleType,
  ScheduledAutomationRecord,
} from '../../shared/types.ts';
import {
  approveAgentTaskRequest,
  createAgentTaskRequest,
  createAutomationRequest,
  deleteAgentTaskRequest,
  deleteAutomationRequest,
  fetchAgentPermissions,
  fetchAgentTasks,
  fetchAutomations,
  saveAgentPermissionsRequest,
  updateAutomationStatusRequest,
} from '../services/api.ts';
import { formatDateBR, formatDateTimeBR } from '../utils/format.ts';

interface AutomationSectionProps {
  view: 'tasks' | 'schedules';
  onDataChanged: () => void;
}

const TASK_STATUS_LABEL: Record<AgentTaskStatus, { label: string; color: string }> = {
  pending: { label: 'Pendente', color: 'text-[#0071E3]' },
  in_progress: { label: 'Em execução', color: 'text-[#B45309]' },
  awaiting_approval: { label: 'Aguardando aprovação', color: 'text-[#D97706]' },
  completed: { label: 'Concluída', color: 'text-[#16A34A]' },
  failed: { label: 'Falhou / recusada', color: 'text-[#DC2626]' },
};

export const AutomationSection: React.FC<AutomationSectionProps> = ({
  view,
  onDataChanged,
}) => {
  const [tasks, setTasks] = useState<AgentTaskRecord[]>([]);
  const [permissions, setPermissions] = useState<AgentPermissionsRecord | null>(null);
  const [automations, setAutomations] = useState<ScheduledAutomationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskType, setTaskType] = useState<AgentTaskType>('collect_metrics');
  const [taskPriority, setTaskPriority] = useState<AgentTaskPriority>('medium');
  const [reqApproval, setReqApproval] = useState(false);

  // Schedule form
  const [schedTitle, setSchedTitle] = useState('');
  const [schedType, setSchedType] = useState<ScheduleType>('metrics_sync');
  const [schedDate, setSchedDate] = useState(new Date().toISOString().slice(0, 10));
  const [schedDesc, setSchedDesc] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tasksRes, permRes, autoRes] = await Promise.all([
        fetchAgentTasks('all'),
        fetchAgentPermissions(),
        fetchAutomations(),
      ]);
      setTasks(tasksRes.tasks);
      setPermissions(permRes.permissions);
      setAutomations(autoRes.automations);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taskTitle.trim().length < 2) return;
    await createAgentTaskRequest({
      title: taskTitle.trim(),
      description: taskDesc.trim(),
      task_type: taskType,
      priority: taskPriority,
      requires_approval: reqApproval,
    });
    setTaskTitle('');
    setTaskDesc('');
    await loadData();
    onDataChanged();
  };

  const handleApprove = async (id: number, approved: boolean) => {
    await approveAgentTaskRequest(id, approved);
    await loadData();
    onDataChanged();
  };

  const handleDeleteTask = async (id: number) => {
    await deleteAgentTaskRequest(id);
    await loadData();
    onDataChanged();
  };

  const handleTogglePerm = async (
    key: keyof Omit<AgentPermissionsRecord, 'updated_at'>,
    val: boolean
  ) => {
    const res = await saveAgentPermissionsRequest({ [key]: val });
    setPermissions(res.permissions);
    onDataChanged();
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim() || !schedDate) return;
    await createAutomationRequest({
      title: schedTitle.trim(),
      schedule_type: schedType,
      scheduled_for: schedDate,
      description: schedDesc.trim() || null,
      priority: 'medium',
    });
    setSchedTitle('');
    setSchedDesc('');
    await loadData();
    onDataChanged();
  };

  return (
    <div className="space-y-6 animate-enter">
      {view === 'tasks' ? (
        <>
          {/* Header */}
          <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-[#1D1D1F]">
                Fila de Tarefas do OpenCode
              </h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">
                O OpenCode consulta <code className="font-mono">GET /api/agent/tasks</code>, atualiza status e devolve resultados estruturados — sem execução de shell pela API.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Task Queue & Creator */}
            <div className="lg:col-span-2 space-y-4">
              <form
                onSubmit={handleCreateTask}
                className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-3"
              >
                <h3 className="text-sm font-semibold text-[#1D1D1F]">
                  Criar tarefa para o agente OpenCode
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Ex: Atualizar métricas do dia no Instagram e Shopee"
                    className="sm:col-span-2 px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
                  />
                  <select
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value as AgentTaskType)}
                    className="px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl"
                  >
                    <option value="collect_metrics">Coletar métricas</option>
                    <option value="research_product">Pesquisar produto</option>
                    <option value="prepare_content">Preparar conteúdo</option>
                    <option value="check_links">Verificar links</option>
                    <option value="custom_checklist">Checklist personalizado</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <input
                    type="text"
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    placeholder="Instruções objetivas para o agente..."
                    className="sm:col-span-2 px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
                  />
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as AgentTaskPriority)}
                    className="px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl"
                  >
                    <option value="low">Prioridade baixa</option>
                    <option value="medium">Prioridade média</option>
                    <option value="high">Prioridade alta</option>
                    <option value="urgent">Urgente</option>
                  </select>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-[#6E6E73] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reqApproval}
                      onChange={(e) => setReqApproval(e.target.checked)}
                    />
                    <span>Exigir aprovação explícita antes do OpenCode iniciar</span>
                  </label>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl self-end sm:self-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Enfileirar tarefa</span>
                  </button>
                </div>
              </form>

              {loading ? (
                <div className="h-40 bg-white rounded-2xl border border-black/[0.06] animate-pulse" />
              ) : tasks.length === 0 ? (
                <div className="bg-white rounded-2xl border border-black/[0.06] p-10 text-center space-y-2">
                  <Bot className="w-8 h-8 text-[#86868B] mx-auto" />
                  <p className="text-sm font-medium text-[#1D1D1F]">
                    Nenhuma tarefa na fila do OpenCode
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-black/[0.06] divide-y divide-black/[0.05]">
                  {tasks.map((t) => {
                    const st = TASK_STATUS_LABEL[t.status];
                    return (
                      <div key={t.id} className="p-5 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#1D1D1F]">
                                {t.task_code}
                              </span>
                              <span className={`font-semibold ${st.color}`}>{st.label}</span>
                              <span className="text-[#86868B]">· prioridade {t.priority}</span>
                            </div>
                            <div className="text-sm font-semibold text-[#1D1D1F]">{t.title}</div>
                            {t.description && (
                              <p className="text-xs text-[#6E6E73]">{t.description}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {t.status === 'awaiting_approval' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleApprove(t.id, true)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#16A34A] rounded-lg"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Aprovar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleApprove(t.id, false)}
                                  className="p-1.5 rounded-lg text-[#DC2626] hover:bg-[#DC2626]/10"
                                  title="Recusar"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-1.5 rounded-lg text-[#86868B] hover:text-[#DC2626]"
                              title="Excluir tarefa"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {t.result_json && (
                          <pre className="text-[11px] font-mono bg-[#F5F5F7] p-3 rounded-xl overflow-x-auto text-[#1D1D1F]">
                            {t.result_json}
                          </pre>
                        )}
                        {t.error_message && (
                          <div className="text-xs text-[#DC2626] bg-[#DC2626]/8 px-3 py-1.5 rounded-lg">
                            {t.error_message}
                          </div>
                        )}
                        <div className="text-[11px] text-[#86868B] tabular-nums">
                          Criada em {formatDateTimeBR(t.created_at)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Agent Permissions Card */}
            {permissions && (
              <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4 self-start">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#0071E3]" />
                  <h3 className="text-sm font-semibold text-[#1D1D1F]">
                    Permissões do OpenCode
                  </h3>
                </div>
                <p className="text-xs text-[#6E6E73]">
                  Bloqueie ou libere ações remotas em tempo real.
                </p>

                <div className="space-y-3 text-xs">
                  {(
                    [
                      { key: 'allow_read_metrics', label: 'Consultar dashboard e tarefas' },
                      { key: 'allow_write_metrics', label: 'Enviar métricas via POST /api/metrics' },
                      { key: 'allow_create_products', label: 'Cadastrar produtos via API' },
                      { key: 'allow_create_content', label: 'Criar itens na Central de Conteúdo' },
                      { key: 'allow_browser_tasks', label: 'Permitir tarefas de coleta assistida' },
                      {
                        key: 'require_approval_for_sensitive',
                        label: 'Exigir aprovação em tarefas sensíveis',
                      },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-3 py-1 cursor-pointer"
                    >
                      <span className="text-[#1D1D1F]">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={permissions[item.key]}
                        onChange={(e) => handleTogglePerm(item.key, e.target.checked)}
                        className="rounded border-black/20"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* SCHEDULED AUTOMATIONS VIEW */
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-black/[0.06] p-6 space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-[#1D1D1F]">
                Agenda de Automações e Rotinas
              </h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">
                Programe coletas, verificações de produtos, publicações e geração de relatórios.
              </p>
            </div>

            <form
              onSubmit={handleCreateSchedule}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-black/[0.05]"
            >
              <input
                type="text"
                required
                value={schedTitle}
                onChange={(e) => setSchedTitle(e.target.value)}
                placeholder="Título do agendamento"
                className="sm:col-span-2 px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
              <select
                value={schedType}
                onChange={(e) => setSchedType(e.target.value as ScheduleType)}
                className="px-3 py-2 text-sm bg-white border border-black/[0.12] rounded-xl"
              >
                <option value="metrics_sync">Sincronização de métricas</option>
                <option value="product_check">Verificação de produto</option>
                <option value="content_publish">Publicação de conteúdo</option>
                <option value="report">Relatório periódico</option>
                <option value="custom">Personalizado</option>
              </select>
              <input
                type="date"
                required
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
                className="px-3 py-2 text-sm border border-black/[0.12] rounded-xl tabular-nums"
              />
              <input
                type="text"
                value={schedDesc}
                onChange={(e) => setSchedDesc(e.target.value)}
                placeholder="Detalhes opcionais..."
                className="sm:col-span-3 px-3.5 py-2 text-sm border border-black/[0.12] rounded-xl"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl"
              >
                Agendar rotina
              </button>
            </form>
          </div>

          <div className="bg-white rounded-2xl border border-black/[0.06] divide-y divide-black/[0.05]">
            {automations.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <CalendarClock className="w-8 h-8 text-[#86868B] mx-auto" />
                <p className="text-sm font-medium text-[#1D1D1F]">
                  Nenhuma automação agendada
                </p>
              </div>
            ) : (
              automations.map((a) => (
                <div
                  key={a.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs text-[#6E6E73] tabular-nums">
                      {formatDateBR(a.scheduled_for)} · {a.schedule_type} ·{' '}
                      <span
                        className={
                          a.status === 'completed'
                            ? 'text-[#16A34A] font-medium'
                            : a.status === 'cancelled'
                              ? 'text-[#DC2626]'
                              : 'text-[#0071E3] font-medium'
                        }
                      >
                        {a.status === 'completed'
                          ? 'Concluído'
                          : a.status === 'cancelled'
                            ? 'Cancelado'
                            : 'Agendado'}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#1D1D1F]">{a.title}</div>
                    {a.description && (
                      <div className="text-xs text-[#6E6E73]">{a.description}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {a.status === 'scheduled' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateAutomationStatusRequest(a.id, 'completed');
                          await loadData();
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-[#16A34A]/10 text-[#15803D] rounded-lg"
                      >
                        Marcar concluído
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAutomationRequest(a.id);
                        await loadData();
                      }}
                      className="p-1.5 rounded-lg text-[#86868B] hover:text-[#DC2626]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
