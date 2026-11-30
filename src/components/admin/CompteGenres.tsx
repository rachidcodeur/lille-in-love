import type { Compte } from '@/lib/participants';

type Props = {
  compte: Compte;
  /** Sur la liste des soirées, le total est déjà dit juste avant. */
  avecTotal?: boolean;
};

/**
 * Combien, et dans quel équilibre.
 *
 * Le même libellé partout — la liste des soirées et la page d'une soirée —
 * pour qu'un chiffre lu à un endroit soit le même chiffre à l'autre.
 *
 * Ce qui vaut zéro ne s'affiche pas : « 0 sans candidature » occuperait la
 * place de ce qu'on cherche. Mais l'un des deux genres à zéro se dit, lui,
 * parce qu'une soirée sans aucun homme est précisément ce qu'il faut voir.
 */
export function CompteGenres({ compte, avecTotal = true }: Props) {
  if (compte.total === 0) return null;

  return (
    <span className="adm-compte-genres">
      {avecTotal && (
        <span>
          <strong>{compte.total}</strong> participant{compte.total > 1 ? 's' : ''}
        </span>
      )}
      <span data-genre="femme">
        <strong>{compte.femmes}</strong> femme{compte.femmes > 1 ? 's' : ''}
      </span>
      <span data-genre="homme">
        <strong>{compte.hommes}</strong> homme{compte.hommes > 1 ? 's' : ''}
      </span>
      {compte.sansGenre > 0 && (
        <span data-genre="inconnu">
          <strong>{compte.sansGenre}</strong> sans genre connu
        </span>
      )}
      {compte.sansFiche > 0 && (
        <span className="adm-hint">
          <strong>{compte.sansFiche}</strong> sans candidature
        </span>
      )}
    </span>
  );
}
