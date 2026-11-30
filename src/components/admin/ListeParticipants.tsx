'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Participant } from '@/lib/participants';
import { trancheLisible, type Motif } from '@/lib/tranches';

export type CaseAffichee = {
  cle: string;
  titre: string;
  gens: Participant[];
};

type Props = {
  /** Les tranches de la soirée, pour proposer où déplacer quelqu'un. */
  tranches: string[];
  cases: CaseAffichee[];
};

/**
 * Pourquoi quelqu'un se trouve là.
 *
 * Seuls les cas qui demandent un coup d'œil portent une étiquette : un
 * participant rangé sur son âge, sans ambiguïté, n'a rien à expliquer, et
 * cinquante étiquettes « sur l'âge » ne diraient plus rien à personne.
 */
const ETIQUETTES: Partial<Record<Motif, string>> = {
  forcee: 'déplacé à la main',
  declaree: 'soirée demandée',
  hors: 'hors des tranches',
  inconnu: 'âge inconnu',
};

/**
 * Les participants d'une soirée, rangés par tranche d'âge.
 *
 * Une colonne par tranche annoncée, dans l'ordre du calendrier, puis deux
 * cases qu'on ne masque jamais : ceux dont l'âge ne tombe dans aucune
 * tranche, et ceux dont on ignore l'âge. Les cacher donnerait une liste où
 * il manque des gens sans dire lesquels — et ce sont justement ceux-là
 * qu'il faut regarder à la main.
 *
 * Le rangement est calculé à l'affichage : élargir une tranche rerange
 * tout le monde sans rien réimporter. Un déplacement fait à la main, lui,
 * est écrit en base et tient.
 */
export function ListeParticipants({ tranches, cases }: Props) {
  const router = useRouter();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function deplacer(participantId: string, tranche: string) {
    setOccupe(participantId);
    setErreur(null);

    const r = await fetch('/api/admin/soirees/participants', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantId, tranche: tranche || null }),
    }).catch(() => null);

    if (!r?.ok) {
      const res = (await r?.json().catch(() => null)) as { error?: string } | null;
      setErreur(res?.error ?? 'Le déplacement a échoué.');
    } else {
      router.refresh();
    }
    setOccupe(null);
  }

  async function retirer(participant: Participant) {
    const nom = participant.first_name ?? participant.email;
    if (!window.confirm(`Retirer ${nom} de cette soirée ?`)) return;

    setOccupe(participant.id);
    setErreur(null);

    const r = await fetch(
      `/api/admin/soirees/participants?id=${encodeURIComponent(participant.id)}`,
      { method: 'DELETE' },
    ).catch(() => null);

    if (!r?.ok) {
      const res = (await r?.json().catch(() => null)) as { error?: string } | null;
      setErreur(res?.error ?? 'Le retrait a échoué.');
    } else {
      router.refresh();
    }
    setOccupe(null);
  }

  const total = cases.reduce((n, c) => n + c.gens.length, 0);

  if (total === 0) {
    return (
      <p className="adm-hint" style={{ margin: 0 }}>
        Aucun participant pour l’instant. Verse le fichier de la billetterie, ou coche des
        candidatures dans la liste.
      </p>
    );
  }

  return (
    <div className="adm-parts">
      {erreur && (
        <div className="adm-feedback" data-kind="ko" style={{ marginBottom: 14 }}>
          {erreur}
        </div>
      )}

      {cases.map((colonne) => {
        const femmes = colonne.gens.filter((p) => p.gender === 'femme').length;
        const hommes = colonne.gens.filter((p) => p.gender === 'homme').length;
        const sansFiche = colonne.gens.filter((p) => !p.member_id).length;

        return (
          <section className="adm-part-case" key={colonne.cle} data-bout={colonne.cle === 'hors' || colonne.cle === 'inconnu' || undefined}>
            <header className="adm-part-tete">
              <h3>{colonne.titre}</h3>
              <p className="adm-part-compte">
                <strong>{colonne.gens.length}</strong>
                {colonne.gens.length > 0 && (
                  <>
                    {' '}
                    · {femmes} femme{femmes > 1 ? 's' : ''} · {hommes} homme
                    {hommes > 1 ? 's' : ''}
                    {sansFiche > 0 && (
                      <span className="adm-hint"> · {sansFiche} sans candidature</span>
                    )}
                  </>
                )}
              </p>
            </header>

            {colonne.gens.length === 0 ? (
              <p className="adm-hint" style={{ margin: 0 }}>
                Personne dans cette tranche pour l’instant.
              </p>
            ) : (
              <ul className="adm-part-liste">
                {colonne.gens.map((p) => {
                  const etiquette = ETIQUETTES[p.rangement.motif];
                  const nom = [p.first_name, p.last_name].filter(Boolean).join(' ');

                  return (
                    <li className="adm-part" key={p.id} data-occupe={occupe === p.id || undefined}>
                      {p.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="adm-avatar" src={p.photo} alt="" loading="lazy" />
                      ) : (
                        <div className="adm-avatar adm-avatar-empty" aria-hidden="true">
                          {(p.first_name ?? p.email).slice(0, 1).toUpperCase()}
                        </div>
                      )}

                      <div className="adm-part-main">
                        <p className="adm-part-nom">
                          {p.member_id ? (
                            <Link href={`/admin/${p.member_id}`}>{nom || p.email}</Link>
                          ) : (
                            <span>{nom || p.email}</span>
                          )}
                          {etiquette && <span className="adm-tag">{etiquette}</span>}
                          {!p.member_id && <span className="adm-tag">sans candidature</span>}
                        </p>
                        <p className="adm-part-meta">
                          {[
                            p.age ? `${p.age} ans` : null,
                            p.gender === 'femme' ? 'Femme' : p.gender === 'homme' ? 'Homme' : null,
                            p.city,
                            p.email,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>

                      {p.soiree_groups.length > 0 && (
                        <span className="adm-choix-groupe">{p.soiree_groups.join(' ')}</span>
                      )}

                      {/* Déplacer n'a de sens que s'il y a plusieurs
                          colonnes où aller. */}
                      {tranches.length > 1 && (
                        <label className="adm-part-deplacer">
                          <span className="adm-visuellement-cache">
                            Tranche de {nom || p.email}
                          </span>
                          <select
                            className="lil-input"
                            value={p.tranche ?? ''}
                            disabled={occupe === p.id}
                            onChange={(e) => deplacer(p.id, e.target.value)}
                          >
                            <option value="">Automatique</option>
                            {tranches.map((t) => (
                              <option value={t} key={t}>
                                {trancheLisible(t)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <button
                        type="button"
                        className="adm-btn adm-part-retirer"
                        disabled={occupe === p.id}
                        onClick={() => retirer(p)}
                      >
                        Retirer
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
