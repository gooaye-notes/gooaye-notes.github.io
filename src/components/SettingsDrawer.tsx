'use client';

import { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  RefreshCw,
  FileText,
  History,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { AiProvider, SyncRunRecord } from '@/lib/types';
import { formatShortDateTime } from '@/lib/format';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  syncRuns: SyncRunRecord[];
  onDataMutated: () => Promise<void>;
  isStaticMode?: boolean;
}

interface SettingsPayload {
  ai_provider: AiProvider;
  gemini_model: string;
  openai_base_url: string;
  openai_model: string;
  youtube_channel_id: string;
  auto_sync_enabled: boolean;
  sync_interval_hours: number;
  has_gemini_key: boolean;
  has_openai_key: boolean;
  gemini_api_key_masked: string;
  openai_api_key_masked: string;
}

export function SettingsDrawer({
  open,
  onClose,
  syncRuns,
  onDataMutated,
  isStaticMode = false,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<'ai' | 'import' | 'logs'>('ai');
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [settings, setSettings] = useState<SettingsPayload>({
    ai_provider: 'gemini',
    gemini_model: 'gemini-2.5-flash',
    openai_base_url: 'https://api.openai.com/v1',
    openai_model: 'gpt-4o-mini',
    youtube_channel_id: 'UC23rnlQU_qE3cec9x709peA',
    auto_sync_enabled: true,
    sync_interval_hours: 6,
    has_gemini_key: false,
    has_openai_key: false,
    gemini_api_key_masked: '',
    openai_api_key_masked: '',
  });

  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [openaiKeyInput, setOpenaiKeyInput] = useState('');

  // 匯入歷史集數 / 逐字稿表單
  const [importUrl, setImportUrl] = useState('');
  const [importEpCode, setImportEpCode] = useState('');
  const [importDate, setImportDate] = useState(new Date().toISOString().slice(0, 10));
  const [importText, setImportText] = useState('');

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    if (isStaticMode) {
      setFeedback({
        type: 'ok',
        text: '目前為 GitHub Pages 靜態公開站點（唯讀展示模式，自選收藏自動存於瀏覽器）。若需即時呼叫 AI API 或手動匯入逐字稿，請於本地執行 npm run dev。',
      });
      return;
    }
    setLoadingSettings(true);
    fetch('/api/settings')
      .then((r) => r.json())
      .then((data) => {
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {})
      .finally(() => setLoadingSettings(false));
  }, [open, isStaticMode]);

  if (!open) return null;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          ai_provider: settings.ai_provider,
          gemini_api_key: geminiKeyInput || undefined,
          gemini_model: settings.gemini_model,
          openai_api_key: openaiKeyInput || undefined,
          openai_base_url: settings.openai_base_url,
          openai_model: settings.openai_model,
          youtube_channel_id: settings.youtube_channel_id,
          auto_sync_enabled: settings.auto_sync_enabled,
          sync_interval_hours: Number(settings.sync_interval_hours) || 6,
        }),
      });
      const data = await res.json();
      if (data.ok && data.settings) {
        setSettings(data.settings);
        setGeminiKeyInput('');
        setOpenaiKeyInput('');
        setFeedback({ type: 'ok', text: '設定已儲存並重新套用背景排程器。' });
        await onDataMutated();
      } else {
        setFeedback({ type: 'err', text: data.error || '儲存設定失敗' });
      }
    } catch {
      setFeedback({ type: 'err', text: '網路錯誤，無法儲存設定' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestAi = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test',
          ai_provider: settings.ai_provider,
          gemini_api_key: geminiKeyInput || undefined,
          gemini_model: settings.gemini_model,
          openai_api_key: openaiKeyInput || undefined,
          openai_base_url: settings.openai_base_url,
          openai_model: settings.openai_model,
        }),
      });
      const data = await res.json();
      setFeedback({ type: data.ok ? 'ok' : 'err', text: data.message || '測試完成' });
    } catch {
      setFeedback({ type: 'err', text: '連線測試失敗' });
    } finally {
      setTesting(false);
    }
  };

  const handleImportEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    setImporting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/episodes/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          youtubeUrlOrId: importUrl,
          episodeCode: importEpCode || undefined,
          publishedDate: importDate || undefined,
          transcriptText: importText,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFeedback({
          type: 'ok',
          text: `成功解析 ${data.episodeCode}（${data.subtitle}），共萃取 ${data.mentionsExtracted} 筆個股與族群觀點！`,
        });
        setImportUrl('');
        setImportEpCode('');
        setImportText('');
        await onDataMutated();
      } else {
        setFeedback({ type: 'err', text: data.error || '解析失敗' });
      }
    } catch {
      setFeedback({ type: 'err', text: '送出解析請求失敗' });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#171614]/35 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="自動化設定與資料匯入"
    >
      <div
        className="flex h-full w-full max-w-xl flex-col bg-[#FAF8F4] shadow-2xl border-l border-[#E2DDD2]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部標題 */}
        <div className="flex items-center justify-between border-b border-[#E5E0D5] bg-white px-6 py-4">
          <div>
            <h2 className="font-editorial text-lg font-bold text-[#171614]">自動化同步與 AI 設定中心</h2>
            <p className="text-xs text-[#6E695F] mt-0.5">管理多模型 API、背景排程與補充歷史集數解析</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[#5E5A52] hover:bg-[#F3F0E8] cursor-pointer"
            aria-label="關閉設定視窗"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 分頁導覽 */}
        <div className="flex border-b border-[#E5E0D5] bg-white px-6">
          {[
            { id: 'ai' as const, label: 'AI 模型與排程', icon: KeyRound },
            { id: 'import' as const, label: '補充歷史集數 / 逐字稿', icon: FileText },
            { id: 'logs' as const, label: '同步紀錄日誌', icon: History },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-3 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1C2B3A] text-[#171614]'
                    : 'border-transparent text-[#787268] hover:text-[#171614]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* 內容區 */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {feedback && (
            <div
              className={`mb-4 flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
                feedback.type === 'ok'
                  ? 'border-[#BCE3D4] bg-[#EDF7F3] text-[#17644B]'
                  : 'border-[#F2C9C5] bg-[#FDF1F0] text-[#A82C24]'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {tab === 'ai' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              {loadingSettings ? (
                <div className="flex items-center gap-2 text-xs text-[#6E695F] py-8">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  載入設定中...
                </div>
              ) : (
                <>
                  {/* 模型供應商選擇 */}
                  <div className="rounded-lg border border-[#E5E0D5] bg-white p-4">
                    <label className="block text-xs font-semibold text-[#171614] mb-2.5">
                      AI 結構化萃取引擎
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(
                        [
                          { id: 'gemini', title: 'Google Gemini', sub: '長文本能力強，免費額度高' },
                          { id: 'openai', title: 'OpenAI 相容介面', sub: '支援 OpenAI / DeepSeek / Ollama' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, ai_provider: opt.id }))}
                          className={`rounded-md border p-3 text-left transition-colors cursor-pointer ${
                            settings.ai_provider === opt.id
                              ? 'border-[#1C2B3A] bg-[#1C2B3A]/5'
                              : 'border-[#E5E0D5] bg-[#FAF8F4] hover:border-[#CFC8BA]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#171614]">{opt.title}</div>
                          <div className="text-[11px] text-[#6E695F] mt-0.5">{opt.sub}</div>
                        </button>
                      ))}
                    </div>

                    {settings.ai_provider === 'gemini' ? (
                      <div className="mt-4 space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-[#4E4A43] mb-1">
                            Gemini API Key{' '}
                            {settings.has_gemini_key && (
                              <span className="font-numeric text-[11px] text-[#17644B]">
                                （已設定：{settings.gemini_api_key_masked}）
                              </span>
                            )}
                          </label>
                          <input
                            type="password"
                            value={geminiKeyInput}
                            onChange={(e) => setGeminiKeyInput(e.target.value)}
                            placeholder={settings.has_gemini_key ? '留空以保留原金鑰，或輸入新金鑰覆蓋' : 'AIza...'}
                            className="w-full rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4E4A43] mb-1">模型名稱</label>
                          <input
                            type="text"
                            value={settings.gemini_model}
                            onChange={(e) => setSettings((s) => ({ ...s, gemini_model: e.target.value }))}
                            className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-[#4E4A43] mb-1">
                            API Key{' '}
                            {settings.has_openai_key && (
                              <span className="font-numeric text-[11px] text-[#17644B]">
                                （已設定：{settings.openai_api_key_masked}）
                              </span>
                            )}
                          </label>
                          <input
                            type="password"
                            value={openaiKeyInput}
                            onChange={(e) => setOpenaiKeyInput(e.target.value)}
                            placeholder={settings.has_openai_key ? '留空以保留原金鑰' : 'sk-...'}
                            className="w-full rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4E4A43] mb-1">API Base URL</label>
                          <input
                            type="text"
                            value={settings.openai_base_url}
                            onChange={(e) => setSettings((s) => ({ ...s, openai_base_url: e.target.value }))}
                            className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4E4A43] mb-1">模型名稱</label>
                          <input
                            type="text"
                            value={settings.openai_model}
                            onChange={(e) => setSettings((s) => ({ ...s, openai_model: e.target.value }))}
                            className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 背景自動同步排程 */}
                  <div className="rounded-lg border border-[#E5E0D5] bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[#171614]">自動追蹤頻道新影片排程</div>
                        <div className="text-[11px] text-[#6E695F] mt-0.5">
                          定期檢查 @Gooaye 官方 YouTube RSS，自動收錄新集數與字幕解析
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.auto_sync_enabled}
                        onChange={(e) => setSettings((s) => ({ ...s, auto_sync_enabled: e.target.checked }))}
                        className="h-4 w-4 accent-[#1C2B3A] cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#F0ECE3]">
                      <div>
                        <label className="block text-xs font-medium text-[#4E4A43] mb-1">檢查間隔（小時）</label>
                        <input
                          type="number"
                          min={1}
                          max={168}
                          value={settings.sync_interval_hours}
                          onChange={(e) =>
                            setSettings((s) => ({ ...s, sync_interval_hours: Number(e.target.value) || 6 }))
                          }
                          className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-3 py-2 text-xs text-[#171614]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#4E4A43] mb-1">YouTube Channel ID</label>
                        <input
                          type="text"
                          value={settings.youtube_channel_id}
                          onChange={(e) => setSettings((s) => ({ ...s, youtube_channel_id: e.target.value }))}
                          className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-3 py-2 text-xs text-[#171614]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#1C2B3A] px-4 py-2 text-xs font-medium text-[#F8F6F1] hover:bg-[#273B4E] disabled:opacity-60 cursor-pointer"
                    >
                      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      儲存設定
                    </button>
                    <button
                      type="button"
                      onClick={handleTestAi}
                      disabled={testing}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D8D2C5] bg-white px-3.5 py-2 text-xs font-medium text-[#171614] hover:bg-[#F3F0E8] disabled:opacity-60 cursor-pointer"
                    >
                      {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      測試 AI 連線
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {tab === 'import' && (
            <form onSubmit={handleImportEpisode} className="space-y-4">
              <div className="rounded-md border border-[#E5E0D5] bg-white p-3.5 text-xs leading-relaxed text-[#5E5A52]">
                由於《股癌》YouTube 頻道部分影片未開啟內建自動字幕，若你想補充更早期歷史集數、或手動貼入最新一集的逐字稿／節目筆記，可在此直接送交 AI 結構化萃取股票與觀點並即時寫入資料庫。
              </div>

              <div>
                <label className="block text-xs font-medium text-[#171614] mb-1">
                  YouTube 影片連結或 Video ID *
                </label>
                <input
                  type="text"
                  required
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="例如：https://www.youtube.com/watch?v=n0L3iqDL2jg"
                  className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-white px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1">集數代號（選填）</label>
                  <input
                    type="text"
                    value={importEpCode}
                    onChange={(e) => setImportEpCode(e.target.value)}
                    placeholder="例如：EP707"
                    className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-white px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1">節目發布日期</label>
                  <input
                    type="date"
                    value={importDate}
                    onChange={(e) => setImportDate(e.target.value)}
                    className="w-full font-numeric rounded-md border border-[#DCD6C9] bg-white px-3 py-2 text-xs text-[#171614] focus:border-[#1C2B3A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#171614] mb-1">
                  節目逐字稿或重點筆記內容 *
                </label>
                <textarea
                  required
                  rows={8}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="貼入該集節目逐字稿、聽打筆記或重點整理（至少 40 字）..."
                  className="w-full rounded-md border border-[#DCD6C9] bg-white px-3 py-2 text-xs leading-relaxed text-[#171614] focus:border-[#1C2B3A] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={importing}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1C2B3A] px-4 py-2 text-xs font-medium text-[#F8F6F1] hover:bg-[#273B4E] disabled:opacity-60 cursor-pointer"
              >
                {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                AI 結構化萃取並入庫
              </button>
            </form>
          )}

          {tab === 'logs' && (
            <div className="space-y-2.5">
              {syncRuns.length === 0 ? (
                <p className="text-xs text-[#6E695F] py-6 text-center">尚無同步紀錄</p>
              ) : (
                syncRuns.map((run) => (
                  <div
                    key={run.id}
                    className="rounded-lg border border-[#E5E0D5] bg-white p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block h-2 w-2 rounded-full ${
                            run.status === 'success'
                              ? 'bg-[#1D7A5C]'
                              : run.status === 'partial'
                              ? 'bg-[#C27D1A]'
                              : run.status === 'failed'
                              ? 'bg-[#C43C33]'
                              : 'bg-[#64748B]'
                          }`}
                        />
                        <span className="font-medium text-[#171614]">
                          {run.trigger_type === 'scheduled'
                            ? '定時自動排程'
                            : run.trigger_type === 'manual'
                            ? '手動同步頻道'
                            : run.trigger_type === 'manual_transcript'
                            ? '手動逐字稿解析'
                            : '首批真實資料初始化'}
                        </span>
                      </div>
                      <span className="font-numeric text-[11px] text-[#787268]">
                        {formatShortDateTime(run.finished_at || run.started_at)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#4E4A43] leading-relaxed">{run.message}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
