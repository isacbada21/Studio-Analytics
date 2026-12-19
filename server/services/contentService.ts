import { getDb } from '../db/database.ts';
import {
  callNvidiaChatCompletions,
  getAiProviderConfig,
  resolveEncryptedSecret,
} from './aiService.ts';
import { createAgentTask } from './agentService.ts';
import type {
  AgentTaskRecord,
  ContentApprovalStatus,
  ContentHubSectionKey,
  ContentPipelineItemRecord,
  ContentPipelineStage,
  ContentPublishTargetResult,
  VideoPlatformId,
} from '../../shared/types.ts';

const VALID_TARGET_PLATFORMS = new Set<VideoPlatformId>([
  'instagram',
  'tiktok',
  'youtube',
  'facebook',
]);

function sanitizeUrlOrNull(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && trimmed.includes('.')) {
    trimmed = `https://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeTargetPlatforms(
  input: unknown,
  fallbackPlatform = 'instagram'
): VideoPlatformId[] {
  const validFallback: VideoPlatformId = VALID_TARGET_PLATFORMS.has(
    fallbackPlatform.toLowerCase() as VideoPlatformId
  )
    ? (fallbackPlatform.toLowerCase() as VideoPlatformId)
    : 'instagram';

  if (Array.isArray(input)) {
    const unique = Array.from(
      new Set(
        input
          .map((item) => (typeof item === 'string' ? item.trim().toLowerCase() : ''))
          .filter((p): p is VideoPlatformId =>
            VALID_TARGET_PLATFORMS.has(p as VideoPlatformId)
          )
      )
    );
    return unique.length > 0 ? unique : [validFallback];
  }

  if (typeof input === 'string' && input.trim()) {
    try {
      const parsed = JSON.parse(input);
      if (Array.isArray(parsed)) {
        return normalizeTargetPlatforms(parsed, validFallback);
      }
    } catch {
      const single = input.trim().toLowerCase();
      if (VALID_TARGET_PLATFORMS.has(single as VideoPlatformId)) {
        return [single as VideoPlatformId];
      }
    }
  }

  return [validFallback];
}

interface RawContentPipelineRow {
  id: number;
  stage: ContentPipelineStage;
  section_type: ContentHubSectionKey;
  platform: string;
  target_platforms: string | null;
  title: string;
  hook_notes: string | null;
  description: string | null;
  caption: string | null;
  hashtags: string | null;
  script_body: string | null;
  asset_url: string | null;
  published_url: string | null;
  scheduled_for: string | null;
  approval_status: ContentApprovalStatus | null;
  approved_at: string | null;
  publish_results_json: string | null;
  linked_video_id: number | null;
  linked_product_id: number | null;
  linked_product_title: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

function formatContentPipelineRow(
  row: RawContentPipelineRow
): ContentPipelineItemRecord {
  const targetPlatforms = normalizeTargetPlatforms(row.target_platforms, row.platform);
  const approvalStatus: ContentApprovalStatus =
    row.approval_status ?? (row.stage === 'published' ? 'published' : 'pending_approval');

  return {
    id: row.id,
    stage: row.stage,
    section_type: row.section_type,
    platform: targetPlatforms[0] ?? row.platform,
    target_platforms: targetPlatforms,
    title: row.title,
    hook_notes: row.hook_notes,
    description: row.description,
    caption: row.caption,
    hashtags: row.hashtags,
    script_body: row.script_body,
    asset_url: row.asset_url,
    published_url: row.published_url,
    scheduled_for: row.scheduled_for,
    approval_status: approvalStatus,
    approved_at: row.approved_at,
    publish_results_json: row.publish_results_json,
    linked_video_id: row.linked_video_id,
    linked_product_id: row.linked_product_id,
    linked_product_title: row.linked_product_title,
    source: row.source,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listContentPipelineItems(options: {
  stage?: ContentPipelineStage | 'all';
  section_type?: ContentHubSectionKey | 'all';
  platform?: string;
} = {}): ContentPipelineItemRecord[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string> = [];

  if (options.stage && options.stage !== 'all') {
    conditions.push('c.stage = ?');
    params.push(options.stage);
  }
  if (options.section_type && options.section_type !== 'all') {
    conditions.push('c.section_type = ?');
    params.push(options.section_type);
  }
  if (options.platform && options.platform !== 'all') {
    conditions.push(
      '(LOWER(c.platform) = LOWER(?) OR LOWER(c.target_platforms) LIKE ?)'
    );
    params.push(options.platform, `%"${options.platform.toLowerCase()}"%`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT
        c.*,
        p.title as linked_product_title
      FROM content_pipeline_items c
      LEFT JOIN affiliate_products p ON p.id = c.linked_product_id
      ${whereClause}
      ORDER BY
        CASE WHEN c.scheduled_for IS NOT NULL THEN 0 ELSE 1 END ASC,
        c.scheduled_for ASC,
        c.id DESC`
    )
    .all(...params) as RawContentPipelineRow[];

  return rows.map(formatContentPipelineRow);
}

