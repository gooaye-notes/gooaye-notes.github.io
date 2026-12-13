import { NextRequest, NextResponse } from 'next/server';
import { getSettings, saveSettings } from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';
import { testAiConnection } from '@/lib/ai-extractor';
import { getSchedulerStatus, startOrRestartScheduler } from '@/lib/scheduler';
import type { AppSettings } from '@/lib/types';

export const dynamic = 'force-dynamic';

function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export async function GET() {
  ensureSeeded();
  const s = getSettings();
  return NextResponse.json({
    settings: {
      ai_provider: s.ai_provider,
      gemini_model: s.gemini_model,
      openai_base_url: s.openai_base_url,
      openai_model: s.openai_model,
      youtube_channel_id: s.youtube_channel_id,
      auto_sync_enabled: s.auto_sync_enabled,
      sync_interval_hours: s.sync_interval_hours,
      has_gemini_key: Boolean(s.gemini_api_key.trim()),
      has_openai_key: Boolean(s.openai_api_key.trim()),
      gemini_api_key_masked: maskSecret(s.gemini_api_key),
      openai_api_key_masked: maskSecret(s.openai_api_key),
    },
    scheduler: getSchedulerStatus(),
  });
}

export async function POST(request: NextRequest) {
  ensureSeeded();
  const body = (await request.json()) as Partial<AppSettings> & { action?: 'save' | 'test' };

  const current = getSettings();
  const nextPartial: Partial<AppSettings> = {};

  if (body.ai_provider === 'gemini' || body.ai_provider === 'openai') {
    nextPartial.ai_provider = body.ai_provider;
  }
  if (typeof body.gemini_api_key === 'string' && body.gemini_api_key.trim() !== '') {
    nextPartial.gemini_api_key = body.gemini_api_key.trim();
  }
  if (typeof body.gemini_model === 'string' && body.gemini_model.trim() !== '') {
    nextPartial.gemini_model = body.gemini_model.trim();
  }
  if (typeof body.openai_api_key === 'string' && body.openai_api_key.trim() !== '') {
    nextPartial.openai_api_key = body.openai_api_key.trim();
  }
  if (typeof body.openai_base_url === 'string' && body.openai_base_url.trim() !== '') {
    nextPartial.openai_base_url = body.openai_base_url.trim();
  }
  if (typeof body.openai_model === 'string' && body.openai_model.trim() !== '') {
    nextPartial.openai_model = body.openai_model.trim();
  }
  if (typeof body.youtube_channel_id === 'string' && body.youtube_channel_id.trim() !== '') {
    nextPartial.youtube_channel_id = body.youtube_channel_id.trim();
  }
  if (typeof body.auto_sync_enabled === 'boolean') {
    nextPartial.auto_sync_enabled = body.auto_sync_enabled;
  }
  if (typeof body.sync_interval_hours === 'number' && Number.isFinite(body.sync_interval_hours)) {
    nextPartial.sync_interval_hours = Math.max(1, Math.min(168, Math.round(body.sync_interval_hours)));
  }

  if (body.action === 'test') {
    const merged: AppSettings = { ...current, ...nextPartial };
    const testResult = await testAiConnection(merged);
    return NextResponse.json(testResult);
  }

  const saved = saveSettings(nextPartial);
  startOrRestartScheduler();

  return NextResponse.json({
    ok: true,
    settings: {
      ai_provider: saved.ai_provider,
      gemini_model: saved.gemini_model,
      openai_base_url: saved.openai_base_url,
      openai_model: saved.openai_model,
      youtube_channel_id: saved.youtube_channel_id,
      auto_sync_enabled: saved.auto_sync_enabled,
      sync_interval_hours: saved.sync_interval_hours,
      has_gemini_key: Boolean(saved.gemini_api_key.trim()),
      has_openai_key: Boolean(saved.openai_api_key.trim()),
      gemini_api_key_masked: maskSecret(saved.gemini_api_key),
      openai_api_key_masked: maskSecret(saved.openai_api_key),
    },
    scheduler: getSchedulerStatus(),
  });
}
