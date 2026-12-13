/**
 * 頻道同步與節目觀點解析服務（支援定時排程、手動同步、逐字稿即時解析與歷史集數補充）
 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb, getSettings, upsertStock } from './db';
import { ensureSeeded } from './seed';
import { extractMentionsWithAi, hasConfiguredAiKey } from './ai-extractor';
import { extractEpisodeCode, extractVideoId, fetchChannelRss, fetchYouTubeCaptions } from './youtube';
import type { ExtractedEpisodeAnalysis } from './types';

/**
 * 將結構化分析結果寫入指定集數（原子交易，自動去重）
 */
export function saveEpisodeAnalysis(
  episodeId: number,
  publishedDate: string,
  analysis: ExtractedEpisodeAnalysis,
  transcriptSource: string,
  db: DatabaseSync = getDb()
): number {
  let insertedCount = 0;

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE episodes
      SET subtitle = ?, summary = ?, market_tone = ?, transcript_source = ?, analysis_status = 'analyzed', updated_at = datetime('now')
      WHERE id = ?
    `).run(analysis.subtitle, analysis.summary, analysis.market_tone, transcriptSource, episodeId);

    // 清除該集舊的提及並重新寫入，確保重跑分析時結果乾淨一致
    db.prepare('DELETE FROM mentions WHERE episode_id = ?').run(episodeId);

    const insertMention = db.prepare(`
      INSERT OR REPLACE INTO mentions (
        episode_id, stock_id, mentioned_date, stance, conviction,
        summary, fundamentals_note, risk_note, quote_excerpt, timestamp_seconds, tags
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const m of analysis.mentions) {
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
      insertMention.run(
        episodeId,
        stockId,
        publishedDate,
        m.stance,
        m.conviction,
        m.summary,
        m.fundamentals_note,
        m.risk_note,
        m.quote_excerpt,
        m.timestamp_seconds ?? null,
        JSON.stringify(m.tags ?? [])
      );
      insertedCount++;
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return insertedCount;
}

/**
 * 執行頻道同步：檢查 YouTube RSS 最新影片 -> 收錄新集數 -> 自動嘗試抓取字幕與 AI 結構化解析
 */
export async function runChannelSync(
  triggerType: 'scheduled' | 'manual' = 'manual',
  db: DatabaseSync = getDb()
): Promise<{
  status: 'success' | 'partial' | 'failed';
  episodesChecked: number;
  episodesAdded: number;
  mentionsExtracted: number;
  message: string;
}> {
  ensureSeeded(db);
  const settings = getSettings(db);
  const startedAt = new Date().toISOString();

  const runRow = db
    .prepare(
      `INSERT INTO sync_runs (trigger_type, status, message, started_at) VALUES (?, 'running', '正在檢查頻道最新影片...', ?)`
    )
    .run(triggerType, startedAt);
  const runId = Number(runRow.lastInsertRowid);

  let episodesChecked = 0;
  let episodesAdded = 0;
  let mentionsExtracted = 0;
  const notes: string[] = [];

  try {
    const rssVideos = await fetchChannelRss(settings.youtube_channel_id);
    episodesChecked = rssVideos.length;
    const aiReady = hasConfiguredAiKey(settings);

    for (const v of rssVideos) {
      const existing = db
        .prepare('SELECT id, analysis_status, published_date FROM episodes WHERE video_id = ?')
        .get(v.videoId) as { id: number; analysis_status: string; published_date: string } | undefined;

      let episodeId: number;
      if (!existing) {
        const res = db
          .prepare(`
            INSERT INTO episodes (
              video_id, episode_code, title, subtitle, published_at, published_date,
              thumbnail_url, youtube_url, summary, market_tone, transcript_source, analysis_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '震盪整理', 'pending', 'pending_transcript')
          `)
          .run(
            v.videoId,
            v.episodeCode,
            v.title,
            '新發布集數（待解析逐字稿）',
            v.publishedAt,
            v.publishedDate,
            v.thumbnailUrl,
            v.youtubeUrl
          );
        episodeId = Number(res.lastInsertRowid);
        episodesAdded++;
      } else {
        episodeId = existing.id;
        if (existing.analysis_status === 'analyzed') {
          continue;
        }
      }

      // 針對新集數或尚未解析的集數，嘗試自動抓取 YouTube 字幕並交由 AI 分析
      if (aiReady) {
        const captions = await fetchYouTubeCaptions(v.videoId);
        if (captions) {
          const analysis = await extractMentionsWithAi(
            { episodeCode: v.episodeCode, title: v.title, publishedDate: v.publishedDate },
            captions,
            settings
          );
          const count = saveEpisodeAnalysis(episodeId, v.publishedDate, analysis, 'youtube_captions', db);
          mentionsExtracted += count;
          notes.push(`${v.episodeCode} 已自動從字幕萃取 ${count} 筆觀點`);
        } else {
          notes.push(`${v.episodeCode} 尚無 YouTube 內建字幕，已收錄為待補充逐字稿`);
        }
      }
    }

    let message = '';
    if (episodesAdded === 0 && mentionsExtracted === 0) {
      message = `已檢查官方頻道最新 ${episodesChecked} 部影片，目前資料庫均為最新狀態。`;
    } else {
      message = `檢查 ${episodesChecked} 部影片：新增 ${episodesAdded} 集、AI 解析 ${mentionsExtracted} 筆觀點。${
        notes.length > 0 ? ' ' + notes.join('；') : ''
      }`;
    }

    if (!aiReady && episodesAdded > 0) {
      message += '（提示：尚未設定 AI API Key，設定後即可啟用新片全自動解析）';
    }

    const status = notes.some((n) => n.includes('尚無 YouTube 內建字幕')) ? 'partial' : 'success';

    db.prepare(`
      UPDATE sync_runs
      SET status = ?, episodes_checked = ?, episodes_added = ?, mentions_extracted = ?, message = ?, finished_at = ?
      WHERE id = ?
    `).run(status, episodesChecked, episodesAdded, mentionsExtracted, message, new Date().toISOString(), runId);

    return { status, episodesChecked, episodesAdded, mentionsExtracted, message };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : '同步過程發生未知錯誤';
    db.prepare(`
      UPDATE sync_runs
      SET status = 'failed', episodes_checked = ?, episodes_added = ?, mentions_extracted = ?, message = ?, finished_at = ?
      WHERE id = ?
    `).run(episodesChecked, episodesAdded, mentionsExtracted, errMsg, new Date().toISOString(), runId);

    return {
      status: 'failed',
      episodesChecked,
      episodesAdded,
      mentionsExtracted,
      message: errMsg,
    };
  }
}

/**
 * 匯入指定歷史集數或為既有集數提供逐字稿/筆記，立即透過 AI 萃取並入庫
 */
export async function importAndAnalyzeEpisode(
  input: {
    youtubeUrlOrId: string;
    episodeCode?: string;
    title?: string;
    publishedDate?: string;
    transcriptText: string;
  },
  db: DatabaseSync = getDb()
): Promise<{ episodeId: number; episodeCode: string; mentionsExtracted: number; subtitle: string }> {
  ensureSeeded(db);
  const settings = getSettings(db);
  if (!hasConfiguredAiKey(settings)) {
    throw new Error('請先於「設定與同步」頁面填入 Gemini 或 OpenAI 相容 API Key，才能執行 AI 逐字稿解析。');
  }

  const videoId = extractVideoId(input.youtubeUrlOrId);
  if (!videoId) {
    throw new Error('無效的 YouTube 連結或 Video ID，請確認格式正確。');
  }

  const trimmedText = input.transcriptText.trim();
  if (trimmedText.length < 40) {
    throw new Error('請貼入足夠長度的節目逐字稿或重點筆記（至少 40 字）。');
  }

  const startedAt = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM episodes WHERE video_id = ?').get(videoId) as
    | { id: number; episode_code: string; title: string; published_date: string }
    | undefined;

  const publishedDate = (input.publishedDate || existing?.published_date || new Date().toISOString().slice(0, 10)).slice(
    0,
    10
  );
  const title = (input.title || existing?.title || `${input.episodeCode || 'EP'} | 股癌節目`).trim();
  const episodeCode = (input.episodeCode || existing?.episode_code || extractEpisodeCode(title, videoId)).trim().toUpperCase();

  let episodeId: number;
  if (!existing) {
    const res = db
      .prepare(`
        INSERT INTO episodes (
          video_id, episode_code, title, subtitle, published_at, published_date,
          thumbnail_url, youtube_url, summary, market_tone, transcript_source, analysis_status
        ) VALUES (?, ?, ?, '', ?, ?, ?, ?, '', '震盪整理', 'manual_transcript', 'pending_transcript')
      `)
      .run(
        videoId,
        episodeCode,
        title,
        `${publishedDate}T08:00:00+00:00`,
        publishedDate,
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        `https://www.youtube.com/watch?v=${videoId}`
      );
    episodeId = Number(res.lastInsertRowid);
  } else {
    episodeId = existing.id;
  }

  const analysis = await extractMentionsWithAi({ episodeCode, title, publishedDate }, trimmedText, settings);
  const mentionsExtracted = saveEpisodeAnalysis(episodeId, publishedDate, analysis, 'manual_transcript', db);

  db.prepare(`
    INSERT INTO sync_runs (
      trigger_type, status, episodes_checked, episodes_added, mentions_extracted, message, started_at, finished_at
    ) VALUES ('manual_transcript', 'success', 1, ?, ?, ?, ?, ?)
  `).run(
    existing ? 0 : 1,
    mentionsExtracted,
    `已完成 ${episodeCode}（${publishedDate}）AI 逐字稿解析，共萃取 ${mentionsExtracted} 筆個股與族群觀點。`,
    startedAt,
    new Date().toISOString()
  );

  return {
    episodeId,
    episodeCode,
    mentionsExtracted,
    subtitle: analysis.subtitle,
  };
}
