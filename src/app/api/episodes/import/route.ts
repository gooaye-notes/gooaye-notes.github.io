import { NextRequest, NextResponse } from 'next/server';
import { importAndAnalyzeEpisode } from '@/lib/sync-service';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      youtubeUrlOrId?: string;
      episodeCode?: string;
      title?: string;
      publishedDate?: string;
      transcriptText?: string;
    };

    const result = await importAndAnalyzeEpisode({
      youtubeUrlOrId: body.youtubeUrlOrId || '',
      episodeCode: body.episodeCode,
      title: body.title,
      publishedDate: body.publishedDate,
      transcriptText: body.transcriptText || '',
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : '匯入解析失敗';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
