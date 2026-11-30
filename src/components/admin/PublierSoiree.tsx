'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { enveloppe } from '@/lib/tranches';
import { ChoixTranches } from './ChoixTranches';

const VIDE = { nom: '', ageMin: '26', ageMax: '36', date: '', heure: '', lieu: '' };

/**
 * Enregistrer une soirée.
 *
 * Aucun email ne part : ni maintenant, ni plus tard. On note une date, un
 * lieu, un écart d'âge et les tranches que la soirée réunit — c'est sur
 * elles que les participants importés se rangeront. L'email d'invitation
 * reste à écrire.
 */
export function PublierSoiree() {
  const router = useRouter();
  const [champs, setChamps] = useState(VIDE);
  const [tranches, setTranches] = useState<string[]>([]);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  /**
   * L'écart a-t-il été tapé à la main ?
   *
   * Dès que oui, cocher une tranche ne le touche plus. Une valeur écrite
   * exprès ne doit pas se faire effacer par un clic ailleurs : on faisait
   * une soirée sur mesure de 26 à 36 ans, on cochait la 25-35 pour savoir
   * qui l'avait demandée, et l'écart annoncé passait à 25-35 dans le dos
   * de celui qui venait de le taper.
   */
  const [ecartALaMain, setEcartALaMain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'ko'; texte: string } | null>(null);

  function maj(nom: keyof typeof VIDE, valeur: string) {
    setChamps((avant) => ({ ...avant, [nom]: valeur }));
    setErreurs((avant) => ({ ...avant, [nom]: '' }));
    setMessage(null);
    if (nom === 'ageMin' || nom === 'ageMax') setEcartALaMain(true);
  }

  /**
   * Cocher une tranche remplit l'écart annoncé — tant qu'on n'y a pas
   * touché soi-même.
   *
   * Les deux disent la même chose dans la plupart des cas, et laisser une
   * soirée « 25-35 » être annoncée « 26 à 36 ans » par simple oubli ne
   * sert personne : d'où le remplissage. Mais l'écart est aussi une
   * décision à part entière — on annonce 26 à 36 ans en cochant la 25-35
   * pour retrouver qui l'a demandée — et une décision prise à la main ne
   * se fait pas effacer par un clic ailleurs.
   */
  function majTranches(suite: string[]) {
    setTranches(suite);
    setErreurs((avant) => ({ ...avant, tranches: '' }));
    setMessage(null);

    if (ecartALaMain) return;

    const ecart = enveloppe(suite);
    if (ecart) {
      setChamps((avant) => ({
        ...avant,
        ageMin: String(ecart.min),
        ageMax: String(ecart.max),
      }));
    }
  }

  async function enregistrer() {
    setBusy(true);
    setErreurs({});
    setMessage(null);

    try {
      const r = await fetch('/api/admin/soirees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...champs, tranches }),
      });
      // La route répond « fieldErrors », comme celle du formulaire
      // d'inscription. On lisait « champs », qui n'existe pas : les erreurs
      // de champ étaient calculées par le serveur et jetées ici.
      const res = (await r.json()) as {
        soireeId?: string;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!r.ok || !res.soireeId) {
        if (res.fieldErrors) setErreurs(res.fieldErrors);
        setMessage({ kind: 'ko', texte: res.error ?? 'La soirée n’a pas pu être enregistrée.' });
        setBusy(false);
        return;
      }

      setMessage({ kind: 'ok', texte: `« ${champs.nom} » est enregistrée.` });
      setChamps(VIDE);
      setTranches([]);
      setEcartALaMain(false);
      router.refresh();
    } catch {
      setMessage({ kind: 'ko', texte: 'Connexion interrompue. Réessaie.' });
    }

    setBusy(false);
  }

  const Champ = ({
    nom,
    label,
    type = 'text',
    plein = false,
    placeholder,
  }: {
    nom: keyof typeof VIDE;
    label: string;
    type?: string;
    plein?: boolean;
    placeholder?: string;
  }) => (
    <div className={`adm-champ${plein ? ' plein' : ''}`}>
      <label htmlFor={`soiree-${nom}`}>{label}</label>
      <input
        id={`soiree-${nom}`}
        className="lil-input"
        type={type}
        value={champs[nom]}
        placeholder={placeholder}
        min={type === 'number' ? 18 : undefined}
        max={type === 'number' ? 99 : undefined}
        aria-invalid={Boolean(erreurs[nom])}
        onChange={(e) => maj(nom, e.target.value)}
      />
      {erreurs[nom] && <p className="adm-champ-erreur">{erreurs[nom]}</p>}
    </div>
  );

  return (
    <div>
      {/* Champ est une fonction appelée directement, pas un composant monté :
          sinon chaque frappe recréerait l'input et lui ferait perdre le focus. */}
      <div className="adm-form-grille">
        {Champ({ nom: 'nom', label: 'Nom de la soirée', plein: true, placeholder: 'Première soirée Lille in Love' })}
        {Champ({ nom: 'ageMin', label: 'Âge minimum', type: 'number' })}
        {Champ({ nom: 'ageMax', label: 'Âge maximum', type: 'number' })}
        {Champ({ nom: 'date', label: 'Date', type: 'date' })}
        {Champ({ nom: 'heure', label: 'Heure (facultatif)', type: 'time' })}
        {Champ({ nom: 'lieu', label: 'Lieu', plein: true, placeholder: 'Nom et adresse du lieu' })}
      </div>

      <ChoixTranches tranches={tranches} onChange={majTranches} prefixe="soiree-tranche" />
      {erreurs.tranches && <p className="adm-champ-erreur">{erreurs.tranches}</p>}
      <p className="adm-hint">
        {ecartALaMain
          ? 'L’écart d’âge est celui que tu as saisi : cocher une tranche ne le change plus.'
          : 'Cocher une tranche remplit l’écart d’âge au-dessus. Modifie-le à la main et il ne bougera plus.'}
      </p>

      <div className="adm-actions" style={{ marginTop: 18 }}>
        <button type="button" className="adm-btn adm-btn-yes" disabled={busy} onClick={enregistrer}>
          {busy ? 'Enregistrement…' : 'Enregistrer la soirée'}
        </button>
      </div>

      {message && (
        <div className="adm-feedback" data-kind={message.kind} style={{ marginTop: 14 }}>
          {message.texte}
        </div>
      )}

      <p className="adm-hint">
        Aucun email n’est envoyé. Une fois la soirée enregistrée, ouvre-la pour y verser le fichier
        de ses participants : les adresses sont rapprochées des candidatures, et chacun se range
        dans sa tranche.
      </p>
    </div>
  );
}
