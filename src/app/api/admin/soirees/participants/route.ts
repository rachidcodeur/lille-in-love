import { NextResponse } from 'next/server';
import { isAdminAllowed } from '@/lib/admin';
import {
  ajouterDesCandidatures,
  ajouterUnePersonne,
  deplacerParticipant,
  importerDepuisCsv,
  retirerParticipant,
} from '@/lib/participants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Les participants d'une soirée.
 *
 * Aucun email ne part d'ici, dans aucun cas : on note qui est attendu, on
 * le range, on le retire. Prévenir les gens reste un geste à part.
 */
export async function POST(request: Request) {
  if (!(await isAdminAllowed())) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 401 });
  }

  const corps = (await request.json().catch(() => null)) as {
    action?: string;
    soireeId?: string;
    csv?: string;
    memberIds?: unknown;
    email?: string;
    prenom?: string;
    nom?: string;
    naissance?: string;
  } | null;

  if (!corps || !UUID.test(corps.soireeId ?? '')) {
    return NextResponse.json({ error: 'Soirée inconnue.' }, { status: 400 });
  }
  const soireeId = corps.soireeId!;

  try {
    if (corps.action === 'importer') {
      if (typeof corps.csv !== 'string' || corps.csv.trim() === '') {
        return NextResponse.json({ error: 'Fichier vide.' }, { status: 422 });
      }
      // Quatre mégaoctets : un export de billetterie de plusieurs milliers
      // de lignes y tient largement, et au-delà c'est qu'on s'est trompé de
      // fichier.
      if (corps.csv.length > 4_000_000) {
        return NextResponse.json({ error: 'Fichier trop lourd (4 Mo maximum).' }, { status: 413 });
      }

      const bilan = await importerDepuisCsv({ soireeId, csv: corps.csv });
      return NextResponse.json({ ok: true, bilan });
    }

    if (corps.action === 'ajouter') {
      const ids = Array.isArray(corps.memberIds) ? corps.memberIds : [];
      const propres = ids.filter((id): id is string => typeof id === 'string' && UUID.test(id));
      if (propres.length === 0) {
        return NextResponse.json({ error: 'Aucune candidature cochée.' }, { status: 422 });
      }
      if (propres.length > 2000) {
        return NextResponse.json({ error: 'Trop de candidatures d’un coup.' }, { status: 413 });
      }

      const bilan = await ajouterDesCandidatures({ soireeId, memberIds: propres });
      return NextResponse.json({ ok: true, bilan });
    }

    if (corps.action === 'main') {
      if (typeof corps.email !== 'string' || !corps.email.includes('@')) {
        return NextResponse.json({ error: 'Indique une adresse email.' }, { status: 422 });
      }

      const bilan = await ajouterUnePersonne({
        soireeId,
        email: corps.email,
        first_name: typeof corps.prenom === 'string' ? corps.prenom.trim() || null : null,
        last_name: typeof corps.nom === 'string' ? corps.nom.trim() || null : null,
        // Une date de naissance mal formée vaut mieux ignorée qu'écrite :
        // la personne tombera dans « âge inconnu », ce qui est exact.
        birth_date: /^\d{4}-\d{2}-\d{2}$/.test(corps.naissance ?? '')
          ? corps.naissance
          : null,
      });
      return NextResponse.json({ ok: true, bilan });
    }

    return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error('[participants] import impossible', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** Déplacer quelqu'un d'une tranche à l'autre, ou le rendre au calcul. */
export async function PATCH(request: Request) {
  if (!(await isAdminAllowed())) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 401 });
  }

  const corps = (await request.json().catch(() => null)) as {
    participantId?: string;
    tranche?: string | null;
  } | null;

  if (!corps || !UUID.test(corps.participantId ?? '')) {
    return NextResponse.json({ error: 'Participant inconnu.' }, { status: 400 });
  }

  // La chaîne vide est ce qu'envoie un `<select>` dont on a choisi
  // « automatique » : elle veut dire « rends-le au calcul ».
  const tranche =
    corps.tranche === null || corps.tranche === undefined || corps.tranche === ''
      ? null
      : String(corps.tranche);

  try {
    await deplacerParticipant({ participantId: corps.participantId!, tranche });
    return NextResponse.json({ ok: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/** Retirer quelqu'un de la soirée. */
export async function DELETE(request: Request) {
  if (!(await isAdminAllowed())) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id') ?? '';
  if (!UUID.test(id)) {
    return NextResponse.json({ error: 'Participant inconnu.' }, { status: 400 });
  }

  try {
    await retirerParticipant(id);
    return NextResponse.json({ ok: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
