import crypto from 'node:crypto';
import { getDatabasePath, getDb } from '../db/database.ts';
import { getAiProviderConfig, resolveEncryptedSecret } from './aiService.ts';
import { listConnectors } from '../connectors/types.ts';
import type {
  AgentPermissionsRecord,
  AgentTaskPriority,
  AgentTaskRecord,
  AgentTaskStatus,
  AgentTaskType,
  IntegrationLogRecord,
  IntegrationStatusItem,
  IntegrationsOverviewResponse,
  ScheduleType,
  ScheduledAutomationRecord,
} from '../../shared/types.ts';

function formatPermRow(row: {
  allow_read_metrics: number;
  allow_write_metrics: number;
  allow_create_products: number;
  allow_create_content: number;
  allow_browser_tasks: number;
  require_approval_for_sensitive: number;
  updated_at: string;
}): AgentPermissionsRecord {
  return {
    allow_read_metrics: row.allow_read_metrics === 1,
    allow_write_metrics: row.allow_write_metrics === 1,
    allow_create_products: row.allow_create_products === 1,
    allow_create_content: row.allow_create_content === 1,
    allow_browser_tasks: row.allow_browser_tasks === 1,
    require_approval_for_sensitive: row.require_approval_for_sensitive === 1,
    updated_at: row.updated_at,
  };
}

export function getAgentPermissions(): AgentPermissionsRecord {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM agent_permissions WHERE id = 1')
    .get() as {
    allow_read_metrics: number;
    allow_write_metrics: number;
    allow_create_products: number;
    allow_create_content: number;
    allow_browser_tasks: number;
    require_approval_for_sensitive: number;
    updated_at: string;
  };
  return formatPermRow(row);
}

