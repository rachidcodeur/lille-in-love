/**
 * Les tranches d'âge, et le rangement des participants dedans.
 *
 * Une tranche s'écrit « 25_35 » : deux bornes incluses, séparées d'un
 * souligné. C'est la forme déjà enregistrée dans `lil_members.tranches_age`
 * depuis la migration 24, celle que le formulaire propose, et celle que les
 * filtres de la liste reconnaissent. On la garde : une soirée qui parle la
 * même langue que les candidatures peut les rapprocher sans traduction.
 *
 * Ce fichier ne connaît ni base, ni catalogue. Il sait lire une tranche,
 * l'écrire, et dire dans laquelle quelqu'un tombe. Rien d'autre — c'est ce
 * qui permet de l'éprouver en une seconde, et de n'avoir qu'un seul endroit
 * où la règle du rangement est écrite.
 */

/** « 25_35 » : deux nombres, deux chiffres chacun. */
const FORME_TRANCHE = /^\d{2}_\d{2}$/;

/**
 * « Je ne sais pas » est une réponse.
 *
 * Quelqu'un peut ne pas savoir à quelle soirée il se reconnaît — ce sont
 * les gens à rappeler pour en décider avec eux. C'est donc une valeur
 * valable dans `tranches_age`, et un filtre de la liste. Une soirée, en
 * revanche, ne peut pas « ne pas savoir » quelles tranches elle concerne :
 * `trancheDeSoiree` la refuse.
 */
export const TRANCHE_INDECIS = 'sais_pas';

export function trancheValide(valeur: string): boolean {
  return FORME_TRANCHE.test(valeur) || valeur === TRANCHE_INDECIS;
}

/** Une tranche qu'une soirée peut porter : un vrai intervalle, pas un doute. */
export function trancheDeSoiree(valeur: string): boolean {
  return FORME_TRANCHE.test(valeur) && bornes(valeur) !== null;
}

export type Bornes = { min: number; max: number };

/**
 * Les deux bornes d'une tranche, ou rien si elle ne veut rien dire.
 *
 * « 35_25 » passe la forme mais pas le sens : on le refuse ici plutôt que
 * de laisser un intervalle vide ranger silencieusement personne.
 */
export function bornes(tranche: string): Bornes | null {
  if (!FORME_TRANCHE.test(tranche)) return null;
  const [min, max] = tranche.split('_').map(Number);
  if (min < 18 || max > 99 || max < min) return null;
  return { min, max };
}

/** L'écriture inverse : 25 et 35 donnent « 25_35 ». */
export function trancheDepuisBornes(min: number, max: number): string | null {
  const a = Math.trunc(min);
  const b = Math.trunc(max);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a < 18 || b > 99 || b < a) return null;
  return `${String(a).padStart(2, '0')}_${String(b).padStart(2, '0')}`;
}

export function trancheLisible(valeur: string): string {
  if (valeur === TRANCHE_INDECIS) return 'sans préférence';
  const b = bornes(valeur);
  if (!b) return valeur;
  return `${b.min} - ${b.max} ans`;
}

/**
 * Remettre les tranches dans l'ordre du calendrier.
 *
 * Elles arrivent dans l'ordre où on a cliqué les cases. Affichées comme
 * ça, les colonnes d'une soirée sautent de 44-55 à 18-25 : on ne retrouve
 * plus personne. Les doublons tombent au passage.
 */
export function ordonner(tranches: string[]): string[] {
  const vues = new Set<string>();
  const propres: string[] = [];
  for (const t of tranches) {
    if (!trancheDeSoiree(t) || vues.has(t)) continue;
    vues.add(t);
    propres.push(t);
  }
  return propres.sort((a, b) => {
    const ba = bornes(a)!;
    const bb = bornes(b)!;
    return ba.min - bb.min || ba.max - bb.max;
  });
}

/**
 * L'écart que couvrent toutes les tranches réunies.
 *
 * Une soirée 25-35 et 44-55 va de 25 à 55 ans, même si personne n'a entre
 * 36 et 43 ans : c'est ce qu'on écrit sur l'invitation, et ce que les
 * colonnes `age_min` / `age_max` de la soirée gardent.
 */
export function enveloppe(tranches: string[]): Bornes | null {
  const valides = tranches.map(bornes).filter((b): b is Bornes => b !== null);
  if (valides.length === 0) return null;
  return {
    min: Math.min(...valides.map((b) => b.min)),
    max: Math.max(...valides.map((b) => b.max)),
  };
}

/**
 * L'âge qu'on aura le soir de la soirée.
 *
 * Pas l'âge d'aujourd'hui : on compose une soirée des semaines avant, et
 * quelqu'un qui a 34 ans en novembre peut en avoir 35 le soir même. Une
 * année près de la borne change de colonne — autant la compter juste.
 *
 * Calcul par calendrier, et non en divisant des millisecondes : 365,25
 * jours se décalent d'un jour tous les quatre ans et font mentir l'âge la
 * veille d'un anniversaire.
 */
