import { NextResponse } from 'next/server';
import { getRecentSyncRuns } from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';
import { getSchedulerStatus } from '@/lib/scheduler';
import { runChannelSync } from '@/lib/sync-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  ensureSeeded();
  return NextResponse.json({
    scheduler: getSchedulerStatus(),
    syncRuns: getRecentSyncRuns(20),
  });
}

export async function POST() {
  ensureSeeded();
  const result = await runChannelSync('manual');
  return NextResponse.json({
    result,
    scheduler: getSchedulerStatus(),
    syncRuns: getRecentSyncRuns(20),
  });
}
