import { NextRequest, NextResponse } from 'next/server';
import {
  getDashboardStats,
  getRecentSyncRuns,
  queryAggregatedStocks,
  queryEpisodesWithMentions,
} from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';
import { getSchedulerStatus } from '@/lib/scheduler';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  ensureSeeded();
  const { searchParams } = request.nextUrl;

  const filters = {
    q: searchParams.get('q') || undefined,
    market: searchParams.get('market') || undefined,
    stance: searchParams.get('stance') || undefined,
    dateFrom: searchParams.get('dateFrom') || undefined,
    dateTo: searchParams.get('dateTo') || undefined,
    watchlistOnly: searchParams.get('watchlistOnly') === 'true',
    sort: (searchParams.get('sort') as 'latest' | 'mentions' | 'bullish') || 'latest',
  };

  const stats = getDashboardStats();
  const stocks = queryAggregatedStocks(filters);
  const episodes = queryEpisodesWithMentions(filters);
  const syncRuns = getRecentSyncRuns(10);
  const scheduler = getSchedulerStatus();

  return NextResponse.json({
    stats,
    stocks,
    episodes,
    syncRuns,
    scheduler,
  });
}
