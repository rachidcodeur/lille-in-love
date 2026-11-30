'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ordonner } from '@/lib/tranches';
import { ChoixTranches } from './ChoixTranches';

type Props = {
  soireeId: string;
  tranches: string[];
};

/**
 * Changer le découpage d'une soirée déjà enregistrée.
 *
 * Le bon découpage se trouve rarement du premier coup : on verse le
 * fichier, on voit que douze personnes tombent hors des tranches
 * annoncées, et on élargit. Les participants se rerangent d'eux-mêmes —
 * rien à réimporter.
 */
export function TranchesSoiree({ soireeId, tranches }: Props) {
  const router = useRouter();
  const [choix, setChoix] = useState<string[]>(ordonner(tranches));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'ko'; texte: string } | null>(null);

  // Comparaison sur la forme rangée : recocher dans un autre ordre ne doit
  // pas faire croire à un changement.
  const change = JSON.stringify(choix) !== JSON.stringify(ordonner(tranches));

  async function enregistrer() {
    setBusy(true);
    setMessage(null);

    const r = await fetch('/api/admin/soirees', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ soireeId, tranches: choix }),
    }).catch(() => null);

    const res = (await r?.json().catch(() => null)) as { error?: string } | null;

    if (!r?.ok) {
      setMessage({ kind: 'ko', texte: res?.error ?? 'Les tranches n’ont pas été enregistrées.' });
    } else {
      setMessage({ kind: 'ok', texte: 'Découpage enregistré. Les participants sont rerangés.' });
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <div>
      <ChoixTranches tranches={choix} onChange={setChoix} prefixe="soiree-decoupe" />

      <div className="adm-actions" style={{ marginTop: 14 }}>
        <button
          type="button"
          className="adm-btn adm-btn-yes"
          disabled={!change || busy}
          onClick={enregistrer}
        >
          {busy ? 'Enregistrement…' : 'Enregistrer le découpage'}
        </button>
        {change && (
          <button
            type="button"
            className="adm-btn"
            disabled={busy}
            onClick={() => {
              setChoix(ordonner(tranches));
              setMessage(null);
            }}
          >
            Annuler
          </button>
        )}
      </div>

      {message && (
        <div className="adm-feedback" data-kind={message.kind} style={{ marginTop: 14 }}>
          {message.texte}
        </div>
      )}
    </div>
  );
}
