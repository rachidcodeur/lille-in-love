'use client';

import { useState } from 'react';
import { TRANCHES_AGE } from '@/lib/questions';
import {
  ordonner,
  trancheDeSoiree,
  trancheDepuisBornes,
  trancheLisible,
} from '@/lib/tranches';

/**
 * Les tranches du formulaire, celles qu'on peut cocher d'un clic.
 *
 * « Je ne sais pas » en est écarté : une candidature peut l'avoir répondu,
 * une soirée ne peut pas ne pas savoir qui elle réunit.
 */
const CATALOGUE = TRANCHES_AGE.map((o) => o.value).filter(trancheDeSoiree);

type Props = {
  tranches: string[];
  onChange: (tranches: string[]) => void;
  /** Un identifiant, pour que deux pickers sur une page n'aient pas les mêmes `id`. */
  prefixe?: string;
};

/**
 * Choisir les tranches d'âge d'une soirée.
 *
 * Deux façons, de même rang. Les cinq du formulaire se cochent d'un clic,
 * parce que ce sont celles auxquelles les gens ont répondu : une soirée qui
 * les reprend sait tout de suite qui s'est reconnu dedans. Et on écrit la
 * sienne quand la soirée est sur mesure — la première allait de 26 à 36
 * ans, ce qu'aucune liste ne proposait.
 *
 * Une tranche écrite à la main **reste à l'écran une fois posée**, même
 * décochée, et ne s'en va que si on la retire exprès. Elle disparaissait au
 * premier décochage, et il fallait la retaper : un geste de trop pour
 * revenir sur un essai.
 *
 * Les tranches se chevauchent exprès : quelqu'un de 34 ans se reconnaît
 * dans les 25-35 comme dans les 34-45. C'est voulu, et c'est son choix à
 * lui qui décide de la colonne où il tombera.
 */
export function ChoixTranches({ tranches, onChange, prefixe = 'tranche' }: Props) {
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [refus, setRefus] = useState<string | null>(null);

  /**
   * Les tranches sur mesure posées sur cet écran.
   *
   * Tenues à part de ce qui est coché : c'est ce qui leur permet de rester
   * affichées quand on les décoche. Amorcées avec celles que la soirée
   * porte déjà, pour qu'un découpage enregistré se retrouve tel quel en
   * rouvrant la page.
   */
  const [surMesure, setSurMesure] = useState<string[]>(() =>
    ordonner(tranches).filter((t) => !CATALOGUE.includes(t)),
  );

  const posees = ordonner(tranches);
  const affichees = [...CATALOGUE, ...ordonner(surMesure)];

  function basculer(tranche: string) {
    setRefus(null);
    onChange(
      posees.includes(tranche) ? posees.filter((t) => t !== tranche) : [...posees, tranche],
    );
  }

  function ajouter() {
    const tranche = trancheDepuisBornes(Number(min), Number(max));
    if (!tranche) {
      setRefus('Deux âges entre 18 et 99 ans, le plus jeune d’abord.');
      return;
    }

    setRefus(null);
    setMin('');
    setMax('');

    // Posée et cochée du même geste : on ne l'a pas écrite pour ensuite
    // devoir penser à la cocher.
    if (!CATALOGUE.includes(tranche) && !surMesure.includes(tranche)) {
      setSurMesure((avant) => [...avant, tranche]);
    }
    if (!posees.includes(tranche)) onChange([...posees, tranche]);
  }

  /** Retirer une tranche sur mesure : de l'écran, et de la soirée. */
  function retirer(tranche: string) {
    setRefus(null);
    setSurMesure((avant) => avant.filter((t) => t !== tranche));
    if (posees.includes(tranche)) onChange(posees.filter((t) => t !== tranche));
  }

  return (
    <div className="adm-tranches">
      <fieldset className="adm-tri-cases">
        <legend>Tranches d’âge concernées</legend>
        {affichees.map((tranche) => {
          const sienne = !CATALOGUE.includes(tranche);
          return (
            <label key={tranche} data-on={posees.includes(tranche)} data-sienne={sienne || undefined}>
              <input
                type="checkbox"
                id={`${prefixe}-${tranche}`}
                checked={posees.includes(tranche)}
                onChange={() => basculer(tranche)}
              />
              <span>{trancheLisible(tranche)}</span>
              {/* Seules les siennes se retirent : les cinq du formulaire
                  sont un catalogue, pas une liste qu'on rabote. */}
              {sienne && (
                <button
                  type="button"
                  className="adm-tranche-retirer"
                  aria-label={`Retirer la tranche ${trancheLisible(tranche)}`}
                  title="Retirer cette tranche"
                  onClick={(e) => {
                    // Le bouton est dans le label : sans ça, le clic
                    // cocherait la case qu'on vient de supprimer.
                    e.preventDefault();
                    e.stopPropagation();
                    retirer(tranche);
                  }}
                >
                  ×
                </button>
              )}
            </label>
          );
        })}
      </fieldset>

      <div className="adm-tranche-sur-mesure">
        <label htmlFor={`${prefixe}-min`}>Écrire une tranche sur mesure</label>
        <div>
          <input
            id={`${prefixe}-min`}
            className="lil-input"
            type="number"
            min={18}
            max={99}
            placeholder="26"
            aria-label="Âge minimum de la tranche"
            value={min}
            onChange={(e) => setMin(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                ajouter();
              }
            }}
          />
          <span aria-hidden="true">–</span>
          <input
            id={`${prefixe}-max`}
            className="lil-input"
            type="number"
            min={18}
            max={99}
            placeholder="36"
            aria-label="Âge maximum de la tranche"
            value={max}
            onChange={(e) => setMax(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                ajouter();
              }
            }}
          />
          <button type="button" className="adm-btn" onClick={ajouter} disabled={!min || !max}>
            Ajouter
          </button>
        </div>
        {refus ? (
          <p className="adm-champ-erreur">{refus}</p>
        ) : (
          <p className="adm-hint" style={{ margin: '7px 0 0' }}>
            Deux âges, bornes incluses. Elle vient se cocher avec les autres et reste là jusqu’à ce
            que tu la retires.
          </p>
        )}
      </div>

      <p className="adm-hint">
        {posees.length === 0
          ? 'Aucune tranche : les participants s’afficheront d’un seul tenant, sans colonnes.'
          : `Les participants seront rangés dans ${
              posees.length > 1 ? `ces ${posees.length} tranches` : 'cette tranche'
            } selon leur âge le soir de la soirée. Les tranches peuvent se chevaucher : à 34 ans, c’est la soirée que la personne a demandée qui l’emporte.`}
      </p>
    </div>
  );
}
