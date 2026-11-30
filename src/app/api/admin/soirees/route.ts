import { NextResponse } from 'next/server';
import { isAdminAllowed } from '@/lib/admin';
import { modifierTranches, publierSoiree, soireeSchema, supprimerSoiree } from '@/lib/soirees';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Enregistre une soirée. Aucun email n'est envoyé. */
export async function POST(request: Request) {
  if (!(await isAdminAllowed())) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 401 });
  }

  const parsed = soireeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form';
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return NextResponse.json({ error: 'Certains champs sont à revoir.', fieldErrors }, { status: 422 });
  }

  try {
    const publication = await publierSoiree(parsed.data);
    return NextResponse.json({ ok: true, ...publication }, { status: 201 });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error('[soirees] enregistrement impossible', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * Change les tranches d'âge d'une soirée.
 *
 * Le découpage se décide rarement du premier coup : on verse le fichier des
 * participants, on voit que la moitié tombe hors des tranches annoncées, et
 * on élargit. Les participants se rerangent d'eux-mêmes.
 */
export async function PATCH(request: Request) {
  if (!(await isAdminAllowed())) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 401 });
  }

  const corps = (await request.json().catch(() => null)) as {
    soireeId?: string;
    tranches?: unknown;
  } | null;

  if (!corps || !/^[0-9a-f-]{36}$/i.test(corps.soireeId ?? '')) {
    return NextResponse.json({ error: 'Soirée inconnue.' }, { status: 400 });
  }

  const brutes = Array.isArray(corps.tranches) ? corps.tranches : [];
  const tranches = brutes.filter((t): t is string => typeof t === 'string');
  if (tranches.length !== brutes.length || tranches.length > 12) {
    return NextResponse.json({ error: 'Tranches invalides.' }, { status: 422 });
  }

  try {
    const posees = await modifierTranches(corps.soireeId!, tranches);
    return NextResponse.json({ ok: true, tranches: posees });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/** Efface une soirée, et avec elle son crush time. */
export async function DELETE(request: Request) {
  if (!(await isAdminAllowed())) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Soirée inconnue.' }, { status: 400 });
  }

  try {
    const porte = await supprimerSoiree(id);
    return NextResponse.json({ ok: true, porte });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error('[soirees] suppression impossible', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
