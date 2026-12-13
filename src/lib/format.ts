/**
 * 前端展示格式化與語意配色輔助（支援台股紅漲綠跌 / 美股綠漲紅跌切換）
 */
import type { MarketType, StanceType } from './types';

export type ColorScheme = 'tw' | 'us';

export interface StanceMeta {
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
  barClass: string;
}

export function getStanceMeta(stance: StanceType, scheme: ColorScheme): StanceMeta {
  const isTw = scheme === 'tw';

  switch (stance) {
    case 'bullish_fundamentals':
      return isTw
        ? {
            label: '基本面看好',
            shortLabel: '看好',
            badgeClass: 'bg-[#FDF1F0] text-[#A82C24] border-[#F2C9C5]',
            dotClass: 'bg-[#C43C33]',
            barClass: 'bg-[#C43C33]',
          }
        : {
            label: '基本面看好',
            shortLabel: '看好',
            badgeClass: 'bg-[#EDF7F3] text-[#17644B] border-[#BCE3D4]',
            dotClass: 'bg-[#1D7A5C]',
            barClass: 'bg-[#1D7A5C]',
          };

    case 'watch':
      return {
        label: '重點關注',
        shortLabel: '關注',
        badgeClass: 'bg-[#FCF6E8] text-[#9A5E0E] border-[#EED7A6]',
        dotClass: 'bg-[#C27D1A]',
        barClass: 'bg-[#C27D1A]',
      };

    case 'neutral':
      return {
        label: '中性拆解',
        shortLabel: '中性',
        badgeClass: 'bg-[#F2F4F6] text-[#475569] border-[#D8DFE6]',
        dotClass: 'bg-[#64748B]',
        barClass: 'bg-[#7A8799]',
      };

    case 'cautious':
      return isTw
        ? {
            label: '謹慎風險',
            shortLabel: '謹慎',
            badgeClass: 'bg-[#EDF7F3] text-[#17644B] border-[#BCE3D4]',
            dotClass: 'bg-[#1D7A5C]',
            barClass: 'bg-[#1D7A5C]',
          }
        : {
            label: '謹慎風險',
            shortLabel: '謹慎',
            badgeClass: 'bg-[#FDF1F0] text-[#A82C24] border-[#F2C9C5]',
            dotClass: 'bg-[#C43C33]',
            barClass: 'bg-[#C43C33]',
          };
  }
}

export function getMarketMeta(market: MarketType): { label: string; className: string } {
  switch (market) {
    case 'TW':
      return {
        label: '台股',
        className: 'bg-[#1C2B3A]/8 text-[#1C2B3A] border-[#1C2B3A]/20',
      };
    case 'US':
      return {
        label: '美股',
        className: 'bg-[#3B3355]/8 text-[#3B3355] border-[#3B3355]/20',
      };
    case 'SECTOR':
      return {
        label: '產業族群',
        className: 'bg-[#6B5A42]/10 text-[#635139] border-[#6B5A42]/20',
      };
  }
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '約 50 分鐘';
  const mins = Math.round(seconds / 60);
  return `${mins} 分鐘`;
}

export function formatYoutubeLink(youtubeUrl: string, timestampSeconds: number | null): string {
  if (timestampSeconds && timestampSeconds > 0) {
    const sep = youtubeUrl.includes('?') ? '&' : '?';
    return `${youtubeUrl}${sep}t=${timestampSeconds}s`;
  }
  return youtubeUrl;
}

export function formatTimestamp(seconds: number): string {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function formatShortDateTime(iso: string | null): string {
  if (!iso) return '尚未同步';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
    // 固定使用台北時間 (UTC+8)，避免 GitHub Actions (UTC) 與瀏覽器時區不同產生 Hydration 不一致
    const taipei = new Date(d.getTime() + 8 * 60 * 60 * 1000);
    const yyyy = taipei.getUTCFullYear();
    const mm = String(taipei.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(taipei.getUTCDate()).padStart(2, '0');
    const hh = String(taipei.getUTCHours()).padStart(2, '0');
    const mi = String(taipei.getUTCMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return iso.slice(0, 16);
  }
}
