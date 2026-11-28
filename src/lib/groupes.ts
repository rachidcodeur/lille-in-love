/**
 * Les groupes de soirée et le tri de la liste.
 *
 * Un groupe répond à « pour quelle table ? », pas à « on la garde ? » —
 * cette question-là, c'est le statut. Attribuer un groupe n'envoie aucun
 * email et ne change aucun statut.
 *
 * Une candidature peut appartenir à plusieurs groupes : on compose
 * souvent deux soirées en même temps, et quelqu'un peut convenir aux
 * deux. L'obliger à choisir revenait à l'écarter de l'une.
 *
 * Ce fichier est la seule définition des filtres : la page, l'export CSV et
 * les tests lisent tous la même chose, et une URL de liste se transforme en
 * URL d'export en changeant le chemin.
 */

/**
 * Une tranche de soirée, reconnue à sa forme et non à un catalogue.
 *
 * Le filtre n'a pas besoin de connaître la liste : « 25_35 » se valide et
 * se lit tout seul. Ajouter une soirée au formulaire suffit donc à la
 * rendre filtrable, sans toucher à ce fichier — et sans le faire dépendre
 * des questions, qu'il n'a par ailleurs aucune raison de connaître.
 */
const FORME_TRANCHE = /^\d{2}_\d{2}$/;

/** « Je ne sais pas » est une réponse, et donc un filtre : ce sont les
    gens à rappeler pour en décider avec eux. */
const TRANCHE_INDECIS = 'sais_pas';

function trancheValide(valeur: string): boolean {
  return FORME_TRANCHE.test(valeur) || valeur === TRANCHE_INDECIS;
}

function trancheLisible(valeur: string): string {
  if (valeur === TRANCHE_INDECIS) return 'sans préférence';
  const [debut, fin] = valeur.split('_');
  return `${debut}-${fin} ans`;
}

export const GROUPES = ['A', 'B', 'C', 'D', 'G', 'R', 'S'] as const;
export type Groupe = (typeof GROUPES)[number];

/** Les cases qu'on peut cocher. Aucune cochée vaut « tous les groupes ». */
export const GROUPE_CHOIX = [...GROUPES, 'aucun'] as const;
export const GENRE_CHOIX = ['tous', 'femme', 'homme'] as const;
export const ORIENTATION_CHOIX = ['tous', 'gay', 'autre'] as const;

export const GENRE_LABELS: Record<string, string> = {
  tous: 'Femmes et hommes',
  femme: 'Femmes',
  homme: 'Hommes',
};

/* « autre » couvre tout le reste, y compris les candidatures qui n'ont pas
   répondu à la question — le formulaire court ne la pose pas. */
export const ORIENTATION_LABELS: Record<string, string> = {
  tous: 'Toutes orientations',
  gay: 'Gay',
  autre: 'Autre',
};

export type Filtres = {
  /** Ce qu'on cherche : un prénom, un bout de nom, un email, une ville. */
  recherche: string;
  statut: string;
  /**
   * Les groupes retenus. Vide = tous, parce qu'on compose souvent une soirée
   * avec deux groupes à la fois et qu'un choix unique obligeait à exporter
   * deux fois.
   */
  groupes: string[];
  genre: string;
  orientation: string;
  ageMin: number | null;
  ageMax: number | null;
  /**
   * Les soirées demandées par la personne elle-même, et non l'âge qu'elle
   * a. Les deux ne disent pas la même chose : quelqu'un de 36 ans peut
   * demander la soirée 25-35 autant que la 34-45, et c'est sa réponse qui
   * décide de qui on invite.
   */
  tranches: string[];
};

export const FILTRES_PAR_DEFAUT: Filtres = {
  recherche: '',
  statut: 'tous',
  groupes: [],
  genre: 'tous',
  orientation: 'tous',
  ageMin: null,
  ageMax: null,
  tranches: [],
};

export type ParamsBruts = Record<string, string | string[] | undefined>;

