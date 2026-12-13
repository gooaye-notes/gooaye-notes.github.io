'use client';

import { useEffect } from 'react';
import {
  X,
  Star,
  ExternalLink,
  Calendar,
  TrendingUp,
  AlertTriangle,
  Quote,
  Clock,
  Layers,
} from 'lucide-react';
import type { AggregatedStock } from '@/lib/types';
import {
  formatTimestamp,
  formatYoutubeLink,
  getMarketMeta,
  getStanceMeta,
  type ColorScheme,
} from '@/lib/format';

interface StockDetailDrawerProps {
  stock: AggregatedStock | null;
  colorScheme: ColorScheme;
  onClose: () => void;
  onToggleWatchlist: (stockId: number) => void;
}

export function StockDetailDrawer({
  stock,
  colorScheme,
  onClose,
  onToggleWatchlist,
}: StockDetailDrawerProps) {
  useEffect(() => {
    if (!stock) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stock, onClose]);

  if (!stock) return null;

  const marketMeta = getMarketMeta(stock.market);
  const latestStance = getStanceMeta(stock.latest_stance, colorScheme);
  const totalCount =
    stock.bullish_count + stock.watch_count + stock.neutral_count + stock.cautious_count || 1;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#171614]/35 backdrop-blur-[2px] transition-opacity"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${stock.name} 觀點演變時間軸`}
    >
      <div
        className="relative flex h-full w-full max-w-2xl flex-col bg-[#FAF8F4] shadow-2xl border-l border-[#E2DDD2]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 抽屜頂部標頭 */}
        <div className="border-b border-[#E5E0D5] bg-white px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span
                  className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium border ${marketMeta.className}`}
                >
                  {marketMeta.label}
                </span>
                <span className="font-numeric text-xs font-semibold tracking-wide text-[#5E5A52] bg-[#F3F0E8] px-2 py-0.5 rounded border border-[#E5E0D5]">
                  {stock.display_code}
                </span>
                {stock.sector && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#6E695F]">
                    <Layers className="h-3 w-3" />
                    {stock.sector}
                  </span>
                )}
              </div>
              <h2 className="font-editorial text-2xl font-bold text-[#171614] tracking-tight">
                {stock.name}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onToggleWatchlist(stock.id)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  stock.is_watchlist === 1
                    ? 'border-[#D4A037] bg-[#FDF7E7] text-[#9A6708]'
                    : 'border-[#DED9CE] bg-white text-[#5E5A52] hover:bg-[#F5F2EB]'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    stock.is_watchlist === 1 ? 'fill-[#D4A037] text-[#D4A037]' : ''
                  }`}
                />
                {stock.is_watchlist === 1 ? '已收藏' : '加入追蹤'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1.5 text-[#5E5A52] hover:bg-[#F3F0E8] hover:text-[#171614] transition-colors cursor-pointer"
                aria-label="關閉抽屜"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* 綜合立場分布摘要 */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F0ECE3]">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-[#787268]">最新立場</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${latestStance.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${latestStance.dotClass}`} />
                {latestStance.label}
              </span>
              <span className="font-numeric text-[#787268]">
                共收錄 <strong className="text-[#171614]">{stock.mentions.length}</strong> 次提及
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-numeric text-[#6E695F]">
              <span>看好 {stock.bullish_count}</span>
              <span>關注 {stock.watch_count}</span>
              <span>中性 {stock.neutral_count}</span>
              <span>謹慎 {stock.cautious_count}</span>
            </div>
          </div>

          {/* 立場比例長條 */}
          <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
            {stock.bullish_count > 0 && (
              <div
                style={{ width: `${(stock.bullish_count / totalCount) * 100}%` }}
                className={getStanceMeta('bullish_fundamentals', colorScheme).barClass}
              />
            )}
            {stock.watch_count > 0 && (
              <div
                style={{ width: `${(stock.watch_count / totalCount) * 100}%` }}
                className={getStanceMeta('watch', colorScheme).barClass}
              />
            )}
            {stock.neutral_count > 0 && (
              <div
                style={{ width: `${(stock.neutral_count / totalCount) * 100}%` }}
                className={getStanceMeta('neutral', colorScheme).barClass}
              />
            )}
            {stock.cautious_count > 0 && (
              <div
                style={{ width: `${(stock.cautious_count / totalCount) * 100}%` }}
                className={getStanceMeta('cautious', colorScheme).barClass}
              />
            )}
          </div>
        </div>

        {/* 歷次提及時間軸 */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7A746A]">
              歷次提及時間軸與觀點演變（由新到舊）
            </h3>
          </div>

          <div className="relative space-y-5 before:absolute before:left-[11px] before:top-3 before:bottom-3 before:w-[1px] before:bg-[#DFD9CC]">
            {stock.mentions.map((mention) => {
              const sMeta = getStanceMeta(mention.stance, colorScheme);
              const ytHref = formatYoutubeLink(mention.youtube_url, mention.timestamp_seconds);

              return (
                <article key={mention.id} className="relative pl-8">
                  {/* 時間軸節點 */}
                  <span
                    className={`absolute left-[6px] top-2.5 h-[11px] w-[11px] rounded-full ring-4 ring-[#FAF8F4] ${sMeta.dotClass}`}
                  />

                  <div className="rounded-lg border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(23,22,20,0.03)]">
                    {/* 日期、集數與立場列 */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F2EFE8]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-numeric text-xs font-semibold text-[#171614]">
                          <Calendar className="h-3.5 w-3.5 text-[#7A746A]" />
                          {mention.mentioned_date}
                        </span>
                        <span className="font-numeric rounded bg-[#1C2B3A] px-2 py-0.5 text-[11px] font-medium text-[#F8F6F1]">
                          {mention.episode_code}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${sMeta.badgeClass}`}
                        >
                          {sMeta.label}
                        </span>
                      </div>

                      <a
                        href={ytHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1C2B3A] hover:underline"
                      >
                        {mention.timestamp_seconds ? (
                          <>
                            <Clock className="h-3 w-3" />
                            <span className="font-numeric">{formatTimestamp(mention.timestamp_seconds)}</span>
                          </>
                        ) : (
                          <span>前往 YouTube</span>
                        )}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {/* 核心看法 */}
                    <p className="mt-3 text-[15px] font-medium leading-relaxed text-[#171614]">
                      {mention.summary}
                    </p>

                    {/* 基本面與風險雙欄拆解 */}
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {mention.fundamentals_note && (
                        <div className="rounded-md bg-[#F8F7F3] p-3 border border-[#ECE7DC]">
                          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#3C3934]">
                            <TrendingUp className="h-3.5 w-3.5 text-[#1C2B3A]" />
                            基本面與產業邏輯
                          </div>
                          <p className="text-xs leading-relaxed text-[#4E4A43]">{mention.fundamentals_note}</p>
                        </div>
                      )}

                      {mention.risk_note && (
                        <div className="rounded-md bg-[#FAF6F2] p-3 border border-[#EFE3D6]">
                          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#7A4B16]">
                            <AlertTriangle className="h-3.5 w-3.5 text-[#B5721C]" />
                            風險與變數提醒
                          </div>
                          <p className="text-xs leading-relaxed text-[#5C4936]">{mention.risk_note}</p>
                        </div>
                      )}
                    </div>

                    {/* 重點摘錄 */}
                    {mention.quote_excerpt && (
                      <blockquote className="mt-3.5 flex gap-2 border-l-2 border-[#1C2B3A]/40 bg-[#F9F8F5] px-3.5 py-2.5 text-xs italic leading-relaxed text-[#4C4840]">
                        <Quote className="h-3.5 w-3.5 shrink-0 text-[#8A8479] mt-0.5" />
                        <span>「{mention.quote_excerpt}」</span>
                      </blockquote>
                    )}

                    {/* 關鍵標籤 */}
                    {mention.tags.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {mention.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded bg-[#F3F0E8] px-2 py-0.5 text-[11px] text-[#5E5A52]"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