export interface SaveContentPipelineInput {
  stage?: ContentPipelineStage;
  section_type?: ContentHubSectionKey;
  platform?: string;
  target_platforms?: VideoPlatformId[];
  title: string;
  hook_notes?: string | null;
  description?: string | null;
  caption?: string | null;
  hashtags?: string | null;
  script_body?: string | null;
  asset_url?: string | null;
  published_url?: string | null;
  scheduled_for?: string | null;
  approval_status?: ContentApprovalStatus;
  linked_video_id?: number | null;
  linked_product_id?: number | null;
  source?: string;
}

export function createContentPipelineItem(
  input: SaveContentPipelineInput
): ContentPipelineItemRecord {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const title = input.title.trim().slice(0, 200);
  const targetPlatforms = normalizeTargetPlatforms(
    input.target_platforms,
    input.platform ?? 'instagram'
  );
  const platform = targetPlatforms[0] ?? 'instagram';
  const stage: ContentPipelineStage = input.stage ?? 'idea';
  const sectionType: ContentHubSectionKey = input.section_type ?? 'ideas';
  const approvalStatus: ContentApprovalStatus =
    input.approval_status ?? (stage === 'published' ? 'published' : 'pending_approval');

  const info = db
    .prepare(
      `INSERT INTO content_pipeline_items (
        stage, section_type, platform, target_platforms, title, hook_notes, description,
        caption, hashtags, script_body, asset_url, published_url, scheduled_for,
        approval_status, linked_video_id, linked_product_id, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      stage,
      sectionType,
      platform,
      JSON.stringify(targetPlatforms),
      title,
      input.hook_notes ? input.hook_notes.trim().slice(0, 1000) : null,
      input.description ? input.description.trim().slice(0, 2000) : null,
      input.caption ? input.caption.trim().slice(0, 2200) : null,
      input.hashtags ? input.hashtags.trim().slice(0, 500) : null,
      input.script_body ? input.script_body.trim().slice(0, 8000) : null,
      sanitizeUrlOrNull(input.asset_url),
      sanitizeUrlOrNull(input.published_url),
      input.scheduled_for && /^\d{4}-\d{2}-\d{2}/.test(input.scheduled_for)
        ? input.scheduled_for.slice(0, 16)
        : null,
      approvalStatus,
      input.linked_video_id ?? null,
      input.linked_product_id ?? null,
      input.source ?? 'manual',
      nowIso,
      nowIso
    );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    platform,
    'create_content_item',
    input.source ?? 'manual',
    `Conteúdo criado (${stage} · ${targetPlatforms.join(', ')}): "${title}"`,
    nowIso
  );

  const created = db
    .prepare(
      `SELECT c.*, p.title as linked_product_title
       FROM content_pipeline_items c
       LEFT JOIN affiliate_products p ON p.id = c.linked_product_id
       WHERE c.id = ?`
    )
    .get(info.lastInsertRowid) as RawContentPipelineRow;

  return formatContentPipelineRow(created);
}

export function updateContentPipelineItem(
  id: number,
  input: Partial<SaveContentPipelineInput>
): ContentPipelineItemRecord | null {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM content_pipeline_items WHERE id = ?')
    .get(id) as RawContentPipelineRow | undefined;
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const title =
    input.title !== undefined && input.title.trim()
      ? input.title.trim().slice(0, 200)
      : existing.title;

  const existingTargets = normalizeTargetPlatforms(
    existing.target_platforms,
    existing.platform
  );
  const nextTargets =
    input.target_platforms !== undefined
      ? normalizeTargetPlatforms(input.target_platforms, input.platform ?? existing.platform)
      : input.platform !== undefined
        ? normalizeTargetPlatforms([input.platform], existing.platform)
        : existingTargets;
  const nextPlatform = nextTargets[0] ?? existing.platform;

  const nextStage = input.stage ?? existing.stage;
  const nextApprovalStatus =
    input.approval_status ??
    (nextStage === 'published' && existing.approval_status !== 'published'
      ? 'published'
      : existing.approval_status ?? 'pending_approval');

  db.prepare(
    `UPDATE content_pipeline_items SET
      stage = ?, section_type = ?, platform = ?, target_platforms = ?, title = ?,
      hook_notes = ?, description = ?, caption = ?, hashtags = ?, script_body = ?,
      asset_url = ?, published_url = ?, scheduled_for = ?, approval_status = ?,
      linked_video_id = ?, linked_product_id = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    nextStage,
    input.section_type ?? existing.section_type,
    nextPlatform,
    JSON.stringify(nextTargets),
    title,
    input.hook_notes !== undefined
      ? input.hook_notes?.trim().slice(0, 1000) || null
      : existing.hook_notes,
    input.description !== undefined
      ? input.description?.trim().slice(0, 2000) || null
      : existing.description,
    input.caption !== undefined
      ? input.caption?.trim().slice(0, 2200) || null
      : existing.caption,
    input.hashtags !== undefined
      ? input.hashtags?.trim().slice(0, 500) || null
      : existing.hashtags,
    input.script_body !== undefined
      ? input.script_body?.trim().slice(0, 8000) || null
      : existing.script_body,
    input.asset_url !== undefined ? sanitizeUrlOrNull(input.asset_url) : existing.asset_url,
    input.published_url !== undefined
      ? sanitizeUrlOrNull(input.published_url)
      : existing.published_url,
    input.scheduled_for !== undefined
      ? input.scheduled_for && /^\d{4}-\d{2}-\d{2}/.test(input.scheduled_for)
        ? input.scheduled_for.slice(0, 16)
        : null
      : existing.scheduled_for,
    nextApprovalStatus,
    input.linked_video_id !== undefined ? input.linked_video_id : existing.linked_video_id,
    input.linked_product_id !== undefined ? input.linked_product_id : existing.linked_product_id,
    nowIso,
    id
  );

  const updated = db
    .prepare(
      `SELECT c.*, p.title as linked_product_title
       FROM content_pipeline_items c
       LEFT JOIN affiliate_products p ON p.id = c.linked_product_id
       WHERE c.id = ?`
    )
    .get(id) as RawContentPipelineRow;

  return formatContentPipelineRow(updated);
}