export function ageAu(naissance: string | null | undefined, jour: string): number | null {
  if (!naissance) return null;
  const n = /^(\d{4})-(\d{2})-(\d{2})/.exec(naissance);
  const j = /^(\d{4})-(\d{2})-(\d{2})/.exec(jour);
  if (!n || !j) return null;

  const [, an, mn, jn] = n.map(Number);
  const [, aj, mj, jj] = j.map(Number);
  let age = aj - an;
  // Anniversaire pas encore passé le soir de la soirée.
  if (mj < mn || (mj === mn && jj < jn)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

/** Pourquoi quelqu'un s'est retrouvé là. */
export type Motif =
  /** Déplacé à la main : ce choix-là ne se recalcule pas. */
  | 'forcee'
  /** Deux tranches lui allaient, et c'est celle qu'il a demandée. */
  | 'declaree'
  /** Rangé sur son âge, sans ambiguïté ou au plus proche. */
  | 'age'
  /** Son âge ne tombe dans aucune tranche de la soirée. */
  | 'hors'
  /** On ne connaît pas son âge : ni candidature, ni date dans le fichier. */
  | 'inconnu'
  /** La soirée n'annonce aucune tranche : il n'y a rien où ranger. */
  | 'sans_tranche';

export type Rangement = { tranche: string | null; motif: Motif };

/** Ce qu'il faut savoir de quelqu'un pour le ranger. */
export type ARanger = {
  age: number | null;
  /** Les tranches que la personne a cochées dans le formulaire. */
  declarees?: string[] | null;
  /** Le rangement imposé par le curateur. Vide = automatique. */
  forcee?: string | null;
};

/**
 * Dans quelle tranche de la soirée quelqu'un tombe.
 *
 * L'âge décide, et lui seul : c'est la règle annoncée, et elle interdit de
 * mettre quelqu'un de 40 ans à la table des 25-35 parce qu'il l'a demandé.
 *
 * Mais les tranches du formulaire se chevauchent exprès — 25-35 et 34-45 —
 * et quelqu'un de 34 ans a deux colonnes possibles. Alors, et seulement
 * alors, ce qu'il a coché tranche : il s'est reconnu dans l'une des deux,
 * et il la connaît mieux que nous. S'il n'a rien dit, on prend la tranche
 * dont il est le plus près du centre : à 34 ans, la table des 25-35 plutôt
 * que celle des 34-45, où il serait le plus jeune de onze ans.
 *
 * Un rangement fait à la main passe avant tout — sauf si la soirée ne
 * porte plus cette tranche, auquel cas il ne veut plus rien dire et le
 * calcul reprend la main.
 */
export function classer(qui: ARanger, tranchesSoiree: string[]): Rangement {
  const tranches = ordonner(tranchesSoiree);
  if (tranches.length === 0) return { tranche: null, motif: 'sans_tranche' };

  if (qui.forcee && tranches.includes(qui.forcee)) {
    return { tranche: qui.forcee, motif: 'forcee' };
  }

  if (qui.age === null) return { tranche: null, motif: 'inconnu' };

  const possibles = tranches.filter((t) => {
    const b = bornes(t)!;
    return qui.age! >= b.min && qui.age! <= b.max;
  });

  if (possibles.length === 0) return { tranche: null, motif: 'hors' };
  if (possibles.length === 1) return { tranche: possibles[0], motif: 'age' };

  const declarees = qui.declarees ?? [];
  const demandee = possibles.find((t) => declarees.includes(t));
  if (demandee) return { tranche: demandee, motif: 'declaree' };

  // Le plus près du centre. À égalité, la plus jeune — `possibles` est déjà
  // dans l'ordre, et `reduce` garde le premier en cas d'ex æquo.
  const choisie = possibles.reduce((meilleure, t) => {
    const ecart = (b: Bornes) => Math.abs(qui.age! - (b.min + b.max) / 2);
    return ecart(bornes(t)!) < ecart(bornes(meilleure)!) ? t : meilleure;
  });
  return { tranche: choisie, motif: 'age' };
}

/** Une colonne de l'écran : son titre, et qui s'y trouve. */
export type Case<T> = {
  /** La tranche, ou « hors », « inconnu », « tous ». */
  cle: string;
  titre: string;
  gens: T[];
};

/**
 * Ranger tout le monde, dans l'ordre où on veut le lire.
 *
 * Les tranches d'abord, de la plus jeune à la plus âgée, puis les deux cas
 * qu'on ne veut pas voir disparaître : ceux dont l'âge ne tombe dans
 * aucune tranche, et ceux dont on ignore l'âge. Les laisser de côté
 * donnerait une liste où il manque des gens sans dire lesquels — et ce
 * sont précisément ceux qu'il faut regarder à la main.
 *
 * Les cases vides sont conservées : une tranche annoncée où personne ne
 * s'est inscrit est une information, pas un vide à masquer.
 */
export function ranger<T>(
  gens: T[],
  tranchesSoiree: string[],
  lire: (gars: T) => ARanger,
): Case<T>[] {
  const tranches = ordonner(tranchesSoiree);

  if (tranches.length === 0) {
    return [{ cle: 'tous', titre: 'Tous les participants', gens: [...gens] }];
  }

  const cases: Case<T>[] = tranches.map((t) => ({
    cle: t,
    titre: trancheLisible(t),
    gens: [],
  }));
  const hors: Case<T> = { cle: 'hors', titre: 'Hors des tranches annoncées', gens: [] };
  const inconnu: Case<T> = { cle: 'inconnu', titre: 'Âge inconnu', gens: [] };

  for (const gars of gens) {
    const { tranche } = classer(lire(gars), tranches);
    if (tranche) cases.find((c) => c.cle === tranche)!.gens.push(gars);
    else if (lire(gars).age === null) inconnu.gens.push(gars);
    else hors.gens.push(gars);
  }

  const bouts = [hors, inconnu].filter((c) => c.gens.length > 0);
  return [...cases, ...bouts];
}
