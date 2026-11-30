/**
 * Découper une liste d'identifiants avant de la mettre dans une URL.
 *
 * Supabase lit un `in.(…)` dans la chaîne de requête, et `fetch` de Node
 * refuse d'envoyer plus de 16 Ko d'en-têtes — la ligne de requête comprise.
 * Cinq cent dix-huit identifiants font dix-neuf kilo-octets, et la demande
 * ne part jamais : Node lève « TypeError: fetch failed », dont la cause,
 * UND_ERR_HEADERS_OVERFLOW, est enterrée sous deux couches avant d'arriver
 * à l'écran. Rien ne prévient, et le seuil se franchit en grandissant : la
 * page marchait à quatre cents candidatures et plus à cinq cents.
 *
 * `curl` n'a pas cette limite, ce qui rend la panne déroutante à vérifier :
 * la même URL copiée dans un terminal répond parfaitement.
 *
 * Alors on découpe. Le budget porte sur la longueur du texte et non sur le
 * nombre d'éléments, parce qu'un UUID fait trente-sept caractères et une
 * adresse email parfois soixante.
 */

/**
 * De quoi tenir largement sous la limite, en laissant la place aux noms de
 * colonnes, au `select`, à l'ordre et aux en-têtes d'authentification.
 */
const BUDGET = 6000;

/**
 * Les paquets, dans l'ordre, sans doublon et sans valeur vide.
 *
 * Une valeur à elle seule plus longue que le budget part quand même, seule
 * dans son paquet : la tronquer donnerait une requête fausse, ce qui est
 * pire qu'une requête qui échoue en le disant.
 */
export function paquets(valeurs: string[], budget = BUDGET): string[][] {
  const vus = new Set<string>();
  const lots: string[][] = [];
  let lot: string[] = [];
  let taille = 0;

  for (const valeur of valeurs) {
    if (!valeur || vus.has(valeur)) continue;
    vus.add(valeur);

    // Le « +3 » tient la virgule et les guillemets que PostgREST ajoute.
    const cout = valeur.length + 3;
    if (lot.length > 0 && taille + cout > budget) {
      lots.push(lot);
      lot = [];
      taille = 0;
    }
    lot.push(valeur);
    taille += cout;
  }

  if (lot.length > 0) lots.push(lot);
  return lots;
}

/**
 * Lire par paquets et recoller le résultat.
 *
 * Les paquets partent ensemble : il y en a deux ou trois, pas trente, et
 * les faire attendre l'un l'autre ajouterait un aller-retour visible pour
 * rien.
 */
export async function parPaquets<T>(
  valeurs: string[],
  lire: (paquet: string[]) => Promise<T[]>,
  budget = BUDGET,
): Promise<T[]> {
  const lots = paquets(valeurs, budget);
  if (lots.length === 0) return [];
  if (lots.length === 1) return lire(lots[0]);

  const morceaux = await Promise.all(lots.map(lire));
  return morceaux.flat();
}
