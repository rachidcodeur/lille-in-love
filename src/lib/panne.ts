/**
 * Dire ce qui est tombé, et non ce qu'on a supposé.
 *
 * Une page qui lit la base a deux façons d'échouer, et elles ne demandent
 * pas le même geste : il manque une migration, ou la base n'a pas répondu.
 * Les confondre coûte cher — « exécute la migration 28 » envoie chercher
 * une table déjà posée pendant que le vrai problème, un réseau coupé ou un
 * projet en pause, reste entier.
 *
 * Et « TypeError: fetch failed » ne dit rien du tout : Node range la raison
 * dans `cause`, parfois sous un deuxième `cause`, parfois dans les `errors`
 * d'une AggregateError. C'est là que vivent ENOTFOUND, ECONNREFUSED et le
 * certificat expiré. On déplie la chaîne entière plutôt que d'afficher le
 * mot de surface.
 */

export type Genre = 'migration' | 'injoignable' | 'autre';

const MANQUE =
  /does not exist|42P01|42703|PGRST(?:106|20[45])|Could not find the (?:table|column)|exécute supabase\//i;

const COUPE =
  /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|EPIPE|UND_ERR|socket hang up|other side closed|Headers Timeout|network|certificat|CERT_|self.signed/i;

/** Déplie `cause` et `errors` jusqu'au bout, sans tourner en rond. */
function chaine(cause: unknown, vus = new Set<unknown>()): string[] {
  if (cause === null || cause === undefined) return [];
  if (typeof cause !== 'object') return [String(cause)];
  if (vus.has(cause)) return [];
  vus.add(cause);

  const e = cause as Error & {
    code?: unknown;
    errno?: unknown;
    syscall?: unknown;
    hostname?: unknown;
    port?: unknown;
    errors?: unknown;
  };

  const precisions = (['code', 'syscall', 'hostname', 'port'] as const)
    .filter((cle) => e[cle] !== undefined && e[cle] !== null)
    .map((cle) => `${cle}=${String(e[cle])}`);

  const tete = [e.message || e.name || String(cause), precisions.join(' ')]
    .filter(Boolean)
    .join(' · ');

  const suite = [
    ...chaine(e.cause, vus),
    ...(Array.isArray(e.errors) ? e.errors.flatMap((x) => chaine(x, vus)) : []),
  ];

  return [tete, ...suite];
}

/**
 * Le genre de la panne, et de quoi la reconnaître la prochaine fois.
 *
 * `detail` n'est pas pour l'utilisateur : c'est ce qu'on lit quand ça
 * recommence, et c'est pour ça qu'il porte toute la chaîne.
 */
export function diagnostic(cause: unknown): { genre: Genre; detail: string } {
  const maillons = chaine(cause);
  const detail = maillons.length > 0 ? maillons.join(' ← ') : String(cause);

  // La migration d'abord : une table absente se dit toujours clairement,
  // alors qu'une coupure réseau se cache derrière un mot vague.
  if (MANQUE.test(detail)) return { genre: 'migration', detail };
  if (COUPE.test(detail)) return { genre: 'injoignable', detail };
  return { genre: 'autre', detail };
}
