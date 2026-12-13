/**
 * 多模型 AI 結構化觀點抽取引擎（支援 Google Gemini 與 OpenAI 相容介面）
 */
import type { AppSettings, ExtractedEpisodeAnalysis, ExtractedMentionPayload, MarketType, StanceType } from './types';

const VALID_MARKETS: MarketType[] = ['TW', 'US', 'SECTOR'];
const VALID_STANCES: StanceType[] = ['bullish_fundamentals', 'watch', 'neutral', 'cautious'];

const SYSTEM_PROMPT = `你是專業的繁體中文財經研究員，專門整理《股癌 Gooaye》Podcast/YouTube 節目中提到的股票、產業族群、基本面分析與投資看法。
請嚴格依據提供的節目逐字稿或筆記內容，萃取所有被具體討論到的個股（台股或美股）及重要產業族群，切勿憑空捏造未提及的股票。

請嚴格輸出單一合法 JSON 物件，欄位規格如下：
{
  "subtitle": "20-40字以內的繁體中文核心主題副標題",
  "summary": "80-160字的當集宏觀盤勢與核心投資觀點摘要",
  "market_tone": "僅限四選一：樂觀看多 | 震盪整理 | 偏空防守 | 危機警訊",
  "mentions": [
    {
      "symbol": "標準代號（美股如 NVDA、PLTR；台股如 2330.TW、2376.TW；產業族群如 SECTOR:SATELLITE）",
      "display_code": "簡潔展示代號（如 NVDA、2330、低軌衛星）",
      "name": "繁體中文完整名稱（如 輝達 NVIDIA、台積電）",
      "market": "TW | US | SECTOR",
      "sector": "細分產業（如 AI 晶片與算力、晶圓代工、資安軟體）",
      "stance": "bullish_fundamentals（基本面看好/推薦）| watch（重點關注）| neutral（中性拆解）| cautious（謹慎風險警示）",
      "conviction": 1到5的整數（代表該集討論深度與重要度）,
      "summary": "一句話核心看法（40-80字）",
      "fundamentals_note": "基本面邏輯、營收/毛利/訂單/產業位置拆解",
      "risk_note": "風險提示、估值隱憂或籌碼警示",
      "quote_excerpt": "最能代表主委態度的重點原話或核心觀點摘錄",
      "timestamp_seconds": 若逐字稿含時間軸則填入整數秒數，否則為 null,
      "tags": ["2到4個精簡繁體中文關鍵詞標籤"]
    }
  ]
}`;

/**
 * 從模型原始輸出安全解析並驗證結構化分析結果
 */
export function parseAiExtractionResponse(rawText: string): ExtractedEpisodeAnalysis {
  let cleaned = rawText.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    cleaned = fenced[1].trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  const parsed = JSON.parse(cleaned) as Partial<ExtractedEpisodeAnalysis>;
  const mentionsRaw = Array.isArray(parsed.mentions) ? parsed.mentions : [];

  const mentions: ExtractedMentionPayload[] = mentionsRaw
    .filter((m) => m && typeof m.name === 'string' && typeof m.summary === 'string' && m.name.trim() !== '')
    .map((m) => {
      const market: MarketType = VALID_MARKETS.includes(m.market as MarketType) ? (m.market as MarketType) : 'SECTOR';
      const stance: StanceType = VALID_STANCES.includes(m.stance as StanceType) ? (m.stance as StanceType) : 'neutral';
      const rawCode = (m.display_code || m.symbol || m.name).trim();
      const rawSymbol = (m.symbol || rawCode).trim().toUpperCase();
      const convictionNum = Math.min(5, Math.max(1, Math.round(Number(m.conviction) || 3)));

      return {
        symbol: rawSymbol,
        display_code: rawCode,
        name: m.name.trim(),
        market,
        sector: (m.sector || '未分類').trim(),
        stance,
        conviction: convictionNum,
        summary: m.summary.trim(),
        fundamentals_note: (m.fundamentals_note || '').trim(),
        risk_note: (m.risk_note || '').trim(),
        quote_excerpt: (m.quote_excerpt || '').trim(),
        timestamp_seconds:
          typeof m.timestamp_seconds === 'number' && Number.isFinite(m.timestamp_seconds)
            ? Math.max(0, Math.round(m.timestamp_seconds))
            : null,
        tags: Array.isArray(m.tags) ? m.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5) : [],
      };
    });

  return {
    subtitle: (parsed.subtitle || '節目重點整理').trim(),
    summary: (parsed.summary || '').trim(),
    market_tone: (parsed.market_tone || '震盪整理').trim(),
    mentions,
  };
}

/**
 * 檢查是否已設定可用的 AI API Key
 */
export function hasConfiguredAiKey(settings: AppSettings): boolean {
  if (settings.ai_provider === 'gemini') {
    return settings.gemini_api_key.trim().length > 0;
  }
  return settings.openai_api_key.trim().length > 0;
}

/**
 * 呼叫設定好的 LLM API 萃取單集節目股票與觀點
 */
