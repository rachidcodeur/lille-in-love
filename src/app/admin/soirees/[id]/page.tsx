import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AjouterParticipants, type Candidat } from '@/components/admin/AjouterParticipants';
import { ListeParticipants } from '@/components/admin/ListeParticipants';
import { TranchesSoiree } from '@/components/admin/TranchesSoiree';
import { CrushPilotage } from '@/components/admin/CrushPilotage';
import { ActiverCrush } from '@/components/admin/ActiverCrush';
import { CrushBilan } from '@/components/admin/CrushBilan';
import { manches, participants as participantsCrush, questionnairesDe } from '@/lib/crush';
import { depouiller } from '@/lib/questionnaire';
import { facettes, vignettes } from '@/lib/admin';
import { notificationsPossibles } from '@/lib/notifications';
import { compterGenres, participantsDe, type Participant } from '@/lib/participants';
import { CompteGenres } from '@/components/admin/CompteGenres';
import { getSoiree } from '@/lib/soirees';
import { diagnostic } from '@/lib/panne';
import { ordonner, ranger, trancheLisible } from '@/lib/tranches';
import { formatDate } from '@/lib/libelles';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

/**
 * Une soirée : qui est attendu, et dans quelle tranche.
 *
 * Le crush time n'a plus lieu. Ce qui reste — et ce qui servait déjà le
 * plus — c'est la liste des gens attendus : on verse le fichier de la
 * billetterie, les adresses retrouvent leurs candidatures, et chacun se
 * range dans sa tranche d'âge.
 *
 * Les soirées déjà jouées gardent leur tableau de bord, replié en bas de
 * page : leurs matchs sont le résultat d'une vraie soirée, et on vient
 * encore les lire.
 */
