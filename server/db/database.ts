import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'studio-analytics.db');
const CONTEXT_MD_PATH = path.join(DATA_DIR, 'studio-os-context.md');

let dbInstance: Database.Database | null = null;

export function getDatabasePath(): string {
  return DB_PATH;
}

export function getContextMarkdownPath(): string {
  return CONTEXT_MD_PATH;
}

export function getDb(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initializeSchema(db);
  migrateExistingTables(db);
  seedInitialDemoDataIfEmpty(db);
  migrateAndSeedContentVideos(db);
  ensureStudioOsDefaults(db);

  dbInstance = db;
  return db;
}

function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL CHECK(platform IN ('instagram', 'tiktok', 'youtube', 'facebook', 'shopee')),
      recorded_at TEXT NOT NULL,
      followers INTEGER NOT NULL DEFAULT 0,
      new_followers INTEGER NOT NULL DEFAULT 0,
      reach INTEGER NOT NULL DEFAULT 0,
      views INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      shares INTEGER NOT NULL DEFAULT 0,
      posts_count INTEGER NOT NULL DEFAULT 0,
      video_avg_views REAL NOT NULL DEFAULT 0,
      video_engagement_rate REAL NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      orders INTEGER NOT NULL DEFAULT 0,
      products_sold INTEGER NOT NULL DEFAULT 0,
      commission REAL NOT NULL DEFAULT 0,
      revenue REAL NOT NULL DEFAULT 0,
      notes TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_metrics_platform_date
      ON metrics_snapshots (platform, recorded_at);

    CREATE INDEX IF NOT EXISTS idx_metrics_recorded_at
      ON metrics_snapshots (recorded_at);

    CREATE TABLE IF NOT EXISTS tiktok_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      published_at TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      shares INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS content_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL CHECK(platform IN ('instagram', 'tiktok', 'youtube', 'facebook')),
      content_type TEXT NOT NULL DEFAULT 'video',
      url TEXT,
      external_id TEXT,
      channel_handle TEXT,
      thumbnail_url TEXT,
      title TEXT NOT NULL,
      published_at TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      reach INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      shares INTEGER NOT NULL DEFAULT 0,
      saves INTEGER NOT NULL DEFAULT 0,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      affiliate_clicks INTEGER NOT NULL DEFAULT 0,
      affiliate_orders INTEGER NOT NULL DEFAULT 0,
      affiliate_commission REAL NOT NULL DEFAULT 0,
      notes TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_content_videos_platform_date
      ON content_videos (platform, published_at);

    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      platform TEXT NOT NULL DEFAULT 'all' CHECK(platform IN ('all', 'instagram', 'tiktok', 'youtube', 'facebook', 'shopee')),
      metric_key TEXT NOT NULL DEFAULT 'custom',
      target_value REAL NOT NULL,
      current_value REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT '',
      deadline TEXT,
      auto_sync INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'completed', 'paused')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS update_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL,
      action TEXT NOT NULL,
      source TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- STUDIO OS: Products & Performance
    CREATE TABLE IF NOT EXISTS affiliate_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_product_id TEXT,
      platform TEXT NOT NULL DEFAULT 'shopee',
      title TEXT NOT NULL,
      description TEXT,
      image_url TEXT,
      category TEXT,
      seller_name TEXT,
      rating REAL,
      review_count INTEGER NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      promo_price REAL,
      commission_rate REAL NOT NULL DEFAULT 0,
      original_url TEXT,
      affiliate_url TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'archived')),
      notes TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_affiliate_products_platform_status
      ON affiliate_products (platform, status);

    CREATE TABLE IF NOT EXISTS product_performance_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES affiliate_products(id) ON DELETE CASCADE,
      recorded_at TEXT NOT NULL,
      clicks INTEGER NOT NULL DEFAULT 0,
      orders INTEGER NOT NULL DEFAULT 0,
      units_sold INTEGER NOT NULL DEFAULT 0,
      revenue REAL NOT NULL DEFAULT 0,
      commission REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_product_perf_product_date
      ON product_performance_snapshots (product_id, recorded_at);

    CREATE TABLE IF NOT EXISTS product_mining_candidates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'shopee',
      source_url TEXT,
      category TEXT,
      seller_name TEXT,
      price REAL NOT NULL DEFAULT 0,
      promo_price REAL,
      estimated_commission_rate REAL NOT NULL DEFAULT 0,
      rating REAL,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      demand_notes TEXT,
      competition_notes TEXT,
      status TEXT NOT NULL DEFAULT 'evaluating' CHECK(status IN ('evaluating', 'approved', 'discarded')),
      ai_recommendation TEXT,
      converted_product_id INTEGER REFERENCES affiliate_products(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- STUDIO OS: Content Production Pipeline
    CREATE TABLE IF NOT EXISTS content_pipeline_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stage TEXT NOT NULL DEFAULT 'idea' CHECK(stage IN ('idea', 'planning', 'script', 'production', 'ready', 'scheduled', 'published')),
      section_type TEXT NOT NULL DEFAULT 'ideas',
      platform TEXT NOT NULL DEFAULT 'instagram',
      target_platforms TEXT NOT NULL DEFAULT '["instagram"]',
      title TEXT NOT NULL,
      hook_notes TEXT,
      description TEXT,
      caption TEXT,
      hashtags TEXT,
      script_body TEXT,
      asset_url TEXT,
      published_url TEXT,
      scheduled_for TEXT,
      approval_status TEXT NOT NULL DEFAULT 'pending_approval',
      approved_at TEXT,
      publish_results_json TEXT,
      linked_video_id INTEGER REFERENCES content_videos(id) ON DELETE SET NULL,
      linked_product_id INTEGER REFERENCES affiliate_products(id) ON DELETE SET NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_content_pipeline_stage_date
      ON content_pipeline_items (stage, scheduled_for);

    -- STUDIO OS: AI Provider Config & Server Secret Vault (never returned to frontend)
    CREATE TABLE IF NOT EXISTS ai_provider_configs (
      provider_id TEXT PRIMARY KEY,
      base_url TEXT NOT NULL DEFAULT 'https://integrate.api.nvidia.com/v1',
      model TEXT NOT NULL DEFAULT 'meta/llama-3.1-70b-instruct',
      enabled INTEGER NOT NULL DEFAULT 0,
      last_status TEXT NOT NULL DEFAULT 'not_configured',
      last_latency_ms INTEGER,
      last_error TEXT,
      last_checked_at TEXT,
      total_requests INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS server_secrets (
      key TEXT PRIMARY KEY,
      encrypted_value TEXT NOT NULL,
      masked_preview TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- STUDIO OS: Persistent AI Memory
    CREATE TABLE IF NOT EXISTS ai_context_profile (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      operation_name TEXT NOT NULL DEFAULT 'Operação STUDIO OS',
      operation_goal TEXT NOT NULL DEFAULT 'Crescer audiência qualificada nas redes sociais e converter vendas de produtos afiliados com consistência.',
      platforms_summary TEXT NOT NULL DEFAULT 'Instagram, TikTok, YouTube, Facebook e Shopee Afiliados',
      commercial_rules TEXT NOT NULL DEFAULT 'Priorizar produtos com comissão saudável, boa reputação de vendedor e forte aderência ao conteúdo em vídeo.',
      content_strategy TEXT NOT NULL DEFAULT 'Vídeos curtos diretos ao ponto (gancho nos primeiros 3 segundos, demonstração prática e CTA claro para o link).',
      preferences TEXT NOT NULL DEFAULT 'Distinguir sempre dados confirmados de hipóteses; recomendações práticas ordenadas por impacto.',
      ai_responsibilities TEXT NOT NULL DEFAULT 'Analisar métricas comerciais e de conteúdo, identificar produtos em alta ou sem vendas, sugerir melhorias e propor tarefas para o OpenCode.',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      analysis_type TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'nvidia',
      model TEXT NOT NULL,
      prompt_summary TEXT NOT NULL,
      confirmed_facts TEXT NOT NULL,
      hypotheses TEXT NOT NULL,
      recommendations TEXT NOT NULL,
      raw_response TEXT,
      tokens_used INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'success' CHECK(status IN ('success', 'error')),
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'geral',
      decision_text TEXT NOT NULL,
      outcome_notes TEXT,
      analysis_id INTEGER REFERENCES ai_analyses(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- STUDIO OS: OpenCode Agent Tasks, Permissions & Scheduled Automations
    CREATE TABLE IF NOT EXISTS agent_permissions (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      allow_read_metrics INTEGER NOT NULL DEFAULT 1,
      allow_write_metrics INTEGER NOT NULL DEFAULT 1,
      allow_create_products INTEGER NOT NULL DEFAULT 1,
      allow_create_content INTEGER NOT NULL DEFAULT 1,
      allow_browser_tasks INTEGER NOT NULL DEFAULT 0,
      require_approval_for_sensitive INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agent_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      task_type TEXT NOT NULL DEFAULT 'custom_checklist',
      priority TEXT NOT NULL DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
      payload_json TEXT,
      requires_approval INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'completed', 'failed', 'awaiting_approval')),
      result_json TEXT,
      error_message TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      linked_product_id INTEGER REFERENCES affiliate_products(id) ON DELETE SET NULL,
      linked_content_id INTEGER REFERENCES content_pipeline_items(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      completed_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_agent_tasks_status_priority
      ON agent_tasks (status, priority);

    CREATE TABLE IF NOT EXISTS scheduled_automations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      schedule_type TEXT NOT NULL DEFAULT 'custom',
      scheduled_for TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'completed', 'cancelled')),
      linked_product_id INTEGER REFERENCES affiliate_products(id) ON DELETE SET NULL,
      linked_content_id INTEGER REFERENCES content_pipeline_items(id) ON DELETE SET NULL,
      linked_task_id INTEGER REFERENCES agent_tasks(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS integration_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ok', 'warning', 'error')),
      latency_ms INTEGER,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS social_channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL CHECK(platform IN ('instagram', 'tiktok', 'youtube', 'facebook')),
      channel_name TEXT NOT NULL,
      channel_handle TEXT,
      channel_url TEXT NOT NULL,
      external_channel_id TEXT,
      avatar_url TEXT,
      subscribers_count INTEGER NOT NULL DEFAULT 0,
      total_views INTEGER NOT NULL DEFAULT 0,
      videos_count INTEGER NOT NULL DEFAULT 0,
      sync_mode TEXT NOT NULL DEFAULT 'url_public' CHECK(sync_mode IN ('official_api', 'url_public', 'opencode', 'manual')),
      api_connected INTEGER NOT NULL DEFAULT 0,
      last_synced_at TEXT,
      last_sync_status TEXT NOT NULL DEFAULT 'pending' CHECK(last_sync_status IN ('synced', 'partial', 'pending', 'error')),
      last_sync_message TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_social_channels_platform_url
      ON social_channels (platform, channel_url);
  `);
}

function addColumnIfMissing(
  db: Database.Database,
  table: string,
  column: string,
  definition: string
): void {
  const columns = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as Array<{ name: string }>;
  if (!columns.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateExistingTables(db: Database.Database): void {
  // 1. Ensure thumbnail_url on content_videos
  addColumnIfMissing(db, 'content_videos', 'thumbnail_url', 'TEXT');

  // 2. Ensure extended columns on affiliate_products
  addColumnIfMissing(db, 'affiliate_products', 'description', 'TEXT');
  addColumnIfMissing(db, 'affiliate_products', 'image_url', 'TEXT');
  addColumnIfMissing(db, 'affiliate_products', 'seller_name', 'TEXT');
  addColumnIfMissing(db, 'affiliate_products', 'rating', 'REAL');
  addColumnIfMissing(db, 'affiliate_products', 'review_count', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'affiliate_products', 'promo_price', 'REAL');
  addColumnIfMissing(db, 'affiliate_products', 'original_url', 'TEXT');
  addColumnIfMissing(db, 'affiliate_products', 'notes', 'TEXT');

  // 3. Ensure extended columns on content_pipeline_items
  addColumnIfMissing(db, 'content_pipeline_items', 'section_type', "TEXT NOT NULL DEFAULT 'ideas'");
  addColumnIfMissing(db, 'content_pipeline_items', 'description', 'TEXT');
  addColumnIfMissing(db, 'content_pipeline_items', 'caption', 'TEXT');
  addColumnIfMissing(db, 'content_pipeline_items', 'asset_url', 'TEXT');
  addColumnIfMissing(db, 'content_pipeline_items', 'published_url', 'TEXT');
  addColumnIfMissing(
    db,
    'content_pipeline_items',
    'target_platforms',
    `TEXT NOT NULL DEFAULT '["instagram"]'`
  );
  addColumnIfMissing(db, 'content_pipeline_items', 'hashtags', 'TEXT');
  addColumnIfMissing(
    db,
    'content_pipeline_items',
    'approval_status',
    "TEXT NOT NULL DEFAULT 'pending_approval'"
  );
  addColumnIfMissing(db, 'content_pipeline_items', 'approved_at', 'TEXT');
  addColumnIfMissing(db, 'content_pipeline_items', 'publish_results_json', 'TEXT');

  // 4. Safely migrate CHECK constraints to include 'facebook' and new stages if older DB exists
  const metricsSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'metrics_snapshots'`)
    .get() as { sql: string } | undefined;

  if (metricsSchema && !metricsSchema.sql.includes("'facebook'")) {
    const migrateTx = db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      db.exec(`
        CREATE TABLE metrics_snapshots_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          platform TEXT NOT NULL CHECK(platform IN ('instagram', 'tiktok', 'youtube', 'facebook', 'shopee')),
          recorded_at TEXT NOT NULL,
          followers INTEGER NOT NULL DEFAULT 0,
          new_followers INTEGER NOT NULL DEFAULT 0,
          reach INTEGER NOT NULL DEFAULT 0,
          views INTEGER NOT NULL DEFAULT 0,
          likes INTEGER NOT NULL DEFAULT 0,
          comments INTEGER NOT NULL DEFAULT 0,
          shares INTEGER NOT NULL DEFAULT 0,
          posts_count INTEGER NOT NULL DEFAULT 0,
          video_avg_views REAL NOT NULL DEFAULT 0,
          video_engagement_rate REAL NOT NULL DEFAULT 0,
          clicks INTEGER NOT NULL DEFAULT 0,
          orders INTEGER NOT NULL DEFAULT 0,
          products_sold INTEGER NOT NULL DEFAULT 0,
          commission REAL NOT NULL DEFAULT 0,
          revenue REAL NOT NULL DEFAULT 0,
          notes TEXT,
          source TEXT NOT NULL DEFAULT 'manual',
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO metrics_snapshots_v2 SELECT * FROM metrics_snapshots;
        DROP TABLE metrics_snapshots;
        ALTER TABLE metrics_snapshots_v2 RENAME TO metrics_snapshots;
        CREATE INDEX IF NOT EXISTS idx_metrics_platform_date ON metrics_snapshots (platform, recorded_at);
        CREATE INDEX IF NOT EXISTS idx_metrics_recorded_at ON metrics_snapshots (recorded_at);
      `);
      db.pragma('foreign_keys = ON');
    });
    migrateTx();
  }

  const goalsSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'goals'`)
    .get() as { sql: string } | undefined;

  if (goalsSchema && !goalsSchema.sql.includes("'facebook'")) {
    const migrateGoalsTx = db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      db.exec(`
        CREATE TABLE goals_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          description TEXT,
          platform TEXT NOT NULL DEFAULT 'all' CHECK(platform IN ('all', 'instagram', 'tiktok', 'youtube', 'facebook', 'shopee')),
          metric_key TEXT NOT NULL DEFAULT 'custom',
          target_value REAL NOT NULL,
          current_value REAL NOT NULL DEFAULT 0,
          unit TEXT NOT NULL DEFAULT '',
          deadline TEXT,
          auto_sync INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'completed', 'paused')),
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO goals_v2 SELECT * FROM goals;
        DROP TABLE goals;
        ALTER TABLE goals_v2 RENAME TO goals;
      `);
      db.pragma('foreign_keys = ON');
    });
    migrateGoalsTx();
  }

  const videosSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'content_videos'`)
    .get() as { sql: string } | undefined;

  if (videosSchema && !videosSchema.sql.includes("'facebook'")) {
    const migrateVideosTx = db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      db.exec(`
        CREATE TABLE content_videos_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          platform TEXT NOT NULL CHECK(platform IN ('instagram', 'tiktok', 'youtube', 'facebook')),
          content_type TEXT NOT NULL DEFAULT 'video',
          url TEXT,
          external_id TEXT,
          channel_handle TEXT,
          thumbnail_url TEXT,
          title TEXT NOT NULL,
          published_at TEXT NOT NULL,
          views INTEGER NOT NULL DEFAULT 0,
          reach INTEGER NOT NULL DEFAULT 0,
          likes INTEGER NOT NULL DEFAULT 0,
          comments INTEGER NOT NULL DEFAULT 0,
          shares INTEGER NOT NULL DEFAULT 0,
          saves INTEGER NOT NULL DEFAULT 0,
          duration_seconds INTEGER NOT NULL DEFAULT 0,
          affiliate_clicks INTEGER NOT NULL DEFAULT 0,
          affiliate_orders INTEGER NOT NULL DEFAULT 0,
          affiliate_commission REAL NOT NULL DEFAULT 0,
          notes TEXT,
          source TEXT NOT NULL DEFAULT 'manual',
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO content_videos_v2 (
          id, platform, content_type, url, external_id, channel_handle, thumbnail_url, title,
          published_at, views, reach, likes, comments, shares, saves, duration_seconds,
          affiliate_clicks, affiliate_orders, affiliate_commission, notes, source, is_demo,
          created_at, updated_at
        )
        SELECT
          id, platform, content_type, url, external_id, channel_handle, thumbnail_url, title,
          published_at, views, reach, likes, comments, shares, saves, duration_seconds,
          affiliate_clicks, affiliate_orders, affiliate_commission, notes, source, is_demo,
          created_at, updated_at
        FROM content_videos;
        DROP TABLE content_videos;
        ALTER TABLE content_videos_v2 RENAME TO content_videos;
        CREATE INDEX IF NOT EXISTS idx_content_videos_platform_date ON content_videos (platform, published_at);
      `);
      db.pragma('foreign_keys = ON');
    });
    migrateVideosTx();
  }

  const pipelineSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'content_pipeline_items'`)
    .get() as { sql: string } | undefined;

  if (pipelineSchema && !pipelineSchema.sql.includes("'planning'")) {
    const migratePipelineTx = db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      db.exec(`
        CREATE TABLE content_pipeline_items_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          stage TEXT NOT NULL DEFAULT 'idea' CHECK(stage IN ('idea', 'planning', 'script', 'production', 'ready', 'scheduled', 'published')),
          section_type TEXT NOT NULL DEFAULT 'ideas',
          platform TEXT NOT NULL DEFAULT 'instagram',
          title TEXT NOT NULL,
          hook_notes TEXT,
          description TEXT,
          caption TEXT,
          script_body TEXT,
          asset_url TEXT,
          published_url TEXT,
          scheduled_for TEXT,
          linked_video_id INTEGER REFERENCES content_videos(id) ON DELETE SET NULL,
          linked_product_id INTEGER REFERENCES affiliate_products(id) ON DELETE SET NULL,
          source TEXT NOT NULL DEFAULT 'manual',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO content_pipeline_items_v2 (
          id, stage, section_type, platform, title, hook_notes, description, caption,
          script_body, asset_url, published_url, scheduled_for, linked_video_id,
          linked_product_id, source, created_at, updated_at
        )
        SELECT
          id, stage, COALESCE(section_type, 'ideas'), platform, title, hook_notes,
          description, caption, script_body, asset_url, published_url, scheduled_for,
          linked_video_id, linked_product_id, source, created_at, updated_at
        FROM content_pipeline_items;
        DROP TABLE content_pipeline_items;
        ALTER TABLE content_pipeline_items_v2 RENAME TO content_pipeline_items;
        CREATE INDEX IF NOT EXISTS idx_content_pipeline_stage_date ON content_pipeline_items (stage, scheduled_for);
      `);
      db.pragma('foreign_keys = ON');
    });
    migratePipelineTx();
  }
}

function ensureStudioOsDefaults(db: Database.Database): void {
  const defaultBaseUrl =
    process.env.NVIDIA_BASE_URL?.trim() || 'https://integrate.api.nvidia.com/v1';
  const defaultModel =
    process.env.NVIDIA_MODEL?.trim() || 'nvidia/nemotron-3.5-lightning-30b-a3b';

  db.prepare(
    `INSERT OR IGNORE INTO ai_provider_configs (provider_id, base_url, model, enabled, last_status)
     VALUES ('nvidia', ?, ?, 0, 'not_configured')`
  ).run(defaultBaseUrl, defaultModel);

  // Auto-upgrade legacy EOL default if user has not successfully used it yet
  db.prepare(
    `UPDATE ai_provider_configs
     SET model = ?
     WHERE provider_id = 'nvidia'
       AND model IN ('meta/llama-3.1-70b-instruct', 'meta/llama-3.3-70b-instruct')
       AND last_status != 'connected'`
  ).run(defaultModel);

  db.prepare(
    `INSERT OR IGNORE INTO ai_context_profile (id) VALUES (1)`
  ).run();

  db.prepare(
    `INSERT OR IGNORE INTO agent_permissions (id) VALUES (1)`
  ).run();

  // Write/sync initial context markdown file if not present yet
  if (!fs.existsSync(CONTEXT_MD_PATH)) {
    const profile = db
      .prepare('SELECT * FROM ai_context_profile WHERE id = 1')
      .get() as Record<string, string> | undefined;
    if (profile) {
      writeContextMarkdownFile(profile);
    }
  }
}

export function writeContextMarkdownFile(profile: Record<string, unknown>): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const content = [
    `# Contexto Principal — ${String(profile.operation_name ?? 'STUDIO OS')}`,
    ``,
    `## Objetivo da Operação`,
    String(profile.operation_goal ?? ''),
    ``,
    `## Plataformas Utilizadas`,
    String(profile.platforms_summary ?? ''),
    ``,
    `## Regras Comerciais`,
    String(profile.commercial_rules ?? ''),
    ``,
    `## Estratégia de Conteúdo`,
    String(profile.content_strategy ?? ''),
    ``,
    `## Preferências`,
    String(profile.preferences ?? ''),
    ``,
    `## Responsabilidades da IA`,
    String(profile.ai_responsibilities ?? ''),
    ``,
    `_Atualizado em: ${String(profile.updated_at ?? new Date().toISOString())}_`,
  ].join('\n');

  fs.writeFileSync(CONTEXT_MD_PATH, content, 'utf8');
}

function formatDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function seedInitialDemoDataIfEmpty(db: Database.Database): void {
  const alreadySeeded = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get('demo_seeded') as { value: string } | undefined;

  if (alreadySeeded) {
    return;
  }

  const countRow = db
    .prepare('SELECT COUNT(*) as total FROM metrics_snapshots')
    .get() as { total: number };

  if (countRow.total > 0) {
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'demo_seeded',
      'skipped_existing'
    );
    return;
  }

  const insertMetric = db.prepare(`
    INSERT INTO metrics_snapshots (
      platform, recorded_at, followers, new_followers, reach, views, likes,
      comments, shares, posts_count, video_avg_views, video_engagement_rate,
      clicks, orders, products_sold, commission, revenue, notes, source, is_demo, created_at
    ) VALUES (
      @platform, @recorded_at, @followers, @new_followers, @reach, @views, @likes,
      @comments, @shares, @posts_count, @video_avg_views, @video_engagement_rate,
      @clicks, @orders, @products_sold, @commission, @revenue, @notes, 'demo', 1, @created_at
    )
  `);

  const insertVideo = db.prepare(`
    INSERT INTO tiktok_videos (
      title, published_at, views, likes, shares, comments, duration_seconds, source, is_demo, created_at
    ) VALUES (
      @title, @published_at, @views, @likes, @shares, @comments, @duration_seconds, 'demo', 1, @created_at
    )
  `);

  const insertGoal = db.prepare(`
    INSERT INTO goals (
      title, description, platform, metric_key, target_value, current_value,
      unit, deadline, auto_sync, status, is_demo, created_at, updated_at
    ) VALUES (
      @title, @description, @platform, @metric_key, @target_value, @current_value,
      @unit, @deadline, @auto_sync, @status, 1, @created_at, @updated_at
    )
  `);

  const insertLog = db.prepare(`
    INSERT INTO update_logs (platform, action, source, summary, created_at)
    VALUES (@platform, @action, @source, @summary, @created_at)
  `);

  const seedTx = db.transaction(() => {
    let igFollowers = 520;
    let ttFollowers = 310;
    let ytSubscribers = 145;

    for (let day = 29; day >= 0; day--) {
      const dateStr = formatDateOffset(day);
      const createdAt = `${dateStr}T18:30:00.000Z`;
      const wave = Math.sin((30 - day) * 0.45) * 0.25 + 1;
      const trend = 1 + (29 - day) * 0.018;

      const igNew = day % 3 === 0 ? Math.round(9 * trend) : Math.round(5 * wave);
      igFollowers += igNew;
      const igPosts = day % 2 === 0 ? 1 : 0;
      const igViews = Math.round((240 + (igPosts ? 180 : 0)) * wave * trend);
      const igReach = Math.round(igViews * 0.78);
      const igLikes = Math.round(igViews * 0.085);
      const igComments = Math.round(igViews * 0.014);

      insertMetric.run({
        platform: 'instagram',
        recorded_at: dateStr,
        followers: igFollowers,
        new_followers: igNew,
        reach: igReach,
        views: igViews,
        likes: igLikes,
        comments: igComments,
        shares: 0,
        posts_count: igPosts,
        video_avg_views: 0,
        video_engagement_rate: 0,
        clicks: 0,
        orders: 0,
        products_sold: 0,
        commission: 0,
        revenue: 0,
        notes: 'Registro de demonstração inicial',
        created_at: createdAt,
      });

      const ttNew = day % 2 === 0 ? Math.round(12 * trend) : Math.round(7 * wave);
      ttFollowers += ttNew;
      const ttPosts = day % 3 === 0 ? 1 : 0;
      const ttViews = Math.round((410 + (ttPosts ? 360 : 0)) * wave * trend);
      const ttLikes = Math.round(ttViews * 0.11);
      const ttShares = Math.round(ttViews * 0.019);
      const ttComments = Math.round(ttViews * 0.012);

      insertMetric.run({
        platform: 'tiktok',
        recorded_at: dateStr,
        followers: ttFollowers,
        new_followers: ttNew,
        reach: 0,
        views: ttViews,
        likes: ttLikes,
        comments: ttComments,
        shares: ttShares,
        posts_count: ttPosts,
        video_avg_views: ttPosts ? ttViews : Math.round(ttViews * 0.65),
        video_engagement_rate: Number((((ttLikes + ttComments + ttShares) / Math.max(ttViews, 1)) * 100).toFixed(2)),
        clicks: 0,
        orders: 0,
        products_sold: 0,
        commission: 0,
        revenue: 0,
        notes: 'Registro de demonstração inicial',
        created_at: createdAt,
      });

      const ytNew = day % 4 === 0 ? Math.round(5 * trend) : Math.round(2 * wave);
      ytSubscribers += ytNew;
      const ytPosts = day % 6 === 0 ? 1 : 0;
      const ytViews = Math.round((150 + (ytPosts ? 220 : 0)) * wave * trend);
      const ytLikes = Math.round(ytViews * 0.065);
      const ytComments = Math.round(ytViews * 0.009);

      insertMetric.run({
        platform: 'youtube',
        recorded_at: dateStr,
        followers: ytSubscribers,
        new_followers: ytNew,
        reach: 0,
        views: ytViews,
        likes: ytLikes,
        comments: ytComments,
        shares: 0,
        posts_count: ytPosts,
        video_avg_views: 0,
        video_engagement_rate: 0,
        clicks: 0,
        orders: 0,
        products_sold: 0,
        commission: 0,
        revenue: 0,
        notes: 'Registro de demonstração inicial',
        created_at: createdAt,
      });

      const spClicks = Math.round(38 * wave * trend);
      const spOrders = day % 3 === 0 ? 2 : day % 2 === 0 ? 1 : 0;
      const spProducts = spOrders > 0 ? spOrders + (day % 5 === 0 ? 1 : 0) : 0;
      const spRevenue = Number((spProducts * 74.9).toFixed(2));
      const spCommission = Number((spRevenue * 0.08).toFixed(2));

      insertMetric.run({
        platform: 'shopee',
        recorded_at: dateStr,
        followers: 0,
        new_followers: 0,
        reach: 0,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        posts_count: 0,
        video_avg_views: 0,
        video_engagement_rate: 0,
        clicks: spClicks,
        orders: spOrders,
        products_sold: spProducts,
        commission: spCommission,
        revenue: spRevenue,
        notes: 'Registro de demonstração inicial',
        created_at: createdAt,
      });
    }

    const demoVideos = [
      {
        title: 'Achadinho Shopee: Luminária LED sem fio para mesa',
        published_at: formatDateOffset(2),
        views: 1840,
        likes: 214,
        shares: 42,
        comments: 29,
        duration_seconds: 34,
      },
      {
        title: 'Setup minimalista com menos de R$ 200 (links na bio)',
        published_at: formatDateOffset(6),
        views: 1490,
        likes: 168,
        shares: 31,
        comments: 19,
        duration_seconds: 41,
      },
      {
        title: '3 organizadores que valem cada centavo na Shopee',
        published_at: formatDateOffset(11),
        views: 1210,
        likes: 139,
        shares: 24,
        comments: 15,
        duration_seconds: 28,
      },
      {
        title: 'Review rápido: Suporte articulado de alumínio',
        published_at: formatDateOffset(16),
        views: 920,
        likes: 98,
        shares: 14,
        comments: 11,
        duration_seconds: 37,
      },
    ];

    for (const v of demoVideos) {
      insertVideo.run({
        ...v,
        created_at: `${v.published_at}T19:00:00.000Z`,
      });
    }

    const nowIso = new Date().toISOString();
    const demoGoals = [
      {
        title: 'Alcançar 10 mil visualizações',
        description: 'Meta acumulada de visualizações entre Instagram, TikTok e YouTube',
        platform: 'all',
        metric_key: 'views',
        target_value: 10000,
        current_value: 0,
        unit: 'visualizações',
        deadline: formatDateOffset(-15),
        auto_sync: 1,
        status: 'active',
      },
      {
        title: 'Conseguir 1.000 seguidores',
        description: 'Base combinada de seguidores e inscritos nos canais principais',
        platform: 'all',
        metric_key: 'followers',
        target_value: 1000,
        current_value: 0,
        unit: 'seguidores',
        deadline: formatDateOffset(-30),
        auto_sync: 1,
        status: 'active',
      },
      {
        title: 'Publicar 20 vídeos',
        description: 'Consistência de publicação no TikTok e YouTube',
        platform: 'all',
        metric_key: 'posts_count',
        target_value: 20,
        current_value: 0,
        unit: 'publicações',
        deadline: formatDateOffset(-20),
        auto_sync: 1,
        status: 'active',
      },
      {
        title: 'Conseguir as primeiras vendas',
        description: 'Validar conversão de afiliados com pedidos confirmados na Shopee',
        platform: 'shopee',
        metric_key: 'orders',
        target_value: 25,
        current_value: 0,
        unit: 'vendas',
        deadline: formatDateOffset(-15),
        auto_sync: 1,
        status: 'active',
      },
    ];

    for (const g of demoGoals) {
      insertGoal.run({
        ...g,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }

    insertLog.run({
      platform: 'all',
      action: 'seed_demo',
      source: 'demo',
      summary: 'Base inicial de demonstração (30 dias) carregada automaticamente no SQLite',
      created_at: nowIso,
    });

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'demo_seeded',
      'true'
    );
  });

  seedTx();
}

