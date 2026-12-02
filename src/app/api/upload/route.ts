import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { env } from '@/lib/env';
import { supabaseAdmin } from '@/lib/supabase';
import { clientIp, corsHeaders, rateLimit } from '@/lib/security';
import { formatDe } from '@/lib/format-image';
import { preparePhoto } from '@/lib/prepare-photo';
import { PHOTO_INPUT_MAX_BYTES, PHOTO_FORMATS } from '@/lib/photo-limits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) });
}

/**
 * Dépose une photo dans le bucket privé et renvoie son chemin.
 *
 * Le fichier arrive avant que la candidature n'existe : il atterrit sous
 * « pending/ », et /api/inscription le déplacera sous l'identifiant du membre
 * au moment de la validation finale. Le chemin est généré ici, jamais fourni
 * par le navigateur.
 */
export async function POST(request: Request) {
  const cors = corsHeaders(request);
  const ip = clientIp(request);

  const limit = rateLimit(`upload:${ip ?? 'inconnu'}`, {
    limit: env.maxPhotosParDixMinutes(),
    windowMs: 10 * 60_000,
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: 'Trop d’envois d’affilée. Réessaie dans un instant.' },
      { status: 429, headers: { ...cors, 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  let form: FormData;
  const contentLength = Number(request.headers.get('content-length'));
  if (contentLength > PHOTO_INPUT_MAX_BYTES + 1024 * 1024) {
    return NextResponse.json(
      { error: 'Photo trop lourde (50 Mo maximum).' },
      { status: 413, headers: cors },
    );
  }
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Requête illisible.' }, { status: 400, headers: cors });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Aucun fichier reçu.' }, { status: 400, headers: cors });
  }

  if (file.size === 0) {
    return NextResponse.json({ error: 'Le fichier est vide.' }, { status: 400, headers: cors });
  }

  if (file.size > PHOTO_INPUT_MAX_BYTES) {
    return NextResponse.json(
      { error: 'Photo trop lourde (50 Mo maximum).' },
      { status: 413, headers: cors },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());

  // Le format se lit dans les octets, jamais dans ce que le navigateur
  // annonce : beaucoup d'Android n'annoncent rien du tout pour une photo
  // d'iPhone, et le reste est de toute façon choisi par le client.
  const format = formatDe(bytes);
  if (!format) {
    return NextResponse.json(
      { error: `Formats acceptés : ${PHOTO_FORMATS}.` },
      { status: 415, headers: cors },
    );
  }

  let prepared: Awaited<ReturnType<typeof preparePhoto>>;
  try {
    prepared = await preparePhoto(bytes);
  } catch (error) {
    const code = error instanceof Error && error.message === 'HEIC_DECODE' ? 'HEIC_DECODE' : 'DECODE';
    console.warn('[photo-upload]', { code, bytes: file.size, format: format.mimeType });
    return NextResponse.json(
      { error: 'Cette photo ne peut pas être lue. Essaie une autre photo ou exporte-la en JPG.' },
      { status: 415, headers: cors },
    );
  }
  const path = `pending/${randomUUID()}.${prepared.extension}`;
  let previewUrl: string | undefined;
  if (prepared.mimeType === 'image/jpeg' && !['image/jpeg', 'image/png', 'image/webp'].includes(format.mimeType)) {
    const thumbnail = await sharp(prepared.bytes).resize(320, 320, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 75 }).toBuffer();
    previewUrl = `data:image/jpeg;base64,${thumbnail.toString('base64')}`;
  }

  const { error } = await supabaseAdmin()
    .storage.from(env.storageBucket())
    .upload(path, prepared.bytes, { contentType: prepared.mimeType, upsert: false });

  if (error) {
    console.error('[photo-upload]', { code: 'STORAGE', status: 'statusCode' in error ? error.statusCode : undefined });
    return NextResponse.json(
      { error: 'L’envoi de la photo a échoué. Réessaie.' },
      { status: 502, headers: cors },
    );
  }

  return NextResponse.json(
    { path, mimeType: prepared.mimeType, sizeBytes: prepared.bytes.length, previewUrl },
    { status: 201, headers: cors },
  );
}
