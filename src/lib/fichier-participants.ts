import { colonne, lireCsv } from './csv';

/**
 * Lire un fichier de participants.
 *
 * Un export de billetterie, une liste tapée dans Excel, les adresses
 * copiées d'une boîte mail : on ne choisit pas la forme du fichier, et on
 * n'a pas à l'imposer. Seule l'adresse est nécessaire — c'est elle qui
 * retrouvera la candidature, et avec elle la photo, l'âge et les réponses.
 *
 * Ce fichier ne touche à rien : ni base, ni requête. C'est ce qui permet
 * de l'éprouver sur de vrais exports, en une seconde, sans rien monter.
 */

/** Une ligne du fichier, réduite à ce qu'on sait en faire. */
export type Attendu = {
  email: string;
  first_name: string | null;
  last_name: string | null;
  birth_date: string | null;
  age_saisi: number | null;
};

/** Une date de naissance, quelle que soit la façon de l'écrire. */
function dateDeNaissance(brut: string | null): string | null {
  if (!brut) return null;

  // Déjà au bon format : 1990-03-17.
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(brut);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // Le format d'ici, et celui d'Excel en français : 17/03/1990.
  const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(brut.trim());
  if (fr) {
    const [, j, m, a] = fr;
    return `${a}-${m.padStart(2, '0')}-${j.padStart(2, '0')}`;
  }

  return null;
}

/**
 * Les adresses d'un fichier qu'on n'a pas écrit.
 *
 * On ne devine pas le nom des colonnes : `colonne()` cherche l'en-tête qui
 * contient le mot, ce qui attrape « Email », « Adresse e-mail » et
 * « Acheteur - email » sans rien exiger de personne.
 *
 * Une adresse peut revenir — deux billets d'un même compte, un export qui
 * répète l'acheteur sur chaque ligne : la première gagne, et la suivante
 * ne crée pas un second participant.
 */
export function lireLesAttendus(csv: string): Attendu[] {
  const parEmail = new Map<string, Attendu>();

  for (const ligne of lireCsv(csv)) {
    const brut = colonne(ligne, 'email', 'e-mail', 'mail', 'courriel', 'adresse');
    if (!brut) continue;

    const email = brut.trim().toLowerCase();
    // Un export porte souvent une colonne « adresse » qui est l'adresse
    // postale : sans arobase, ce n'est pas une adresse email.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
    if (parEmail.has(email)) continue;

    const naissance = dateDeNaissance(
      colonne(ligne, 'naissance', 'date de naissance', 'birth date', 'birthdate', 'ne le'),
    );
    const ageBrut = Number(colonne(ligne, 'age') ?? '');
    const age = Number.isInteger(ageBrut) && ageBrut >= 18 && ageBrut <= 120 ? ageBrut : null;

    parEmail.set(email, {
      email,
      first_name: colonne(ligne, 'prenom', 'first name', 'firstname') ?? null,
      last_name: colonne(ligne, 'nom de famille', 'last name', 'lastname', 'nom') ?? null,
      birth_date: naissance,
      age_saisi: age,
    });
  }

  return [...parEmail.values()];
}
