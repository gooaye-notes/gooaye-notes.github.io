/**
 * SQLite 資料庫連接與初始化（使用 Node.js 內建 node:sqlite，零原生編譯依賴）
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppSettings, DashboardStats, EpisodeWithMentions, AggregatedStock, StanceType, MarketType, SyncRunRecord } from './types';

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string | null = null;

/**
 * 取得資料庫檔案路徑（支援透過環境變數 GOOAYE_DB_PATH 覆寫，方便單元測試隔離）
 */
export function resolveDbPath(): string {
  if (process.env.GOOAYE_DB_PATH) {
    return process.env.GOOAYE_DB_PATH;
  }
  return path.join(process.cwd(), 'data', 'gooaye.db');
}

/**
 * 取得單例 SQLite 連線並自動初始化資料表結構
 */
export function getDb(): DatabaseSync {
  const targetPath = resolveDbPath();
  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);

  dbInstance = db;
  currentDbPath = targetPath;
  return db;
}

/**
 * 關閉目前連線（主要用於測試清理）
 */
export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
  }
}

/**
 * 建立所有核心資料表與索引
 */
export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL UNIQUE,
      episode_code TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      published_at TEXT NOT NULL,
      published_date TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      thumbnail_url TEXT NOT NULL DEFAULT '',
      youtube_url TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      market_tone TEXT NOT NULL DEFAULT '震盪整理',
      transcript_source TEXT NOT NULL DEFAULT 'pending',
      analysis_status TEXT NOT NULL DEFAULT 'pending_transcript',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      symbol TEXT NOT NULL UNIQUE,
      display_code TEXT NOT NULL,
      name TEXT NOT NULL,
      market TEXT NOT NULL,
      sector TEXT NOT NULL DEFAULT '',
      is_watchlist INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS mentions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL,
      stock_id INTEGER NOT NULL,
      mentioned_date TEXT NOT NULL,
      stance TEXT NOT NULL,
      conviction INTEGER NOT NULL DEFAULT 3,
      summary TEXT NOT NULL,
      fundamentals_note TEXT NOT NULL DEFAULT '',
      risk_note TEXT NOT NULL DEFAULT '',
      quote_excerpt TEXT NOT NULL DEFAULT '',
      timestamp_seconds INTEGER,
      tags TEXT NOT NULL DEFAULT '[]',
      UNIQUE(episode_id, stock_id),
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE,
      FOREIGN KEY (stock_id) REFERENCES stocks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_type TEXT NOT NULL,
      status TEXT NOT NULL,
      episodes_checked INTEGER NOT NULL DEFAULT 0,
      episodes_added INTEGER NOT NULL DEFAULT 0,
      mentions_extracted INTEGER NOT NULL DEFAULT 0,
      message TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_episodes_published_date ON episodes(published_date DESC);
    CREATE INDEX IF NOT EXISTS idx_mentions_date ON mentions(mentioned_date DESC);
    CREATE INDEX IF NOT EXISTS idx_mentions_stock ON mentions(stock_id);
    CREATE INDEX IF NOT EXISTS idx_mentions_stance ON mentions(stance);
  `);
}

/**
 * 讀取系統設定（合併環境變數預設值與資料庫設定）
 */
export function getSettings(db: DatabaseSync = getDb()): AppSettings {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    ai_provider: (map.get('ai_provider') as 'gemini' | 'openai') || (process.env.AI_PROVIDER as 'gemini' | 'openai') || 'gemini',
    gemini_api_key: map.get('gemini_api_key') ?? process.env.GEMINI_API_KEY ?? '',
    gemini_model: map.get('gemini_model') || process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    openai_api_key: map.get('openai_api_key') ?? process.env.OPENAI_API_KEY ?? '',
    openai_base_url: map.get('openai_base_url') || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    openai_model: map.get('openai_model') || process.env.OPENAI_MODEL || 'gpt-4o-mini',
    youtube_channel_id: map.get('youtube_channel_id') || process.env.YOUTUBE_CHANNEL_ID || 'UC23rnlQU_qE3cec9x709peA',
    auto_sync_enabled: (map.get('auto_sync_enabled') ?? 'true') === 'true',
    sync_interval_hours: Number(map.get('sync_interval_hours') || process.env.SYNC_INTERVAL_HOURS || 6),
  };
}

/**
 * 儲存系統設定
 */
export function saveSettings(partial: Partial<AppSettings>, db: DatabaseSync = getDb()): AppSettings {
  const stmt = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(partial)) {
    if (v === undefined) continue;
    stmt.run(k, String(v));
  }
  return getSettings(db);
}

/**
 * 寫入或更新單一股票/族群主檔並回傳 id
 */
export function upsertStock(
  stock: { symbol: string; display_code: string; name: string; market: MarketType; sector: string },
  db: DatabaseSync = getDb()
): number {
  const normalizedSymbol = stock.symbol.trim().toUpperCase();
  db.prepare(`
    INSERT INTO stocks (symbol, display_code, name, market, sector)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(symbol) DO UPDATE SET
      display_code = excluded.display_code,
      name = excluded.name,
      market = excluded.market,
      sector = CASE WHEN excluded.sector != '' THEN excluded.sector ELSE stocks.sector END
  `).run(normalizedSymbol, stock.display_code.trim(), stock.name.trim(), stock.market, stock.sector.trim());

  const row = db.prepare('SELECT id FROM stocks WHERE symbol = ?').get(normalizedSymbol) as { id: number };
  return row.id;
}

/**
 * 查詢儀表板統計資訊
 */
export function getDashboardStats(db: DatabaseSync = getDb()): DashboardStats {
  const epStats = db.prepare(`
    SELECT
      COUNT(*) as total_episodes,
      SUM(CASE WHEN analysis_status = 'analyzed' THEN 1 ELSE 0 END) as analyzed_episodes,
      SUM(CASE WHEN analysis_status != 'analyzed' THEN 1 ELSE 0 END) as pending_episodes,
      MAX(published_date) as latest_episode_date,
      MIN(published_date) as earliest_episode_date
    FROM episodes
  `).get() as {
    total_episodes: number;
    analyzed_episodes: number;
    pending_episodes: number;
    latest_episode_date: string | null;
    earliest_episode_date: string | null;
  };

  const stockCount = (db.prepare('SELECT COUNT(*) as c FROM stocks').get() as { c: number }).c;
  const mentionStats = db.prepare(`
    SELECT
      COUNT(*) as total_mentions,
      SUM(CASE WHEN stance = 'bullish_fundamentals' THEN 1 ELSE 0 END) as bullish_mentions,
      SUM(CASE WHEN stance = 'cautious' THEN 1 ELSE 0 END) as cautious_mentions
    FROM mentions
  `).get() as { total_mentions: number; bullish_mentions: number; cautious_mentions: number };

  const lastSync = db.prepare('SELECT finished_at, started_at FROM sync_runs ORDER BY id DESC LIMIT 1').get() as
    | { finished_at: string | null; started_at: string }
    | undefined;

  return {
    total_episodes: epStats.total_episodes || 0,
    analyzed_episodes: epStats.analyzed_episodes || 0,
    pending_episodes: epStats.pending_episodes || 0,
    total_stocks: stockCount || 0,
    total_mentions: mentionStats.total_mentions || 0,
    bullish_mentions: mentionStats.bullish_mentions || 0,
    cautious_mentions: mentionStats.cautious_mentions || 0,
    latest_episode_date: epStats.latest_episode_date || null,
    earliest_episode_date: epStats.earliest_episode_date || null,
    last_sync_at: lastSync?.finished_at || lastSync?.started_at || null,
  };
}

/**
 * 查詢聚合後的個股與族群清單（含每檔標的的歷次提及時間軸）
 */
export function queryAggregatedStocks(
  filters: {
    q?: string;
    market?: string;
    stance?: string;
    dateFrom?: string;
    dateTo?: string;
    watchlistOnly?: boolean;
    sort?: 'latest' | 'mentions' | 'bullish';
  } = {},
  db: DatabaseSync = getDb()
): AggregatedStock[] {
  const stocks = db.prepare('SELECT * FROM stocks ORDER BY id ASC').all() as Array<{
    id: number;
    symbol: string;
    display_code: string;
    name: string;
    market: MarketType;
    sector: string;
    is_watchlist: number;
  }>;

  const mentionsRows = db.prepare(`
    SELECT
      m.*,
      e.episode_code,
      e.title as episode_title,
      e.subtitle as episode_subtitle,
      e.youtube_url,
      e.video_id
    FROM mentions m
    JOIN episodes e ON e.id = m.episode_id
    ORDER BY m.mentioned_date DESC, e.episode_code DESC
  `).all() as Array<{
    id: number;
    episode_id: number;
    stock_id: number;
    mentioned_date: string;
    stance: StanceType;
    conviction: number;
    summary: string;
    fundamentals_note: string;
    risk_note: string;
    quote_excerpt: string;
    timestamp_seconds: number | null;
    tags: string;
    episode_code: string;
    episode_title: string;
    episode_subtitle: string;
    youtube_url: string;
    video_id: string;
  }>;

  const mentionsByStock = new Map<number, AggregatedStock['mentions']>();
  for (const row of mentionsRows) {
    if (filters.dateFrom && row.mentioned_date < filters.dateFrom) continue;
    if (filters.dateTo && row.mentioned_date > filters.dateTo) continue;

    let parsedTags: string[] = [];
    try {
      parsedTags = JSON.parse(row.tags || '[]');
    } catch {
      parsedTags = [];
    }

    const list = mentionsByStock.get(row.stock_id) || [];
    list.push({
      id: row.id,
      episode_id: row.episode_id,
      stock_id: row.stock_id,
      mentioned_date: row.mentioned_date,
      stance: row.stance,
      conviction: row.conviction,
      summary: row.summary,
      fundamentals_note: row.fundamentals_note,
      risk_note: row.risk_note,
      quote_excerpt: row.quote_excerpt,
      timestamp_seconds: row.timestamp_seconds,
      tags: parsedTags,
      episode_code: row.episode_code,
      episode_title: row.episode_title,
      episode_subtitle: row.episode_subtitle,
      youtube_url: row.youtube_url,
      video_id: row.video_id,
    });
    mentionsByStock.set(row.stock_id, list);
  }

  const queryLower = (filters.q || '').trim().toLowerCase();
  const result: AggregatedStock[] = [];

  for (const s of stocks) {
    if (filters.market && filters.market !== 'ALL' && s.market !== filters.market) continue;
    if (filters.watchlistOnly && s.is_watchlist !== 1) continue;

    const allMentions = mentionsByStock.get(s.id) || [];
    if (allMentions.length === 0) continue;

    // 若有立場篩選，過濾對應立場的提及紀錄
    const matchedMentions =
      filters.stance && filters.stance !== 'ALL'
        ? allMentions.filter((m) => m.stance === filters.stance)
        : allMentions;

    if (matchedMentions.length === 0) continue;

    if (queryLower) {
      const haystacks = [
        s.symbol,
        s.display_code,
        s.name,
        s.sector,
        ...matchedMentions.flatMap((m) => [
          m.summary,
          m.fundamentals_note,
          m.risk_note,
          m.quote_excerpt,
          m.episode_code,
          ...m.tags,
        ]),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystacks.includes(queryLower)) continue;
    }

    const latest = matchedMentions[0];
    let bullish = 0;
    let watch = 0;
    let neutral = 0;
    let cautious = 0;
    for (const m of allMentions) {
      if (m.stance === 'bullish_fundamentals') bullish++;
      else if (m.stance === 'watch') watch++;
      else if (m.stance === 'neutral') neutral++;
      else if (m.stance === 'cautious') cautious++;
    }

    result.push({
      ...s,
      mention_count: matchedMentions.length,
      latest_date: latest.mentioned_date,
      latest_episode_code: latest.episode_code,
      latest_stance: latest.stance,
      latest_summary: latest.summary,
      bullish_count: bullish,
      watch_count: watch,
      neutral_count: neutral,
      cautious_count: cautious,
      mentions: matchedMentions,
    });
  }

  const sortBy = filters.sort || 'latest';
  result.sort((a, b) => {
    if (sortBy === 'mentions') {
      return b.mention_count - a.mention_count || b.latest_date.localeCompare(a.latest_date);
    }
    if (sortBy === 'bullish') {
      return b.bullish_count - a.bullish_count || b.latest_date.localeCompare(a.latest_date);
    }
    return b.latest_date.localeCompare(a.latest_date) || b.mention_count - a.mention_count;
  });

  return result;
}

/**
 * 查詢每日 / 單集時間軸清單（含每集提及的所有標的與觀點）
 */
export function queryEpisodesWithMentions(
  filters: {
    q?: string;
    market?: string;
    stance?: string;
    dateFrom?: string;
    dateTo?: string;
  } = {},
  db: DatabaseSync = getDb()
): EpisodeWithMentions[] {
  const episodes = db.prepare(`
    SELECT * FROM episodes
    ORDER BY published_date DESC, episode_code DESC
  `).all() as Array<Omit<EpisodeWithMentions, 'mentions'>>;

  const mentionRows = db.prepare(`
    SELECT
      m.*,
      s.symbol,
      s.display_code,
      s.name as stock_name,
      s.market,
      s.sector
    FROM mentions m
    JOIN stocks s ON s.id = m.stock_id
    ORDER BY m.conviction DESC, m.id ASC
  `).all() as Array<{
    id: number;
    episode_id: number;
    stock_id: number;
    mentioned_date: string;
    stance: StanceType;
    conviction: number;
    summary: string;
    fundamentals_note: string;
    risk_note: string;
    quote_excerpt: string;
    timestamp_seconds: number | null;
    tags: string;
    symbol: string;
    display_code: string;
    stock_name: string;
    market: MarketType;
    sector: string;
  }>;

  const byEpisode = new Map<number, EpisodeWithMentions['mentions']>();
  for (const r of mentionRows) {
    let parsedTags: string[] = [];
    try {
      parsedTags = JSON.parse(r.tags || '[]');
    } catch {
      parsedTags = [];
    }
    const list = byEpisode.get(r.episode_id) || [];
    list.push({
      id: r.id,
      episode_id: r.episode_id,
      stock_id: r.stock_id,
      mentioned_date: r.mentioned_date,
      stance: r.stance,
      conviction: r.conviction,
      summary: r.summary,
      fundamentals_note: r.fundamentals_note,
      risk_note: r.risk_note,
      quote_excerpt: r.quote_excerpt,
      timestamp_seconds: r.timestamp_seconds,
      tags: parsedTags,
      symbol: r.symbol,
      display_code: r.display_code,
      stock_name: r.stock_name,
      market: r.market,
      sector: r.sector,
    });
    byEpisode.set(r.episode_id, list);
  }

  const qLower = (filters.q || '').trim().toLowerCase();
  const output: EpisodeWithMentions[] = [];

  for (const ep of episodes) {
    if (filters.dateFrom && ep.published_date < filters.dateFrom) continue;
    if (filters.dateTo && ep.published_date > filters.dateTo) continue;

    let mentions = byEpisode.get(ep.id) || [];
    if (filters.market && filters.market !== 'ALL') {
      mentions = mentions.filter((m) => m.market === filters.market);
    }
    if (filters.stance && filters.stance !== 'ALL') {
      mentions = mentions.filter((m) => m.stance === filters.stance);
    }

    const hasMentionFilter =
      (filters.market && filters.market !== 'ALL') || (filters.stance && filters.stance !== 'ALL');
    if (hasMentionFilter && mentions.length === 0) continue;

    if (qLower) {
      const text = [
        ep.episode_code,
        ep.title,
        ep.subtitle,
        ep.summary,
        ep.published_date,
        ...mentions.flatMap((m) => [m.symbol, m.display_code, m.stock_name, m.summary, m.fundamentals_note, m.risk_note, ...m.tags]),
      ]
        .join(' ')
        .toLowerCase();
      if (!text.includes(qLower)) continue;
    }

    output.push({
      ...ep,
      mentions,
    });
  }

  return output;
}

/**
 * 查詢近期同步紀錄（轉換為標準 Plain Object 以相容 Next.js RSC 序列化）
 */
export function getRecentSyncRuns(limit = 15, db: DatabaseSync = getDb()): SyncRunRecord[] {
  const rows = db
    .prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?')
    .all(limit) as unknown as SyncRunRecord[];
  return rows.map((row) => ({ ...row }));
}

/**
 * 切換個股自選收藏狀態
 */
export function toggleStockWatchlist(stockId: number, db: DatabaseSync = getDb()): { id: number; is_watchlist: number } | null {
  const row = db.prepare('SELECT id, is_watchlist FROM stocks WHERE id = ?').get(stockId) as
    | { id: number; is_watchlist: number }
    | undefined;
  if (!row) return null;
  const next = row.is_watchlist === 1 ? 0 : 1;
  db.prepare('UPDATE stocks SET is_watchlist = ? WHERE id = ?').run(next, stockId);
  return { id: stockId, is_watchlist: next };
}
