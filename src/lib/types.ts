/**
 * 核心領域類型定義（股癌 Gooaye 股票觀點追蹤系統）
 */

export type MarketType = 'TW' | 'US' | 'SECTOR';

export type StanceType =
  | 'bullish_fundamentals' // 基本面看好 / 核心推薦
  | 'watch'                // 重點關注 / 觀察名單
  | 'neutral'              // 中性提及 / 產業拆解
  | 'cautious';            // 謹慎風險 / 估值或籌碼警示

export type AnalysisStatus = 'analyzed' | 'pending_transcript' | 'failed';

export type AiProvider = 'gemini' | 'openai';

export interface EpisodeRecord {
  id: number;
  video_id: string;
  episode_code: string;
  title: string;
  subtitle: string;
  published_at: string;
  published_date: string;
  duration_seconds: number;
  thumbnail_url: string;
  youtube_url: string;
  summary: string;
  market_tone: string;
  transcript_source: string;
  analysis_status: AnalysisStatus;
  created_at: string;
  updated_at: string;
}

export interface StockRecord {
  id: number;
  symbol: string;
  display_code: string;
  name: string;
  market: MarketType;
  sector: string;
  is_watchlist: number;
}

export interface MentionRecord {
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
  tags: string[];
}

export interface MentionWithEpisode extends MentionRecord {
  episode_code: string;
  episode_title: string;
  episode_subtitle: string;
  youtube_url: string;
  video_id: string;
}

export interface MentionWithStock extends MentionRecord {
  symbol: string;
  display_code: string;
  stock_name: string;
  market: MarketType;
  sector: string;
}

export interface AggregatedStock extends StockRecord {
  mention_count: number;
  latest_date: string;
  latest_episode_code: string;
  latest_stance: StanceType;
  latest_summary: string;
  bullish_count: number;
  watch_count: number;
  neutral_count: number;
  cautious_count: number;
  mentions: MentionWithEpisode[];
}

export interface EpisodeWithMentions extends EpisodeRecord {
  mentions: MentionWithStock[];
}

export interface SyncRunRecord {
  id: number;
  trigger_type: 'scheduled' | 'manual' | 'manual_transcript' | 'seed';
  status: 'running' | 'success' | 'partial' | 'failed';
  episodes_checked: number;
  episodes_added: number;
  mentions_extracted: number;
  message: string;
  started_at: string;
  finished_at: string | null;
}

export interface AppSettings {
  ai_provider: AiProvider;
  gemini_api_key: string;
  gemini_model: string;
  openai_api_key: string;
  openai_base_url: string;
  openai_model: string;
  youtube_channel_id: string;
  auto_sync_enabled: boolean;
  sync_interval_hours: number;
}

export interface DashboardStats {
  total_episodes: number;
  analyzed_episodes: number;
  pending_episodes: number;
  total_stocks: number;
  total_mentions: number;
  bullish_mentions: number;
  cautious_mentions: number;
  latest_episode_date: string | null;
  earliest_episode_date: string | null;
  last_sync_at: string | null;
}

export interface ExtractedMentionPayload {
  symbol: string;
  display_code: string;
  name: string;
  market: MarketType;
  sector: string;
  stance: StanceType;
  conviction: number;
  summary: string;
  fundamentals_note: string;
  risk_note: string;
  quote_excerpt: string;
  timestamp_seconds?: number | null;
  tags?: string[];
}

export interface ExtractedEpisodeAnalysis {
  subtitle: string;
  summary: string;
  market_tone: string;
  mentions: ExtractedMentionPayload[];
}