export function deleteContentPipelineItem(id: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM content_pipeline_items WHERE id = ?').run(id);
  return res.changes > 0;
}

// ---------- Auto Caption + Hashtags Generator ----------

function buildDeterministicCaption(input: {
  title: string;
  hook_notes?: string | null;
  target_platforms: VideoPlatformId[];
  productTitle?: string | null;
  affiliateUrl?: string | null;
}): { caption: string; hashtags: string } {
  const cleanTitle = input.title.trim();
  const hook = input.hook_notes?.trim();

  const lines = [
    cleanTitle,
    hook ? hook : null,
    input.productTitle
      ? `Confira ${input.productTitle}${input.affiliateUrl ? ` no link da bio / descrição` : ''}.`
      : 'Assista até o final e compartilhe com quem precisa ver isso!',
  ].filter(Boolean);

  const words = cleanTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 4);

  const platformTags = input.target_platforms.flatMap((p) => {
    if (p === 'instagram') return ['#reels', '#instagram'];
    if (p === 'tiktok') return ['#tiktok', '#fyp'];
    if (p === 'youtube') return ['#youtube', '#shorts'];
    return ['#facebook', '#video'];
  });

  const allTags = Array.from(
    new Set([
      ...words.map((w) => `#${w}`),
      ...platformTags,
      ...(input.productTitle ? ['#achadinhos', '#dicadecompra'] : ['#conteudo']),
    ])
  ).slice(0, 8);

  return {
    caption: lines.join('\n\n'),
    hashtags: allTags.join(' '),
  };
}

