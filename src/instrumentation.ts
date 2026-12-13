/**
 * Next.js 伺服器啟動鉤子：初始化資料庫種子並啟動每 6 小時自動同步排程
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startOrRestartScheduler } = await import('./lib/scheduler');
    startOrRestartScheduler();
  }
}
