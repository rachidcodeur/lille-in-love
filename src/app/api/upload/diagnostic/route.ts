import { NextResponse } from 'next/server';
import { clientIp, rateLimit } from '@/lib/security';

/** Diagnostics bornés, sans photo, nom, email, numéro ni URL de fichier. */
export async function POST(request: Request) {
  if (!rateLimit(`photo-diagnostic:${clientIp(request) ?? 'unknown'}`, { limit: 20, windowMs: 600_000 }).ok) {
    return new NextResponse(null, { status: 429 });
  }
  const raw = await request.text();
  if (raw.length > 1024) return new NextResponse(null, { status: 413 });
  try {
    const data = JSON.parse(raw);
    if (!['preparation', 'upload'].includes(data.stage) ||
        !/^(PREPARATION_TIMEOUT|UPLOAD_TIMEOUT|NETWORK|HTTP_\d{3})$/.test(data.code) ||
        !['ios', 'android', 'other'].includes(data.device) ||
        !Number.isSafeInteger(data.bytes) || data.bytes < 0 || data.bytes > 52_428_800) {
      return new NextResponse(null, { status: 400 });
    }
    console.warn('[photo-client]', { stage: data.stage, code: data.code, device: data.device, bytes: data.bytes });
    return new NextResponse(null, { status: 204 });
  } catch { return new NextResponse(null, { status: 400 }); }
}