function premier(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

/** Un âge saisi à la main : on ne fait confiance à rien. */
function age(valeur: string | string[] | undefined): number | null {
  const brut = premier(valeur);
  if (!brut) return null;
  const n = Number.parseInt(brut, 10);
  if (!Number.isFinite(n)) return null;
  return Math.min(120, Math.max(18, n));
}

function parmi(valeur: string | string[] | undefined, autorisees: readonly string[], defaut: string) {
  const brut = premier(valeur);
  return brut && autorisees.includes(brut) ? brut : defaut;
}

export function parseFiltres(params: ParamsBruts, statutsConnus: readonly string[]): Filtres {
  let ageMin = age(params.ageMin);
  let ageMax = age(params.ageMax);
  // Bornes inversées : on remet dans l'ordre plutôt que de ne rien renvoyer.
  if (ageMin !== null && ageMax !== null && ageMin > ageMax) [ageMin, ageMax] = [ageMax, ageMin];

  return {
    // Les caractères qui ont un sens pour PostgREST sont écartés dès l'entrée :
    // une virgule ou une parenthèse casserait le filtre construit plus loin.
    recherche: (premier(params.q) ?? '').replace(/[(),*"'\\%]/g, ' ').trim().slice(0, 60),
    statut: parmi(params.statut, statutsConnus, 'tous'),
    // « groupe=A,C ». Une ancienne URL à valeur unique se lit sans rien
    // changer, et « tous » veut dire la même chose que rien.
    groupes: (premier(params.groupe) ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter((v) => (GROUPE_CHOIX as readonly string[]).includes(v)),
    genre: parmi(params.genre, GENRE_CHOIX, 'tous'),
    orientation: parmi(params.orientation, ORIENTATION_CHOIX, 'tous'),
    ageMin,
    ageMax,
    // « tranche=25_35,34_45 », comme les groupes : on compose souvent une
    // soirée avec deux tranches voisines.
    tranches: (premier(params.tranche) ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(trancheValide),
  };
}

/** Les paramètres d'URL, sans ce qui vaut déjà le réglage par défaut. */
export function versParams(filtres: Filtres, remplace: Partial<Filtres> = {}): URLSearchParams {
  const f = { ...filtres, ...remplace };
  const params = new URLSearchParams();
  if (f.recherche) params.set('q', f.recherche);
  if (f.statut !== 'tous') params.set('statut', f.statut);
  if (f.groupes.length > 0) params.set('groupe', f.groupes.join(','));
  if (f.genre !== 'tous') params.set('genre', f.genre);
  if (f.orientation !== 'tous') params.set('orientation', f.orientation);
  if (f.ageMin !== null) params.set('ageMin', String(f.ageMin));
  if (f.ageMax !== null) params.set('ageMax', String(f.ageMax));
  if (f.tranches.length > 0) params.set('tranche', f.tranches.join(','));
  return params;
}

export function lien(chemin: string, filtres: Filtres, remplace: Partial<Filtres> = {}): string {
  const params = versParams(filtres, remplace).toString();
  return params ? `${chemin}?${params}` : chemin;
}

/** Autre chose que « tout le monde » est-il demandé ? */
export function filtresActifs(filtres: Filtres): boolean {
  return versParams(filtres).toString().length > 0;
}

/** « Femmes · groupe C · 26–36 ans » — le résumé qui titre l'export. */
export function resume(filtres: Filtres): string[] {
  const morceaux: string[] = [];
  if (filtres.recherche) morceaux.push(`« ${filtres.recherche} »`);
  if (filtres.genre !== 'tous') morceaux.push(GENRE_LABELS[filtres.genre]);
  if (filtres.orientation !== 'tous') {
    morceaux.push(filtres.orientation === 'gay' ? 'gays' : 'hors gays');
  }
  if (filtres.groupes.length > 0) {
    const noms = filtres.groupes.map((g) => (g === 'aucun' ? 'sans groupe' : g));
    morceaux.push(
      filtres.groupes.length === 1 && filtres.groupes[0] === 'aucun'
        ? 'sans groupe'
        : `groupe${filtres.groupes.length > 1 ? 's' : ''} ${noms.join(' et ')}`,
    );
  }
  if (filtres.ageMin !== null && filtres.ageMax !== null) {
    morceaux.push(`${filtres.ageMin}–${filtres.ageMax} ans`);
  } else if (filtres.ageMin !== null) {
    morceaux.push(`${filtres.ageMin} ans et plus`);
  } else if (filtres.ageMax !== null) {
    morceaux.push(`${filtres.ageMax} ans et moins`);
  }
  if (filtres.tranches.length > 0) {
    morceaux.push(
      `soirée${filtres.tranches.length > 1 ? 's' : ''} ${filtres.tranches
        .map(trancheLisible)
        .join(' et ')}`,
    );
  }
  return morceaux;
}

/** Le nom du fichier CSV : « candidatures_femmes_C_26-36.csv ». */
export function nomFichier(filtres: Filtres): string {
  const bouts = ['candidatures'];
  if (filtres.genre !== 'tous') bouts.push(filtres.genre === 'femme' ? 'femmes' : 'hommes');
  if (filtres.orientation !== 'tous') bouts.push(filtres.orientation);
  if (filtres.groupes.length > 0) {
    bouts.push(filtres.groupes.map((g) => (g === 'aucun' ? 'sans-groupe' : g)).join('-'));
  }
  if (filtres.statut !== 'tous') bouts.push(filtres.statut);
  if (filtres.ageMin !== null || filtres.ageMax !== null) {
    bouts.push(`${filtres.ageMin ?? ''}-${filtres.ageMax ?? ''}`);
  }
  if (filtres.tranches.length > 0) bouts.push(`soiree-${filtres.tranches.join('-')}`);
  return `${bouts.join('_')}.csv`;
}

/* ====================================================================
   Le même filtre, appliqué en mémoire
   ==================================================================== */

export type FicheFiltrable = {
  id: string;
  status: string;
  first_name: string;
  last_name: string;
  email: string;
  city: string | null;
  soiree_groups?: string[] | null;
  gender: string | null;
  orientation: string | null;
  age: number | null;
  tranches_age?: string[] | null;
};

/**
 * La liste est filtrée par Supabase ; les compteurs, eux, se calculent ici
 * sur une seule lecture légère. Les deux doivent dire la même chose — d'où
 * cette fonction, qui reproduit exactement les conditions envoyées à
 * PostgREST, y compris le traitement des âges inconnus (formulaire court) :
 * dès qu'une borne d'âge est posée, ils sortent de la sélection.
 */
export function correspond(fiche: FicheFiltrable, filtres: Filtres): boolean {
  if (filtres.recherche && !trouve(fiche, filtres.recherche)) return false;
  if (filtres.statut !== 'tous' && fiche.status !== filtres.statut) return false;

  // Aucune case cochée veut dire « tous les groupes » : on ne force
  // personne à tout cocher pour voir tout le monde.
  if (filtres.groupes.length > 0) {
    const siens = fiche.soiree_groups ?? [];
    // Rangée nulle part : elle ne répond qu'à la case « sans groupe ».
    const retenue =
      siens.length === 0
        ? filtres.groupes.includes('aucun')
        : siens.some((g) => filtres.groupes.includes(g));
    if (!retenue) return false;
  }

  if (filtres.genre !== 'tous' && fiche.gender !== filtres.genre) return false;

  // « autre », c'est tout sauf gay — y compris les fiches sans réponse,
  // que le formulaire court ne demande pas.
  if (filtres.orientation === 'gay' && fiche.orientation !== 'gay') return false;
  if (filtres.orientation === 'autre' && fiche.orientation === 'gay') return false;

  if (filtres.ageMin !== null && (fiche.age === null || fiche.age < filtres.ageMin)) return false;
  if (filtres.ageMax !== null && (fiche.age === null || fiche.age > filtres.ageMax)) return false;

  // Une seule tranche en commun suffit : on cherche qui accepterait de
  // venir, pas qui n'a demandé que ça.
  if (filtres.tranches.length > 0) {
    const siennes = fiche.tranches_age ?? [];
    if (!filtres.tranches.some((t) => siennes.includes(t))) return false;
  }

  return true;
}

/**
 * Un texte ramené à ce qu'on tape vraiment.
 *
 * Sans accents et en minuscules : personne ne compose « Solène » au clavier
 * quand il cherche quelqu'un, et chercher « Solene » ne doit pas revenir
 * bredouille. Une base entière de prénoms français s'était rendue
 * introuvable à cause de ça.
 */
export function sansAccent(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * La fiche répond-elle à la recherche ?
 *
 * Prénom, nom, email et ville, sans distinction de casse ni d'accent.
 */
export function trouve(fiche: FicheFiltrable, terme: string): boolean {
  const aiguille = sansAccent(terme);
  return [fiche.first_name, fiche.last_name, fiche.email, fiche.city].some((champ) =>
    sansAccent(champ ?? '').includes(aiguille),
  );
}

/**
 * Distance entre deux mots : combien de lettres il faudrait changer.
 *
 * « Antony » et « Anthony » n'en sont qu'à une, et quelqu'un qui cherche le
 * premier veut manifestement le second. On ne s'en sert pas pour filtrer —
 * ce serait ramener n'importe qui — mais pour proposer, quand la recherche
 * ne donne rien.
 */
function distance(a: string, b: string): number {
  const precedente = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let coinHautGauche = precedente[0];
    precedente[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const gardee = precedente[j];
      precedente[j] = Math.min(
        precedente[j] + 1,
        precedente[j - 1] + 1,
        coinHautGauche + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      coinHautGauche = gardee;
    }
  }
  return precedente[b.length];
}

/** Les quelques noms qui ressemblent à ce qu'on vient de taper. */
export function presque(
  fiches: FicheFiltrable[],
  terme: string,
  combien = 3,
): string[] {
  const aiguille = sansAccent(terme.trim());
  if (aiguille.length < 3) return [];

  const candidats: { nom: string; ecart: number }[] = [];
  for (const fiche of fiches) {
    for (const champ of [fiche.first_name, fiche.last_name]) {
      const mot = sansAccent(champ ?? '');
      if (!mot || mot.includes(aiguille)) continue;
      // Une lettre d'écart pour un prénom court, deux au-delà : plus large,
      // on proposerait Thomas à qui cherche Marius.
      const ecart = distance(aiguille, mot);
      if (ecart <= (aiguille.length > 5 ? 2 : 1)) {
        candidats.push({ nom: champ ?? '', ecart });
      }
    }
  }

  return [...new Set(candidats.sort((a, b) => a.ecart - b.ecart).map((c) => c.nom))].slice(
    0,
    combien,
  );
}

/** Combien de fiches pour chaque valeur possible d'un filtre, les autres tenus. */
export function compter(
  fiches: FicheFiltrable[],
  filtres: Filtres,
  champ: 'statut' | 'genre' | 'orientation',
  valeurs: readonly string[],
): Record<string, number> {
  const comptes: Record<string, number> = {};
  for (const valeur of valeurs) {
    comptes[valeur] = fiches.filter((fiche) =>
      correspond(fiche, { ...filtres, [champ]: valeur }),
    ).length;
  }
  return comptes;
}

/**
 * Combien de fiches porterait chaque groupe, les autres filtres tenus.
 *
 * À part des autres compteurs : une case se compte seule, comme si elle
 * était la seule cochée — sinon cocher A ferait tomber le compte de B à
 * zéro, et on ne saurait plus ce qu'on gagnerait en le cochant aussi.
 */
export function compterGroupes(
  fiches: FicheFiltrable[],
  filtres: Filtres,
): Record<string, number> {
  const comptes: Record<string, number> = {};
  for (const valeur of GROUPE_CHOIX) {
    comptes[valeur] = fiches.filter((fiche) =>
      correspond(fiche, { ...filtres, groupes: [valeur] }),
    ).length;
  }
  return comptes;
}
