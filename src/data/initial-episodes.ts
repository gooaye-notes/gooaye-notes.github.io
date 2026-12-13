/**
 * 統一節目資料入口（從 src/data/episodes.json 載入，由 GitHub Actions 與本地種子共用）
 */
import episodesJson from './episodes.json';
import type { ExtractedMentionPayload } from '@/lib/types';

export interface SeedEpisodeData {
  video_id: string;
  episode_code: string;
  title: string;
  subtitle: string;
  published_at: string;
  published_date: string;
  duration_seconds: number;
  summary: string;
  market_tone: string;
  mentions: ExtractedMentionPayload[];
}

export const INITIAL_EPISODES: SeedEpisodeData[] = episodesJson as SeedEpisodeData[];
