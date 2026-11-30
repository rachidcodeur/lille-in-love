import { lienPhoto } from './admin';
import { lireLesAttendus } from './fichier-participants';
import { parPaquets } from './paquets';
import { supabaseAdmin } from './supabase';
import { ageAu, classer, trancheDeSoiree, type ARanger } from './tranches';

/**
 * Les participants d'une soirée.
 *
 * Une soirée se compose en versant le fichier de ses inscrits — la
 * billetterie, un export de boîte mail, une liste tapée à la main dans
 * Excel. Seule l'adresse compte : c'est elle qui retrouve la candidature,
 * et avec elle la photo, l'âge, la ville et les réponses. On ne recopie
 * rien ici, pour qu'une fiche corrigée demain soit juste partout.
 *
 * Deux règles n'habitent pas ici, pour pouvoir être éprouvées sans base :
 * la lecture du fichier vit dans `fichier-participants.ts`, et le
 * rangement par tranche dans `tranches.ts`.
 */

/* ====================================================================
   Importer
   ==================================================================== */

export type BilanImport = {
  /** Adresses valables trouvées dans le fichier. */
  lues: number;
  /** Participants réellement ajoutés à la soirée. */
  ajoutes: number;
  /** Déjà attendus à cette soirée : le fichier a été versé deux fois. */
  deja: number;
  /** Adresses rapprochées d'une candidature. */
  retrouves: number;
  /** Adresses inconnues des candidatures : à regarder à la main. */
  inconnus: number;
};

/**
 * Verser un fichier de participants dans une soirée.
 *
 * Rien n'est envoyé à personne : on note qui est attendu. L'adresse est
 * rapprochée des candidatures au moment de l'import pour poser le lien,
 * et une seule fois — ensuite c'est la jointure qui travaille, et une
 * candidature créée après coup se rattrape en reversant le fichier.
 */
