/**
 * YouTube 頻道 RSS 與字幕擷取工具（零外部二進位依賴）
 */

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
};

export interface RssVideoItem {
  videoId: string;
  episodeCode: string;
  title: string;
  publishedAt: string;
  publishedDate: string;
  description: string;
  thumbnailUrl: string;
  youtubeUrl: string;
}

export function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

/**
 * 從影片標題抽取標準集數代號（例如 "EP722 | 🦦" -> "EP722"）
 */
export function extractEpisodeCode(title: string, fallbackId = ''): string {
  const match = title.match(/\bEP\.?\s*(\d{2,4})\b/i);
  if (match) {
    return `EP${match[1]}`;
  }
  return fallbackId ? `YT-${fallbackId.slice(0, 6)}` : 'EP-NEW';
}

/**
 * 從 YouTube RSS XML 解析影片清單
 */
export function parseChannelRssXml(xml: string): RssVideoItem[] {
  const entries = xml.split('<entry>').slice(1);
  const items: RssVideoItem[] = [];

  for (const entry of entries) {
    const videoId = (entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1]?.trim();
    if (!videoId) continue;

    const rawTitle = (entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    const title = decodeXmlEntities(rawTitle.trim());
    const publishedAt = (entry.match(/<published>([^<]+)<\/published>/) || [])[1]?.trim() || new Date().toISOString();
    const rawDesc = (entry.match(/<media:description>([\s\S]*?)<\/media:description>/) || [])[1] || '';
    const description = decodeXmlEntities(rawDesc.trim());

    items.push({
      videoId,
      episodeCode: extractEpisodeCode(title, videoId),
      title,
      publishedAt,
      publishedDate: publishedAt.slice(0, 10),
      description,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    });
  }

  return items;
}

/**
 * 從頻道影片頁面 HTML 降級解析最新影片（當官方 RSS 暫時回傳 503 時啟用）
 */
async function fetchChannelVideosFallback(channelId: string): Promise<RssVideoItem[]> {
  const url = `https://www.youtube.com/channel/${encodeURIComponent(channelId)}/videos`;
  const res = await fetch(url, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`YouTube 頻道頁面備援回應異常 (HTTP ${res.status})`);
  }
  const html = await res.text();
  const matches = html.matchAll(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"[\s\S]*?"title":\{"runs":\[\{"text":"([^"]+)"\}\]/g);
  const seen = new Set<string>();
  const items: RssVideoItem[] = [];
  const today = new Date().toISOString();

  for (const m of matches) {
    const videoId = m[1];
    if (seen.has(videoId)) continue;
    seen.add(videoId);
    const title = m[2].replace(/\\u0026/g, '&');
    items.push({
      videoId,
      episodeCode: extractEpisodeCode(title, videoId),
      title,
      publishedAt: today,
      publishedDate: today.slice(0, 10),
      description: '',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    });
    if (items.length >= 15) break;
  }

  if (items.length === 0) {
    throw new Error('備援頁面未能解析出頻道影片清單');
  }
  return items;
}

/**
 * 抓取指定 YouTube 頻道的最新 RSS 影片列表（含重試與頻道頁備援降級）
 */
export async function fetchChannelRss(channelId: string): Promise<RssVideoItem[]> {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const xml = await res.text();
        return parseChannelRssXml(xml);
      }
      lastError = new Error(`YouTube RSS 回應異常 (HTTP ${res.status})`);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('YouTube RSS 連線異常');
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  // RSS 暫時限流或 503 時自動降級至頻道頁面擷取
  try {
    return await fetchChannelVideosFallback(channelId);
  } catch {
    throw lastError || new Error('YouTube 頻道抓取失敗');
  }
}

/**
 * 嘗試從 YouTube 影片頁面抓取字幕（優先繁中/中文，次選自動字幕）
 * 若該影片未開啟字幕軌道（如部分純音訊 Podcast），回傳 null
 */
export async function fetchYouTubeCaptions(videoId: string): Promise<string | null> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/"captionTracks":(\[.*?\])/);
    if (!match) return null;

    const tracks = JSON.parse(match[1]) as Array<{
      languageCode: string;
      kind?: string;
      baseUrl?: string;
    }>;
    if (!tracks.length) return null;

    const preferred =
      tracks.find((t) => t.languageCode.startsWith('zh-Hant') || t.languageCode === 'zh-TW') ||
      tracks.find((t) => t.languageCode.startsWith('zh')) ||
      tracks[0];

    if (!preferred?.baseUrl) return null;

    const capRes = await fetch(`${preferred.baseUrl}&fmt=json3`, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(15000),
    });
    if (!capRes.ok) return null;

    const data = (await capRes.json()) as {
      events?: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }>;
    };
    const lines: string[] = [];
    for (const ev of data.events || []) {
      const text = (ev.segs || [])
        .map((s) => s.utf8 || '')
        .join('')
        .replace(/\n/g, ' ')
        .trim();
      if (!text) continue;
      const sec = Math.floor((ev.tStartMs || 0) / 1000);
      const mm = String(Math.floor(sec / 60)).padStart(2, '0');
      const ss = String(sec % 60).padStart(2, '0');
      lines.push(`[${mm}:${ss}] ${text}`);
    }
    return lines.length > 0 ? lines.join('\n') : null;
  } catch {
    return null;
  }
}

/**
 * 從使用者輸入的 YouTube URL 或 Video ID 抽取 11 碼 Video ID
 */
export function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const patterns = [
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = trimmed.match(p);
    if (m) return m[1];
  }
  return null;
}