export function updateAgentPermissions(
  input: Partial<Omit<AgentPermissionsRecord, 'updated_at'>>
): AgentPermissionsRecord {
  const db = getDb();
  const current = getAgentPermissions();
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE agent_permissions SET
      allow_read_metrics = ?, allow_write_metrics = ?, allow_create_products = ?,
      allow_create_content = ?, allow_browser_tasks = ?, require_approval_for_sensitive = ?,
      updated_at = ?
     WHERE id = 1`
  ).run(
    (input.allow_read_metrics ?? current.allow_read_metrics) ? 1 : 0,
    (input.allow_write_metrics ?? current.allow_write_metrics) ? 1 : 0,
    (input.allow_create_products ?? current.allow_create_products) ? 1 : 0,
    (input.allow_create_content ?? current.allow_create_content) ? 1 : 0,
    (input.allow_browser_tasks ?? current.allow_browser_tasks) ? 1 : 0,
    (input.require_approval_for_sensitive ?? current.require_approval_for_sensitive) ? 1 : 0,
    nowIso
  );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run('agent', 'update_permissions', 'manual', 'Permissões do agente OpenCode atualizadas', nowIso);

  return getAgentPermissions();
}

export function listAgentTasks(status?: AgentTaskStatus | 'all'): AgentTaskRecord[] {
  const db = getDb();
  if (status && status !== 'all') {
    return db
      .prepare('SELECT * FROM agent_tasks WHERE status = ? ORDER BY id DESC')
      .all(status) as AgentTaskRecord[];
  }
  return db
    .prepare('SELECT * FROM agent_tasks ORDER BY id DESC')
    .all() as AgentTaskRecord[];
}

export function getAgentTaskByIdOrCode(idOrCode: string | number): AgentTaskRecord | null {
  const db = getDb();
  const numeric = Number(idOrCode);
  if (Number.isInteger(numeric) && numeric > 0) {
    const byId = db
      .prepare('SELECT * FROM agent_tasks WHERE id = ?')
      .get(numeric) as AgentTaskRecord | undefined;
    if (byId) return byId;
  }
  const byCode = db
    .prepare('SELECT * FROM agent_tasks WHERE task_code = ?')
    .get(String(idOrCode)) as AgentTaskRecord | undefined;
  return byCode ?? null;
}

export function createAgentTask(input: {
  title: string;
  description: string;
  task_type?: AgentTaskType;
  priority?: AgentTaskPriority;
  payload?: Record<string, unknown> | null;
  requires_approval?: boolean;
  source?: string;
  linked_product_id?: number | null;
  linked_content_id?: number | null;
}): AgentTaskRecord {
  const db = getDb();
  const perms = getAgentPermissions();
  const nowIso = new Date().toISOString();
  const taskType: AgentTaskType = input.task_type ?? 'custom_checklist';

  const isSensitive =
    Boolean(input.requires_approval) ||
    (perms.require_approval_for_sensitive &&
      (taskType === 'research_product' || taskType === 'collect_metrics'));

  const initialStatus: AgentTaskStatus = isSensitive ? 'awaiting_approval' : 'pending';
  const taskCode = `TSK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const info = db
    .prepare(
      `INSERT INTO agent_tasks (
        task_code, title, description, task_type, priority, payload_json,
        requires_approval, status, source, linked_product_id, linked_content_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      taskCode,
      input.title.trim().slice(0, 180),
      input.description.trim().slice(0, 2000),
      taskType,
      input.priority ?? 'medium',
      input.payload ? JSON.stringify(input.payload) : null,
      isSensitive ? 1 : 0,
      initialStatus,
      input.source ?? 'manual',
      input.linked_product_id ?? null,
      input.linked_content_id ?? null,
      nowIso,
      nowIso
    );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    'agent',
    'create_task',
    input.source ?? 'manual',
    `Tarefa ${taskCode} criada (${initialStatus}): "${input.title.trim()}"`,
    nowIso
  );

  return db
    .prepare('SELECT * FROM agent_tasks WHERE id = ?')
    .get(info.lastInsertRowid) as AgentTaskRecord;
}

export function approveAgentTask(
  idOrCode: string | number,
  approved: boolean
): AgentTaskRecord | null {
  const db = getDb();
  const task = getAgentTaskByIdOrCode(idOrCode);
  if (!task) return null;

  const nowIso = new Date().toISOString();
  const nextStatus: AgentTaskStatus = approved ? 'pending' : 'failed';
  const errMsg = approved ? null : 'Execução recusada pelo operador no STUDIO OS.';

  db.prepare(
    `UPDATE agent_tasks SET status = ?, error_message = ?, updated_at = ? WHERE id = ?`
  ).run(nextStatus, errMsg, nowIso, task.id);

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    'agent',
    approved ? 'approve_task' : 'reject_task',
    'manual',
    `Tarefa ${task.task_code} ${approved ? 'aprovada para o OpenCode' : 'recusada'}`,
    nowIso
  );

  return getAgentTaskByIdOrCode(task.id);
}

export function updateAgentTaskStatus(
  idOrCode: string | number,
  status: AgentTaskStatus,
  errorMessage?: string | null,
  source = 'opencode-api'
): { ok: true; task: AgentTaskRecord } | { ok: false; error: string; code: number } {
  const db = getDb();
  const task = getAgentTaskByIdOrCode(idOrCode);
  if (!task) {
    return { ok: false, error: 'Tarefa não encontrada.', code: 404 };
  }

  if (task.status === 'awaiting_approval' && status === 'in_progress') {
    return {
      ok: false,
      error: 'Tarefa aguarda aprovação manual do operador antes de iniciar execução.',
      code: 403,
    };
  }

  const nowIso = new Date().toISOString();
  const startedAt =
    status === 'in_progress' && !task.started_at ? nowIso : task.started_at;
  const completedAt =
    status === 'completed' || status === 'failed' ? nowIso : task.completed_at;

  db.prepare(
    `UPDATE agent_tasks
     SET status = ?, error_message = ?, started_at = ?, completed_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    status,
    errorMessage !== undefined ? errorMessage : task.error_message,
    startedAt,
    completedAt,
    nowIso,
    task.id
  );

  db.prepare(
    `INSERT INTO integration_logs (service, status, latency_ms, message, created_at)
     VALUES ('opencode', ?, NULL, ?, ?)`
  ).run(
    status === 'failed' ? 'error' : 'ok',
    `OpenCode atualizou tarefa ${task.task_code} para "${status}"`,
    nowIso
  );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    'agent',
    'task_status',
    source,
    `Tarefa ${task.task_code} -> ${status}`,
    nowIso
  );

  return { ok: true, task: getAgentTaskByIdOrCode(task.id)! };
}

