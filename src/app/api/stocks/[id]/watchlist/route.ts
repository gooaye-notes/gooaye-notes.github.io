import { NextRequest, NextResponse } from 'next/server';
import { toggleStockWatchlist } from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { id } = await context.params;
  const stockId = Number(id);
  if (!Number.isInteger(stockId) || stockId <= 0) {
    return NextResponse.json({ error: '無效的標的 ID' }, { status: 400 });
  }

  const updated = toggleStockWatchlist(stockId);
  if (!updated) {
    return NextResponse.json({ error: '找不到指定的標的' }, { status: 404 });
  }

  return NextResponse.json(updated);
}
