/**
 * 背景定時同步排程器（預設每 6 小時自動檢查 @Gooaye 頻道新影片）
 */
import { getSettings } from './db';
import { ensureSeeded } from './seed';
import { runChannelSync } from './sync-service';

interface SchedulerState {
  timer: ReturnType<typeof setInterval> | null;
  intervalHours: number;
  startedAt: string;
}

const globalForScheduler = globalThis as unknown as {
  __gooayeScheduler?: SchedulerState;
};

/**
 * 啟動或重設背景定時排程器（冪等，防止開發模式熱重載重複啟動多個計時器）
 */
export function startOrRestartScheduler(): void {
  if (process.env.NODE_ENV === 'test') return;

  ensureSeeded();
  const settings = getSettings();

  if (globalForScheduler.__gooayeScheduler?.timer) {
    clearInterval(globalForScheduler.__gooayeScheduler.timer);
    globalForScheduler.__gooayeScheduler.timer = null;
  }

  if (!settings.auto_sync_enabled) {
    return;
  }

  const hours = Math.max(1, Math.min(168, settings.sync_interval_hours || 6));
  const intervalMs = hours * 60 * 60 * 1000;

  const timer = setInterval(() => {
    void runChannelSync('scheduled').catch((err) => {
      console.error('[gooaye-scheduler] scheduled sync failed:', err);
    });
  }, intervalMs);

  // 不阻擋 Node 進程正常退出
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  globalForScheduler.__gooayeScheduler = {
    timer,
    intervalHours: hours,
    startedAt: new Date().toISOString(),
  };
}

export function getSchedulerStatus(): { active: boolean; intervalHours: number; startedAt: string | null } {
  const state = globalForScheduler.__gooayeScheduler;
  return {
    active: Boolean(state?.timer),
    intervalHours: state?.intervalHours ?? getSettings().sync_interval_hours,
    startedAt: state?.startedAt ?? null,
  };
}
