'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { GROUPE_CHOIX, sansAccent } from '@/lib/groupes';
import { Icone } from './Icones';

export type Candidat = {
  id: string;
  first_name: string;
  last_name: string;
  gender: string | null;
  age: number | null;
  city: string | null;
  soiree_groups: string[];
  photo: string | null;
  /** Déjà attendu à cette soirée : on le montre, on ne le recoche pas. */
  deja: boolean;
};

type Bilan = {
  lues: number;
  ajoutes: number;
  deja: number;
  retrouves: number;
  inconnus: number;
};

type Props = {
  soireeId: string;
  candidats: Candidat[];
};

/**
 * Faire entrer des gens dans une soirée.
 *
 * Deux portes, parce qu'il y a deux situations. On verse le fichier quand
 * c'est la billetterie qui fait foi : seule l'adresse compte, et tout le
 * reste — photo, prénom, âge, réponses — est retrouvé dans les
 * candidatures. On coche dans la liste quand on connaît les gens, qu'on
 * les a triés en groupes et qu'on sait qui on veut voir ensemble.
 *
 * Aucun email ne part, dans aucun des deux cas.
 */
export function AjouterParticipants({ soireeId, candidats }: Props) {
  const router = useRouter();
  const [porte, setPorte] = useState<'csv' | 'liste' | 'main'>('csv');
  const [csv, setCsv] = useState<string | null>(null);
  const [nomFichier, setNomFichier] = useState('');
  const [choisis, setChoisis] = useState<Set<string>>(new Set());
  const [recherche, setRecherche] = useState('');
  const [groupes, setGroupes] = useState<Set<string>>(new Set());
  const [main, setMain] = useState({ email: '', prenom: '', nom: '', naissance: '' });
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState<Bilan | null>(null);

  const parGroupe = useMemo(() => {
    // Quelqu'un de deux groupes compte dans les deux : c'est bien le nombre
    // de gens que chaque case ferait apparaître.
    const compte: Record<string, number> = { aucun: 0 };
    for (const c of candidats) {
      if (c.soiree_groups.length === 0) compte.aucun += 1;
      for (const g of c.soiree_groups) compte[g] = (compte[g] ?? 0) + 1;
    }
    return compte;
  }, [candidats]);

  const visibles = useMemo(() => {
    const terme = sansAccent(recherche.trim());
    return candidats.filter((c) => {
      // Aucune case cochée veut dire « tous les groupes ».
      if (groupes.size > 0) {
        const retenu =
          c.soiree_groups.length === 0
            ? groupes.has('aucun')
            : c.soiree_groups.some((g) => groupes.has(g));
        if (!retenu) return false;
      }
      if (!terme) return true;
      return sansAccent(`${c.first_name} ${c.last_name} ${c.city ?? ''}`).includes(terme);
    });
  }, [candidats, groupes, recherche]);

  function basculer(id: string) {
    setChoisis((avant) => {
      const suite = new Set(avant);
      if (suite.has(id)) suite.delete(id);
      else suite.add(id);
      return suite;
    });
  }

  /** Cocher ou décocher d'un coup ce que le filtre laisse voir. */
  function toutBasculer() {
    const cochables = visibles.filter((c) => !c.deja).map((c) => c.id);
    const toutCoche = cochables.length > 0 && cochables.every((id) => choisis.has(id));
    setChoisis((avant) => {
      const suite = new Set(avant);
      for (const id of cochables) {
        if (toutCoche) suite.delete(id);
        else suite.add(id);
      }
      return suite;
    });
  }

  async function envoyer() {
    setBusy(true);
    setErreur(null);
    setBilan(null);

    const corps =
      porte === 'csv'
        ? { action: 'importer', soireeId, csv }
        : porte === 'liste'
          ? { action: 'ajouter', soireeId, memberIds: [...choisis] }
          : { action: 'main', soireeId, ...main };

    const r = await fetch('/api/admin/soirees/participants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    }).catch(() => null);

    const res = (await r?.json().catch(() => null)) as { error?: string; bilan?: Bilan } | null;

    if (!r?.ok) {
      setErreur(res?.error ?? 'L’import a échoué.');
    } else {
      setBilan(res?.bilan ?? null);
      setCsv(null);
      setNomFichier('');
      setChoisis(new Set());
      setMain({ email: '', prenom: '', nom: '', naissance: '' });
      router.refresh();
    }
    setBusy(false);
  }

  const pret =
    porte === 'csv'
      ? Boolean(csv)
      : porte === 'liste'
        ? choisis.size > 0
        : main.email.includes('@');
  const retenus = candidats.filter((c) => choisis.has(c.id));
  const femmes = retenus.filter((c) => c.gender === 'femme').length;
  const hommes = retenus.filter((c) => c.gender === 'homme').length;
  const dejaLa = candidats.filter((c) => c.deja).length;

  return (
    <div>
      <div className="adm-portes" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={porte === 'csv'}
          data-on={porte === 'csv'}
          onClick={() => setPorte('csv')}
        >
          Importer un CSV
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={porte === 'liste'}
          data-on={porte === 'liste'}
          onClick={() => setPorte('liste')}
        >
          Cocher dans la liste
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={porte === 'main'}
          data-on={porte === 'main'}
          onClick={() => setPorte('main')}
        >
          À la main
        </button>
      </div>

      {porte === 'main' ? (
        <div className="adm-form-grille">
          <div className="adm-champ plein">
            <label htmlFor="part-email">Adresse email</label>
            <input
              id="part-email"
              className="lil-input"
              type="email"
              autoCapitalize="off"
              placeholder="celle qui servira à la retrouver plus tard"
              value={main.email}
              onChange={(e) => setMain({ ...main, email: e.target.value })}
            />
          </div>

          <div className="adm-champ">
            <label htmlFor="part-prenom">Prénom</label>
            <input
              id="part-prenom"
              className="lil-input"
              value={main.prenom}
              onChange={(e) => setMain({ ...main, prenom: e.target.value })}
            />
          </div>

          <div className="adm-champ">
            <label htmlFor="part-nom">Nom</label>
            <input
              id="part-nom"
              className="lil-input"
              value={main.nom}
              onChange={(e) => setMain({ ...main, nom: e.target.value })}
            />
          </div>

          <div className="adm-champ">
            <label htmlFor="part-naissance">Date de naissance (facultatif)</label>
            <input
              id="part-naissance"
              className="lil-input"
              type="date"
              value={main.naissance}
              onChange={(e) => setMain({ ...main, naissance: e.target.value })}
            />
          </div>

          <p className="adm-hint plein">
            Pour quelqu’un que ni le fichier ni les candidatures ne connaissent : toi-même, un ami
            de dernière minute, une place payée à la porte. Sans date de naissance, la personne
            apparaît sous « âge inconnu » — ce qui est exact. Si l’adresse correspond malgré tout à
            une candidature, sa photo et ses réponses suivent toutes seules.
          </p>
        </div>
      ) : porte === 'csv' ? (
        <>
          <label className="adm-depot" data-rempli={Boolean(csv)}>
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={async (e) => {
                const fichier = e.target.files?.[0];
                if (!fichier) return;
                setErreur(null);
                setBilan(null);
                setNomFichier(fichier.name);
                setCsv(await fichier.text());
              }}
            />
            <span>{nomFichier || 'Choisir le fichier des participants (.csv)'}</span>
          </label>
          <p className="adm-hint">
            Seule l’adresse email est nécessaire : il suffit d’une colonne dont l’en-tête contient
            « email ». Le fichier peut venir d’Excel ou de la billetterie, avec virgules ou
            points-virgules. Tout le reste — photo, prénom, âge, réponses — est retrouvé dans les
            candidatures. Une date de naissance ou un âge dans le fichier sert aux adresses qu’on
            ne connaît pas encore.
          </p>
        </>
      ) : (
        <>
          <div className="adm-recherche" style={{ margin: '0 0 14px' }}>
            <span className="adm-recherche-loupe" aria-hidden="true">
              <Icone nom="loupe" taille={18} />
            </span>
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Chercher un prénom, un nom, une ville…"
              aria-label="Chercher une candidature"
            />
          </div>

          <fieldset className="adm-tri-cases" style={{ marginBottom: 16 }}>
            <legend>Groupes</legend>
            {GROUPE_CHOIX.map((choix) => (
              <label key={choix} data-groupe={choix} data-on={groupes.has(choix)}>
                <input
                  type="checkbox"
                  checked={groupes.has(choix)}
                  onChange={() =>
                    setGroupes((avant) => {
                      const suite = new Set(avant);
                      if (suite.has(choix)) suite.delete(choix);
                      else suite.add(choix);
                      return suite;
                    })
                  }
                />
                <span>{choix === 'aucun' ? 'Sans groupe' : choix}</span>
                <b>{parGroupe[choix] ?? 0}</b>
              </label>
            ))}
          </fieldset>

          <div className="adm-choix-barre">
            <button
              type="button"
              className="adm-btn"
              onClick={toutBasculer}
              disabled={visibles.filter((c) => !c.deja).length === 0}
            >
              {visibles.filter((c) => !c.deja).length > 0 &&
              visibles.filter((c) => !c.deja).every((c) => choisis.has(c.id))
                ? 'Tout décocher'
                : 'Tout cocher'}
            </button>
            <span className="adm-hint" style={{ margin: 0 }}>
              {visibles.length} affichée{visibles.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="adm-choix">
            {visibles.map((c) => (
              <label className="adm-choix-ligne" key={c.id} data-deja={c.deja || undefined}>
                <input
                  type="checkbox"
                  checked={c.deja || choisis.has(c.id)}
                  disabled={c.deja}
                  onChange={() => basculer(c.id)}
                />
                {c.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="adm-avatar" src={c.photo} alt="" loading="lazy" />
                ) : (
                  <div className="adm-avatar adm-avatar-empty" aria-hidden="true">
                    {c.first_name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="adm-choix-main">
                  <p className="adm-choix-nom">
                    {c.first_name} {c.last_name}
                    {c.deja && <span className="adm-tag">déjà dans la soirée</span>}
                  </p>
                  <p className="adm-choix-meta">
                    {[
                      c.gender === 'femme' ? 'Femme' : c.gender === 'homme' ? 'Homme' : null,
                      c.age ? `${c.age} ans` : null,
                      c.city,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {c.soiree_groups.length > 0 && (
                  <span className="adm-choix-groupe">{c.soiree_groups.join(' ')}</span>
                )}
              </label>
            ))}

            {visibles.length === 0 && (
              <p className="adm-hint" style={{ margin: 0 }}>
                Aucune candidature ne correspond.
              </p>
            )}
          </div>
        </>
      )}

      <div className="adm-choix-pied" data-collant={porte === 'liste' || undefined}>
        <p className="adm-choix-compte">
          {porte === 'main' ? (
            <span className="adm-hint">
              Une personne qui n’est ni dans le fichier, ni dans les candidatures.
            </span>
          ) : porte === 'csv' ? (
            <span className="adm-hint">
              Les adresses du fichier seront rapprochées des candidatures.
            </span>
          ) : (
            <>
              <strong>{retenus.length}</strong> personne{retenus.length > 1 ? 's' : ''}
              {retenus.length > 0 && (
                <>
                  {' '}
                  · {femmes} femme{femmes > 1 ? 's' : ''} · {hommes} homme{hommes > 1 ? 's' : ''}
                </>
              )}
              {dejaLa > 0 && <span className="adm-hint"> · {dejaLa} déjà dans la soirée</span>}
            </>
          )}
        </p>

        <button
          type="button"
          className="adm-btn adm-btn-yes"
          disabled={!pret || busy}
          onClick={envoyer}
        >
          {busy ? 'Enregistrement…' : porte === 'main' ? 'Ajouter cette personne' : 'Ajouter à la soirée'}
        </button>
      </div>

      {bilan && (
        <div className="adm-feedback" data-kind="ok" style={{ marginTop: 14 }}>
          <strong>
            {bilan.ajoutes} participant{bilan.ajoutes > 1 ? 's' : ''} ajouté
            {bilan.ajoutes > 1 ? 's' : ''}
          </strong>{' '}
          sur {bilan.lues} adresse{bilan.lues > 1 ? 's' : ''} lue{bilan.lues > 1 ? 's' : ''}.
          <br />
          {bilan.retrouves} candidature{bilan.retrouves > 1 ? 's' : ''} retrouvée
          {bilan.retrouves > 1 ? 's' : ''}
          {bilan.inconnus > 0 && (
            <>
              {' '}
              · <strong>{bilan.inconnus}</strong> adresse{bilan.inconnus > 1 ? 's' : ''} inconnue
              {bilan.inconnus > 1 ? 's' : ''} des candidatures
            </>
          )}
          {bilan.deja > 0 && (
            <>
              {' '}
              · {bilan.deja} déjà dans la soirée, laissée{bilan.deja > 1 ? 's' : ''} telle
              {bilan.deja > 1 ? 's' : ''} quelle{bilan.deja > 1 ? 's' : ''}
            </>
          )}
        </div>
      )}

      {erreur && (
        <div className="adm-feedback" data-kind="ko" style={{ marginTop: 14 }}>
          {erreur}
        </div>
      )}
    </div>
  );
}
