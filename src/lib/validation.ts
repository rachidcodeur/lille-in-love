import { z } from 'zod';
import { AISANCE, INTERESTS, REFERRALS, TRANCHES_AGE, ZODIAC } from './questions';

const values = (opts: { value: string }[]) => opts.map((o) => o.value) as [string, ...string[]];

/**
 * Espaces en trop enlevés.
 * `.trim()` de Zod renvoie bien un ZodString : on peut continuer à chaîner
 * `.min()`, `.regex()` derrière, contrairement à un `.transform()`.
 */
const trimmed = z.string().trim();

/** Champ facultatif : une chaîne vide vaut « non renseigné ». */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

/**
 * Le formulaire tel qu'il arrive du navigateur.
 * Rien n'est fait confiance : le client peut mentir sur tout.
 */
export const inscriptionSchema = z
  .object({
    formVersion: z.literal('complet').optional(),

    gender: z.enum(['femme', 'homme']),

    city: trimmed.min(1, 'Indique ta ville').max(80),
    postalCode: trimmed.regex(/^\d{5}$/, 'Code postal à 5 chiffres'),

    orientation: z.enum(['hetero', 'gay']),

    /**
     * « jamais », ou une durée : « 8_mois », « 3_ans ».
     *
     * Quatre tranches toutes faites mettaient « huit mois » et « sept
     * ans » dans le même panier. Le format reste lisible à l'œil dans la
     * base et se range en une colonne de texte.
     */
    singleSince: z
      .string()
      .regex(/^(jamais|\d{1,2}_(mois|ans))$/, 'Indique depuis combien de temps'),

    lookingFor: z.enum(['relation_serieuse', 'bons_moments']),

    aisance: z.enum(values(AISANCE)),
    // Au moins une tranche : sans elle, on ne sait à quelle soirée
    // convier quelqu'un, et c'est la première chose qu'on nous demande.
    tranchesAge: z
      .array(z.enum(values(TRANCHES_AGE)))
      .min(1, 'Choisis au moins une tranche d’âge')
      .max(TRANCHES_AGE.length),

    heightCm: z.coerce
      .number()
      .int('Une taille en centimètres, sans virgule')
      .min(120, 'Taille invalide')
      .max(230, 'Taille invalide'),

    // Aucune longueur minimale : on préfère deux mots sincères à un
    // paragraphe écrit pour atteindre un quota.
    about: trimmed.min(1, 'Dis-nous un mot').max(600, 'Un peu plus court, si tu veux bien'),
    motivation: trimmed.min(1, 'Dis-nous un mot').max(600, 'Un peu plus court, si tu veux bien'),

    // La question a quitté le formulaire ; le champ reste toléré pour
    // qu'un envoi parti d'une page en cache n'échoue pas.
    interests: z.array(z.enum(values(INTERESTS))).max(INTERESTS.length).default([]),
    interestsOther: optionalText(120),

    zodiac: z.enum(values(ZODIAC)).optional(),
    profession: trimmed.min(1, 'Indique ta profession').max(120),
    instagram: optionalText(120),
    facebook: optionalText(200),

    comesWith: z.enum(['oui', 'non']),
    companionFirstName: optionalText(60),
    companionLastName: optionalText(60),
    // La fiche reconnue et confirmée à l'écran. Le serveur revérifie
    // qu'elle porte bien ces deux noms : ce qui vient du navigateur ne
    // désigne personne tant qu'on ne l'a pas vérifié.
    companionMemberId: z.string().uuid().optional().or(z.literal('')),
    // Plus demandé par le formulaire ; toléré pour ne pas casser un envoi
    // qui viendrait d'une page en cache.
    companionEmail: z.string().trim().email('Email invalide').max(180).optional().or(z.literal('')),

    // Facultatif : savoir comment on nous a connus nous sert, mais pas au
    // point de retenir quelqu'un qui ne sait pas quoi répondre.
    referral: z.enum(values(REFERRALS)).optional(),
    referralOther: optionalText(120),

    firstName: trimmed.min(1, 'Indique ton prénom').max(60),
    lastName: trimmed.min(1, 'Indique ton nom, au moins ses trois premières lettres').max(60),
    phone: trimmed
      // 10 chiffres français, ou format international — on reste tolérant sur la ponctuation
      .regex(/^(?:\+?\d[\d\s.\-()]{7,20})$/, 'Numéro de téléphone invalide'),
    email: z.string().trim().toLowerCase().email('Email invalide').max(180),

    birthDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format jj/mm/aaaa'),



    consent: z.literal(true, {
      errorMap: () => ({ message: 'Il faut accepter le règlement pour continuer' }),
    }),

    photoUploadFailed: z.boolean().optional(),

    /** Chemins renvoyés par /api/upload, pas les fichiers eux-mêmes. */
    photos: z
      .array(
        z.object({
          path: z.string().min(1).max(300),
          mimeType: z.string().max(80).optional(),
          sizeBytes: z.number().int().nonnegative().optional(),
        }),
      )
      .max(3, '3 photos maximum'),

    /** Anti-robot — voir HONEYPOT_FIELDS. */
    lil_ref_url: z.string().max(0).optional(),
    lil_extra_1: z.string().max(0).optional(),
    lil_extra_2: z.string().max(0).optional(),

    /** Millisecondes écoulées depuis l'ouverture du formulaire. */
    elapsedMs: z.number().int().nonnegative().optional(),

    source: optionalText(200),
  })
  .superRefine((data, ctx) => {
    if (!data.photos.length && data.photoUploadFailed !== true) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['photos'], message: 'Ajoute au moins une photo' });
    }
    // « Autre » coché sans précision : on veut savoir quoi.
    if (data.interests.includes('autre') && !data.interestsOther) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['interestsOther'],
        message: 'Précise ce centre d’intérêt',
      });
    }

    const age = ageFromBirthDate(data.birthDate);
    if (age === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['birthDate'], message: 'Date invalide' });
    } else if (age < 18) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['birthDate'],
        message: 'Nos soirées sont réservées aux majeurs',
      });
    } else if (age > 99) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['birthDate'], message: 'Date invalide' });
    }
  });

