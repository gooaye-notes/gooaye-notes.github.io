'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Settings2,
  Star,
  Calendar,
  ExternalLink,
  BookOpen,
  BarChart3,
  Clock,
  ChevronRight,
  SlidersHorizontal,
  ArrowUpDown,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import type {
  AggregatedStock,
  DashboardStats,
  EpisodeWithMentions,
  MarketType,
  StanceType,
  SyncRunRecord,
} from '@/lib/types';
import {
  formatDuration,
  formatShortDateTime,
  formatYoutubeLink,
  getMarketMeta,
  getStanceMeta,
  type ColorScheme,
} from '@/lib/format';
import { StockDetailDrawer } from './StockDetailDrawer';
import { SettingsDrawer } from './SettingsDrawer';

interface ResearchWorkbenchProps {
  initialStats: DashboardStats;
  initialStocks: AggregatedStock[];
  initialEpisodes: EpisodeWithMentions[];
  initialSyncRuns: SyncRunRecord[];
  initialScheduler: { active: boolean; intervalHours: number; startedAt: string | null };
  isStaticMode?: boolean;
}

export function ResearchWorkbench({
  initialStats,
  initialStocks,
  initialEpisodes,
  initialSyncRuns,
  initialScheduler,
  isStaticMode = false,
}: ResearchWorkbenchProps) {
  const [stats, setStats] = useState<DashboardStats>(initialStats);
  const [stocks, setStocks] = useState<AggregatedStock[]>(initialStocks);
  const [episodes, setEpisodes] = useState<EpisodeWithMentions[]>(initialEpisodes);
  const [syncRuns, setSyncRuns] = useState<SyncRunRecord[]>(initialSyncRuns);
  const [scheduler, setScheduler] = useState(initialScheduler);

  // 介面視角與配色習慣
  const [activeView, setActiveView] = useState<'stocks' | 'episodes'>('stocks');
  const [colorScheme, setColorScheme] = useState<ColorScheme>('tw');
  const [selectedStockId, setSelectedStockId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 篩選條件
  const [searchQuery, setSearchQuery] = useState('');
  const [marketFilter, setMarketFilter] = useState<'ALL' | MarketType>('ALL');
  const [stanceFilter, setStanceFilter] = useState<'ALL' | StanceType>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'latest' | 'mentions' | 'bullish'>('latest');

  // 同步操作狀態與 Toast 通知
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const refreshData = useCallback(async () => {
    if (isStaticMode) return;
    try {
      const res = await fetch('/api/overview', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setStats(data.stats);
      setStocks(data.stocks);
      setEpisodes(data.episodes);
      setSyncRuns(data.syncRuns);
      setScheduler(data.scheduler);
    } catch {
      // 保留既有狀態
    }
  }, [isStaticMode]);

  // 記憶使用者的紅綠配色習慣，以及靜態模式下的本地自選收藏
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('gooaye_color_scheme');
      if (saved === 'tw' || saved === 'us') {
        setColorScheme(saved);
      }
      if (isStaticMode) {
        const savedWatch = window.localStorage.getItem('gooaye_watchlist_symbols');
        if (savedWatch) {
          const set = new Set<string>(JSON.parse(savedWatch));
          setStocks((prev) =>
            prev.map((s) => ({ ...s, is_watchlist: set.has(s.symbol) ? 1 : 0 }))
          );
        }
      }
    } catch {
      // ignore
    }
  }, [isStaticMode]);

  const toggleColorScheme = () => {
    const next: ColorScheme = colorScheme === 'tw' ? 'us' : 'tw';
    setColorScheme(next);
    try {
      window.localStorage.setItem('gooaye_color_scheme', next);
    } catch {
      // ignore
    }
  };

  const handleManualSync = async () => {
    if (isStaticMode) {
      showToast(
        'ok',
        '目前為 GitHub Pages 公開靜態站，由 GitHub Actions 定期自動建置更新；若需即時手動抓取與 AI 解析，請於本地執行 npm run dev。'
      );
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/sync', { method: 'POST' });
      const data = await res.json();
      if (data.result) {
        showToast(data.result.status === 'failed' ? 'err' : 'ok', data.result.message);
      }
      await refreshData();
    } catch {
      showToast('err', '同步頻道失敗，請檢查網路連線後重試。');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleWatchlist = async (stockId: number) => {
    // 樂觀更新
    setStocks((prev) => {
      const next = prev.map((s) =>
        s.id === stockId ? { ...s, is_watchlist: s.is_watchlist === 1 ? 0 : 1 } : s
      );
      if (isStaticMode) {
        try {
          const symbols = next.filter((s) => s.is_watchlist === 1).map((s) => s.symbol);
          window.localStorage.setItem('gooaye_watchlist_symbols', JSON.stringify(symbols));
        } catch {
          // ignore
        }
      }
      return next;
    });
    if (isStaticMode) return;
    try {
      const res = await fetch(`/api/stocks/${stockId}/watchlist`, { method: 'POST' });
      if (!res.ok) {
        await refreshData();
      }
    } catch {
      await refreshData();
    }
  };

  const clearFilters = () => {
    setSearchQuery('');
    setMarketFilter('ALL');
    setStanceFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setWatchlistOnly(false);
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    marketFilter !== 'ALL' ||
    stanceFilter !== 'ALL' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    watchlistOnly;

  // 前端即時篩選個股清單（零延遲互動）
  const filteredStocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: AggregatedStock[] = [];

    for (const s of stocks) {
      if (marketFilter !== 'ALL' && s.market !== marketFilter) continue;
      if (watchlistOnly && s.is_watchlist !== 1) continue;

      let mentions = s.mentions;
      if (dateFrom) mentions = mentions.filter((m) => m.mentioned_date >= dateFrom);
      if (dateTo) mentions = mentions.filter((m) => m.mentioned_date <= dateTo);
      if (stanceFilter !== 'ALL') mentions = mentions.filter((m) => m.stance === stanceFilter);
      if (mentions.length === 0) continue;

      if (q) {
        const text = [
          s.symbol,
          s.display_code,
          s.name,
          s.sector,
          ...mentions.flatMap((m) => [
            m.summary,
            m.fundamentals_note,
            m.risk_note,
            m.quote_excerpt,
            m.episode_code,
            m.mentioned_date,
            ...m.tags,
          ]),
        ]
          .join(' ')
          .toLowerCase();
        if (!text.includes(q)) continue;
      }

      const latest = mentions[0];
      list.push({
        ...s,
        mention_count: mentions.length,
        latest_date: latest.mentioned_date,
        latest_episode_code: latest.episode_code,
        latest_stance: latest.stance,
        latest_summary: latest.summary,
        mentions,
      });
    }

    list.sort((a, b) => {
      if (sortBy === 'mentions') {
        return b.mention_count - a.mention_count || b.latest_date.localeCompare(a.latest_date);
      }
      if (sortBy === 'bullish') {
        return b.bullish_count - a.bullish_count || b.latest_date.localeCompare(a.latest_date);
      }
      return b.latest_date.localeCompare(a.latest_date) || b.mention_count - a.mention_count;
    });

    return list;
  }, [stocks, searchQuery, marketFilter, stanceFilter, dateFrom, dateTo, watchlistOnly, sortBy]);

  // 前端即時篩選每日/單集時間軸
  const filteredEpisodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const watchlistSet = new Set(stocks.filter((s) => s.is_watchlist === 1).map((s) => s.id));
    const list: EpisodeWithMentions[] = [];

    for (const ep of episodes) {
      if (dateFrom && ep.published_date < dateFrom) continue;
      if (dateTo && ep.published_date > dateTo) continue;

      let mentions = ep.mentions;
      if (marketFilter !== 'ALL') mentions = mentions.filter((m) => m.market === marketFilter);
      if (stanceFilter !== 'ALL') mentions = mentions.filter((m) => m.stance === stanceFilter);
      if (watchlistOnly) mentions = mentions.filter((m) => watchlistSet.has(m.stock_id));

      const hasSubFilter = marketFilter !== 'ALL' || stanceFilter !== 'ALL' || watchlistOnly;
      if (hasSubFilter && mentions.length === 0) continue;

      if (q) {
        const text = [
          ep.episode_code,
          ep.title,
          ep.subtitle,
          ep.summary,
          ep.published_date,
          ...mentions.flatMap((m) => [
            m.symbol,
            m.display_code,
            m.stock_name,
            m.summary,
            m.fundamentals_note,
            m.risk_note,
            ...m.tags,
          ]),
        ]
          .join(' ')
          .toLowerCase();
        if (!text.includes(q)) continue;
      }

      list.push({ ...ep, mentions });
    }

    return list;
  }, [episodes, stocks, searchQuery, marketFilter, stanceFilter, dateFrom, dateTo, watchlistOnly]);

  const selectedStock = useMemo(
    () => stocks.find((s) => s.id === selectedStockId) || null,
    [stocks, selectedStockId]
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* 頂部財經期刊報頭 */}
      <header className="sticky top-0 z-30 border-b border-[#E5E0D5] bg-[#FAF8F4]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#1C2B3A] text-[#F8F6F1] font-editorial text-lg font-bold shadow-xs">
              股
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-editorial text-xl font-bold tracking-tight text-[#171614]">
                  股癌研究筆記
                </h1>
                <a
                  href="https://www.youtube.com/@Gooaye"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[#DFD9CC] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5E5A52] hover:border-[#1C2B3A] hover:text-[#171614] transition-colors"
                >
                  youtube.com/@Gooaye
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <p className="text-[11px] tracking-[0.12em] uppercase text-[#7A746A]">
                Gooaye Equity &amp; Fundamentals Research Ledger
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 台股紅漲 / 美股綠漲切換 */}
            <button
              type="button"
              onClick={toggleColorScheme}
              title="切換漲跌語意配色（台股紅漲綠跌 / 美股綠漲紅跌）"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DED9CE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4E4A43] hover:bg-[#F3F0E8] transition-colors cursor-pointer"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  colorScheme === 'tw' ? 'bg-[#C43C33]' : 'bg-[#1D7A5C]'
                }`}
              />
              <span>{colorScheme === 'tw' ? '台股紅漲' : '美股綠漲'}</span>
            </button>

            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1C2B3A] px-3.5 py-1.5 text-xs font-medium text-[#F8F6F1] hover:bg-[#273B4E] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? '檢查頻道中...' : '同步最新影片'}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DED9CE] bg-white px-3 py-1.5 text-xs font-medium text-[#171614] hover:bg-[#F3F0E8] transition-colors cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>設定與匯入</span>
            </button>
          </div>
        </div>
      </header>

      {/* 浮動 Toast 提示 */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md animate-in fade-in slide-in-from-bottom-3">
          <div
            className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-xs shadow-lg ${
              toast.type === 'ok'
                ? 'border-[#BCE3D4] bg-white text-[#17644B]'
                : 'border-[#F2C9C5] bg-white text-[#A82C24]'
            }`}
          >
            {toast.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-1 text-[#8A8479] hover:text-[#171614] cursor-pointer"
              aria-label="關閉通知"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 主內容區 */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {/* 關鍵研究指標摘要列 */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-6">
          <div className="rounded-lg border border-[#E6E1D6] bg-white px-4 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#7A746A]">
              已收錄真實集數
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-numeric text-2xl font-bold text-[#171614]">
                {stats.total_episodes}
              </span>
              <span className="text-xs text-[#6E695F]">集</span>
            </div>
            <div className="mt-1 font-numeric text-[11px] text-[#8A8479]">
              {stats.earliest_episode_date || '—'} ～ {stats.latest_episode_date || '—'}
            </div>
          </div>

          <div className="rounded-lg border border-[#E6E1D6] bg-white px-4 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#7A746A]">
              追蹤個股與族群
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-numeric text-2xl font-bold text-[#171614]">
                {stats.total_stocks}
              </span>
              <span className="text-xs text-[#6E695F]">檔 / 族群</span>
            </div>
            <div className="mt-1 text-[11px] text-[#8A8479]">
              共萃取 <span className="font-numeric font-medium text-[#4E4A43]">{stats.total_mentions}</span> 筆時間軸觀點
            </div>
          </div>

          <div className="rounded-lg border border-[#E6E1D6] bg-white px-4 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#7A746A]">
              基本面看好紀錄
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={`font-numeric text-2xl font-bold ${
                  colorScheme === 'tw' ? 'text-[#B4342D]' : 'text-[#17644B]'
                }`}
              >
                {stats.bullish_mentions}
              </span>
              <span className="text-xs text-[#6E695F]">次提及</span>
            </div>
            <div className="mt-1 text-[11px] text-[#8A8479]">
              風險警示 <span className="font-numeric font-medium text-[#4E4A43]">{stats.cautious_mentions}</span> 筆
            </div>
          </div>

          <div className="rounded-lg border border-[#E6E1D6] bg-white px-4 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#7A746A]">
              自動追蹤排程
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  scheduler.active ? 'bg-[#1D7A5C]' : 'bg-[#A8A29E]'
                }`}
              />
              <span className="text-sm font-semibold text-[#171614]">
                {isStaticMode ? (
                  <>週三・六 18:05 追蹤</>
                ) : (
                  <>
                    每 <span className="font-numeric">{scheduler.intervalHours}</span> 小時檢查
                  </>
                )}
              </span>
            </div>
            <div className="mt-1.5 font-numeric text-[11px] text-[#8A8479] whitespace-nowrap">
              {formatShortDateTime(stats.last_sync_at)}
            </div>
          </div>
        </section>

        {/* 雙視角切換與多維篩選列 */}
        <section className="mb-6 rounded-lg border border-[#E6E1D6] bg-white p-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between pb-4 border-b border-[#F0ECE3]">
            {/* 視角切換 Tab */}
            <div className="inline-flex rounded-md bg-[#F3F0E8] p-1 self-start">
              <button
                type="button"
                onClick={() => setActiveView('stocks')}
                className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  activeView === 'stocks'
                    ? 'bg-white text-[#171614] shadow-xs'
                    : 'text-[#6E695F] hover:text-[#171614]'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                個股與族群研究
                <span className="font-numeric rounded-full bg-[#F3F0E8] px-1.5 py-0.2 text-[11px] text-[#5E5A52]">
                  {filteredStocks.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('episodes')}
                className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  activeView === 'episodes'
                    ? 'bg-white text-[#171614] shadow-xs'
                    : 'text-[#6E695F] hover:text-[#171614]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                每日 / 單集時間軸
                <span className="font-numeric rounded-full bg-[#F3F0E8] px-1.5 py-0.2 text-[11px] text-[#5E5A52]">
                  {filteredEpisodes.length}
                </span>
              </button>
            </div>

            {/* 即時搜尋框 */}
            <div className="relative w-full lg:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8479]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋代號、股票名稱、EP集數或基本面關鍵字..."
                className="w-full rounded-md border border-[#DED9CE] bg-[#FAF8F4] pl-9 pr-8 py-1.5 text-xs text-[#171614] placeholder:text-[#8A8479] focus:border-[#1C2B3A] focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A8479] hover:text-[#171614] cursor-pointer"
                  aria-label="清除搜尋"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 細項篩選器 */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7A746A] mr-1">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              篩選
            </span>

            {/* 市場 */}
            <div className="inline-flex rounded-md border border-[#E5E0D5] bg-[#FAF8F4] p-0.5 text-xs">
              {(
                [
                  { id: 'ALL', label: '全部市場' },
                  { id: 'TW', label: '台股' },
                  { id: 'US', label: '美股' },
                  { id: 'SECTOR', label: '產業族群' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMarketFilter(m.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    marketFilter === m.id
                      ? 'bg-[#1C2B3A] text-[#F8F6F1]'
                      : 'text-[#5E5A52] hover:text-[#171614]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* 立場 */}
            <select
              value={stanceFilter}
              onChange={(e) => setStanceFilter(e.target.value as 'ALL' | StanceType)}
              aria-label="依觀點立場篩選"
              className="rounded-md border border-[#E5E0D5] bg-[#FAF8F4] px-2.5 py-1.5 text-xs text-[#171614] focus:border-[#1C2B3A] focus:outline-none cursor-pointer"
            >
              <option value="ALL">全部立場</option>
              <option value="bullish_fundamentals">基本面看好</option>
              <option value="watch">重點關注</option>
              <option value="neutral">中性拆解</option>
              <option value="cautious">謹慎風險</option>
            </select>

            {/* 日期區間 */}
            <div className="flex items-center gap-1.5 text-xs text-[#6E695F]">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="起始日期"
                className="font-numeric rounded-md border border-[#E5E0D5] bg-[#FAF8F4] px-2 py-1 text-xs text-[#171614]"
              />
              <span>–</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="結束日期"
                className="font-numeric rounded-md border border-[#E5E0D5] bg-[#FAF8F4] px-2 py-1 text-xs text-[#171614]"
              />
            </div>

            {/* 自選收藏 */}
            <button
              type="button"
              onClick={() => setWatchlistOnly((w) => !w)}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                watchlistOnly
                  ? 'border-[#D4A037] bg-[#FDF7E7] text-[#9A6708]'
                  : 'border-[#E5E0D5] bg-[#FAF8F4] text-[#5E5A52] hover:bg-[#F3F0E8]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${watchlistOnly ? 'fill-[#D4A037] text-[#D4A037]' : ''}`} />
              僅看收藏
            </button>

            {/* 排序（個股視角） */}
            {activeView === 'stocks' && (
              <div className="ml-auto flex items-center gap-1.5 text-xs text-[#6E695F]">
                <ArrowUpDown className="h-3.5 w-3.5" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'latest' | 'mentions' | 'bullish')}
                  aria-label="排序方式"
                  className="rounded-md border border-[#E5E0D5] bg-[#FAF8F4] px-2.5 py-1.5 text-xs text-[#171614] cursor-pointer"
                >
                  <option value="latest">最近提及日期</option>
                  <option value="mentions">提及次數最多</option>
                  <option value="bullish">基本面看好最多</option>
                </select>
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-medium text-[#1C2B3A] underline underline-offset-2 hover:text-[#4E4A43] cursor-pointer"
              >
                重設篩選
              </button>
            )}
          </div>
        </section>

        {/* 視角 1：個股與族群研究清單 */}
        {activeView === 'stocks' && (
          <section>
            {filteredStocks.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#D8D2C5] bg-white/70 py-14 text-center">
                <p className="text-sm font-medium text-[#4E4A43]">找不到符合目前篩選條件的標的</p>
                <p className="mt-1 text-xs text-[#7A746A]">可嘗試放寬日期區間、立場篩選或重設關鍵字</p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 rounded-md bg-[#1C2B3A] px-3.5 py-1.5 text-xs font-medium text-[#F8F6F1] cursor-pointer"
                  >
                    重設所有篩選
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-[#E6E1D6] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.02)]">
                {/* 桌面端表頭 */}
                <div className="hidden md:grid md:grid-cols-12 gap-4 border-b border-[#ECE7DC] bg-[#FAF8F4] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#7A746A]">
                  <div className="col-span-3">標的 / 產業族群</div>
                  <div className="col-span-2">最新立場與分布</div>
                  <div className="col-span-2">最近提及日期</div>
                  <div className="col-span-5">最新基本面與核心觀點</div>
                </div>

                <div className="divide-y divide-[#F0ECE3]">
                  {filteredStocks.map((stock) => {
                    const marketMeta = getMarketMeta(stock.market);
                    const stanceMeta = getStanceMeta(stock.latest_stance, colorScheme);
                    const total =
                      stock.bullish_count + stock.watch_count + stock.neutral_count + stock.cautious_count || 1;

                    return (
                      <div
                        key={stock.id}
                        onClick={() => setSelectedStockId(stock.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedStockId(stock.id);
                          }
                        }}
                        className="group grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 px-5 py-4 hover:bg-[#FAF8F4] transition-colors cursor-pointer items-start md:items-center"
                      >
                        {/* 欄位 1：標的名稱與代號 */}
                        <div className="md:col-span-3 flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleWatchlist(stock.id);
                            }}
                            className="mt-0.5 shrink-0 text-[#B5AEA2] hover:text-[#D4A037] transition-colors cursor-pointer"
                            aria-label={stock.is_watchlist === 1 ? '取消收藏' : '加入收藏'}
                          >
                            <Star
                              className={`h-4 w-4 ${
                                stock.is_watchlist === 1 ? 'fill-[#D4A037] text-[#D4A037]' : ''
                              }`}
                            />
                          </button>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded px-1.5 py-0.2 text-[10px] font-medium border ${marketMeta.className}`}
                              >
                                {marketMeta.label}
                              </span>
                              <span className="font-numeric text-xs font-semibold text-[#5E5A52]">
                                {stock.display_code}
                              </span>
                            </div>
                            <div className="mt-0.5 font-semibold text-[15px] text-[#171614] group-hover:text-[#1C2B3A] truncate">
                              {stock.name}
                            </div>
                            <div className="text-[11px] text-[#8A8479] truncate">{stock.sector}</div>
                          </div>
                        </div>

                        {/* 欄位 2：最新立場與歷史情緒分布 */}
                        <div className="md:col-span-2 flex flex-col gap-1.5">
                          <span
                            className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${stanceMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${stanceMeta.dotClass}`} />
                            {stanceMeta.label}
                          </span>
                          <div className="flex items-center gap-2">
                            <div className="flex h-1.5 w-20 overflow-hidden rounded-full bg-[#EFECE4]">
                              {stock.bullish_count > 0 && (
                                <div
                                  style={{ width: `${(stock.bullish_count / total) * 100}%` }}
                                  className={getStanceMeta('bullish_fundamentals', colorScheme).barClass}
                                />
                              )}
                              {stock.watch_count > 0 && (
                                <div
                                  style={{ width: `${(stock.watch_count / total) * 100}%` }}
                                  className={getStanceMeta('watch', colorScheme).barClass}
                                />
                              )}
                              {stock.neutral_count > 0 && (
                                <div
                                  style={{ width: `${(stock.neutral_count / total) * 100}%` }}
                                  className={getStanceMeta('neutral', colorScheme).barClass}
                                />
                              )}
                              {stock.cautious_count > 0 && (
                                <div
                                  style={{ width: `${(stock.cautious_count / total) * 100}%` }}
                                  className={getStanceMeta('cautious', colorScheme).barClass}
                                />
                              )}
                            </div>
                            <span className="font-numeric text-[11px] text-[#7A746A] whitespace-nowrap shrink-0">
                              共 {stock.mention_count} 次
                            </span>
                          </div>
                        </div>

                        {/* 欄位 3：最近提及日期與集數 */}
                        <div className="md:col-span-2">
                          <div className="inline-flex items-center gap-1 font-numeric text-xs font-semibold text-[#171614]">
                            <Calendar className="h-3.5 w-3.5 text-[#8A8479]" />
                            {stock.latest_date}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className="font-numeric rounded bg-[#F3F0E8] px-1.5 py-0.5 text-[11px] font-medium text-[#4E4A43]">
                              {stock.latest_episode_code}
                            </span>
                            {stock.mentions.length > 1 && (
                              <span className="text-[11px] text-[#8A8479]">
                                含歷史演變
                              </span>
                            )}
                          </div>
                        </div>

                        {/* 欄位 4：核心觀點摘要 + 箭頭 */}
                        <div className="md:col-span-5 flex items-center justify-between gap-3">
                          <p className="text-xs sm:text-[13px] leading-relaxed text-[#3F3C37] line-clamp-2">
                            {stock.latest_summary}
                          </p>
                          <ChevronRight className="h-4 w-4 shrink-0 text-[#B5AEA2] group-hover:text-[#1C2B3A] group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 視角 2：每日 / 單集時間軸視圖 */}
        {activeView === 'episodes' && (
          <section className="space-y-5">
            {filteredEpisodes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#D8D2C5] bg-white/70 py-14 text-center">
                <p className="text-sm font-medium text-[#4E4A43]">找不到符合篩選條件的節目紀錄</p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 rounded-md bg-[#1C2B3A] px-3.5 py-1.5 text-xs font-medium text-[#F8F6F1] cursor-pointer"
                  >
                    重設所有篩選
                  </button>
                )}
              </div>
            ) : (
              filteredEpisodes.map((ep) => (
                <article
                  key={ep.id}
                  className="rounded-lg border border-[#E6E1D6] bg-white overflow-hidden shadow-[0_1px_2px_rgba(23,22,20,0.02)]"
                >
                  {/* 單集報頭列 */}
                  <div className="flex flex-col gap-3 border-b border-[#EFECE4] bg-[#FAF8F4] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex items-center gap-1.5 font-numeric text-sm font-bold text-[#171614]">
                        <Calendar className="h-4 w-4 text-[#1C2B3A]" />
                        {ep.published_date}
                      </span>
                      <span className="font-numeric rounded bg-[#1C2B3A] px-2 py-0.5 text-xs font-semibold text-[#F8F6F1]">
                        {ep.episode_code}
                      </span>
                      <span className="rounded-full border border-[#DFD9CC] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5E5A52]">
                        盤勢氛圍：{ep.market_tone}
                      </span>
                      <span className="inline-flex items-center gap-1 font-numeric text-[11px] text-[#7A746A]">
                        <Clock className="h-3 w-3" />
                        {formatDuration(ep.duration_seconds)}
                      </span>
                    </div>

                    <a
                      href={ep.youtube_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C2B3A] hover:underline shrink-0"
                    >
                      <span>觀看原始影片 ({ep.title})</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  {/* 當集主題與摘要 */}
                  <div className="px-5 py-4">
                    <h2 className="font-editorial text-lg font-bold text-[#171614] leading-snug">
                      {ep.subtitle || ep.title}
                    </h2>
                    {ep.summary && (
                      <p className="mt-2 text-xs sm:text-[13px] leading-relaxed text-[#4E4A43]">
                        {ep.summary}
                      </p>
                    )}

                    {/* 當集提及標的卡片網格 */}
                    {ep.mentions.length > 0 ? (
                      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                        {ep.mentions.map((m) => {
                          const sMeta = getStanceMeta(m.stance, colorScheme);
                          const mMeta = getMarketMeta(m.market);
                          return (
                            <div
                              key={m.id}
                              onClick={() => setSelectedStockId(m.stock_id)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedStockId(m.stock_id);
                                }
                              }}
                              className="group flex flex-col justify-between rounded-md border border-[#ECE7DC] bg-[#FCFAF7] p-4 hover:border-[#1C2B3A]/40 hover:bg-white transition-all cursor-pointer"
                            >
                              <div>
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className={`rounded px-1.5 py-0.2 text-[10px] font-medium border ${mMeta.className}`}
                                    >
                                      {mMeta.label}
                                    </span>
                                    <span className="font-numeric text-xs font-semibold text-[#5E5A52]">
                                      {m.display_code}
                                    </span>
                                    <span className="font-semibold text-sm text-[#171614] truncate">
                                      {m.stock_name}
                                    </span>
                                  </div>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0 ${sMeta.badgeClass}`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${sMeta.dotClass}`} />
                                    {sMeta.label}
                                  </span>
                                </div>

                                <p className="text-xs leading-relaxed text-[#3F3C37]">{m.summary}</p>
                              </div>

                              <div className="mt-3 flex items-center justify-between pt-2.5 border-t border-[#F0ECE3] text-[11px]">
                                <div className="flex flex-wrap gap-1">
                                  {m.tags.slice(0, 3).map((tag) => (
                                    <span
                                      key={tag}
                                      className="rounded bg-[#F3F0E8] px-1.5 py-0.5 text-[#6E695F]"
                                    >
                                      #{tag}
                                    </span>
                                  ))}
                                </div>
                                <span className="inline-flex items-center gap-0.5 font-medium text-[#1C2B3A] group-hover:underline shrink-0">
                                  歷次時間軸
                                  <ChevronRight className="h-3 w-3" />
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="mt-4 flex items-center justify-between rounded-md border border-dashed border-[#DDD7CA] bg-[#FAF8F4] px-4 py-3 text-xs text-[#6E695F]">
                        <span>本集尚未解析逐字稿，可點擊右側按鈕手動匯入筆記並交由 AI 萃取。</span>
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(true)}
                          className="font-medium text-[#1C2B3A] underline cursor-pointer"
                        >
                          匯入逐字稿
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))
            )}
          </section>
        )}
      </main>

      {/* 頁尾免責聲明 */}
      <footer className="mt-12 border-t border-[#E5E0D5] bg-white/70">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-[#7A746A] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="leading-relaxed">
            <strong className="font-semibold text-[#4E4A43]">免責聲明：</strong>
            本網站為公開資訊研究紀錄工具，觀點整理自 YouTube《股癌 Gooaye》頻道公開內容與節目筆記，僅供個人回溯與研究參考，不構成任何買賣邀約或投資建議。投資人應獨立判斷並自負風險。
          </p>
          <a
            href={formatYoutubeLink('https://www.youtube.com/@Gooaye', null)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#1C2B3A] hover:underline shrink-0"
          >
            前往官方頻道
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </footer>

      {/* 個股歷次提及時間軸詳情抽屜 */}
      <StockDetailDrawer
        stock={selectedStock}
        colorScheme={colorScheme}
        onClose={() => setSelectedStockId(null)}
        onToggleWatchlist={handleToggleWatchlist}
      />

      {/* 自動化設定、逐字稿匯入與同步日誌抽屜 */}
      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        syncRuns={syncRuns}
        onDataMutated={refreshData}
        isStaticMode={isStaticMode}
      />
    </div>
  );
}
