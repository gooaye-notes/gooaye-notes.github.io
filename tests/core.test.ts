import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  closeDb,
  getDashboardStats,
  getDb,
  getRecentSyncRuns,
  getSettings,
  queryAggregatedStocks,
  queryEpisodesWithMentions,
  saveSettings,
  toggleStockWatchlist,
} from '../src/lib/db';
import { seedInitialData } from '../src/lib/seed';
import { parseAiExtractionResponse } from '../src/lib/ai-extractor';
import { extractEpisodeCode, extractVideoId, parseChannelRssXml } from '../src/lib/youtube';
import { saveEpisodeAnalysis } from '../src/lib/sync-service';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gooaye-test-'));
const testDbPath = path.join(tmpDir, 'test.db');

describe('股癌研究筆記核心資料庫與解析測試', () => {
  before(() => {
    process.env.GOOAYE_DB_PATH = testDbPath;
    closeDb();
  });

  after(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('應正確完成 15 期真實節目種子初始化且具備冪等性', () => {
    const db = getDb();
    const first = seedInitialData(db);
    assert.ok(first.episodesInserted >= 15, `預期至少 15 期節目，實際 ${first.episodesInserted}`);
    assert.ok(first.mentionsInserted >= 35, `預期至少 35 筆觀點，實際 ${first.mentionsInserted}`);

    // 重複執行不應重複寫入
    const second = seedInitialData(db);
    assert.equal(second.episodesInserted, 0);
    assert.equal(second.mentionsInserted, 0);

    const stats = getDashboardStats(db);
    assert.equal(stats.total_episodes, first.episodesInserted);
    assert.equal(stats.analyzed_episodes, first.episodesInserted);
    assert.ok((stats.latest_episode_date || '') >= '2026-12-16');
    assert.equal(stats.earliest_episode_date, '2026-10-24');

    const runs = getRecentSyncRuns(5, db);
    assert.ok(runs.length >= 1);
    assert.equal(Object.getPrototypeOf(runs[0]), Object.prototype, 'RSC 序列化要求標準 Plain Object');
  });

  it('應支援個股聚合查詢、市場/立場/日期區間篩選與收藏切換', () => {
    const db = getDb();
    const allStocks = queryAggregatedStocks({}, db);
    assert.ok(allStocks.length >= 15);

    const nvda = allStocks.find((s) => s.symbol === 'NVDA');
    assert.ok(nvda, '應包含 NVDA');
    assert.ok(nvda.mentions.length >= 4, 'NVDA 應有多期時間軸演變紀錄');
    // 驗證時間軸按日期由新到舊排序
    for (let i = 1; i < nvda.mentions.length; i++) {
      assert.ok(nvda.mentions[i - 1].mentioned_date >= nvda.mentions[i].mentioned_date);
    }

    const twStocks = queryAggregatedStocks({ market: 'TW' }, db);
    assert.ok(twStocks.every((s) => s.market === 'TW'));
    assert.ok(twStocks.some((s) => s.symbol === '2330.TW'));

    const bullishInDec = queryAggregatedStocks(
      { stance: 'bullish_fundamentals', dateFrom: '2026-12-01', dateTo: '2026-12-31' },
      db
    );
    assert.ok(bullishInDec.length > 0);
    assert.ok(bullishInDec.every((s) => s.mentions.every((m) => m.mentioned_date >= '2026-12-01')));

    // 切換收藏狀態
    const toggled = toggleStockWatchlist(nvda.id, db);
    assert.equal(toggled?.is_watchlist, 1);
    const watchOnly = queryAggregatedStocks({ watchlistOnly: true }, db);
    assert.equal(watchOnly.length, 1);
    assert.equal(watchOnly[0].symbol, 'NVDA');
  });

  it('應支援每日/單集時間軸查詢並按發布日期倒序排列', () => {
    const db = getDb();
    const episodes = queryEpisodesWithMentions({}, db);
    assert.ok(episodes.length >= 19);
    assert.equal(episodes[0].episode_code, 'EP726');
    assert.equal(episodes[0].published_date, '2026-12-26');
    assert.ok(episodes[0].mentions.length >= 5);

    const filtered = queryEpisodesWithMentions({ q: 'Palantir' }, db);
    assert.ok(filtered.length >= 2);
    assert.ok(filtered.some((e) => e.episode_code === 'EP711'));
    assert.ok(filtered.some((e) => e.episode_code === 'EP724'));
  });

  it('應正確儲存與讀取多模型與排程設定', () => {
    const db = getDb();
    const saved = saveSettings(
      {
        ai_provider: 'openai',
        openai_model: 'gpt-4o-mini',
        sync_interval_hours: 12,
        auto_sync_enabled: true,
      },
      db
    );
    assert.equal(saved.ai_provider, 'openai');
    assert.equal(saved.sync_interval_hours, 12);

    const reloaded = getSettings(db);
    assert.equal(reloaded.ai_provider, 'openai');
    assert.equal(reloaded.openai_model, 'gpt-4o-mini');
  });

  it('YouTube RSS 與 Video ID 工具應能正確解析真實格式', () => {
    assert.equal(extractEpisodeCode('EP722 | 🦦'), 'EP722');
    assert.equal(extractEpisodeCode('EP.719 garmin run 21k'), 'EP719');
    assert.equal(extractVideoId('https://www.youtube.com/watch?v=n0L3iqDL2jg&t=120s'), 'n0L3iqDL2jg');
    assert.equal(extractVideoId('https://youtu.be/qOGoAbKnPHY'), 'qOGoAbKnPHY');
    assert.equal(extractVideoId('not-a-valid-youtube-url'), null);
    assert.equal(extractVideoId('https://example.com/watch?v=short'), null);

    const sampleXml = `
      <feed>
        <entry>
          <yt:videoId>n0L3iqDL2jg</yt:videoId>
          <title>EP722 | 🦦 &amp; Test</title>
          <published>2026-12-12T07:51:24+00:00</published>
          <media:description>輸到怕了</media:description>
        </entry>
      </feed>
    `;
    const parsed = parseChannelRssXml(sampleXml);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].episodeCode, 'EP722');
    assert.equal(parsed[0].publishedDate, '2026-12-12');
    assert.equal(parsed[0].title, 'EP722 | 🦦 & Test');
  });

  it('AI 結構化 JSON 解析器應能容錯處理 Markdown 區塊並正規化欄位', () => {
    const raw = `\`\`\`json
    {
      "subtitle": "測試集數副標",
      "summary": "測試集數宏觀摘要",
      "market_tone": "樂觀看多",
      "mentions": [
        {
          "symbol": "2330.tw",
          "display_code": "2330",
          "name": "台積電",
          "market": "TW",
          "sector": "晶圓代工",
          "stance": "bullish_fundamentals",
          "conviction": 9,
          "summary": "先進製程護城河穩固",
          "fundamentals_note": "營收持續創新高",
          "risk_note": "匯率波動",
          "quote_excerpt": "核心持股部位",
          "timestamp_seconds": 365,
          "tags": ["先進製程", "護城河"]
        }
      ]
    }
    \`\`\``;

    const result = parseAiExtractionResponse(raw);
    assert.equal(result.subtitle, '測試集數副標');
    assert.equal(result.mentions.length, 1);
    assert.equal(result.mentions[0].symbol, '2330.TW');
    assert.equal(result.mentions[0].conviction, 5); // 鉗制在 1-5
    assert.equal(result.mentions[0].timestamp_seconds, 365);
  });

  it('saveEpisodeAnalysis 應原子覆寫單集觀點而不產生重複紀錄', () => {
    const db = getDb();
    const ep = db.prepare("SELECT id, published_date FROM episodes WHERE episode_code = 'EP708'").get() as {
      id: number;
      published_date: string;
    };

    const count = saveEpisodeAnalysis(
      ep.id,
      ep.published_date,
      {
        subtitle: '重跑分析驗證',
        summary: '更新後摘要',
        market_tone: '震盪整理',
        mentions: [
          {
            symbol: '2330.TW',
            display_code: '2330',
            name: '台積電',
            market: 'TW',
            sector: '晶圓代工',
            stance: 'bullish_fundamentals',
            conviction: 4,
            summary: '重跑寫入測試',
            fundamentals_note: '測試基本面',
            risk_note: '測試風險',
            quote_excerpt: '測試摘錄',
            timestamp_seconds: 120,
            tags: ['測試'],
          },
        ],
      },
      'manual_transcript',
      db
    );
    assert.equal(count, 1);

    const mentionsForEp = db.prepare('SELECT COUNT(*) as c FROM mentions WHERE episode_id = ?').get(ep.id) as {
      c: number;
    };
    assert.equal(mentionsForEp.c, 1);
  });
});