export type InscriptionInput = z.infer<typeof inscriptionSchema>;

/* ====================================================================
   Parcours court
   ==================================================================== */

/**
 * Le formulaire court : sexe, prénom, nom, email, photos, consentement.
 *
 * Les pièges anti-robot et la mesure du temps de remplissage sont les mêmes
 * que sur le formulaire complet — un parcours plus court n'est pas une raison
 * de baisser la garde.
 */
export const inscriptionCourteSchema = z.object({
  formVersion: z.literal('court'),

  gender: z.enum(['femme', 'homme']),
  firstName: trimmed.min(1, 'Indique ton prénom').max(60),
  lastName: trimmed.min(1, 'Indique ton nom, au moins ses trois premières lettres').max(60),
  email: z.string().trim().toLowerCase().email('Email invalide').max(180),

  consent: z.literal(true, {
    errorMap: () => ({ message: 'Il faut accepter le règlement pour continuer' }),
  }),

  photoUploadFailed: z.boolean().optional(),

  photos: z
    .array(
      z.object({
        path: z.string().min(1).max(300),
        mimeType: z.string().max(80).optional(),
        sizeBytes: z.number().int().nonnegative().optional(),
      }),
    )
    .max(3, '3 photos maximum'),

  lil_ref_url: z.string().max(0).optional(),
  lil_extra_1: z.string().max(0).optional(),
  lil_extra_2: z.string().max(0).optional(),

  elapsedMs: z.number().int().nonnegative().optional(),
  source: optionalText(200),
}).superRefine((data, ctx) => {
  if (!data.photos.length && data.photoUploadFailed !== true) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['photos'], message: 'Ajoute au moins une photo' });
  }
});

export type InscriptionCourteInput = z.infer<typeof inscriptionCourteSchema>;



/** Âge révolu, ou null si la date n'existe pas (31/02 et compagnie). */
export function ageFromBirthDate(iso: string): number | null {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    return null;
  }
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const hadBirthday =
    now.getUTCMonth() + 1 > m || (now.getUTCMonth() + 1 === m && now.getUTCDate() >= d);
  if (!hadBirthday) age -= 1;
  return age;
}

/** Numéro normalisé en E.164 quand c'est un numéro français reconnaissable. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^0\d{9}$/.test(digits)) return `+33${digits.slice(1)}`;
  if (/^33\d{9}$/.test(digits)) return `+${digits}`;
  return digits;
}

/** « @Compte » et les URLs complètes ramenés à un simple pseudo. */
/**
 * Un profil Facebook, gardé sous la forme la plus sûre.
 *
 * On garde le lien quand on en reçoit un, et on ne le réduit pas à un
 * pseudo : deux comptes peuvent porter le même nom, et c'est l'adresse
 * qui lève le doute au moment de vérifier qui l'on invite. On se
 * contente de la rendre canonique — même hôte, pas de barre finale, pas
 * de paramètres de suivi — pour que deux fois la même personne se
 * reconnaisse.
 *
 * « profile.php?id=… », pour les comptes sans nom d'utilisateur, porte
 * tout dans sa requête : celle-là reste.
 *
 * Un pseudo seul reste un pseudo, et ce qu'on ne reconnaît pas est gardé
 * tel quel — un nom et une ville à chercher à la main valent mieux qu'un
 * champ vidé par excès de zèle.
 */
export function normalizeFacebook(raw: string | undefined): string | undefined {
  const brut = raw?.trim();
  if (!brut) return undefined;

  const sansHote = brut.replace(
    /^https?:\/\/(?:www\.|m\.|web\.|fr-fr\.)?facebook\.com\//i,
    '',
  );

  // Une adresse qui n'est pas celle de Facebook : on n'y touche pas.
  if (sansHote === brut) {
    if (/^https?:\/\//i.test(brut)) return brut;
    const pseudo = brut.replace(/\/+$/, '').replace(/^@/, '');
    return pseudo || undefined;
  }

  if (/^profile\.php\?id=\d+/i.test(sansHote)) {
    return `https://facebook.com/${sansHote.split('&')[0]}`;
  }

  const chemin = sansHote.replace(/\/+$/, '').split('?')[0];
  return chemin ? `https://facebook.com/${chemin}` : undefined;
}

export function normalizeInstagram(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const handle = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/\/+$/, '')
    .replace(/^@/, '')
    .split(/[/?]/)[0];
  return handle ? `@${handle}` : undefined;
}
