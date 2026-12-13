import {
  getDashboardStats,
  getRecentSyncRuns,
  queryAggregatedStocks,
  queryEpisodesWithMentions,
} from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';
import { getSchedulerStatus } from '@/lib/scheduler';
import { buildStaticOverviewBundle } from '@/lib/static-data';
import { ResearchWorkbench } from '@/components/ResearchWorkbench';

export default function HomePage() {
  if (process.env.NEXT_PUBLIC_STATIC_MODE === 'true') {
    const bundle = buildStaticOverviewBundle();
    return (
      <ResearchWorkbench
        initialStats={bundle.stats}
        initialStocks={bundle.stocks}
        initialEpisodes={bundle.episodes}
        initialSyncRuns={bundle.syncRuns}
        initialScheduler={bundle.scheduler}
        isStaticMode
      />
    );
  }

  ensureSeeded();
  const stats = getDashboardStats();
  const stocks = queryAggregatedStocks({ sort: 'latest' });
  const episodes = queryEpisodesWithMentions({});
  const syncRuns = getRecentSyncRuns(10);
  const scheduler = getSchedulerStatus();

  return (
    <ResearchWorkbench
      initialStats={stats}
      initialStocks={stocks}
      initialEpisodes={episodes}
      initialSyncRuns={syncRuns}
      initialScheduler={scheduler}
      isStaticMode={false}
    />
  );
}