export async function generateContentCaptionWithAi(input: {
  title: string;
  hook_notes?: string | null;
  script_body?: string | null;
  target_platforms?: VideoPlatformId[];
  linked_product_id?: number | null;
}): Promise<{
  caption: string;
  hashtags: string;
  generated_by: 'nvidia' | 'template';
}> {
  const db = getDb();
  const targets = normalizeTargetPlatforms(input.target_platforms, 'instagram');

  let productTitle: string | null = null;
  let affiliateUrl: string | null = null;
  if (input.linked_product_id) {
    const prod = db
      .prepare('SELECT title, affiliate_url FROM affiliate_products WHERE id = ?')
      .get(input.linked_product_id) as
      | { title: string; affiliate_url: string | null }
      | undefined;
    if (prod) {
      productTitle = prod.title;
      affiliateUrl = prod.affiliate_url;
    }
  }

  const aiCfg = getAiProviderConfig();
  if (aiCfg.has_api_key && aiCfg.enabled) {
    const systemPrompt = [
      'Você cria legendas envolventes e hashtags estratégicas em Português do Brasil para vídeos de redes sociais.',
      'Responda EXCLUSIVAMENTE em JSON válido com exatamente 2 chaves:',
      '1. "caption": string curta, direta e natural para o público (máximo 4 linhas, com CTA claro no final).',
      '2. "hashtags": string com 5 a 8 hashtags relevantes separadas por espaço (ex: "#musica #infantil #shorts").',
      'Sem markdown fora do JSON.',
    ].join('\n');

    const userPrompt = JSON.stringify({
      video_title: input.title,
      hook_or_topic: input.hook_notes ?? '',
      script_excerpt: (input.script_body ?? '').slice(0, 400),
      target_platforms: targets,
      linked_product: productTitle,
    });

    const aiRes = await callNvidiaChatCompletions({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      maxTokens: 500,
      temperature: 0.45,
    });

    if (aiRes.ok) {
      try {
        const cleaned = aiRes.content.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
        const match = /\{[\s\S]*\}/.exec(cleaned);
        const parsed = JSON.parse(match ? match[0] : cleaned) as {
          caption?: unknown;
          hashtags?: unknown;
        };
        const caption =
          typeof parsed.caption === 'string' && parsed.caption.trim()
            ? parsed.caption.trim()
            : null;
        const hashtags =
          typeof parsed.hashtags === 'string' && parsed.hashtags.trim()
            ? parsed.hashtags.trim()
            : Array.isArray(parsed.hashtags)
              ? parsed.hashtags.map((x) => String(x)).join(' ')
              : null;

        if (caption && hashtags) {
          return { caption, hashtags, generated_by: 'nvidia' };
        }
      } catch {
        // Fallback smoothly to deterministic generator
      }
    }
  }

  const fallback = buildDeterministicCaption({
    title: input.title,
    hook_notes: input.hook_notes,
    target_platforms: targets,
    productTitle,
    affiliateUrl,
  });

  return {
    ...fallback,
    generated_by: 'template',
  };
}

// ---------- 1-Click Approval & Automated Publishing ----------