export function submitAgentTaskResult(
  idOrCode: string | number,
  input: {
    result: unknown;
    status?: 'completed' | 'failed';
    error_message?: string | null;
  }
): { ok: true; task: AgentTaskRecord } | { ok: false; error: string; code: number } {
  const db = getDb();
  const task = getAgentTaskByIdOrCode(idOrCode);
  if (!task) {
    return { ok: false, error: 'Tarefa não encontrada.', code: 404 };
  }

  if (task.status === 'awaiting_approval') {
    return {
      ok: false,
      error: 'Tarefa aguarda aprovação manual antes de receber resultado.',
      code: 403,
    };
  }

  const nowIso = new Date().toISOString();
  const nextStatus = input.status ?? 'completed';
  const resultJson =
    input.result !== undefined ? JSON.stringify(input.result).slice(0, 16000) : null;

  db.prepare(
    `UPDATE agent_tasks
     SET status = ?, result_json = ?, error_message = ?, completed_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextStatus,
    resultJson,
    input.error_message ?? null,
    nowIso,
    nowIso,
    task.id
  );

  db.prepare(
    `INSERT INTO integration_logs (service, status, latency_ms, message, created_at)
     VALUES ('opencode', ?, NULL, ?, ?)`
  ).run(
    nextStatus === 'failed' ? 'error' : 'ok',
    `Resultado recebido para tarefa ${task.task_code} (${nextStatus})`,
    nowIso
  );

  if (nextStatus === 'completed' && task.linked_content_id) {
    let pubUrl: string | null = null;
    if (input.result && typeof input.result === 'object' && !Array.isArray(input.result)) {
      const r = input.result as Record<string, unknown>;
      const rawUrl =
        typeof r.published_url === 'string'
          ? r.published_url
          : typeof r.url === 'string'
            ? r.url
            : null;
      if (rawUrl && /^https?:\/\//i.test(rawUrl.trim())) {
        pubUrl = rawUrl.trim();
      }
    }
    db.prepare(
      `UPDATE content_pipeline_items
       SET stage = 'published', approval_status = 'published',
           published_url = COALESCE(?, published_url), updated_at = ?
       WHERE id = ?`
    ).run(pubUrl, nowIso, task.linked_content_id);
  }

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    'agent',
    'task_result',
    'opencode-api',
    `OpenCode concluiu tarefa ${task.task_code} (${nextStatus})`,
    nowIso
  );

  return { ok: true, task: getAgentTaskByIdOrCode(task.id)! };
}

export function deleteAgentTask(id: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM agent_tasks WHERE id = ?').run(id);
  return res.changes > 0;
}

export function getAgentStatusPayload(): {
  service: string;
  agent: string;
  status: 'online' | 'restricted';
  permissions: AgentPermissionsRecord;
  queue: {
    pending: number;
    in_progress: number;
    awaiting_approval: number;
    completed: number;
    failed: number;
  };
  last_agent_activity: string | null;
  timestamp: string;
} {
  const db = getDb();
  const permissions = getAgentPermissions();
  const counts = db
    .prepare(`SELECT status, COUNT(*) as total FROM agent_tasks GROUP BY status`)
    .all() as Array<{ status: AgentTaskStatus; total: number }>;

  const map = new Map<AgentTaskStatus, number>();
  for (const row of counts) map.set(row.status, Number(row.total) || 0);

  const lastLog = db
    .prepare(
      `SELECT created_at FROM integration_logs WHERE service = 'opencode' ORDER BY id DESC LIMIT 1`
    )
    .get() as { created_at: string } | undefined;

  return {
    service: 'STUDIO OS',
    agent: 'OpenCode Local Agent',
    status: permissions.allow_read_metrics || permissions.allow_write_metrics ? 'online' : 'restricted',
    permissions,
    queue: {
      pending: map.get('pending') ?? 0,
      in_progress: map.get('in_progress') ?? 0,
      awaiting_approval: map.get('awaiting_approval') ?? 0,
      completed: map.get('completed') ?? 0,
      failed: map.get('failed') ?? 0,
    },
    last_agent_activity: lastLog?.created_at ?? null,
    timestamp: new Date().toISOString(),
  };
}

// ---------- Scheduled Automations ----------

export function listScheduledAutomations(): ScheduledAutomationRecord[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM scheduled_automations
       ORDER BY CASE WHEN status = 'scheduled' THEN 0 ELSE 1 END ASC, scheduled_for ASC, id DESC`
    )
    .all() as ScheduledAutomationRecord[];
}

