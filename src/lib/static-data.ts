/**
 * 靜態匯出模式資料建構器（供 GitHub Pages 純靜態部署使用，不依賴 SQLite）
 */
import { INITIAL_EPISODES } from '@/data/initial-episodes';
import type {
  AggregatedStock,
  DashboardStats,
  EpisodeWithMentions,
  MentionWithEpisode,
  MentionWithStock,
  SyncRunRecord,
} from './types';

export interface StaticOverviewBundle {
  stats: DashboardStats;
  stocks: AggregatedStock[];
  episodes: EpisodeWithMentions[];
  syncRuns: SyncRunRecord[];
  scheduler: { active: boolean; intervalHours: number; startedAt: string | null };
}

export function buildStaticOverviewBundle(): StaticOverviewBundle {
  const stockMap = new Map<
    string,
    {
      id: number;
      symbol: string;
      display_code: string;
      name: string;
      market: AggregatedStock['market'];
      sector: string;
      mentions: MentionWithEpisode[];
    }
  >();

  let nextStockId = 1;
  let nextMentionId = 1;
  let bullishMentions = 0;
  let cautiousMentions = 0;

  const episodes: EpisodeWithMentions[] = INITIAL_EPISODES.map((ep, idx) => {
    const episodeId = idx + 1;
    const youtubeUrl = `https://www.youtube.com/watch?v=${ep.video_id}`;
    const thumbnailUrl = `https://i.ytimg.com/vi/${ep.video_id}/hqdefault.jpg`;

    const epMentions: MentionWithStock[] = ep.mentions.map((m) => {
      const normalizedSymbol = m.symbol.trim().toUpperCase();
      let stockEntry = stockMap.get(normalizedSymbol);
      if (!stockEntry) {
        stockEntry = {
          id: nextStockId++,
          symbol: normalizedSymbol,
          display_code: m.display_code,
          name: m.name,
          market: m.market,
          sector: m.sector,
          mentions: [],
        };
        stockMap.set(normalizedSymbol, stockEntry);
      }

      const mentionId = nextMentionId++;
      if (m.stance === 'bullish_fundamentals') bullishMentions++;
      if (m.stance === 'cautious') cautiousMentions++;

      stockEntry.mentions.push({
        id: mentionId,
        episode_id: episodeId,
        stock_id: stockEntry.id,
        mentioned_date: ep.published_date,
        stance: m.stance,
        conviction: m.conviction,
        summary: m.summary,
        fundamentals_note: m.fundamentals_note,
        risk_note: m.risk_note,
        quote_excerpt: m.quote_excerpt,
        timestamp_seconds: m.timestamp_seconds ?? null,
        tags: m.tags ?? [],
        episode_code: ep.episode_code,
        episode_title: ep.title,
        episode_subtitle: ep.subtitle,
        youtube_url: youtubeUrl,
        video_id: ep.video_id,
      });

      return {
        id: mentionId,
        episode_id: episodeId,
        stock_id: stockEntry.id,
        mentioned_date: ep.published_date,
        stance: m.stance,
        conviction: m.conviction,
        summary: m.summary,
        fundamentals_note: m.fundamentals_note,
        risk_note: m.risk_note,
        quote_excerpt: m.quote_excerpt,
        timestamp_seconds: m.timestamp_seconds ?? null,
        tags: m.tags ?? [],
        symbol: normalizedSymbol,
        display_code: m.display_code,
        stock_name: m.name,
        market: m.market,
        sector: m.sector,
      };
    });

    return {
      id: episodeId,
      video_id: ep.video_id,
      episode_code: ep.episode_code,
      title: ep.title,
      subtitle: ep.subtitle,
      published_at: ep.published_at,
      published_date: ep.published_date,
      duration_seconds: ep.duration_seconds,
      thumbnail_url: thumbnailUrl,
      youtube_url: youtubeUrl,
      summary: ep.summary,
      market_tone: ep.market_tone,
      transcript_source: 'public_notes',
      analysis_status: 'analyzed',
      created_at: ep.published_at,
      updated_at: ep.published_at,
      mentions: epMentions,
    };
  });

  const stocks: AggregatedStock[] = Array.from(stockMap.values())
    .map((s) => {
      s.mentions.sort(
        (a, b) =>
          b.mentioned_date.localeCompare(a.mentioned_date) ||
          b.episode_code.localeCompare(a.episode_code)
      );
      const latest = s.mentions[0];
      let bullish = 0;
      let watch = 0;
      let neutral = 0;
      let cautious = 0;
      for (const m of s.mentions) {
        if (m.stance === 'bullish_fundamentals') bullish++;
        else if (m.stance === 'watch') watch++;
        else if (m.stance === 'neutral') neutral++;
        else if (m.stance === 'cautious') cautious++;
      }

      return {
        id: s.id,
        symbol: s.symbol,
        display_code: s.display_code,
        name: s.name,
        market: s.market,
        sector: s.sector,
        is_watchlist: 0,
        mention_count: s.mentions.length,
        latest_date: latest.mentioned_date,
        latest_episode_code: latest.episode_code,
        latest_stance: latest.stance,
        latest_summary: latest.summary,
        bullish_count: bullish,
        watch_count: watch,
        neutral_count: neutral,
        cautious_count: cautious,
        mentions: s.mentions,
      };
    })
    .sort(
      (a, b) =>
        b.latest_date.localeCompare(a.latest_date) || b.mention_count - a.mention_count
    );

  const dates = episodes.map((e) => e.published_date).sort();
  const buildTime = new Date().toISOString();

  const stats: DashboardStats = {
    total_episodes: episodes.length,
    analyzed_episodes: episodes.length,
    pending_episodes: 0,
    total_stocks: stocks.length,
    total_mentions: nextMentionId - 1,
    bullish_mentions: bullishMentions,
    cautious_mentions: cautiousMentions,
    latest_episode_date: dates[dates.length - 1] || null,
    earliest_episode_date: dates[0] || null,
    last_sync_at: buildTime,
  };

  const syncRuns: SyncRunRecord[] = [
    {
      id: 1,
      trigger_type: 'seed',
      status: 'success',
      episodes_checked: episodes.length,
      episodes_added: episodes.length,
      mentions_extracted: nextMentionId - 1,
      message: `GitHub Pages 靜態建置已完成：收錄 ${episodes.length} 期《股癌 Gooaye》真實節目（EP708–EP722），共 ${nextMentionId - 1} 筆個股與族群觀點。`,
      started_at: buildTime,
      finished_at: buildTime,
    },
  ];

  return {
    stats,
    stocks,
    episodes,
    syncRuns,
    scheduler: { active: true, intervalHours: 6, startedAt: buildTime },
  };
}