function migrateAndSeedContentVideos(db: Database.Database): void {
  const alreadySeeded = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get('content_videos_seeded') as { value: string } | undefined;

  if (alreadySeeded) {
    return;
  }

  const existingCount = db
    .prepare('SELECT COUNT(*) as total FROM content_videos')
    .get() as { total: number };

  if (existingCount.total > 0) {
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'content_videos_seeded',
      'true'
    );
    return;
  }

  const tx = db.transaction(() => {
    const insertVideo = db.prepare(`
      INSERT INTO content_videos (
        platform, content_type, url, external_id, channel_handle, title, published_at,
        views, reach, likes, comments, shares, saves, duration_seconds,
        affiliate_clicks, affiliate_orders, affiliate_commission, notes, source, is_demo, created_at, updated_at
      ) VALUES (
        @platform, @content_type, @url, @external_id, @channel_handle, @title, @published_at,
        @views, @reach, @likes, @comments, @shares, @saves, @duration_seconds,
        @affiliate_clicks, @affiliate_orders, @affiliate_commission, @notes, @source, @is_demo, @created_at, @updated_at
      )
    `);

    const oldTtVideos = db
      .prepare('SELECT * FROM tiktok_videos ORDER BY id ASC')
      .all() as Array<{
      title: string;
      published_at: string;
      views: number;
      likes: number;
      shares: number;
      comments: number;
      duration_seconds: number;
      source: string;
      is_demo: number;
      created_at: string;
    }>;

    for (let i = 0; i < oldTtVideos.length; i++) {
      const v = oldTtVideos[i];
      insertVideo.run({
        platform: 'tiktok',
        content_type: 'tiktok',
        url: `https://www.tiktok.com/@studio.achados/video/740000000000000${i + 1}`,
        external_id: `740000000000000${i + 1}`,
        channel_handle: '@studio.achados',
        title: v.title,
        published_at: v.published_at,
        views: v.views,
        reach: 0,
        likes: v.likes,
        comments: v.comments,
        shares: v.shares,
        saves: 0,
        duration_seconds: v.duration_seconds,
        affiliate_clicks: Math.round(v.views * 0.028),
        affiliate_orders: v.views > 1400 ? 2 : 1,
        affiliate_commission: v.views > 1400 ? 14.9 : 7.45,
        notes: 'Registro de demonstração inicial',
        source: v.source,
        is_demo: v.is_demo,
        created_at: v.created_at,
        updated_at: v.created_at,
      });
    }

    const demoMetrics = db
      .prepare('SELECT COUNT(*) as total FROM metrics_snapshots WHERE is_demo = 1')
      .get() as { total: number };

    if (demoMetrics.total > 0) {
      const extraDemos = [
        {
          platform: 'instagram',
          content_type: 'reel',
          url: 'https://www.instagram.com/reel/CdemoReel01/',
          external_id: 'CdemoReel01',
          channel_handle: '@studio.achados',
          title: 'Reels: Kit organizador giratório para cozinha (Link nos Stories)',
          published_at: formatDateOffset(3),
          views: 2480,
          reach: 1960,
          likes: 235,
          comments: 38,
          shares: 54,
          saves: 92,
          duration_seconds: 26,
          affiliate_clicks: 64,
          affiliate_orders: 3,
          affiliate_commission: 22.4,
        },
        {
          platform: 'instagram',
          content_type: 'reel',
          url: 'https://www.instagram.com/reel/CdemoReel02/',
          external_id: 'CdemoReel02',
          channel_handle: '@studio.achados',
          title: 'Reels: Mini seladora portátil vale a pena?',
          published_at: formatDateOffset(9),
          views: 1120,
          reach: 890,
          likes: 88,
          comments: 14,
          shares: 19,
          saves: 27,
          duration_seconds: 22,
          affiliate_clicks: 24,
          affiliate_orders: 1,
          affiliate_commission: 6.2,
        },
        {
          platform: 'instagram',
          content_type: 'post',
          url: 'https://www.instagram.com/p/CdemoPost03/',
          external_id: 'CdemoPost03',
          channel_handle: '@studio.achados',
          title: 'Carrossel: Top 5 itens de escritório com desconto',
          published_at: formatDateOffset(14),
          views: 680,
          reach: 540,
          likes: 49,
          comments: 6,
          shares: 8,
          saves: 18,
          duration_seconds: 0,
          affiliate_clicks: 12,
          affiliate_orders: 0,
          affiliate_commission: 0,
        },
        {
          platform: 'youtube',
          content_type: 'youtube_short',
          url: 'https://www.youtube.com/shorts/demoShort01',
          external_id: 'demoShort01',
          channel_handle: 'Studio Achados',
          title: 'Shorts: Unboxing microfone de lapela sem fio para gravar Reels',
          published_at: formatDateOffset(4),
          views: 1620,
          reach: 0,
          likes: 118,
          comments: 16,
          shares: 0,
          saves: 0,
          duration_seconds: 39,
          affiliate_clicks: 38,
          affiliate_orders: 2,
          affiliate_commission: 18.5,
        },
        {
          platform: 'youtube',
          content_type: 'youtube_video',
          url: 'https://www.youtube.com/watch?v=demoVideo02',
          external_id: 'demoVideo02',
          channel_handle: 'Studio Achados',
          title: 'Review completo: Tripé com ring light e controle Bluetooth',
          published_at: formatDateOffset(12),
          views: 740,
          reach: 0,
          likes: 52,
          comments: 9,
          shares: 0,
          saves: 0,
          duration_seconds: 315,
          affiliate_clicks: 19,
          affiliate_orders: 1,
          affiliate_commission: 9.8,
        },
      ];

      for (const item of extraDemos) {
        const ts = `${item.published_at}T19:00:00.000Z`;
        insertVideo.run({
          ...item,
          notes: 'Registro de demonstração inicial',
          source: 'demo',
          is_demo: 1,
          created_at: ts,
          updated_at: ts,
        });
      }
    }

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'content_videos_seeded',
      'true'
    );
  });

  tx();
}