export function createScheduledAutomation(input: {
  title: string;
  description?: string | null;
  schedule_type?: ScheduleType;
  scheduled_for: string;
  priority?: AgentTaskPriority;
  linked_product_id?: number | null;
  linked_content_id?: number | null;
  linked_task_id?: number | null;
}): ScheduledAutomationRecord {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO scheduled_automations (
        title, description, schedule_type, scheduled_for, priority, status,
        linked_product_id, linked_content_id, linked_task_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?, ?)`
    )
    .run(
      input.title.trim().slice(0, 180),
      input.description ? input.description.trim().slice(0, 1000) : null,
      input.schedule_type ?? 'custom',
      input.scheduled_for.trim().slice(0, 32),
      input.priority ?? 'medium',
      input.linked_product_id ?? null,
      input.linked_content_id ?? null,
      input.linked_task_id ?? null,
      nowIso,
      nowIso
    );

  return db
    .prepare('SELECT * FROM scheduled_automations WHERE id = ?')
    .get(info.lastInsertRowid) as ScheduledAutomationRecord;
}

export function updateScheduledAutomationStatus(
  id: number,
  status: 'scheduled' | 'completed' | 'cancelled'
): ScheduledAutomationRecord | null {
  const db = getDb();
  const res = db
    .prepare(`UPDATE scheduled_automations SET status = ?, updated_at = ? WHERE id = ?`)
    .run(status, new Date().toISOString(), id);
  if (res.changes === 0) return null;
  return db
    .prepare('SELECT * FROM scheduled_automations WHERE id = ?')
    .get(id) as ScheduledAutomationRecord;
}

export function deleteScheduledAutomation(id: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM scheduled_automations WHERE id = ?').run(id);
  return res.changes > 0;
}

// ---------- Integrations Overview (Service vs Auth vs Availability) ----------

export function getIntegrationsOverview(): IntegrationsOverviewResponse {
  const db = getDb();
  const aiConfig = getAiProviderConfig();
  const agentStatus = getAgentStatusPayload();
  const connectors = listConnectors();

  const dbCheckRow = db
    .prepare('SELECT COUNT(*) as total FROM metrics_snapshots')
    .get() as { total: number };

  const lastLogByService = (service: string) =>
    db
      .prepare(
        `SELECT * FROM integration_logs WHERE service = ? ORDER BY id DESC LIMIT 1`
      )
      .get(service) as IntegrationLogRecord | undefined;

  const lastAiLog = lastLogByService('nvidia');
  const lastAgentLog = lastLogByService('opencode');

  const items: IntegrationStatusItem[] = [
    {
      id: 'nodejs-server',
      name: 'Servidor Node.js (Express)',
      category: 'core',
      health: 'green',
      service_status: 'Online (porta local)',
      auth_status: process.env.STUDIO_ADMIN_TOKEN?.trim()
        ? 'Token admin ativo'
        : 'Modo local padrão',
      availability: 'Operacional',
      last_request_at: new Date().toISOString(),
      latency_ms: 1,
      last_error: null,
      notes: 'API REST local e interface web servidas em processo único.',
    },
    {
      id: 'sqlite-db',
      name: 'Banco de dados SQLite',
      category: 'core',
      health: 'green',
      service_status: `Conectado (${dbCheckRow.total} snapshots)`,
      auth_status: 'Arquivo local protegido (WAL)',
      availability: 'Operacional',
      last_request_at: new Date().toISOString(),
      latency_ms: 1,
      last_error: null,
      notes: getDatabasePath(),
    },
    {
      id: 'nvidia-api',
      name: 'NVIDIA API (Central de IA)',
      category: 'ai',
      health: !aiConfig.has_api_key
        ? 'yellow'
        : aiConfig.last_status === 'error'
          ? 'red'
          : 'green',
      service_status:
        aiConfig.last_status === 'connected'
          ? `Conectado (${aiConfig.model})`
          : aiConfig.last_status === 'error'
            ? 'Falha na última chamada'
            : 'Aguardando configuração',
      auth_status: aiConfig.has_api_key
        ? `Chave configurada no servidor (${aiConfig.key_source === 'env' ? '.env' : 'cofre local'})`
        : 'Sem API Key configurada',
      availability: aiConfig.has_api_key
        ? aiConfig.last_status === 'error'
          ? 'Indisponível no último teste'
          : 'Pronta para análises'
        : 'Configuração pendente',
      last_request_at: aiConfig.last_checked_at ?? lastAiLog?.created_at ?? null,
      latency_ms: aiConfig.last_latency_ms ?? lastAiLog?.latency_ms ?? null,
      last_error: aiConfig.last_error,
      notes: aiConfig.base_url,
    },
    {
      id: 'opencode-agent',
      name: 'OpenCode (Agente Executor)',
      category: 'agent',
      health: agentStatus.permissions.allow_read_metrics ? 'green' : 'yellow',
      service_status: 'API local /api/agent pronta',
      auth_status: process.env.OPENCODE_AGENT_TOKEN?.trim()
        ? 'Bearer Token exigido'
        : 'Permissões locais ativas',
      availability: `${agentStatus.queue.pending} pendentes · ${agentStatus.queue.awaiting_approval} aguardando aprovação`,
      last_request_at: agentStatus.last_agent_activity ?? lastAgentLog?.created_at ?? null,
      latency_ms: lastAgentLog?.latency_ms ?? null,
      last_error: lastAgentLog?.status === 'error' ? lastAgentLog.message : null,
      notes: 'Recebe tarefas do STUDIO OS e devolve resultados via HTTP local.',
    },
  ];

  const ytCred = resolveEncryptedSecret('youtube_api_key', 'YOUTUBE_API_KEY');
  const metaCred = resolveEncryptedSecret('meta_access_token', 'META_ACCESS_TOKEN');
  const ttCred = resolveEncryptedSecret('tiktok_access_token', 'TIKTOK_ACCESS_TOKEN');
  const connectedChannelCounts = db
    .prepare('SELECT platform, COUNT(*) as total FROM social_channels GROUP BY platform')
    .all() as Array<{ platform: string; total: number }>;
  const channelMap = new Map(connectedChannelCounts.map((r) => [r.platform, r.total]));

  // Add commerce & social adapters honestly (green when credentials or active YouTube channel exist, yellow otherwise)
  for (const conn of connectors) {
    if (conn.id === 'opencode-api') continue;

    let health: 'green' | 'yellow' | 'red' = 'yellow';
    let serviceStatus = 'Adaptador preparado';
    let authStatus = 'Credenciais oficiais não configuradas';
    let availability = 'Entrada manual e via OpenCode disponíveis';

    const chCount = channelMap.get(conn.id) ?? 0;

    if (conn.id === 'youtube' && (ytCred.key || chCount > 0)) {
      health = 'green';
      serviceStatus = ytCred.key
        ? 'YouTube Data API v3 ativa'
        : `Feed público ativo (${chCount} canal)`;
      authStatus = ytCred.key ? `Chave configurada (${ytCred.masked})` : 'Sincronização pública por URL';
      availability = `${chCount} canal(is) conectado(s)`;
    } else if ((conn.id === 'instagram' || conn.id === 'facebook') && metaCred.key) {
      health = 'green';
      serviceStatus = 'Meta Graph API configurada';
      authStatus = `Token configurado (${metaCred.masked})`;
      availability = chCount > 0 ? `${chCount} conta(s) conectada(s)` : 'Pronto para sincronizar';
    } else if (conn.id === 'tiktok' && ttCred.key) {
      health = 'green';
      serviceStatus = 'TikTok API configurada';
      authStatus = `Token configurado (${ttCred.masked})`;
      availability = chCount > 0 ? `${chCount} perfil(is) conectado(s)` : 'Pronto para sincronizar';
    } else if (chCount > 0) {
      availability = `${chCount} perfil(is) cadastrado(s) · OpenCode/manual`;
    }

    items.push({
      id: conn.id,
      name: conn.name,
      category: conn.category === 'commerce' ? 'commerce' : 'social',
      health,
      service_status: serviceStatus,
      auth_status: authStatus,
      availability,
      last_request_at: null,
      latency_ms: null,
      last_error: null,
      notes: conn.officialApiName,
    });
  }

  const recentErrors = db
    .prepare(
      `SELECT * FROM integration_logs WHERE status IN ('warning', 'error') ORDER BY id DESC LIMIT 20`
    )
    .all() as IntegrationLogRecord[];

  return {
    items,
    recentErrors,
    security: {
      admin_token_configured: Boolean(process.env.STUDIO_ADMIN_TOKEN?.trim()),
      agent_token_configured: Boolean(process.env.OPENCODE_AGENT_TOKEN?.trim()),
      nvidia_key_configured: aiConfig.has_api_key,
      secrets_isolated_on_server: true,
      command_execution_blocked: true,
    },
  };
}
