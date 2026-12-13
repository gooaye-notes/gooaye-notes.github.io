/**
 * GitHub Actions 自動同步與手動匯入新影片腳本
 * - 排程模式：自動檢查 @Gooaye 官方頻道新影片 -> 嘗試抓取字幕並呼叫 AI 萃取 -> 更新 src/data/episodes.json
 * - 手動模式（workflow_dispatch）：接收使用者在 GitHub 網頁填入的影片連結與筆記/逐字稿 -> 呼叫 AI 萃取並寫入 episodes.json
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { AppSettings } from '../src/lib/types';
import type { SeedEpisodeData } from '../src/data/initial-episodes';
import { extractEpisodeCode, extractVideoId, fetchChannelRss, fetchYouTubeCaptions } from '../src/lib/youtube';
import {
  extractMentionsFromAudioWithGemini,
  extractMentionsWithAi,
  hasConfiguredAiKey,
} from '../src/lib/ai-extractor';

const EPISODES_PATH = path.resolve(import.meta.dirname, '..', 'src', 'data', 'episodes.json');

function readSettingsFromEnv(): AppSettings {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const provider =
    process.env.AI_PROVIDER === 'openai' || (!geminiKey && openaiKey) ? 'openai' : 'gemini';

  return {
    ai_provider: provider,
    gemini_api_key: geminiKey,
    gemini_model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    openai_api_key: openaiKey,
    openai_base_url: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    openai_model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    youtube_channel_id: process.env.YOUTUBE_CHANNEL_ID || 'UC23rnlQU_qE3cec9x709peA',
    auto_sync_enabled: true,
    sync_interval_hours: 6,
  };
}

function loadEpisodes(): SeedEpisodeData[] {
  const raw = fs.readFileSync(EPISODES_PATH, 'utf8');
  return JSON.parse(raw) as SeedEpisodeData[];
}

function saveEpisodes(episodes: SeedEpisodeData[]): void {
  const sorted = [...episodes].sort(
    (a, b) =>
      b.published_date.localeCompare(a.published_date) ||
      b.episode_code.localeCompare(a.episode_code)
  );
  fs.writeFileSync(EPISODES_PATH, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
}

async function runManualImport(episodes: SeedEpisodeData[], settings: AppSettings): Promise<boolean> {
  const urlInput = (process.env.INPUT_YOUTUBE_URL || '').trim();
  const transcriptText = (process.env.INPUT_TRANSCRIPT_TEXT || '').trim();
  if (!urlInput) return false;

  const videoId = extractVideoId(urlInput);
  if (!videoId) {
    throw new Error(`無效的 YouTube 連結或 Video ID: ${urlInput}`);
  }

  const existingIdx = episodes.findIndex((e) => e.video_id === videoId);
  const existing = existingIdx >= 0 ? episodes[existingIdx] : null;

  const publishedDate = (
    process.env.INPUT_PUBLISHED_DATE ||
    existing?.published_date ||
    new Date().toISOString().slice(0, 10)
  )
    .trim()
    .slice(0, 10);

  const episodeCode = (
    process.env.INPUT_EPISODE_CODE ||
    existing?.episode_code ||
    extractEpisodeCode(existing?.title || '', videoId)
  )
    .trim()
    .toUpperCase();

  const title = existing?.title || `${episodeCode} | 股癌節目`;

  let sourceText = transcriptText;
  if (!sourceText) {
    console.log(`[sync-ci] 未提供手動文字，嘗試抓取 ${videoId} 的 YouTube 字幕...`);
    sourceText = (await fetchYouTubeCaptions(videoId)) || '';
  }

  if (sourceText.length >= 40 && hasConfiguredAiKey(settings)) {
    console.log(`[sync-ci] 呼叫 ${settings.ai_provider} AI 萃取 ${episodeCode} (${publishedDate})...`);
    const analysis = await extractMentionsWithAi({ episodeCode, title, publishedDate }, sourceText, settings);
    const updated: SeedEpisodeData = {
      video_id: videoId,
      episode_code: episodeCode,
      title,
      subtitle: analysis.subtitle,
      published_at: existing?.published_at || `${publishedDate}T08:00:00+00:00`,
      published_date: publishedDate,
      duration_seconds: existing?.duration_seconds || 3000,
      summary: analysis.summary,
      market_tone: analysis.market_tone,
      mentions: analysis.mentions,
    };
    if (existingIdx >= 0) {
      episodes[existingIdx] = updated;
    } else {
      episodes.unshift(updated);
    }
    saveEpisodes(episodes);
    console.log(`[sync-ci] 已寫入 ${episodeCode}，共萃取 ${analysis.mentions.length} 筆標的觀點。`);
    return true;
  }

  if (!hasConfiguredAiKey(settings)) {
    console.warn('[sync-ci] 尚未於 GitHub Secrets 設定 GEMINI_API_KEY 或 OPENAI_API_KEY，僅收錄影片基本資訊。');
  }

  if (!existing) {
    episodes.unshift({
      video_id: videoId,
      episode_code: episodeCode,
      title,
      subtitle: '新收錄節目（待設定 AI Key 或補充逐字稿解析）',
      published_at: `${publishedDate}T08:00:00+00:00`,
      published_date: publishedDate,
      duration_seconds: 3000,
      summary: '已收錄本集 YouTube 影片，可透過 GitHub Actions 手動輸入節目筆記或設定 AI API Key 自動解析。',
      market_tone: '震盪整理',
      mentions: [],
    });
    saveEpisodes(episodes);
    return true;
  }

  return false;
}

/**
 * 嘗試使用 yt-dlp 下載低碼率純音訊，供 Gemini 原生聽原聲解析（解決無 YouTube 字幕問題）
 */
