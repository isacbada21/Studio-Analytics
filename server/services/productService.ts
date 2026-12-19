import { getDb } from '../db/database.ts';
import type {
  AffiliateProductRecord,
  MiningCandidateStatus,
  ProductMiningCandidateRecord,
  ProductPerformanceSnapshotRecord,
  ProductStatus,
} from '../../shared/types.ts';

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

interface RawProductRow {
  id: number;
  external_product_id: string | null;
  platform: string;
  title: string;
  description: string | null;
  image_url: string | null;
  category: string | null;
  seller_name: string | null;
  rating: number | null;
  review_count: number;
  price: number;
  promo_price: number | null;
  commission_rate: number;
  original_url: string | null;
  affiliate_url: string | null;
  status: ProductStatus;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

function hydrateProducts(rows: RawProductRow[]): AffiliateProductRecord[] {
  const db = getDb();
  const perfStmt = db.prepare(`
    SELECT
      COALESCE(SUM(clicks), 0) as clicks,
      COALESCE(SUM(orders), 0) as orders,
      COALESCE(SUM(units_sold), 0) as units_sold,
      COALESCE(SUM(revenue), 0) as revenue,
      COALESCE(SUM(commission), 0) as commission
    FROM product_performance_snapshots
    WHERE product_id = ?
  `);

  const contentCountStmt = db.prepare(`
    SELECT COUNT(*) as total
    FROM content_pipeline_items
    WHERE linked_product_id = ?
  `);

  return rows.map((row) => {
    const perf = perfStmt.get(row.id) as {
      clicks: number;
      orders: number;
      units_sold: number;
      revenue: number;
      commission: number;
    };
    const cCount = contentCountStmt.get(row.id) as { total: number };
    const clicks = Number(perf.clicks) || 0;
    const orders = Number(perf.orders) || 0;
    const conversionRate =
      clicks > 0 ? Number(((orders / clicks) * 100).toFixed(2)) : 0;

    return {
      ...row,
      total_clicks: clicks,
      total_orders: orders,
      total_units_sold: Number(perf.units_sold) || 0,
      total_revenue: Number(Number(perf.revenue || 0).toFixed(2)),
      total_commission: Number(Number(perf.commission || 0).toFixed(2)),
      conversion_rate: conversionRate,
      linked_contents_count: Number(cCount.total) || 0,
    };
  });
}

export interface ProductFilterOptions {
  category?: string;
  platform?: string;
  status?: ProductStatus | 'all';
  minPrice?: number;
  maxPrice?: number;
  minCommission?: number;
  performance?: 'all' | 'selling' | 'no_sales';
  search?: string;
}

export function listProducts(filters: ProductFilterOptions = {}): AffiliateProductRecord[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters.category && filters.category !== 'all') {
    conditions.push('LOWER(category) = LOWER(?)');
    params.push(filters.category);
  }
  if (filters.platform && filters.platform !== 'all') {
    conditions.push('LOWER(platform) = LOWER(?)');
    params.push(filters.platform);
  }
  if (filters.status && filters.status !== 'all') {
    conditions.push('status = ?');
    params.push(filters.status);
  }
  if (typeof filters.minPrice === 'number' && Number.isFinite(filters.minPrice)) {
    conditions.push('COALESCE(promo_price, price) >= ?');
    params.push(filters.minPrice);
  }
  if (typeof filters.maxPrice === 'number' && Number.isFinite(filters.maxPrice)) {
    conditions.push('COALESCE(promo_price, price) <= ?');
    params.push(filters.maxPrice);
  }
  if (typeof filters.minCommission === 'number' && Number.isFinite(filters.minCommission)) {
    conditions.push('commission_rate >= ?');
    params.push(filters.minCommission);
  }
  if (filters.search && filters.search.trim()) {
    conditions.push('(LOWER(title) LIKE LOWER(?) OR LOWER(COALESCE(seller_name, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(category, \'\')) LIKE LOWER(?))');
    const q = `%${filters.search.trim()}%`;
    params.push(q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM affiliate_products ${whereClause} ORDER BY updated_at DESC, id DESC`)
    .all(...params) as RawProductRow[];

  const hydrated = hydrateProducts(rows);

  if (filters.performance === 'selling') {
    return hydrated.filter((p) => p.total_orders > 0);
  }
  if (filters.performance === 'no_sales') {
    return hydrated.filter((p) => p.total_orders === 0);
  }
  return hydrated;
}

export function getProductDetail(id: number): {
  product: AffiliateProductRecord;
  snapshots: ProductPerformanceSnapshotRecord[];
} | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM affiliate_products WHERE id = ?')
    .get(id) as RawProductRow | undefined;

  if (!row) return null;

  const [product] = hydrateProducts([row]);
  const snapshots = db
    .prepare(
      `SELECT * FROM product_performance_snapshots WHERE product_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 90`
    )
    .all(id) as ProductPerformanceSnapshotRecord[];

  return { product, snapshots };
}

export interface SaveProductInput {
  external_product_id?: string | null;
  platform?: string;
  title: string;
  description?: string | null;
  image_url?: string | null;
  category?: string | null;
  seller_name?: string | null;
  rating?: number | null;
  review_count?: number;
  price?: number;
  promo_price?: number | null;
  commission_rate?: number;
  original_url?: string | null;
  affiliate_url?: string | null;
  status?: ProductStatus;
  notes?: string | null;
  source?: string;
}

export function createProduct(input: SaveProductInput): AffiliateProductRecord {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const title = input.title.trim().slice(0, 200);
  const platform = (input.platform ?? 'shopee').trim().toLowerCase().slice(0, 40) || 'shopee';

  const info = db
    .prepare(
      `INSERT INTO affiliate_products (
        external_product_id, platform, title, description, image_url, category,
        seller_name, rating, review_count, price, promo_price, commission_rate,
        original_url, affiliate_url, status, notes, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.external_product_id ? input.external_product_id.trim().slice(0, 120) : null,
      platform,
      title,
      input.description ? input.description.trim().slice(0, 2000) : null,
      sanitizeUrlOrNull(input.image_url),
      input.category ? input.category.trim().slice(0, 80) : null,
      input.seller_name ? input.seller_name.trim().slice(0, 120) : null,
      input.rating !== undefined && input.rating !== null
        ? Math.min(5, Math.max(0, Number(input.rating)))
        : null,
      Math.max(0, Math.round(Number(input.review_count ?? 0))),
      Math.max(0, Number(Number(input.price ?? 0).toFixed(2))),
      input.promo_price !== undefined && input.promo_price !== null
        ? Math.max(0, Number(Number(input.promo_price).toFixed(2)))
        : null,
      Math.min(100, Math.max(0, Number(Number(input.commission_rate ?? 0).toFixed(2)))),
      sanitizeUrlOrNull(input.original_url),
      sanitizeUrlOrNull(input.affiliate_url),
      input.status ?? 'active',
      input.notes ? input.notes.trim().slice(0, 1000) : null,
      input.source ?? 'manual',
      nowIso,
      nowIso
    );

  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    platform,
    'create_product',
    input.source ?? 'manual',
    `Produto cadastrado: "${title}"`,
    nowIso
  );

  return getProductDetail(info.lastInsertRowid as number)!.product;
}

export function updateProduct(
  id: number,
  input: Partial<SaveProductInput>
): AffiliateProductRecord | null {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM affiliate_products WHERE id = ?')
    .get(id) as RawProductRow | undefined;
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const title =
    input.title !== undefined && input.title.trim()
      ? input.title.trim().slice(0, 200)
      : existing.title;

  db.prepare(
    `UPDATE affiliate_products SET
      external_product_id = ?, platform = ?, title = ?, description = ?, image_url = ?,
      category = ?, seller_name = ?, rating = ?, review_count = ?, price = ?, promo_price = ?,
      commission_rate = ?, original_url = ?, affiliate_url = ?, status = ?, notes = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    input.external_product_id !== undefined
      ? input.external_product_id?.trim().slice(0, 120) || null
      : existing.external_product_id,
    input.platform !== undefined
      ? input.platform.trim().toLowerCase().slice(0, 40) || existing.platform
      : existing.platform,
    title,
    input.description !== undefined
      ? input.description?.trim().slice(0, 2000) || null
      : existing.description,
    input.image_url !== undefined ? sanitizeUrlOrNull(input.image_url) : existing.image_url,
    input.category !== undefined ? input.category?.trim().slice(0, 80) || null : existing.category,
    input.seller_name !== undefined
      ? input.seller_name?.trim().slice(0, 120) || null
      : existing.seller_name,
    input.rating !== undefined
      ? input.rating !== null
        ? Math.min(5, Math.max(0, Number(input.rating)))
        : null
      : existing.rating,
    input.review_count !== undefined
      ? Math.max(0, Math.round(Number(input.review_count)))
      : existing.review_count,
    input.price !== undefined
      ? Math.max(0, Number(Number(input.price).toFixed(2)))
      : existing.price,
    input.promo_price !== undefined
      ? input.promo_price !== null
        ? Math.max(0, Number(Number(input.promo_price).toFixed(2)))
        : null
      : existing.promo_price,
    input.commission_rate !== undefined
      ? Math.min(100, Math.max(0, Number(Number(input.commission_rate).toFixed(2))))
      : existing.commission_rate,
    input.original_url !== undefined
      ? sanitizeUrlOrNull(input.original_url)
      : existing.original_url,
    input.affiliate_url !== undefined
      ? sanitizeUrlOrNull(input.affiliate_url)
      : existing.affiliate_url,
    input.status ?? existing.status,
    input.notes !== undefined ? input.notes?.trim().slice(0, 1000) || null : existing.notes,
    nowIso,
    id
  );

  return getProductDetail(id)!.product;
}

export function deleteProduct(id: number): boolean {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, title, platform FROM affiliate_products WHERE id = ?')
    .get(id) as { id: number; title: string; platform: string } | undefined;
  if (!existing) return false;

  db.prepare('DELETE FROM affiliate_products WHERE id = ?').run(id);
  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    existing.platform,
    'delete_product',
    'manual',
    `Produto removido: "${existing.title}"`,
    new Date().toISOString()
  );
  return true;
}

export function recordProductPerformance(
  productId: number,
  input: {
    recorded_at?: string;
    clicks?: number;
    orders?: number;
    units_sold?: number;
    revenue?: number;
    commission?: number;
    source?: string;
  }
): ProductPerformanceSnapshotRecord | null {
  const db = getDb();
  const product = db
    .prepare('SELECT id, title, platform FROM affiliate_products WHERE id = ?')
    .get(productId) as { id: number; title: string; platform: string } | undefined;
  if (!product) return null;

  const recordedAt =
    input.recorded_at && /^\d{4}-\d{2}-\d{2}$/.test(input.recorded_at)
      ? input.recorded_at
      : new Date().toISOString().slice(0, 10);

  const nowIso = new Date().toISOString();
  const clicks = Math.max(0, Math.round(Number(input.clicks ?? 0)));
  const orders = Math.max(0, Math.round(Number(input.orders ?? 0)));
  const unitsSold = Math.max(0, Math.round(Number(input.units_sold ?? orders)));
  const revenue = Math.max(0, Number(Number(input.revenue ?? 0).toFixed(2)));
  const commission = Math.max(0, Number(Number(input.commission ?? 0).toFixed(2)));
  const source = input.source ?? 'manual';

  const info = db
    .prepare(
      `INSERT INTO product_performance_snapshots (
        product_id, recorded_at, clicks, orders, units_sold, revenue, commission, source, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(productId, recordedAt, clicks, orders, unitsSold, revenue, commission, source, nowIso);

  db.prepare('UPDATE affiliate_products SET updated_at = ? WHERE id = ?').run(nowIso, productId);
  db.prepare(
    'INSERT INTO update_logs (platform, action, source, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    product.platform,
    'product_performance',
    source,
    `Desempenho de "${product.title}" em ${recordedAt}: ${orders} pedidos, R$ ${commission.toFixed(2)} comissão`,
    nowIso
  );

  return db
    .prepare('SELECT * FROM product_performance_snapshots WHERE id = ?')
    .get(info.lastInsertRowid) as ProductPerformanceSnapshotRecord;
}

// ---------- Product Mining Candidates ----------

export function listMiningCandidates(): ProductMiningCandidateRecord[] {
  const db = getDb();
  return db
    .prepare('SELECT * FROM product_mining_candidates ORDER BY id DESC')
    .all() as ProductMiningCandidateRecord[];
}

export function createMiningCandidate(input: {
  title: string;
  platform?: string;
  source_url?: string | null;
  category?: string | null;
  seller_name?: string | null;
  price?: number;
  promo_price?: number | null;
  estimated_commission_rate?: number;
  rating?: number | null;
  reviews_count?: number;
  demand_notes?: string | null;
  competition_notes?: string | null;
}): ProductMiningCandidateRecord {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO product_mining_candidates (
        title, platform, source_url, category, seller_name, price, promo_price,
        estimated_commission_rate, rating, reviews_count, demand_notes, competition_notes,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'evaluating', ?, ?)`
    )
    .run(
      input.title.trim().slice(0, 200),
      (input.platform ?? 'shopee').trim().toLowerCase().slice(0, 40) || 'shopee',
      sanitizeUrlOrNull(input.source_url),
      input.category ? input.category.trim().slice(0, 80) : null,
      input.seller_name ? input.seller_name.trim().slice(0, 120) : null,
      Math.max(0, Number(Number(input.price ?? 0).toFixed(2))),
      input.promo_price !== undefined && input.promo_price !== null
        ? Math.max(0, Number(Number(input.promo_price).toFixed(2)))
        : null,
      Math.min(100, Math.max(0, Number(Number(input.estimated_commission_rate ?? 0).toFixed(2)))),
      input.rating !== undefined && input.rating !== null
        ? Math.min(5, Math.max(0, Number(input.rating)))
        : null,
      Math.max(0, Math.round(Number(input.reviews_count ?? 0))),
      input.demand_notes ? input.demand_notes.trim().slice(0, 1000) : null,
      input.competition_notes ? input.competition_notes.trim().slice(0, 1000) : null,
      nowIso,
      nowIso
    );

  return db
    .prepare('SELECT * FROM product_mining_candidates WHERE id = ?')
    .get(info.lastInsertRowid) as ProductMiningCandidateRecord;
}

export function updateMiningCandidateStatus(
  id: number,
  updates: {
    status?: MiningCandidateStatus;
    ai_recommendation?: string | null;
    converted_product_id?: number | null;
  }
): ProductMiningCandidateRecord | null {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM product_mining_candidates WHERE id = ?')
    .get(id) as ProductMiningCandidateRecord | undefined;
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE product_mining_candidates SET
      status = ?, ai_recommendation = ?, converted_product_id = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    updates.status ?? existing.status,
    updates.ai_recommendation !== undefined
      ? updates.ai_recommendation
      : existing.ai_recommendation,
    updates.converted_product_id !== undefined
      ? updates.converted_product_id
      : existing.converted_product_id,
    nowIso,
    id
  );

  return db
    .prepare('SELECT * FROM product_mining_candidates WHERE id = ?')
    .get(id) as ProductMiningCandidateRecord;
}

export function promoteMiningCandidateToProduct(id: number): {
  candidate: ProductMiningCandidateRecord;
  product: AffiliateProductRecord;
} | null {
  const db = getDb();
  const candidate = db
    .prepare('SELECT * FROM product_mining_candidates WHERE id = ?')
    .get(id) as ProductMiningCandidateRecord | undefined;
  if (!candidate) return null;

  const product = createProduct({
    title: candidate.title,
    platform: candidate.platform,
    category: candidate.category,
    seller_name: candidate.seller_name,
    rating: candidate.rating,
    review_count: candidate.reviews_count,
    price: candidate.price,
    promo_price: candidate.promo_price,
    commission_rate: candidate.estimated_commission_rate,
    original_url: candidate.source_url,
    notes: [candidate.demand_notes, candidate.competition_notes]
      .filter(Boolean)
      .join(' | ') || null,
    status: 'active',
    source: 'mining',
  });

  const updated = updateMiningCandidateStatus(id, {
    status: 'approved',
    converted_product_id: product.id,
  })!;

  return { candidate: updated, product };
}

export function deleteMiningCandidate(id: number): boolean {
  const db = getDb();
  const res = db
    .prepare('DELETE FROM product_mining_candidates WHERE id = ?')
    .run(id);
  return res.changes > 0;
}