export async function extractMentionsWithAi(
  episodeMeta: { episodeCode: string; title: string; publishedDate: string },
  transcriptText: string,
  settings: AppSettings
): Promise<ExtractedEpisodeAnalysis> {
  const userPrompt = `集數：${episodeMeta.episodeCode}
標題：${episodeMeta.title}
發布日期：${episodeMeta.publishedDate}

以下是本集節目逐字稿或重點筆記內容（請以繁體中文輸出結構化 JSON）：
---
${transcriptText.slice(0, 48000)}
---`;

  if (settings.ai_provider === 'gemini') {
    if (!settings.gemini_api_key.trim()) {
      throw new Error('尚未設定 Gemini API Key，請至「設定與同步」頁面填入。');
    }
    const model = settings.gemini_model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.gemini_api_key.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API 呼叫失敗 (HTTP ${res.status}): ${errBody.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini API 未回傳有效內容');
    return parseAiExtractionResponse(text);
  }

  // OpenAI 相容介面（支援 OpenAI / OpenRouter / DeepSeek / Ollama）
  if (!settings.openai_api_key.trim()) {
    throw new Error('尚未設定 OpenAI 相容 API Key，請至「設定與同步」頁面填入。');
  }
  const baseUrl = (settings.openai_base_url || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.openai_api_key.trim()}`,
    },
    body: JSON.stringify({
      model: settings.openai_model || 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`OpenAI 相容 API 呼叫失敗 (HTTP ${res.status}): ${errBody.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = json.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI 相容 API 未回傳有效內容');
  return parseAiExtractionResponse(text);
}

/**
 * 呼叫 Gemini File API 上傳音訊並直接聽原聲萃取股票與時間戳（解決無 YouTube 字幕問題）
 */
export async function extractMentionsFromAudioWithGemini(
  episodeMeta: { episodeCode: string; title: string; publishedDate: string },
  audioFilePath: string,
  mimeType: string,
  settings: AppSettings
): Promise<ExtractedEpisodeAnalysis> {
  if (!settings.gemini_api_key.trim()) {
    throw new Error('音訊直聽模式需要設定 GEMINI_API_KEY');
  }

  const fs = await import('node:fs');
  const audioBuffer = fs.readFileSync(audioFilePath);
  const apiKey = settings.gemini_api_key.trim();

  // 1. 透過 Gemini Files API 上傳音訊檔案
  const uploadRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=media&key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': mimeType,
        'X-Goog-Upload-Protocol': 'raw',
      },
      body: audioBuffer,
      signal: AbortSignal.timeout(180000),
    }
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Gemini 音訊上傳失敗 (HTTP ${uploadRes.status}): ${errText.slice(0, 200)}`);
  }

  const uploadJson = (await uploadRes.json()) as { file?: { name?: string; uri?: string } };
  const fileUri = uploadJson.file?.uri;
  const fileName = uploadJson.file?.name;
  if (!fileUri) {
    throw new Error('Gemini 音訊上傳未回傳有效 fileUri');
  }

  try {
    // 2. 等待檔案狀態就緒（大檔案偶爾需要幾秒 PROCESSING）
    if (fileName) {
      for (let i = 0; i < 12; i++) {
        const metaRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(15000) }
        );
        if (metaRes.ok) {
          const meta = (await metaRes.json()) as { state?: string };
          if (meta.state === 'ACTIVE') break;
          if (meta.state === 'FAILED') throw new Error('Gemini 音訊檔案處理失敗');
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    }

    // 3. 呼叫 Gemini 直接聽音訊並輸出結構化 JSON
    const model = settings.gemini_model || 'gemini-2.5-flash';
    const prompt = `集數：${episodeMeta.episodeCode}
標題：${episodeMeta.title}
發布日期：${episodeMeta.publishedDate}

請仔細聆聽這整集《股癌 Gooaye》完整節目音訊，跳過業配廣告段落，精準萃取所有被討論到的個股（台股、美股）與重要產業族群、基本面邏輯、風險提醒、原話摘錄，以及大約提到的時間戳秒數（timestamp_seconds），並嚴格以繁體中文輸出單一合法 JSON。`;

    const genRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [
                { fileData: { mimeType, fileUri } },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(180000),
      }
    );

    if (!genRes.ok) {
      const errBody = await genRes.text();
      throw new Error(`Gemini 音訊分析失敗 (HTTP ${genRes.status}): ${errBody.slice(0, 200)}`);
    }

    const genJson = (await genRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = genJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini 音訊分析未回傳有效內容');
    return parseAiExtractionResponse(text);
  } finally {
    // 清理雲端暫存音訊檔
    if (fileName) {
      await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
        { method: 'DELETE' }
      ).catch(() => {});
    }
  }
}

/**
 * 測試目前 AI 設定是否可正常連線
 */
export async function testAiConnection(settings: AppSettings): Promise<{ ok: boolean; message: string }> {
  try {
    if (settings.ai_provider === 'gemini') {
      if (!settings.gemini_api_key.trim()) {
        return { ok: false, message: '請先輸入 Gemini API Key' };
      }
      const model = settings.gemini_model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.gemini_api_key.trim())}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK only.' }] }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        return { ok: false, message: `Gemini 連線失敗 (HTTP ${res.status})` };
      }
      return { ok: true, message: `Gemini (${model}) 連線測試成功` };
    }

    if (!settings.openai_api_key.trim()) {
      return { ok: false, message: '請先輸入 OpenAI 相容 API Key' };
    }
    const baseUrl = (settings.openai_base_url || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.openai_api_key.trim()}`,
      },
      body: JSON.stringify({
        model: settings.openai_model || 'gpt-4o-mini',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Reply with OK only.' }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      return { ok: false, message: `OpenAI 相容介面連線失敗 (HTTP ${res.status})` };
    }
    return { ok: true, message: `OpenAI 相容模型 (${settings.openai_model}) 連線測試成功` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : '連線測試發生未知錯誤' };
  }
}