export default async function SoireePage({ params }: Props) {
  const { id } = await params;

  const soiree = await getSoiree(id).catch(() => null);
  if (!soiree) notFound();

  const tranches = ordonner(soiree.tranches ?? []);

  let gens: Participant[] = [];
  let candidats: Candidat[] = [];

  // Les deux lectures échouent séparément, et c'est voulu : la liste des
  // candidatures n'est qu'une des trois portes. Si elle tombe, le fichier
  // et la saisie à la main marchent encore, et les gens déjà attendus
  // n'ont aucune raison de disparaître avec elle.
  let panne: (ReturnType<typeof diagnostic> & { quoi: string }) | null = null;
  let panneListe: ReturnType<typeof diagnostic> | null = null;

  try {
    // L'âge se compte au soir de la soirée, et non aujourd'hui : on compose
    // des semaines avant, et une année près d'une borne change de colonne.
    gens = await participantsDe(id, { tranches, date: soiree.date_soiree });
  } catch (cause) {
    panne = { ...diagnostic(cause), quoi: 'participants' };
    console.error('[soiree] participants illisibles ·', panne.detail);
  }

  if (!panne) {
    try {
      const fiches = await facettes();
      // Qui est déjà attendu, pour le montrer sans permettre de le recocher.
      // Le rapprochement se fait sur l'adresse : c'est elle qui a servi à
      // inscrire, par le fichier comme par la liste.
      const attendus = new Set(gens.map((p) => p.email));
      const apercus = await vignettes(fiches.map((f) => f.id));

      candidats = fiches.map((f) => ({
        id: f.id,
        first_name: f.first_name,
        last_name: f.last_name,
        gender: f.gender,
        age: f.age,
        city: f.city,
        soiree_groups: f.soiree_groups ?? [],
        photo: apercus.get(f.id) ?? null,
        deja: attendus.has(String(f.email).toLowerCase()),
      }));
    } catch (cause) {
      panneListe = diagnostic(cause);
      console.error('[soiree] candidatures illisibles ·', panneListe.detail);
    }
  }

  const compte = compterGenres(gens);

  const cases = ranger(gens, tranches, (p) => ({
    age: p.age,
    declarees: p.tranches_age,
    forcee: p.tranche,
  }));

  // Le crush time d'une soirée déjà jouée. On ne le propose plus pour une
  // nouvelle soirée — il n'y a plus rien à composer — mais celles qui l'ont
  // joué gardent leur tableau de bord : leurs matchs sont le résultat d'une
  // vraie soirée, et on vient encore les relire.
  const ancienCrush = await participantsCrush(id).catch(() => []);
  const [rounds, bilans] =
    ancienCrush.length > 0
      ? await Promise.all([manches(id).catch(() => []), questionnairesDe(id).catch(() => [])])
      : [[], []];

  return (
    <main className="adm-main">
      <Link href="/admin/soirees" className="adm-back">
        ← Toutes les soirées
      </Link>

      <p className="adm-eyebrow">Soirée</p>
      <h1 className="adm-title">{soiree.nom}</h1>
      <p className="adm-sub">
        {formatDate(soiree.date_soiree)}
        {soiree.heure && ` à ${soiree.heure.slice(0, 5).replace(':', 'h')}`} · {soiree.lieu} ·{' '}
        {soiree.age_min}-{soiree.age_max} ans
      </p>

      {tranches.length > 0 && (
        <p className="adm-sub">
          {tranches.length > 1 ? 'Tranches' : 'Tranche'} : {tranches.map(trancheLisible).join(' · ')}
        </p>
      )}

      {panne ? (
        <div className="adm-alerte" data-gravite="haute">
          {panne.genre === 'migration' ? (
            <>
              <strong>Les participants ne sont pas encore disponibles.</strong> Exécute{' '}
              <code>supabase/28_soirees_participants.sql</code> dans le SQL Editor de Supabase, puis
              recharge la page.
            </>
          ) : panne.genre === 'injoignable' ? (
            <>
              <strong>La base n’a pas répondu.</strong> Il ne manque aucune migration : c’est la
              connexion à Supabase qui a échoué. Recharge la page — si ça recommence, vérifie{' '}
              <code>SUPABASE_URL</code>, le réseau, et que le projet n’est pas en pause.
            </>
          ) : (
            <>
              <strong>Les participants n’ont pas pu être lus.</strong> Le détail ci-dessous est ce
              que la base a répondu, mot pour mot.
            </>
          )}
          <br />
          <small>{panne.detail}</small>
        </div>
      ) : (
        <>
          {/* Les deux cartes sont toujours rendues, même quand la soirée
              est vide. Replier l'une ou l'autre selon le nombre de
              participants déplaçait le formulaire d'import dans l'arbre
              au moment même où il venait de servir : React le remontait,
              et le compte rendu de l'import disparaissait sous les yeux
              de celui qui venait de le lire. */}
          <div className="adm-card">
            <div className="adm-card-head">
              <p className="adm-card-title">
                {gens.length === 0
                  ? 'Participants'
                  : `${gens.length} participant${gens.length > 1 ? 's' : ''}`}
              </p>
              <p className="adm-hint" style={{ margin: 0 }}>
                {gens.length === 0
                  ? 'Personne n’est encore attendu'
                  : tranches.length > 0
                    ? 'Rangés sur leur âge le soir de la soirée'
                    : 'Aucune tranche annoncée : la soirée ne se découpe pas'}
              </p>
            </div>

            {/* L'équilibre femmes / hommes de toute la soirée, avant le
                détail par tranche : c'est la seule chose qu'on ne peut pas
                rattraper le soir même. */}
            {gens.length > 0 && (
              <p className="adm-stats-soiree">
                <CompteGenres compte={compte} avecTotal={false} />
              </p>
            )}
            <ListeParticipants tranches={tranches} cases={cases} />
          </div>

          <div className="adm-card">
            <div className="adm-card-head">
              <p className="adm-card-title">
                {gens.length === 0 ? 'Composer la soirée' : 'Ajouter des participants'}
              </p>
              <p className="adm-hint" style={{ margin: 0 }}>
                {gens.length === 0
                  ? 'Le fichier de la billetterie, ou des candidatures cochées'
                  : 'Un autre fichier, ou quelques candidatures'}
              </p>
            </div>
            {panneListe && (
              <div className="adm-feedback" data-kind="ko" style={{ marginBottom: 14 }}>
                <strong>La liste des candidatures n’a pas pu être lue.</strong> Le fichier et la
                saisie à la main fonctionnent quand même.
                <br />
                <small>{panneListe.detail}</small>
              </div>
            )}
            <AjouterParticipants soireeId={id} candidats={candidats} />
          </div>

          <div className="adm-card">
            <div className="adm-card-head">
              <p className="adm-card-title">Découpage par tranche d’âge</p>
              <p className="adm-hint" style={{ margin: 0 }}>
                Modifiable à tout moment : les participants se rerangent
              </p>
            </div>
            <TranchesSoiree soireeId={id} tranches={tranches} />
          </div>
        </>
      )}

      {/* Une soirée qui a joué au crush time garde son tableau de bord,
          entier : le code de la salle, le QR, les manches, le bilan du
          lendemain. On ne le propose plus pour une soirée nouvelle, on ne
          le retire pas à celles qui s'en sont servies. */}
      {ancienCrush.length > 0 && (
        <>
          <p className="adm-eyebrow" style={{ marginTop: 32 }}>
            Crush Time — cette soirée l’a joué
          </p>
          <CrushPilotage
            soireeId={id}
            manches={rounds}
            gens={ancienCrush}
            notificationsConfigurees={notificationsPossibles()}
            colonneDroite={
              <>
                <ActiverCrush
                  soireeId={id}
                  code={soiree.crush_code ?? null}
                  actif={Boolean(soiree.crush_actif)}
                  participants={ancienCrush.filter((p) => !p.retire_at).length}
                />

                {/* Le lendemain matin, c'est ce bloc qu'on vient lire. */}
                <CrushBilan
                  soireeId={id}
                  reponses={bilans.length}
                  depouillement={depouiller(bilans)}
                  participants={ancienCrush.filter((p) => !p.retire_at).length}
                />
              </>
            }
          />
        </>
      )}
    </main>
  );
}
