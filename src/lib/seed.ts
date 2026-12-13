/**
 * 資料庫種子初始化腳本（冪等設計：重複執行不會產生重複資料）
 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb, upsertStock } from './db';
import { INITIAL_EPISODES } from '../data/initial-episodes';

export function seedInitialData(db: DatabaseSync = getDb()): {
  episodesInserted: number;
  mentionsInserted: number;
} {
  const existingCount = (db.prepare('SELECT COUNT(*) as c FROM episodes').get() as { c: number }).c;
  if (existingCount > 0) {
    return { episodesInserted: 0, mentionsInserted: 0 };
  }

  let episodesInserted = 0;
  let mentionsInserted = 0;
  const startedAt = new Date().toISOString();

  const insertEpisode = db.prepare(`
    INSERT OR IGNORE INTO episodes (
      video_id, episode_code, title, subtitle, published_at, published_date,
      duration_seconds, thumbnail_url, youtube_url, summary, market_tone,
      transcript_source, analysis_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'analyzed')
  `);

  const insertMention = db.prepare(`
    INSERT OR IGNORE INTO mentions (
      episode_id, stock_id, mentioned_date, stance, conviction,
      summary, fundamentals_note, risk_note, quote_excerpt, timestamp_seconds, tags
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const ep of INITIAL_EPISODES) {
      const youtubeUrl = `https://www.youtube.com/watch?v=${ep.video_id}`;
      const thumbUrl = `https://i.ytimg.com/vi/${ep.video_id}/hqdefault.jpg`;

      const res = insertEpisode.run(
        ep.video_id,
        ep.episode_code,
        ep.title,
        ep.subtitle,
        ep.published_at,
        ep.published_date,
        ep.duration_seconds,
        thumbUrl,
        youtubeUrl,
        ep.summary,
        ep.market_tone,
        'public_notes'
      );

      if (res.changes > 0) {
        episodesInserted++;
      }

      const epRow = db.prepare('SELECT id FROM episodes WHERE video_id = ?').get(ep.video_id) as { id: number };

      for (const m of ep.mentions) {
        const stockId = upsertStock(
          {
            symbol: m.symbol,
            display_code: m.display_code,
            name: m.name,
            market: m.market,
            sector: m.sector,
          },
          db
        );

        const mRes = insertMention.run(
          epRow.id,
          stockId,
          ep.published_date,
          m.stance,
          m.conviction,
          m.summary,
          m.fundamentals_note,
          m.risk_note,
          m.quote_excerpt,
          m.timestamp_seconds ?? null,
          JSON.stringify(m.tags ?? [])
        );
        if (mRes.changes > 0) {
          mentionsInserted++;
        }
      }
    }

    db.prepare(`
      INSERT INTO sync_runs (
        trigger_type, status, episodes_checked, episodes_added, mentions_extracted,
        message, started_at, finished_at
      ) VALUES ('seed', 'success', ?, ?, ?, ?, ?, ?)
    `).run(
      INITIAL_EPISODES.length,
      episodesInserted,
      mentionsInserted,
      `已完成首批 ${episodesInserted} 期《股癌 Gooaye》真實節目（EP708–EP722）初始化，共收錄 ${mentionsInserted} 筆個股與族群觀點。`,
      startedAt,
      new Date().toISOString()
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { episodesInserted, mentionsInserted };
}

/**
 * 確保資料庫已有初始資料（供 API / Server Component 首次請求自動調用）
 */
export function ensureSeeded(db: DatabaseSync = getDb()): void {
  seedInitialData(db);
}

// 允許直接透過 npx tsx src/lib/seed.ts 執行
const isDirectRun = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectRun) {
  const result = seedInitialData();
  console.log('[seed] Done:', result);
}