async function tryPublishViaMetaGraphApi(params: {
  platform: 'instagram' | 'facebook';
  externalChannelId: string;
  metaToken: string;
  mediaUrl: string;
  title: string;
  fullCaption: string;
}): Promise<{ ok: true; postId: string; externalUrl: string | null } | { ok: false; error: string }> {
  const isVideo = /\.(mp4|mov|m4v)(\?.*)?$/i.test(params.mediaUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    if (params.platform === 'instagram') {
      const createUrl = new URL(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(params.externalChannelId)}/media`
      );
      const createBody = new URLSearchParams({
        caption: params.fullCaption,
        access_token: params.metaToken,
      });
      if (isVideo) {
        createBody.set('media_type', 'REELS');
        createBody.set('video_url', params.mediaUrl);
      } else {
        createBody.set('image_url', params.mediaUrl);
      }

      const createRes = await fetch(createUrl.toString(), {
        method: 'POST',
        signal: controller.signal,
        body: createBody,
      });
      const createJson = (await createRes.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };

      if (!createRes.ok || !createJson.id) {
        return {
          ok: false,
          error:
            createJson.error?.message ??
            `Meta Graph API retornou HTTP ${createRes.status} ao criar mídia no Instagram.`,
        };
      }

      const publishUrl = new URL(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          params.externalChannelId
        )}/media_publish`
      );
      const publishBody = new URLSearchParams({
        creation_id: createJson.id,
        access_token: params.metaToken,
      });
      const pubRes = await fetch(publishUrl.toString(), {
        method: 'POST',
        signal: controller.signal,
        body: publishBody,
      });
      const pubJson = (await pubRes.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };

      if (!pubRes.ok || !pubJson.id) {
        return {
          ok: false,
          error:
            pubJson.error?.message ??
            `Meta Graph API retornou HTTP ${pubRes.status} ao publicar no Instagram.`,
        };
      }

      return {
        ok: true,
        postId: pubJson.id,
        externalUrl: `https://www.instagram.com/`,
      };
    }

    // Facebook Page publishing (video or photo)
    const fbEndpoint = isVideo ? 'videos' : 'photos';
    const fbUrl = new URL(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(
        params.externalChannelId
      )}/${fbEndpoint}`
    );
    const fbBody = new URLSearchParams({
      access_token: params.metaToken,
    });
    if (isVideo) {
      fbBody.set('file_url', params.mediaUrl);
      fbBody.set('title', params.title);
      fbBody.set('description', params.fullCaption);
    } else {
      fbBody.set('url', params.mediaUrl);
      fbBody.set('caption', params.fullCaption);
    }

    const fbRes = await fetch(fbUrl.toString(), {
      method: 'POST',
      signal: controller.signal,
      body: fbBody,
    });
    const fbJson = (await fbRes.json().catch(() => ({}))) as {
      id?: string;
      post_id?: string;
      error?: { message?: string };
    };

    if (!fbRes.ok || (!fbJson.id && !fbJson.post_id)) {
      return {
        ok: false,
        error:
          fbJson.error?.message ??
          `Meta Graph API retornou HTTP ${fbRes.status} ao publicar no Facebook.`,
      };
    }

    const postId = fbJson.post_id ?? fbJson.id!;
    return {
      ok: true,
      postId,
      externalUrl: `https://www.facebook.com/${postId}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao conectar com Meta Graph API.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function approveAndPublishContent(
  id: number
): Promise<{
  item: ContentPipelineItemRecord;
  results: ContentPublishTargetResult[];
  createdTasks: AgentTaskRecord[];
  message: string;
} | null> {
  const db = getDb();
  const raw = db
    .prepare(
      `SELECT c.*, p.title as linked_product_title
       FROM content_pipeline_items c
       LEFT JOIN affiliate_products p ON p.id = c.linked_product_id
       WHERE c.id = ?`
    )
    .get(id) as RawContentPipelineRow | undefined;

  if (!raw) return null;

  const item = formatContentPipelineRow(raw);
  const nowIso = new Date().toISOString();
  const targets = item.target_platforms;
  const fullCaption = [item.caption?.trim(), item.hashtags?.trim()]
    .filter(Boolean)
    .join('\n\n') || item.title;

  const metaToken = resolveEncryptedSecret('meta_access_token', 'META_ACCESS_TOKEN').key;
  const hasDirectHttpsMedia = Boolean(
    item.asset_url &&
      /^https:\/\/.+\.(mp4|mov|m4v|jpg|jpeg|png)(\?.*)?$/i.test(item.asset_url)
  );

  let affiliateUrl: string | null = null;
  if (item.linked_product_id) {
    const prod = db
      .prepare('SELECT affiliate_url FROM affiliate_products WHERE id = ?')
      .get(item.linked_product_id) as { affiliate_url: string | null } | undefined;
    affiliateUrl = prod?.affiliate_url ?? null;
  }

  const results: ContentPublishTargetResult[] = [];
  const createdTasks: AgentTaskRecord[] = [];

  for (const platform of targets) {
    const channel = db
      .prepare(
        'SELECT channel_name, channel_url, external_channel_id, api_connected FROM social_channels WHERE platform = ? ORDER BY id DESC LIMIT 1'
      )
      .get(platform) as
      | {
          channel_name: string;
          channel_url: string;
          external_channel_id: string | null;
          api_connected: number;
        }
      | undefined;

    if (
      (platform === 'instagram' || platform === 'facebook') &&
      metaToken &&
      channel?.external_channel_id &&
      hasDirectHttpsMedia &&
      item.asset_url
    ) {
      const pubRes = await tryPublishViaMetaGraphApi({
        platform,
        externalChannelId: channel.external_channel_id,
        metaToken,
        mediaUrl: item.asset_url,
        title: item.title,
        fullCaption,
      });

      if (pubRes.ok) {
        results.push({
          platform,
          method: 'meta_api',
          status: 'published',
          external_url: pubRes.externalUrl,
          message: `Publicado automaticamente via Meta Graph API (ID ${pubRes.postId}).`,
        });
        continue;
      }
    }

    // Dispatch automated publishing task to OpenCode for platforms without direct write token/media file
    const task = createAgentTask({
      title: `Postar aprovado no ${platform.toUpperCase()}: ${item.title.slice(0, 70)}`,
      description: [
        `Publicação APROVADA pelo operador no STUDIO OS.`,
        `Rede destino: ${platform}`,
        channel ? `Canal cadastrado: ${channel.channel_name} (${channel.channel_url})` : '',
        item.asset_url ? `Mídia/Vídeo: ${item.asset_url}` : 'Mídia: verificar arquivo local/roteiro',
        `Legenda + Hashtags:\n${fullCaption}`,
        affiliateUrl ? `Link afiliado: ${affiliateUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      task_type: 'prepare_content',
      priority: 'high',
      requires_approval: false,
      linked_content_id: item.id,
      linked_product_id: item.linked_product_id,
      source: 'manual',
      payload: {
        action: 'auto_publish',
        approved: true,
        approved_at: nowIso,
        target_platform: platform,
        channel_url: channel?.channel_url ?? null,
        external_channel_id: channel?.external_channel_id ?? null,
        title: item.title,
        caption: item.caption,
        hashtags: item.hashtags,
        full_caption: fullCaption,
        asset_url: item.asset_url,
        scheduled_for: item.scheduled_for,
        affiliate_url: affiliateUrl,
      },
    });

    createdTasks.push(task);
    results.push({
      platform,
      method: 'opencode',
      status: 'queued',
      task_code: task.task_code,
      message: `Aprovado e enviado para postagem automática no OpenCode (${task.task_code}).`,
    });
  }

  const allPublished =
    results.length > 0 && results.every((r) => r.status === 'published');
  const firstUrl = results.find((r) => r.external_url)?.external_url ?? item.published_url;
  const nextStage: ContentPipelineStage = allPublished
    ? 'published'
    : item.scheduled_for
      ? 'scheduled'
      : 'ready';
  const nextApprovalStatus: ContentApprovalStatus = allPublished
    ? 'published'
    : 'queued_opencode';

  db.prepare(
    `UPDATE content_pipeline_items
     SET stage = ?, section_type = 'publications', approval_status = ?, approved_at = ?,
         published_url = COALESCE(?, published_url), publish_results_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextStage,
    nextApprovalStatus,
    nowIso,
    firstUrl,
    JSON.stringify(results),
    nowIso,
    item.id
  );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    targets[0] ?? 'instagram',
    'approve_publish_content',
    'manual',
    allPublished
      ? `Conteúdo aprovado e publicado automaticamente (${targets.join(', ')}): "${item.title}"`
      : `Conteúdo aprovado e despachado para ${targets.join(', ')} (${createdTasks.length} tarefa(s) OpenCode): "${item.title}"`,
    nowIso
  );

  const refreshed = db
    .prepare(
      `SELECT c.*, p.title as linked_product_title
       FROM content_pipeline_items c
       LEFT JOIN affiliate_products p ON p.id = c.linked_product_id
       WHERE c.id = ?`
    )
    .get(item.id) as RawContentPipelineRow;

  const message = allPublished
    ? `Aprovado e publicado automaticamente em ${targets.join(', ')}!`
    : `Aprovado! ${
        results.filter((r) => r.status === 'published').length > 0
          ? `${results.filter((r) => r.status === 'published').length} rede(s) publicada(s) via API e `
          : ''
      }${createdTasks.length} envio(s) despachado(s) para o OpenCode postar (${targets.join(', ')}).`;

  return {
    item: formatContentPipelineRow(refreshed),
    results,
    createdTasks,
    message,
  };
}
