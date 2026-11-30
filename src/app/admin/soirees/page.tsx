import Link from 'next/link';
import { PublierSoiree } from '@/components/admin/PublierSoiree';
import { formatDate, formatDateTime } from '@/lib/libelles';
import { cheptel, listerSoirees, type SoireeRow } from '@/lib/soirees';
import { compterParSoiree, COMPTE_VIDE, type Compte } from '@/lib/participants';
import { CompteGenres } from '@/components/admin/CompteGenres';
import { ordonner, trancheLisible } from '@/lib/tranches';
import { SupprimerSoiree } from '@/components/admin/SupprimerSoiree';

export const dynamic = 'force-dynamic';

/** Noter une soirée à venir, et retrouver celles déjà enregistrées. */
export default async function SoireesPage() {
  let soirees: SoireeRow[] = [];
  let charges: Record<string, { participants: number; matchs: number }> = {};
  let attendus: Record<string, Compte> = {};
  let indisponible: string | null = null;

  try {
    soirees = await listerSoirees();
    // Ce que chaque soirée emporterait : compté ici pour que la demande de
    // confirmation sache quoi annoncer, sans aller-retour au moment du clic.
    // Et combien de gens y sont attendus, qui est ce qu'on vient lire.
    [charges, attendus] = await Promise.all([
      cheptel(soirees.map((s) => s.id)),
      compterParSoiree(soirees.map((s) => s.id)),
    ]);
  } catch (cause) {
    indisponible = cause instanceof Error ? cause.message : String(cause);
  }

  return (
    <main className="adm-main">
      <p className="adm-eyebrow">Espace curation</p>
      <h1 className="adm-title">Soirées</h1>
      <p className="adm-sub">
        Une date, un lieu, les tranches d’âge concernées. Ouvre une soirée pour y verser le fichier
        de ses participants : les adresses retrouvent leurs candidatures, et chacun se range dans
        sa tranche. Aucun email n’est envoyé.
      </p>

      {indisponible ? (
        <div className="adm-alerte" data-gravite="haute">
          <strong>Les soirées ne sont pas encore disponibles.</strong> Exécute{' '}
          <code>supabase/05_soirees.sql</code> dans le SQL Editor de Supabase, puis recharge la
          page.
          <br />
          <small>{indisponible}</small>
        </div>
      ) : (
        <div className="adm-soirees">
          <div className="adm-card">
            <p className="adm-card-title">Nouvelle soirée</p>
            <PublierSoiree />
          </div>

          <div>
            <div className="adm-card">
              <p className="adm-card-title">Enregistrées</p>
              {soirees.length === 0 ? (
                <p className="adm-hint" style={{ margin: 0 }}>
                  Aucune soirée enregistrée pour l’instant.
                </p>
              ) : (
                soirees.map((s) => (
                  <div className="adm-soiree" key={s.id}>
                    <div className="adm-soiree-tete">
                      <p className="adm-soiree-nom">{s.nom}</p>
                      <SupprimerSoiree
                        soireeId={s.id}
                        nom={s.nom}
                        participants={charges[s.id]?.participants ?? 0}
                        matchs={charges[s.id]?.matchs ?? 0}
                      />
                    </div>
                    <p className="adm-soiree-infos">
                      {formatDate(s.date_soiree)}
                      {s.heure && ` à ${s.heure.slice(0, 5).replace(':', 'h')}`} · {s.lieu} ·{' '}
                      {s.age_min}-{s.age_max} ans
                    </p>
                    {ordonner(s.tranches ?? []).length > 0 && (
                      <p className="adm-soiree-tranches">
                        {ordonner(s.tranches ?? []).map((t) => (
                          <span className="adm-tag" key={t}>
                            {trancheLisible(t)}
                          </span>
                        ))}
                      </p>
                    )}
                    <p className="adm-hint" style={{ margin: '8px 0 0' }}>
                      Enregistrée {formatDateTime(s.publiee_at)}
                    </p>

                    {/* L'équilibre, à même la liste : on compose souvent
                        deux soirées en parallèle, et c'est en les voyant
                        côte à côte qu'on décide qui va où. */}
                    {(attendus[s.id] ?? COMPTE_VIDE).total > 0 && (
                      <p className="adm-stats-soiree">
                        <CompteGenres compte={attendus[s.id]} />
                      </p>
                    )}
                    {/* Un crush time encore ouvert est ce qu'on cherche des
                        yeux un soir de soirée : ce bouton-là ne doit pas
                        ressembler aux autres. Le reste du temps, il mène
                        simplement aux participants. */}
                    <Link
                      href={`/admin/soirees/${s.id}`}
                      className={`adm-btn adm-crush-lien${s.crush_actif ? ' adm-btn-yes' : ''}`}
                      data-encours={s.crush_actif || undefined}
                    >
                      {s.crush_actif && (
                        <span className="adm-pastille-vive" aria-hidden="true" />
                      )}
                      {s.crush_actif
                        ? 'Crush Time en cours'
                        : (attendus[s.id] ?? COMPTE_VIDE).total > 0
                          ? 'Les participants'
                          : 'Composer la soirée'}
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