export async function importerDepuisCsv(options: {
  soireeId: string;
  csv: string;
}): Promise<BilanImport> {
  const attendus = lireLesAttendus(options.csv);
  if (attendus.length === 0) {
    throw new Error(
      'Aucune adresse email dans ce fichier. Il lui faut une colonne dont l’en-tête contient « email ».',
    );
  }

  const db = supabaseAdmin();

  // Qui, parmi ces adresses, a déjà rempli le formulaire.
  // Par paquets : un fichier de billetterie peut porter mille adresses, et
  // une seule URL ne les contient pas (voir `paquets.ts`).
  const fiches = await parPaquets(
    attendus.map((a) => a.email),
    async (lot) => {
      const { data, error } = await db.from('lil_members').select('id, email').in('email', lot);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  );

  const parEmail = new Map(fiches.map((f) => [String(f.email).toLowerCase(), f.id]));

  // Qui est déjà de la soirée : le compte le dit, et l'`upsert` ne doit pas
  // écraser un rangement fait à la main sur un fichier reversé.
  const { data: presents, error: erreurPresents } = await db
    .from('lil_soiree_participants')
    .select('email')
    .eq('soiree_id', options.soireeId);
  if (erreurPresents) throw new Error(lisible(erreurPresents.message));

  const dejaLa = new Set((presents ?? []).map((p) => String(p.email).toLowerCase()));
  const nouveaux = attendus.filter((a) => !dejaLa.has(a.email));

  if (nouveaux.length > 0) {
    const { error } = await db.from('lil_soiree_participants').insert(
      nouveaux.map((a) => ({
        soiree_id: options.soireeId,
        member_id: parEmail.get(a.email) ?? null,
        email: a.email,
        // Ce que le fichier dit ne sert qu'aux adresses sans candidature :
        // ailleurs, c'est la fiche qui est lue à l'affichage.
        first_name: a.first_name,
        last_name: a.last_name,
        birth_date: a.birth_date,
        age_saisi: a.age_saisi,
        source: 'csv' as const,
      })),
    );
    if (error) throw new Error(lisible(error.message));
  }

  return {
    lues: attendus.length,
    ajoutes: nouveaux.length,
    deja: attendus.length - nouveaux.length,
    retrouves: attendus.filter((a) => parEmail.has(a.email)).length,
    inconnus: attendus.filter((a) => !parEmail.has(a.email)).length,
  };
}

/**
 * Ajouter des candidatures cochées dans la liste.
 *
 * L'autre porte : on a trié les candidatures en groupes, on sait qui on
 * veut voir ensemble, et il n'y a pas de fichier à verser.
 */
export async function ajouterDesCandidatures(options: {
  soireeId: string;
  memberIds: string[];
}): Promise<BilanImport> {
  if (options.memberIds.length === 0) throw new Error('Aucune candidature cochée.');

  const db = supabaseAdmin();

  const fiches = await parPaquets(options.memberIds, async (lot) => {
    const { data, error } = await db
      .from('lil_members')
      .select('id, email, first_name, last_name, birth_date')
      .in('id', lot);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

  const { data: presents, error: erreurPresents } = await db
    .from('lil_soiree_participants')
    .select('email')
    .eq('soiree_id', options.soireeId);
  if (erreurPresents) throw new Error(lisible(erreurPresents.message));

  const dejaLa = new Set((presents ?? []).map((p) => String(p.email).toLowerCase()));
  const nouveaux = fiches.filter((f) => !dejaLa.has(String(f.email).toLowerCase()));

  if (nouveaux.length > 0) {
    const { error: erreurInsert } = await db.from('lil_soiree_participants').insert(
      nouveaux.map((f) => ({
        soiree_id: options.soireeId,
        member_id: f.id,
        email: String(f.email).toLowerCase(),
        first_name: f.first_name,
        last_name: f.last_name,
        birth_date: f.birth_date,
        source: 'liste' as const,
      })),
    );
    if (erreurInsert) throw new Error(lisible(erreurInsert.message));
  }

  return {
    lues: fiches?.length ?? 0,
    ajoutes: nouveaux.length,
    deja: (fiches?.length ?? 0) - nouveaux.length,
    retrouves: fiches?.length ?? 0,
    inconnus: 0,
  };
}

/**
 * Ajouter quelqu'un que ni le fichier ni les candidatures ne connaissent.
 *
 * L'organisateur qui se met lui-même dans sa soirée, un ami de dernière
 * minute, quelqu'un qui a payé en espèces à la porte : il y a toujours un
 * cas que la billetterie ignore et que personne n'a inscrit.
 *
 * Si l'adresse correspond malgré tout à une candidature, c'est elle qui
 * prime — elle a été remplie par l'intéressé, pas par l'organisateur
 * pressé — et la photo, l'âge et les réponses suivent toutes seules.
 */
export async function ajouterUnePersonne(options: {
  soireeId: string;
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  birth_date?: string | null;
}): Promise<BilanImport> {
  const email = options.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Cette adresse email n’en est pas une.');
  }

  const db = supabaseAdmin();

  const { data: fiche } = await db
    .from('lil_members')
    .select('id, first_name, last_name, birth_date')
    .eq('email', email)
    .maybeSingle();

  const { data: present } = await db
    .from('lil_soiree_participants')
    .select('id')
    .eq('soiree_id', options.soireeId)
    .eq('email', email)
    .maybeSingle();

  if (present) {
    return { lues: 1, ajoutes: 0, deja: 1, retrouves: fiche ? 1 : 0, inconnus: fiche ? 0 : 1 };
  }

  const { error } = await db.from('lil_soiree_participants').insert({
    soiree_id: options.soireeId,
    member_id: fiche?.id ?? null,
    email,
    first_name: fiche?.first_name ?? options.first_name ?? null,
    last_name: fiche?.last_name ?? options.last_name ?? null,
    birth_date: fiche?.birth_date ?? options.birth_date ?? null,
    source: 'main' as const,
  });
  if (error) throw new Error(lisible(error.message));

  return { lues: 1, ajoutes: 1, deja: 0, retrouves: fiche ? 1 : 0, inconnus: fiche ? 0 : 1 };
}

/* ====================================================================
   Lire
   ==================================================================== */

/** Un participant, avec ce que sa candidature en dit. */
export type Participant = {
  id: string;
  email: string;
  member_id: string | null;
  first_name: string | null;
  last_name: string | null;
  /** L'âge le soir de la soirée, quand on le connaît. */
  age: number | null;
  city: string | null;
  gender: string | null;
  status: string | null;
  soiree_groups: string[];
  /** Les tranches que la personne a demandées dans le formulaire. */
  tranches_age: string[];
  photo: string | null;
  source: string;
  /** Le rangement imposé à la main, s'il y en a un. */
  tranche: string | null;
  /** Où la personne se trouve rangée, et pourquoi. */
  rangement: ReturnType<typeof classer>;
};

type LigneParticipant = {
  id: string;
  soiree_id: string;
  member_id: string | null;
  email: string;
  first_name: string | null;
  last_name: string | null;
  birth_date: string | null;
  age_saisi: number | null;
  tranche: string | null;
  source: string;
  created_at: string;
};

/**
 * Les participants d'une soirée, profils rapprochés et rangés.
 *
 * Trois requêtes, quel que soit le nombre de participants : la liste, les
 * candidatures qui vont avec, et une vignette par candidature. Une requête
 * par ligne faisait trois cents allers-retours pour afficher cinquante
 * noms.
 */
export async function participantsDe(
  soireeId: string,
  options: { tranches: string[]; date: string },
): Promise<Participant[]> {
  const db = supabaseAdmin();

  const { data, error } = await db
    .from('lil_soiree_participants')
    .select('*')
    .eq('soiree_id', soireeId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(lisible(error.message));

  const lignes = (data ?? []) as LigneParticipant[];
  if (lignes.length === 0) return [];

  const memberIds = lignes.map((l) => l.member_id).filter((id): id is string => Boolean(id));

  const fiches = new Map<
    string,
    {
      first_name: string | null;
      last_name: string | null;
      birth_date: string | null;
      city: string | null;
      gender: string | null;
      status: string | null;
      soiree_groups: string[] | null;
      tranches_age: string[] | null;
    }
  >();

  if (memberIds.length > 0) {
    // Une base en retard d'une migration ne doit pas emporter la liste des
    // gens attendus : on l'affiche sans ce que la fiche aurait apporté.
    const membres = await parPaquets(memberIds, async (lot) => {
      const { data, error } = await db
        .from('lil_members')
        .select(
          'id, first_name, last_name, birth_date, city, gender, status, soiree_groups, tranches_age',
        )
        .in('id', lot);
      if (error) throw new Error(error.message);
      return data ?? [];
    }).catch(() => []);

    for (const m of membres) fiches.set(m.id, m);
  }

  const vignettes = await premieresPhotos(memberIds);

  return lignes.map((ligne) => {
    const fiche = ligne.member_id ? fiches.get(ligne.member_id) : undefined;

    // La candidature prime sur le fichier : elle a été remplie par
    // l'intéressé, pas par la billetterie ni par l'organisateur pressé.
    const naissance = fiche?.birth_date ?? ligne.birth_date;
    const age = ageAu(naissance, options.date) ?? ligne.age_saisi ?? null;
    const tranchesDemandees = fiche?.tranches_age ?? [];

    const aRanger: ARanger = {
      age,
      declarees: tranchesDemandees,
      forcee: ligne.tranche,
    };

    return {
      id: ligne.id,
      email: String(ligne.email).toLowerCase(),
      member_id: ligne.member_id,
      first_name: fiche?.first_name ?? ligne.first_name,
      last_name: fiche?.last_name ?? ligne.last_name,
      age,
      city: fiche?.city ?? null,
      gender: fiche?.gender ?? null,
      status: fiche?.status ?? null,
      soiree_groups: fiche?.soiree_groups ?? [],
      tranches_age: tranchesDemandees,
      photo: ligne.member_id ? vignettes.get(ligne.member_id) ?? null : null,
      source: ligne.source,
      tranche: ligne.tranche,
      rangement: classer(aRanger, options.tranches),
    };
  });
}

/** Une vignette par candidature, en une requête. */
async function premieresPhotos(memberIds: string[]): Promise<Map<string, string>> {
  if (memberIds.length === 0) return new Map();

  const data = await parPaquets(memberIds, async (lot) => {
    const { data: photos, error } = await supabaseAdmin()
      .from('lil_photos')
      .select('id, member_id, position')
      .in('member_id', lot)
      .order('position', { ascending: true });
    if (error) throw new Error(error.message);
    return photos ?? [];
  }).catch(() => []);

  const parMembre = new Map<string, string>();
  for (const photo of data) {
    // Triées par position : la première vue est la bonne.
    if (!parMembre.has(photo.member_id)) {
      parMembre.set(photo.member_id, lienPhoto(photo.id, 'admin', 'vignette'));
    }
  }
  return parMembre;
}

/**
 * Le compte d'un coup d'œil : combien, et dans quel équilibre.
 *
 * L'équilibre femmes / hommes est la première chose qu'on regarde en
 * composant une soirée, et la seule qu'on ne peut pas rattraper le soir
 * même. Elle mérite donc d'être lisible sans ouvrir la liste.
 *
 * `sansGenre` compte ceux dont on ne sait rien — un billet acheté par
 * quelqu'un qui n'a jamais rempli le formulaire. Les fondre dans un des
 * deux camps donnerait un équilibre faux.
 */
export type Compte = {
  total: number;
  femmes: number;
  hommes: number;
  sansGenre: number;
  sansFiche: number;
};

export const COMPTE_VIDE: Compte = {
  total: 0,
  femmes: 0,
  hommes: 0,
  sansGenre: 0,
  sansFiche: 0,
};

/** Le même compte, sur des gens déjà chargés — la page d'une soirée. */
export function compterGenres(
  gens: { gender?: string | null; member_id?: string | null }[],
): Compte {
  const compte: Compte = { ...COMPTE_VIDE, total: gens.length };

  for (const qui of gens) {
    if (qui.gender === 'femme') compte.femmes += 1;
    else if (qui.gender === 'homme') compte.hommes += 1;
    else compte.sansGenre += 1;
    if (!qui.member_id) compte.sansFiche += 1;
  }

  return compte;
}

/** Combien de participants par soirée, et dans quel équilibre. */
export async function compterParSoiree(
  soireeIds: string[],
): Promise<Record<string, Compte>> {
  const compte: Record<string, Compte> = Object.fromEntries(
    soireeIds.map((id) => [id, { ...COMPTE_VIDE }]),
  );
  if (soireeIds.length === 0) return compte;

  // Migration 28 pas encore passée : zéro partout, et la liste s'affiche.
  const lignes = await parPaquets(soireeIds, async (lot) => {
    const { data, error } = await supabaseAdmin()
      .from('lil_soiree_participants')
      .select('soiree_id, member_id')
      .in('soiree_id', lot);
    if (error) throw new Error(error.message);
    return data ?? [];
  }).catch(() => null);
  if (!lignes) return compte;

  // Le genre vit sur la fiche, jamais recopié ici : on va le chercher pour
  // ceux qui en ont une.
  const memberIds = lignes
    .map((l) => l.member_id)
    .filter((id): id is string => Boolean(id));

  const genres = new Map<string, string | null>();
  if (memberIds.length > 0) {
    const membres = await parPaquets(memberIds, async (lot) => {
      const { data, error } = await supabaseAdmin()
        .from('lil_members')
        .select('id, gender')
        .in('id', lot);
      if (error) throw new Error(error.message);
      return data ?? [];
    }).catch(() => []);
    for (const m of membres) genres.set(m.id, m.gender);
  }

  for (const ligne of lignes) {
    const sien = compte[ligne.soiree_id];
    if (!sien) continue;

    const genre = ligne.member_id ? genres.get(ligne.member_id) ?? null : null;
    sien.total += 1;
    if (genre === 'femme') sien.femmes += 1;
    else if (genre === 'homme') sien.hommes += 1;
    else sien.sansGenre += 1;
    if (!ligne.member_id) sien.sansFiche += 1;
  }

  return compte;
}

/* ====================================================================
   Corriger
   ==================================================================== */

/**
 * Déplacer quelqu'un d'une tranche à l'autre.
 *
 * Les tranches se chevauchent exprès, et à 34 ans les deux colonnes se
 * défendent. Le calcul propose, le curateur décide — et son choix tient :
 * il n'est pas recalculé à la lecture suivante.
 *
 * `null` rend la personne au rangement automatique.
 */
export async function deplacerParticipant(options: {
  participantId: string;
  tranche: string | null;
}): Promise<void> {
  if (options.tranche !== null && !trancheDeSoiree(options.tranche)) {
    throw new Error('Tranche inconnue.');
  }

  const { error } = await supabaseAdmin()
    .from('lil_soiree_participants')
    .update({ tranche: options.tranche })
    .eq('id', options.participantId);
  if (error) throw new Error(lisible(error.message));
}

/**
 * Retirer quelqu'un de la soirée.
 *
 * Effacé pour de bon, contrairement aux candidatures : cette ligne ne dit
 * rien de la personne, seulement qu'on l'attendait un soir. Elle revient
 * en reversant le fichier.
 */
export async function retirerParticipant(participantId: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from('lil_soiree_participants')
    .delete()
    .eq('id', participantId);
  if (error) throw new Error(lisible(error.message));
}

/**
 * Dire ce qui manque plutôt que de répéter Postgres.
 *
 * « relation "public.lil_soiree_participants" does not exist » ne dit pas
 * quoi faire. La migration à passer, si.
 */
function lisible(message: string): string {
  if (/lil_soiree_participants/.test(message) && /does not exist/i.test(message)) {
    return 'Les participants ne sont pas encore disponibles : exécute supabase/28_soirees_participants.sql dans le SQL Editor de Supabase.';
  }
  if (/age_saisi|tranche/.test(message) && /does not exist/i.test(message)) {
    return 'La table des participants est en retard d’une migration : exécute supabase/28_soirees_participants.sql.';
  }
  return message;
}