function tryDownloadAudio(videoId: string): { filePath: string; mimeType: string } | null {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gooaye-audio-'));
  const outTemplate = path.join(tmpDir, `${videoId}.%(ext)s`);
  try {
    execFileSync(
      'yt-dlp',
      [
        '-f',
        'worstaudio[ext=m4a]/bestaudio[ext=m4a]/bestaudio',
        '--no-playlist',
        '-o',
        outTemplate,
        `https://www.youtube.com/watch?v=${videoId}`,
      ],
      { stdio: 'pipe', timeout: 120000 }
    );
    const files = fs.readdirSync(tmpDir);
    if (!files.length) return null;
    const audioFile = path.join(tmpDir, files[0]);
    const ext = path.extname(audioFile).toLowerCase();
    const mimeType =
      ext === '.m4a' || ext === '.mp4'
        ? 'audio/mp4'
        : ext === '.webm' || ext === '.opus'
        ? 'audio/webm'
        : 'audio/mpeg';
    return { filePath: audioFile, mimeType };
  } catch {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    return null;
  }
}

async function runRssSync(episodes: SeedEpisodeData[], settings: AppSettings): Promise<boolean> {
  console.log(`[sync-ci] 檢查頻道 ${settings.youtube_channel_id} 最新影片...`);
  let rssVideos;
  try {
    rssVideos = await fetchChannelRss(settings.youtube_channel_id);
  } catch (err) {
    console.warn('[sync-ci] YouTube 抓取暫時失敗，保留既有資料繼續建置:', err instanceof Error ? err.message : err);
    return false;
  }

  const aiReady = hasConfiguredAiKey(settings);
  let changed = false;

  for (const v of rssVideos) {
    const existingIdx = episodes.findIndex((e) => e.video_id === v.videoId);
    const existing = existingIdx >= 0 ? episodes[existingIdx] : null;

    // 已有完整分析結果的集數略過
    if (existing && existing.mentions.length > 0) {
      continue;
    }

    const captions = aiReady ? await fetchYouTubeCaptions(v.videoId) : null;
    if (captions && aiReady) {
      try {
        console.log(`[sync-ci] 發現 ${v.episodeCode} 字幕，呼叫 AI 萃取觀點...`);
        const analysis = await extractMentionsWithAi(
          { episodeCode: v.episodeCode, title: v.title, publishedDate: v.publishedDate },
          captions,
          settings
        );
        const record: SeedEpisodeData = {
          video_id: v.videoId,
          episode_code: v.episodeCode,
          title: v.title,
          subtitle: analysis.subtitle,
          published_at: v.publishedAt,
          published_date: v.publishedDate,
          duration_seconds: 3000,
          summary: analysis.summary,
          market_tone: analysis.market_tone,
          mentions: analysis.mentions,
        };
        if (existingIdx >= 0) {
          episodes[existingIdx] = record;
        } else {
          episodes.unshift(record);
        }
        changed = true;
        continue;
      } catch (err) {
        console.warn(`[sync-ci] AI 萃取 ${v.episodeCode} 失敗:`, err instanceof Error ? err.message : err);
      }
    }

    // 若無 YouTube 字幕但已設定 Gemini Key，改用 yt-dlp 下載音訊直接讓 Gemini 聽原聲萃取
    if (!captions && settings.gemini_api_key.trim()) {
      const audio = tryDownloadAudio(v.videoId);
      if (audio) {
        try {
          console.log(`[sync-ci] 無字幕，改以 Gemini 音訊直聽萃取 ${v.episodeCode}...`);
          const analysis = await extractMentionsFromAudioWithGemini(
            { episodeCode: v.episodeCode, title: v.title, publishedDate: v.publishedDate },
            audio.filePath,
            audio.mimeType,
            settings
          );
          const record: SeedEpisodeData = {
            video_id: v.videoId,
            episode_code: v.episodeCode,
            title: v.title,
            subtitle: analysis.subtitle,
            published_at: v.publishedAt,
            published_date: v.publishedDate,
            duration_seconds: 3000,
            summary: analysis.summary,
            market_tone: analysis.market_tone,
            mentions: analysis.mentions,
          };
          if (existingIdx >= 0) {
            episodes[existingIdx] = record;
          } else {
            episodes.unshift(record);
          }
          changed = true;
          continue;
        } catch (err) {
          console.warn(`[sync-ci] Gemini 音訊直聽 ${v.episodeCode} 失敗:`, err instanceof Error ? err.message : err);
        } finally {
          fs.rmSync(path.dirname(audio.filePath), { recursive: true, force: true });
        }
      }
    }

    // 新發布影片（尚無 YouTube 內建字幕或未配 AI Key）仍先收錄於時間軸
    if (!existing) {
      console.log(`[sync-ci] 收錄新集數 ${v.episodeCode} (${v.publishedDate})，等待字幕或筆記補充。`);
      episodes.unshift({
        video_id: v.videoId,
        episode_code: v.episodeCode,
        title: v.title,
        subtitle: '最新發布集數（等待逐字稿或節目筆記解析）',
        published_at: v.publishedAt,
        published_date: v.publishedDate,
        duration_seconds: 3000,
        summary: '已由 GitHub Actions 自動偵測並收錄最新影片，可點擊連結前往觀看，或於 Actions 手動貼入節目筆記由 AI 萃取個股觀點。',
        market_tone: '震盪整理',
        mentions: [],
      });
      changed = true;
    }
  }

  if (changed) {
    saveEpisodes(episodes);
    console.log(`[sync-ci] 已更新 episodes.json，目前共 ${episodes.length} 集。`);
  } else {
    console.log('[sync-ci] 無新增集數，資料庫已是最新狀態。');
  }
  return changed;
}

async function main() {
  const settings = readSettingsFromEnv();
  const episodes = loadEpisodes();

  if ((process.env.INPUT_YOUTUBE_URL || '').trim()) {
    await runManualImport(episodes, settings);
  } else {
    await runRssSync(episodes, settings);
  }
}

main().catch((err) => {
  console.error('[sync-ci] Error:', err);
  process.exit(1);
});
