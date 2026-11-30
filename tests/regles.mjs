/**
 * Les règles qui n'ont besoin de rien.
 *
 *   npm run test:regles
 *
 * Qui voit qui, et comment on lit un CSV qu'on n'a pas écrit. Ni base, ni
 * navigateur, ni serveur : ces deux-là décident du jeu et de l'import, et
 * doivent pouvoir être éprouvées en une seconde, aussi souvent qu'on veut.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const failures = [];
const ok = (l) => console.log('  \x1b[32m✓\x1b[0m ' + l);
const bad = (l, d) => { failures.push(l); console.log('  \x1b[31m✗\x1b[0m ' + l + (d ? ' — ' + d : '')); };
const section = (l) => console.log('\n\x1b[1m' + l + '\x1b[0m');

// Les règles sont écrites en TypeScript : on les compile à part, dans un
// dossier jetable, plutôt que d'ajouter un lanceur au projet.
const sortie = mkdtempSync(join(tmpdir(), 'lil-regles-'));
execFileSync(
  'npx',
  ['tsc', 'src/lib/crush-regles.ts', 'src/lib/csv.ts', 'src/lib/groupes.ts', 'src/lib/manches.ts',
   'src/lib/questionnaire.ts', 'src/lib/matching.ts', 'src/lib/env.ts',
   'src/lib/tranches.ts', 'src/lib/fichier-participants.ts',
   'src/lib/paquets.ts', 'src/lib/panne.ts',
   '--outDir', sortie, '--target', 'ES2022', '--module', 'esnext',
   '--moduleResolution', 'bundler', '--strict'],
  { stdio: 'inherit' },
);
// Sans ce marqueur, Node lit le JavaScript compilé comme du CommonJS et
// butte sur le premier « export ».
writeFileSync(join(sortie, 'package.json'), '{ "type": "module" }');

// tsc recopie les chemins d'import tels qu'ils sont écrits — « ./brand »,
// sans extension, parce que le bundler de Next s'en arrange. Node en module
// ESM, non : il veut le nom de fichier complet. On le complète ici, sur le
// JavaScript émis, plutôt que d'alourdir le code source pour une suite de
// tests.
{
  const { readdirSync, readFileSync: lire, writeFileSync: ecrire } = await import('node:fs');
  for (const nom of readdirSync(sortie).filter((n) => n.endsWith('.js'))) {
    const chemin = join(sortie, nom);
    const avant = lire(chemin, 'utf8');
    const apres = avant.replace(
      /(\bfrom\s*['"])(\.\.?\/[^'"]*?)(['"])/g,
      (tout, debut, ref, fin) => (/\.[cm]?js$/.test(ref) ? tout : `${debut}${ref}.js${fin}`),
    );
    if (apres !== avant) ecrire(chemin, apres);
  }
}

const { peutVoir, age, rang, nomManche, lienWhatsApp, instantDepuisParis, heureDeParis } = await import(join(sortie, 'crush-regles.js'));
const { lireCsv, colonne } = await import(join(sortie, 'csv.js'));
const { trouve, presque, sansAccent } = await import(join(sortie, 'groupes.js'));
const { ageAu, bornes, classer, enveloppe, ordonner, ranger, trancheDepuisBornes, trancheLisible } =
  await import(join(sortie, 'tranches.js'));
const { lireLesAttendus } = await import(join(sortie, 'fichier-participants.js'));
const { paquets } = await import(join(sortie, 'paquets.js'));
const { diagnostic } = await import(join(sortie, 'panne.js'));

const gens = {
  femmeHetero: { id: '1', gender: 'femme', orientation: 'hetero' },
  hommeHetero: { id: '2', gender: 'homme', orientation: 'hetero' },
  femmeHetero2: { id: '3', gender: 'femme', orientation: 'hetero' },
  hommeGay: { id: '4', gender: 'homme', orientation: 'gay' },
  hommeGay2: { id: '5', gender: 'homme', orientation: 'gay' },
  femmeGay: { id: '6', gender: 'femme', orientation: 'gay' },
  inconnue: { id: '7', gender: null, orientation: null },
};

/* ---------------------------------------------------------------- */
section('1. Qui voit qui');

peutVoir(gens.femmeHetero, gens.hommeHetero) && peutVoir(gens.hommeHetero, gens.femmeHetero)
  ? ok('une femme hétéro et un homme hétéro se voient')
  : bad('le cas le plus courant ne marche pas');

!peutVoir(gens.femmeHetero, gens.femmeHetero2)
  ? ok('deux femmes hétéro ne se voient pas')
  : bad('deux femmes hétéro se voient');

peutVoir(gens.hommeGay, gens.hommeGay2)
  ? ok('deux hommes gays se voient — c’est le groupe G')
  : bad('les gays ne voient personne : la règle « sexe opposé » est revenue');

!peutVoir(gens.femmeHetero, gens.hommeGay) && !peutVoir(gens.hommeGay, gens.femmeHetero)
  ? ok('une femme hétéro et un homme gay ne se voient pas, dans les deux sens')
  : bad('l’intérêt ne va que dans un sens');

!peutVoir(gens.femmeGay, gens.hommeHetero)
  ? ok('une femme gay et un homme hétéro ne se voient pas')
  : bad('couple impossible proposé');

peutVoir(gens.femmeGay, { id: '8', gender: 'femme', orientation: 'gay' })
  ? ok('deux femmes gays se voient')
  : bad('les femmes gays ne voient personne');

!peutVoir(gens.inconnue, gens.hommeHetero) && !peutVoir(gens.hommeHetero, gens.inconnue)
  ? ok('une personne au profil incomplet ne voit personne et n’est vue de personne')
  : bad('un profil incomplet est proposé au hasard');

!peutVoir(gens.femmeHetero, { ...gens.femmeHetero })
  ? ok('on ne se voit pas soi-même')
  : bad('on peut se liker soi-même');

// Nos soirées n'accueillent que des hétéros pour l'instant ; le groupe G
// reste une option. Cette vérification dit que la règle retenue donne
// exactement « le sexe opposé » tant que personne n'est gay — autrement dit
// qu'on n'a rien compliqué pour un cas qui ne se présente pas encore.
const soireeHetero = [
  { id: 'f1', gender: 'femme', orientation: 'hetero' },
  { id: 'f2', gender: 'femme', orientation: 'hetero' },
  { id: 'h1', gender: 'homme', orientation: 'hetero' },
  { id: 'h2', gender: 'homme', orientation: 'hetero' },
];
const commeSexeOppose = soireeHetero.every((a) =>
  soireeHetero.every(
    (b) => peutVoir(a, b) === (a.id !== b.id && a.gender !== b.gender),
  ),
);
commeSexeOppose
  ? ok('dans une soirée 100 % hétéro, la règle vaut exactement « le sexe opposé »')
  : bad('la règle ne redonne pas « le sexe opposé » sur une soirée hétéro');

/* ---------------------------------------------------------------- */
section('2. Chercher quelqu’un');

const fiche = (first_name, last_name = '', city = null, email = 'x@y.fr') => ({
  id: first_name,
  status: 'nouveau',
  first_name,
  last_name,
  email,
  city,
  soiree_group: null,
  gender: 'femme',
  orientation: 'hetero',
  age: 30,
});

const base = [
  fiche('Solène', 'Vasseur', 'Lille'),
  fiche('Anthony', 'Dubois', 'Roubaix'),
  fiche('Inès', 'Berthier', 'Tourcoing'),
  fiche('Gaëtan', 'Branchu', 'Lens'),
  fiche('Marius', 'Leroy', 'Lille'),
];

trouve(base[0], 'Solene') && trouve(base[2], 'ines') && trouve(base[3], 'gaetan')
  ? ok('on trouve « Solène » en tapant « Solene » : les accents ne comptent plus')
  : bad('la recherche reste sensible aux accents');

trouve(base[0], 'Solène') && trouve(base[1], 'DUBOIS') && trouve(base[4], 'lille')
  ? ok('et toujours par le nom, la ville, ou avec les accents')
  : bad('recherche ordinaire cassée');

!trouve(base[4], 'Thomas')
  ? ok('ce qui ne correspond pas ne correspond toujours pas')
  : bad('la recherche ramène n’importe qui');

// Le cas qui a déclenché tout ça : une lettre d'écart, et un écran vide.
presque(base, 'Antony').includes('Anthony')
  ? ok('« Antony » propose « Anthony » : une lettre d’écart, pas un silence')
  : bad('aucune suggestion pour une lettre manquante', JSON.stringify(presque(base, 'Antony')));

presque(base, 'Solenne').includes('Solène')
  ? ok('et « Solenne » propose « Solène »')
  : bad('suggestion manquante', JSON.stringify(presque(base, 'Solenne')));

presque(base, 'Marius').length === 0
  ? ok('rien n’est proposé quand la recherche trouve déjà')
  : bad('suggestions inutiles', JSON.stringify(presque(base, 'Marius')));

presque(base, 'Zoé').length === 0 && presque(base, 'ab').length === 0
  ? ok('et rien de farfelu : deux lettres ou un nom étranger ne proposent rien')
  : bad('suggestions farfelues', JSON.stringify(presque(base, 'Zoé')));

sansAccent('Mélodie Gaëtan Inès') === 'melodie gaetan ines'
  ? ok('la normalisation retire les accents sans toucher au reste')
  : bad('normalisation inattendue', sansAccent('Mélodie Gaëtan Inès'));

/* ---------------------------------------------------------------- */
section('3. L’âge affiché');

age('1994-03-02', new Date('2026-10-01').getTime()) === 32
  ? ok('un anniversaire déjà passé compte')
  : bad('âge faux', String(age('1994-03-02', new Date('2026-10-01').getTime())));

age('1994-12-25', new Date('2026-10-01').getTime()) === 31
  ? ok('un anniversaire à venir ne compte pas encore')
  : bad('âge arrondi au-dessus', String(age('1994-12-25', new Date('2026-10-01').getTime())));

age(null) === null && age('pas une date') === null
  ? ok('une date absente ou illisible ne devient pas un âge')
  : bad('une date illisible produit un âge');

/* ---------------------------------------------------------------- */
section('4. Le nom d’une manche');

rang(1) === '1er' && rang(2) === '2e' && rang(3) === '3e'
  ? ok('1er, 2e, 3e — et non « 1ème »')
  : bad('rang mal formé', [rang(1), rang(2), rang(3)].join(' '));

nomManche(1) === '1er crush time' && nomManche(3) === '3e crush time'
  ? ok('« 1er crush time » se dit à voix haute, « Crush time 1 » non')
  : bad('nom de manche inattendu', nomManche(1));

/* ---------------------------------------------------------------- */
section('5. Une manche se referme toute seule');

const { estOuverte, finPrevue } = await import(join(sortie, 'manches.js'));

const t = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

!estOuverte({ ouvert_at: null, ferme_at: null })
  ? ok('une manche jamais ouverte est fermée')
  : bad('une manche jamais ouverte se dit ouverte');

estOuverte({ ouvert_at: t(5), ferme_at: null })
  ? ok('ouverte il y a cinq minutes : encore ouverte')
  : bad('une manche récente est déjà close');

!estOuverte({ ouvert_at: t(16), ferme_at: null })
  ? ok('ouverte il y a seize minutes : close, même sans que personne l’ait refermée')
  : bad('une manche oubliée accepterait encore des likes');

!estOuverte({ ouvert_at: t(2), ferme_at: t(1) })
  ? ok('et l’hôte peut toujours abréger')
  : bad('la fermeture manuelle est ignorée');

estOuverte({ ouvert_at: t(20), ferme_at: null, duree_minutes: 30 })
  ? ok('une durée différente est respectée')
  : bad('duree_minutes ignorée');

// Le piège qui a coûté un crush time entier : « rounds.find(estOuverte) ».
// « find » passe l'index au deuxième argument, et la première manche
// recevait « maintenant = 0 » — une manche close depuis une heure se
// croyait ouverte, et cinquante personnes sont restées bloquées dessus
// avec leur like déjà donné. La fonction ne prend plus qu'un argument.
{
  const finie = { ouvert_at: t(60), ferme_at: null };
  const encours = { ouvert_at: t(3), ferme_at: null };
  [finie, encours].find(estOuverte) === encours
    ? ok('passée directement à « find », elle ne confond plus l’index avec l’heure')
    : bad('« find » rend une manche close : le second argument est revenu');

  estOuverte.length === 1
    ? ok('et elle ne prend qu’un argument, pour que ça ne puisse plus arriver')
    : bad('estOuverte accepte encore un second argument', String(estOuverte.length));
}

(() => {
  const fin = finPrevue({ ouvert_at: '2026-10-18T21:00:00.000Z', ferme_at: null });
  return fin && fin.toISOString() === '2026-10-18T21:15:00.000Z';
})()
  ? ok('la fin tombe quinze minutes après l’ouverture')
  : bad('fin mal calculée');

/* ---------------------------------------------------------------- */
section('6. Le CSV de la billetterie');

const virgules = lireCsv('Email,Prénom\nmarie@exemple.fr,Marie\njean@exemple.fr,Jean\n');
virgules.length === 2 && virgules[0]['Email'] === 'marie@exemple.fr'
  ? ok('un CSV ordinaire se lit')
  : bad('CSV simple mal lu', JSON.stringify(virgules));

const excel = lireCsv('﻿Email;Prénom\nmarie@exemple.fr;Marie\n');
excel.length === 1 && excel[0]['Email'] === 'marie@exemple.fr'
  ? ok('le point-virgule d’Excel français et son BOM invisible sont absorbés')
  : bad('export Excel mal lu', JSON.stringify(excel));

const costaud = lireCsv(
  'Email,Nom,Note\n' +
    'marie@exemple.fr,"Dupont, Marie","Elle a dit ""oui"""\n' +
    'jean@exemple.fr,"Martin\nJean",court\n',
);
costaud.length === 2 &&
costaud[0]['Nom'] === 'Dupont, Marie' &&
costaud[0]['Note'] === 'Elle a dit "oui"' &&
costaud[1]['Nom'] === 'Martin\nJean'
  ? ok('virgules, guillemets doublés et retours à la ligne dans un champ')
  : bad('CSV complexe mal lu', JSON.stringify(costaud));

const entetes = lireCsv('Adresse e-mail de l’acheteur,Participant - Prénom\nz@b.fr,Zoé\n')[0];
colonne(entetes, 'email', 'e-mail', 'mail') === 'z@b.fr'
  ? ok('la colonne email est retrouvée sous un en-tête inconnu')
  : bad('colonne email introuvable', JSON.stringify(entetes));

colonne(entetes, 'prenom', 'first name') === 'Zoé'
  ? ok('et le prénom aussi, accents compris')
  : bad('colonne prénom introuvable');

colonne(entetes, 'telephone') === null
  ? ok('une colonne absente ne renvoie pas n’importe quoi')
  : bad('colonne inventée');

lireCsv('').length === 0 && lireCsv('Email\n').length === 0
  ? ok('un fichier vide ou sans ligne ne casse rien')
  : bad('fichier vide mal géré');

section('7. Le lien WhatsApp');

lienWhatsApp('06 12 34 56 78') === 'https://wa.me/33612345678'
  ? ok('un numéro français tel qu’on l’écrit devient un lien international')
  : bad('numéro français mal traduit', String(lienWhatsApp('06 12 34 56 78')));

lienWhatsApp('+33 6 12 34 56 78') === 'https://wa.me/33612345678'
  ? ok('le « + » et les espaces s’effacent')
  : bad('format international mal traduit', String(lienWhatsApp('+33 6 12 34 56 78')));

lienWhatsApp('0033612345678') === 'https://wa.me/33612345678'
  ? ok('et le « 00 » composé à l’ancienne vaut le « + »')
  : bad('préfixe 00 mal traduit', String(lienWhatsApp('0033612345678')));

lienWhatsApp('+32 470 12 34 56') === 'https://wa.me/32470123456'
  ? ok('un numéro étranger garde son indicatif, on n’y touche pas')
  : bad('numéro belge abîmé', String(lienWhatsApp('+32 470 12 34 56')));

lienWhatsApp('12 34 56') === null && lienWhatsApp('') === null && lienWhatsApp(null) === null
  ? ok('et ce qui ne ressemble à rien ne donne pas de lien : mieux vaut pas de bouton qu’un inconnu')
  : bad('un numéro douteux a produit un lien', String(lienWhatsApp('12 34 56')));

section('8. L’heure de la soirée est l’heure de Lille');

// L'hôte saisit « 21:00 » dans un champ qui n'emporte aucun fuseau. Cette
// heure-là est celle du mur de la salle, et rien d'autre.
instantDepuisParis('2026-07-18T21:00') === '2026-07-18T19:00:00.000Z'
  ? ok('en été, 21 h à Lille font 19 h UTC')
  : bad('heure d’été mal convertie', String(instantDepuisParis('2026-07-18T21:00')));

instantDepuisParis('2026-01-17T21:00') === '2026-01-17T20:00:00.000Z'
  ? ok('en hiver, elles font 20 h UTC — le décalage suit la saison')
  : bad('heure d’hiver mal convertie', String(instantDepuisParis('2026-01-17T21:00')));

// La nuit où l'on recule les montres : le décalage trouvé sur l'instant de
// départ n'est plus celui qui s'applique une fois corrigé.
instantDepuisParis('2026-10-25T03:00') === '2026-10-25T02:00:00.000Z'
  ? ok('et la nuit du changement d’heure ne décale rien')
  : bad('bascule d’heure mal gérée', String(instantDepuisParis('2026-10-25T03:00')));

heureDeParis('2026-07-18T19:00:00.000Z') === '21:00'
  ? ok('et l’affichage refait le chemin inverse')
  : bad('affichage faux', heureDeParis('2026-07-18T19:00:00.000Z'));

// Le plus important : tout cela doit valoir depuis n'importe où. Le serveur
// d'hébergement tourne en UTC, le téléphone d'un invité peut être resté sur
// un autre fuseau, et l'heure annoncée reste celle de la salle.
const ailleurs = execFileSync(
  process.execPath,
  [
    '-e',
    `import('${join(sortie, 'crush-regles.js')}').then((m) => {
      console.log(JSON.stringify([
        m.instantDepuisParis('2026-07-18T21:00'),
        m.heureDeParis('2026-07-18T19:00:00.000Z'),
      ]));
    })`,
  ],
  { env: { ...process.env, TZ: 'America/New_York' }, encoding: 'utf8' },
).trim();

ailleurs === JSON.stringify(['2026-07-18T19:00:00.000Z', '21:00'])
  ? ok('depuis un fuseau à six heures de là, le résultat ne bouge pas d’une minute')
  : bad('le fuseau de la machine déteint encore sur l’heure', ailleurs);

section('9. Le questionnaire de fin de soirée');

{
  const { QUESTIONS, nettoyer, depouiller, reponsesVersCsv } = await import(
    join(sortie, 'questionnaire.js')
  );

  QUESTIONS.length === 15
    ? ok('les quinze questions du questionnaire papier sont là')
    : bad('nombre de questions inattendu', String(QUESTIONS.length));

  new Set(QUESTIONS.map((q) => q.id)).size === QUESTIONS.length
    ? ok('et chacune a son identifiant, sans doublon')
    : bad('deux questions partagent un identifiant');

  // Les réponses arrivent d'un navigateur : rien d'inventé ne doit entrer.
  const bricole = nettoyer({
    q01: 'excellente',
    q04: 'option_inventee',
    q14: 9,
    q15: '  Super soirée  ',
    question_inconnue: 'coucou',
  });
  bricole.q01 === 'excellente' && bricole.q14 === 9 && bricole.q15 === 'Super soirée'
    ? ok('ce qui est valide passe, et le texte est débarrassé de ses espaces')
    : bad('réponses valides mal reprises', JSON.stringify(bricole));
  bricole.q04 === undefined && bricole.question_inconnue === undefined
    ? ok('une option inventée et une question inconnue sont écartées en silence')
    : bad('des valeurs inventées sont entrées', JSON.stringify(bricole));

  // Trois cases au maximum : c'est écrit sur la feuille, la base doit le tenir.
  const trop = nettoyer({ q02: ['ambiance', 'rencontres', 'jeux', 'lieu', 'accueil'] });
  trop.q02.length === 3
    ? ok('« jusqu’à 3 réponses » est tenu côté serveur, pas seulement à l’écran')
    : bad('plus de trois cases acceptées', JSON.stringify(trop.q02));

  // « Rien de particulier » coché avec trois reproches ne veut rien dire.
  const contradictoire = nettoyer({ q03: ['musique', 'rien', 'lieu'] });
  JSON.stringify(contradictoire.q03) === JSON.stringify(['rien'])
    ? ok('et « Rien de particulier » annule les reproches cochés à côté')
    : bad('réponse contradictoire conservée', JSON.stringify(contradictoire.q03));

  // Une note hors barème, un doublon : rien ne doit passer.
  Object.keys(nettoyer({ q14: 42 })).length === 0 &&
  JSON.stringify(nettoyer({ q02: ['lieu', 'lieu'] }).q02) === JSON.stringify(['lieu'])
    ? ok('une note hors barème tombe, un doublon est réduit')
    : bad('note ou doublon mal filtrés');

  // Les champs rattachés ne valent que si leur option est cochée.
  const sansAutre = nettoyer({ q02: ['lieu'], q02_autre: 'le DJ' });
  const avecAutre = nettoyer({ q02: ['autre'], q02_autre: 'le DJ' });
  sansAutre.q02_autre === undefined && avecAutre.q02_autre === 'le DJ'
    ? ok('le « Autre » précisé n’est gardé que si la case Autre est cochée')
    : bad('précision mal rattachée', JSON.stringify([sansAutre, avecAutre]));

  const tranche = nettoyer({ q12: ['autre_tranche'], q12_tranche_de: 30, q12_tranche_a: 40 });
  tranche.q12_tranche_de === 30 && tranche.q12_tranche_a === 40
    ? ok('la tranche d’âge libre est gardée quand elle tient debout')
    : bad('tranche perdue', JSON.stringify(tranche));
  Object.keys(nettoyer({ q12: ['autre_tranche'], q12_tranche_de: 50, q12_tranche_a: 20 }))
    .filter((k) => k.startsWith('q12_tranche')).length === 0
    ? ok('et refusée quand elle est à l’envers')
    : bad('tranche incohérente acceptée');

  // Le dépouillement : c'est ce que l'hôte lit le lendemain matin.
  const lignes = [
    { prenom: 'Inès', envoyeA: '2026-10-18T23:00:00Z', reponses: nettoyer({ q01: 'excellente', q14: 10 }) },
    { prenom: 'Samir', envoyeA: '2026-10-18T23:05:00Z', reponses: nettoyer({ q01: 'excellente', q14: 8 }) },
    { prenom: 'Thomas', envoyeA: '2026-10-18T23:09:00Z', reponses: nettoyer({ q01: 'bien', q15: 'Le lieu était parfait' }) },
  ];
  const bilan = depouiller(lignes);
  const q01 = bilan.find((d) => d.question.id === 'q01');
  q01.comptes.find((c) => c.libelle === 'Excellente').nombre === 2
    ? ok('le dépouillement compte les réponses par option')
    : bad('comptes faux', JSON.stringify(q01.comptes));
  bilan.find((d) => d.question.id === 'q14').moyenne === 9
    ? ok('et fait la moyenne de la note de recommandation')
    : bad('moyenne fausse', String(bilan.find((d) => d.question.id === 'q14').moyenne));
  bilan.find((d) => d.question.id === 'q15').textes.includes('Le lieu était parfait')
    ? ok('les mots des gens sont rendus tels qu’ils les ont écrits')
    : bad('texte libre perdu');

  // Le CSV s'ouvre dans un tableur et se lit à l'œil.
  const csv = reponsesVersCsv(lignes);
  const [entete, premiere] = csv.split('\n');
  entete.startsWith('Prénom,Envoyé le,') && entete.includes('Globalement')
    ? ok('le CSV porte les intitulés en toutes lettres, pas les codes')
    : bad('en-tête du CSV illisible', entete.slice(0, 90));
  premiere.includes('Excellente') && !premiere.includes('excellente')
    ? ok('et les libellés des réponses aussi')
    : bad('le CSV rend les codes internes', premiere.slice(0, 90));

  // Une virgule dans un avis ne doit pas décaler les colonnes.
  const piege = reponsesVersCsv([
    { prenom: 'Zoé', envoyeA: 'x', reponses: nettoyer({ q15: 'Bien, mais bruyant' }) },
  ]);
  piege.includes('"Bien, mais bruyant"')
    ? ok('une virgule dans un commentaire ne décale pas les colonnes')
    : bad('échappement CSV manquant');
}

section('10. Le formulaire de matching sur mesure');

{
  const { CHAMPS, champsManquants, nettoyerMatching } = await import(join(sortie, 'matching.js'));

  new Set(CHAMPS.map((c) => c.nom)).size === CHAMPS.length
    ? ok('chaque champ a son nom, sans doublon')
    : bad('deux champs partagent un nom');

  // Sans consentement explicite, les données sensibles ne s'écrivent pas —
  // même si le navigateur les envoie. Une case décochée à l'écran ne
  // prouve rien côté serveur : c'est ici que la promesse se tient.
  const envoye = {
    sport: 'oui',
    origines: 'franco-marocaines',
    religionImportance: 'tres',
    personnalite: '  curieuse  ',
  };
  const sans = nettoyerMatching(envoye, false);
  sans.sport === 'oui' && sans.personnalite === 'curieuse'
    ? ok('les réponses ordinaires passent, et les textes sont nettoyés')
    : bad('réponses ordinaires perdues', JSON.stringify(sans));
  sans.origines === undefined && sans.religionImportance === undefined
    ? ok('sans consentement, origines et religion sont écartées côté serveur')
    : bad('des données sensibles sont entrées sans consentement', JSON.stringify(sans));

  const avec = nettoyerMatching(envoye, true);
  avec.origines === 'franco-marocaines' && avec.religionImportance === 'tres'
    ? ok('avec le consentement, elles sont gardées')
    : bad('données sensibles perdues malgré le consentement', JSON.stringify(avec));

  // « Aucune préférence » cochée avec trois origines ne veut rien dire.
  const contradictoire = nettoyerMatching(
    { originesRecherchees: ['europeenne', 'aucune', 'asiatique'] },
    true,
  );
  JSON.stringify(contradictoire.originesRecherchees) === JSON.stringify(['aucune'])
    ? ok('« aucune préférence » annule les cases cochées à côté')
    : bad('réponse contradictoire conservée', JSON.stringify(contradictoire));

  Object.keys(nettoyerMatching({ sport: 'parfois', champInvente: 'x' }, true)).length === 0
    ? ok('une option inventée et un champ inconnu tombent en silence')
    : bad('des valeurs inventées sont entrées');

  // « Si oui, lequel ? » n'apparaît qu'après un « oui ». Répondu puis
  // dédit — on revient sur « non » —, le texte reste dans le navigateur
  // et ne doit pas suivre : « un chat » sous « pas d'animal » se lirait
  // comme une réponse.
  const anime = nettoyerMatching({ animaux: 'oui', animauxLequel: 'Un chat' }, true);
  const dedit = nettoyerMatching({ animaux: 'non', animauxLequel: 'Un chat' }, true);
  anime.animauxLequel === 'Un chat' && dedit.animauxLequel === undefined
    ? ok('« si oui, lequel » ne suit que le « oui »')
    : bad('précision conditionnelle mal filtrée', JSON.stringify([anime, dedit]));

  // Le service est facultatif ; ses questions ne le sont pas. Un envoi
  // vide partait sans rien dire et n'apprenait rien à personne.
  champsManquants({}).length === CHAMPS.filter((c) => !c.siOption).length
    ? ok('un questionnaire vide manque de toutes ses questions')
    : bad('décompte des manques faux', String(champsManquants({}).length));

  // Une précision fermée n'est pas une question qui manque : elle n'est
  // pas posée.
  !champsManquants({ animaux: 'non' }).includes('animauxLequel') &&
  champsManquants({ animaux: 'oui' }).includes('animauxLequel')
    ? ok('et une précision ne manque que lorsqu’elle est posée')
    : bad('les précisions conditionnelles sont mal comptées');

  // Une case décochée laisse un tableau vide, et un texte effacé une
  // chaîne d'espaces : ni l'un ni l'autre n'est une réponse.
  champsManquants({ typeVoyage: [], destinations: '   ' }).includes('typeVoyage') &&
  champsManquants({ typeVoyage: [], destinations: '   ' }).includes('destinations')
    ? ok('un tableau vide et des espaces ne comptent pas pour des réponses')
    : bad('réponses vides acceptées comme remplies');

  const precise = nettoyerMatching(
    { typeVoyage: ['culturel', 'autre'], typeVoyageAutre: 'Plongée' },
    true,
  );
  const sansAutre = nettoyerMatching(
    { typeVoyage: ['culturel'], typeVoyageAutre: 'Plongée' },
    true,
  );
  precise.typeVoyageAutre === 'Plongée' && sansAutre.typeVoyageAutre === undefined
    ? ok('« autre, à préciser » suit la case cochée')
    : bad('précision de voyage mal filtrée', JSON.stringify([precise, sansAutre]));
}

section('11. Le modèle de configuration n’oublie personne');

// « .env.example » est ce qu'on copie pour démarrer, et ce qu'on relit pour
// remplir l'hébergeur. Une variable lue par le code mais absente du modèle
// ne manque à personne jusqu'au jour où elle manque à tout le monde : rien
// ne la réclame, et le réglage se découvre en panne.
{
  const { readFileSync, readdirSync, statSync } = await import('node:fs');

  const fichiers = [];
  const parcourir = (dossier) => {
    for (const entree of readdirSync(dossier)) {
      const chemin = join(dossier, entree);
      if (statSync(chemin).isDirectory()) parcourir(chemin);
      else if (/\.tsx?$/.test(entree)) fichiers.push(chemin);
    }
  };
  parcourir('src');

  const lues = new Set();
  for (const fichier of fichiers) {
    for (const trouve of readFileSync(fichier, 'utf8').matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
      lues.add(trouve[1]);
    }
  }

  // Ce que le modèle n'a pas à porter : NODE_ENV appartient à Next, et
  // DELAI_BIENVENUE_MINUTES n'est lu que pour honorer l'ancien nom de
  // DELAI_REPONSE_MINUTES — le documenter inviterait à s'en servir.
  const horsModele = new Set(['NODE_ENV', 'DELAI_BIENVENUE_MINUTES']);

  const modele = readFileSync('.env.example', 'utf8');
  // Commentée ou non : ce qui compte est que le nom soit écrit quelque
  // part, puisque certaines variables doivent rester absentes du fichier
  // pour garder leur valeur par défaut — une ligne vide les couperait.
  // Ce contrôle attrape donc l'oubli complet, pas la ligne mal placée.
  const oubliees = [...lues]
    .filter((v) => !horsModele.has(v))
    .filter((v) => !new RegExp(`^#?\\s*${v}=`, 'm').test(modele))
    .sort();

  oubliees.length === 0
    ? ok('toute variable lue par le code est nommée dans .env.example')
    : bad('variables absentes du modèle', oubliees.join(', '));
}

/* ---------------------------------------------------------------- */
section('12. Le délai de réponse par défaut');

{
  // Les suites de bout en bout fixent DELAI_REPONSE_MINUTES à 2 : le défaut
  // du code n'était donc vérifié nulle part, et c'est lui qui s'applique si
  // la variable manque en production.
  const { env } = await import(join(sortie, 'env.js'));

  const avant = process.env.DELAI_REPONSE_MINUTES;
  const avantAncien = process.env.DELAI_BIENVENUE_MINUTES;
  delete process.env.DELAI_REPONSE_MINUTES;
  delete process.env.DELAI_BIENVENUE_MINUTES;

  env.delaiReponseMinutes() === 25
    ? ok('sans variable, la bienvenue part 25 minutes après la validation')
    : bad('défaut inattendu', String(env.delaiReponseMinutes()));

  process.env.DELAI_REPONSE_MINUTES = '40';
  env.delaiReponseMinutes() === 40
    ? ok('et la variable reprend la main quand elle est posée')
    : bad('la variable est ignorée', String(env.delaiReponseMinutes()));

  // Resend refuse de programmer au-delà de 30 jours : on plafonne plutôt
  // que de laisser partir une demande qu'il rejettera.
  process.env.DELAI_REPONSE_MINUTES = String(60 * 24 * 60);
  env.delaiReponseMinutes() === 30 * 24 * 60
    ? ok('au-delà de 30 jours, le délai est ramené à la limite de Resend')
    : bad('pas de plafond', String(env.delaiReponseMinutes()));

  if (avant === undefined) delete process.env.DELAI_REPONSE_MINUTES;
  else process.env.DELAI_REPONSE_MINUTES = avant;
  if (avantAncien !== undefined) process.env.DELAI_BIENVENUE_MINUTES = avantAncien;
}

/* ---------------------------------------------------------------- */
section('13. Les tranches d’âge d’une soirée');

{
  // --- Lire et écrire une tranche ---------------------------------
  const b = bornes('25_35');
  b && b.min === 25 && b.max === 35
    ? ok('« 25_35 » se lit comme deux bornes incluses')
    : bad('bornes mal lues', JSON.stringify(b));

  // Une tranche à l'envers passe la forme mais ne veut rien dire : la
  // laisser passer rangerait silencieusement personne.
  bornes('35_25') === null && bornes('17_25') === null && bornes('n’importe') === null
    ? ok('une tranche à l’envers, trop jeune ou informe est refusée')
    : bad('une tranche absurde est acceptée');

  trancheDepuisBornes(26, 36) === '26_36' && trancheDepuisBornes(36, 26) === null
    ? ok('deux âges se réécrivent en tranche, et pas dans le mauvais sens')
    : bad('réécriture fautive', String(trancheDepuisBornes(26, 36)));

  // La même écriture que le formulaire : une soirée et une candidature
  // doivent se lire pareil à l'écran.
  trancheLisible('25_35') === '25 - 35 ans' && trancheLisible('sais_pas') === 'sans préférence'
    ? ok('une tranche s’affiche comme dans le formulaire')
    : bad('affichage inattendu', trancheLisible('25_35'));

  // --- Remettre dans l'ordre --------------------------------------
  JSON.stringify(ordonner(['44_55', '18_25', '25_35', '25_35', 'sais_pas', 'bidon'])) ===
  JSON.stringify(['18_25', '25_35', '44_55'])
    ? ok('les tranches se rangent par âge, doublons et valeurs douteuses écartés')
    : bad('ordre inattendu', JSON.stringify(ordonner(['44_55', '18_25', '25_35', '25_35'])));

  const env1 = enveloppe(['25_35', '44_55']);
  env1 && env1.min === 25 && env1.max === 55
    ? ok('l’écart annoncé couvre toutes les tranches réunies')
    : bad('enveloppe fautive', JSON.stringify(env1));

  enveloppe([]) === null ? ok('aucune tranche, aucun écart') : bad('enveloppe sortie de rien');
}

{
  // --- L'âge au soir de la soirée, pas celui d'aujourd'hui --------
  // On compose des semaines avant : quelqu'un qui a 34 ans aujourd'hui
  // peut en avoir 35 le soir même, et changer de colonne.
  ageAu('1991-03-17', '2026-03-16') === 34 && ageAu('1991-03-17', '2026-03-17') === 35
    ? ok('l’âge se compte au soir de la soirée, la veille d’un anniversaire comme le jour même')
    : bad('âge mal compté', String(ageAu('1991-03-17', '2026-03-16')));

  // Quatre ans de décalage : le calcul en millisecondes se trompe ici.
  ageAu('1992-02-29', '2026-02-28') === 33
    ? ok('un 29 février ne décale pas l’âge')
    : bad('29 février mal compté', String(ageAu('1992-02-29', '2026-02-28')));

  ageAu(null, '2026-03-17') === null && ageAu('', '2026-03-17') === null
    ? ok('sans date de naissance, pas d’âge inventé')
    : bad('un âge est sorti de nulle part');
}

{
  // --- Le classement automatique ----------------------------------
  const soiree = ['25_35', '34_45'];

  classer({ age: 28 }, soiree).tranche === '25_35' &&
  classer({ age: 41 }, soiree).tranche === '34_45'
    ? ok('un âge sans ambiguïté tombe dans sa tranche')
    : bad('classement fautif', JSON.stringify(classer({ age: 28 }, soiree)));

  // 34 et 35 ans appartiennent aux deux tranches : le chevauchement est
  // voulu, et c'est la réponse de la personne qui décide.
  const demande = classer({ age: 34, declarees: ['34_45'] }, soiree);
  demande.tranche === '34_45' && demande.motif === 'declaree'
    ? ok('à 34 ans, la soirée que la personne a demandée l’emporte')
    : bad('la réponse de la personne est ignorée', JSON.stringify(demande));

  // Rien de demandé : le plus près du centre, pour ne pas faire de
  // quelqu'un le plus jeune de onze ans d'une table.
  const sansRien = classer({ age: 34 }, soiree);
  sansRien.tranche === '25_35' && sansRien.motif === 'age'
    ? ok('sans réponse, c’est la tranche dont on est le plus près du centre')
    : bad('rangement au hasard', JSON.stringify(sansRien));

  // L'âge décide, et lui seul : une réponse ne met pas quelqu'un de 41
  // ans à la table des 25-35.
  classer({ age: 41, declarees: ['25_35'] }, soiree).tranche === '34_45'
    ? ok('une réponse ne peut pas contredire l’âge')
    : bad('un âge hors tranche a suivi la réponse');

  classer({ age: 19 }, soiree).motif === 'hors'
    ? ok('un âge hors de toutes les tranches est signalé, pas rangé de force')
    : bad('un âge hors tranche a été rangé quand même');

  classer({ age: null }, soiree).motif === 'inconnu'
    ? ok('un âge inconnu se dit, plutôt que de se deviner')
    : bad('un âge inconnu a été rangé');

  classer({ age: 30 }, []).motif === 'sans_tranche'
    ? ok('une soirée sans tranche ne range personne')
    : bad('rangement dans une soirée sans tranche');

  // --- Le déplacement à la main -----------------------------------
  const force = classer({ age: 28, forcee: '34_45' }, soiree);
  force.tranche === '34_45' && force.motif === 'forcee'
    ? ok('un déplacement à la main passe avant le calcul')
    : bad('le déplacement à la main est perdu', JSON.stringify(force));

  // La tranche a disparu de la soirée : le choix ne veut plus rien dire.
  classer({ age: 28, forcee: '54_67' }, soiree).tranche === '25_35'
    ? ok('un déplacement vers une tranche retirée rend la main au calcul')
    : bad('un rangement périmé a été gardé');
}

{
  // --- Les colonnes de l'écran ------------------------------------
  const soiree = ['34_45', '18_25'];
  const gens = [
    { nom: 'Jeune', age: 20 },
    { nom: 'Pile', age: 40 },
    { nom: 'Trop âgé', age: 60 },
    { nom: 'Sans âge', age: null },
  ];
  const cases = ranger(gens, soiree, (g) => ({ age: g.age }));

  JSON.stringify(cases.map((c) => c.cle)) ===
  JSON.stringify(['18_25', '34_45', 'hors', 'inconnu'])
    ? ok('les colonnes vont de la plus jeune à la plus âgée, les deux cas à la main ensuite')
    : bad('colonnes dans le désordre', JSON.stringify(cases.map((c) => c.cle)));

  cases[0].gens.length === 1 && cases[2].gens[0].nom === 'Trop âgé' && cases[3].gens.length === 1
    ? ok('personne ne disparaît : hors tranche et âge inconnu restent à l’écran')
    : bad('des participants ont disparu', JSON.stringify(cases.map((c) => c.gens.length)));

  // Une tranche annoncée où personne ne s'est inscrit est une
  // information, pas un vide à masquer.
  const vides = ranger([], ['25_35', '44_55'], () => ({ age: null }));
  vides.length === 2 && vides.every((c) => c.gens.length === 0)
    ? ok('une tranche annoncée reste affichée, même vide')
    : bad('une tranche vide a été masquée', JSON.stringify(vides.map((c) => c.cle)));

  // Sans tranche, une seule case : la soirée ne se découpe pas.
  const dUnSeulTenant = ranger(gens, [], (g) => ({ age: g.age }));
  dUnSeulTenant.length === 1 && dUnSeulTenant[0].gens.length === 4
    ? ok('sans tranche, les participants s’affichent d’un seul tenant')
    : bad('découpage inattendu', JSON.stringify(dUnSeulTenant.map((c) => c.cle)));
}

/* ---------------------------------------------------------------- */
section('14. Lire un fichier de participants');

{
  // Le cas courant : une colonne d'adresses, et rien d'autre à exiger.
  const simple = lireLesAttendus('Email\nmarie@exemple.fr\njean@exemple.fr\n');
  simple.length === 2 && simple[0].email === 'marie@exemple.fr'
    ? ok('une colonne d’adresses suffit')
    : bad('adresses non lues', JSON.stringify(simple));

  // On ne connaît pas le nom que la billetterie donnera à la colonne.
  const billetterie = lireLesAttendus(
    'Adresse e-mail de l’acheteur;Participant - Prénom;Nom\nZOE@Exemple.FR;Zoé;Martin\n',
  );
  billetterie[0]?.email === 'zoe@exemple.fr' && billetterie[0]?.first_name === 'Zoé'
    ? ok('l’en-tête est reconnu au mot qu’il contient, et l’adresse ramenée en minuscules')
    : bad('en-tête non reconnu', JSON.stringify(billetterie));

  // Deux billets d'un même compte ne font pas deux participants.
  const doublon = lireLesAttendus('Email\nmarie@exemple.fr\nMARIE@exemple.fr\n');
  doublon.length === 1
    ? ok('une adresse qui revient ne compte qu’une fois')
    : bad('doublon conservé', String(doublon.length));

  // Un export porte souvent une colonne « adresse » qui est l'adresse
  // postale : sans arobase, ce n'est pas une adresse email.
  const postale = lireLesAttendus('Nom,Adresse\nMartin,"12 rue Nationale, Lille"\n');
  postale.length === 0
    ? ok('une adresse postale n’est pas prise pour une adresse email')
    : bad('une adresse postale a été lue comme un email', JSON.stringify(postale));

  // Une date de naissance sert aux adresses qu'on ne connaît pas encore.
  const dates = lireLesAttendus(
    'Email;Date de naissance\na@x.fr;17/03/1991\nb@x.fr;1985-12-01\nc@x.fr;n’importe\n',
  );
  dates[0].birth_date === '1991-03-17' &&
  dates[1].birth_date === '1985-12-01' &&
  dates[2].birth_date === null
    ? ok('une date de naissance se lit à la française comme à l’anglaise, et rien d’autre')
    : bad('dates mal lues', JSON.stringify(dates.map((d) => d.birth_date)));

  // Certains exports ne donnent qu'un âge.
  const ages = lireLesAttendus('Email,Age\na@x.fr,34\nb@x.fr,12\nc@x.fr,trente\n');
  ages[0].age_saisi === 34 && ages[1].age_saisi === null && ages[2].age_saisi === null
    ? ok('un âge seul est repris, un âge impossible est écarté')
    : bad('âges mal lus', JSON.stringify(ages.map((a) => a.age_saisi)));

  lireLesAttendus('').length === 0 && lireLesAttendus('Nom\nMartin\n').length === 0
    ? ok('un fichier vide ou sans adresse ne ramène rien')
    : bad('un fichier sans adresse a ramené quelque chose');
}

/* ---------------------------------------------------------------- */
section('15. Des listes d’identifiants qui tiennent dans une URL');

{
  // Cinq cent dix-huit candidatures ont suffi à faire tomber la page des
  // participants : la liste des identifiants faisait dix-neuf kilo-octets
  // d'URL, et « fetch » de Node refuse au-delà de seize. Le test porte sur
  // la longueur du texte, puisque c'est elle que la limite compte.
  const uuid = (n) => `${String(n).padStart(8, '0')}-aaaa-bbbb-cccc-dddddddddddd`;
  const cinqCentDixHuit = Array.from({ length: 518 }, (_, i) => uuid(i));

  const lots = paquets(cinqCentDixHuit);
  const toutes = lots.flat();

  lots.length > 1
    ? ok(`cinq cent dix-huit identifiants se découpent (${lots.length} paquets)`)
    : bad('cinq cent dix-huit identifiants tiennent en un seul paquet');

  lots.every((lot) => lot.join(',').length + 90 < 16000)
    ? ok('aucun paquet n’approche la limite des seize kilo-octets')
    : bad('un paquet dépasse la limite', JSON.stringify(lots.map((l) => l.join(',').length)));

  toutes.length === 518 && new Set(toutes).size === 518
    ? ok('découper ne perd ni ne duplique personne')
    : bad('des identifiants manquent après découpage', String(toutes.length));

  JSON.stringify(toutes) === JSON.stringify(cinqCentDixHuit)
    ? ok('l’ordre est celui qu’on a donné')
    : bad('l’ordre a changé au découpage');

  // Quatre cents tenaient, cinq cents non : le seuil se franchit en
  // grandissant, donc une liste courte ne doit pas changer de forme.
  const courte = paquets([uuid(1), uuid(2), uuid(3)]);
  courte.length === 1 && courte[0].length === 3
    ? ok('une liste courte part en une requête, comme avant')
    : bad('une liste courte a été découpée', JSON.stringify(courte));

  paquets([]).length === 0 && paquets(['', 'a', '', 'a']).flat().join(',') === 'a'
    ? ok('le vide et les doublons sont écartés')
    : bad('le vide ou les doublons passent', JSON.stringify(paquets(['', 'a', '', 'a'])));

  // Une adresse email est deux fois plus longue qu'un UUID : le découpage
  // doit compter des caractères, pas des éléments.
  const longues = Array.from({ length: 300 }, (_, i) => `prenom.nom.numero${i}@un-fournisseur-tres-long.example.com`);
  paquets(longues).every((lot) => lot.join(',').length < 6500)
    ? ok('des adresses longues se découpent plus tôt que des identifiants')
    : bad('un paquet d’adresses dépasse le budget');

  const enorme = 'x'.repeat(9000);
  const seul = paquets([enorme, uuid(1)]);
  seul.length === 2 && seul[0][0] === enorme
    ? ok('une valeur plus longue que le budget part seule, sans être tronquée')
    : bad('une valeur énorme a été mal rangée', JSON.stringify(seul.map((l) => l.length)));
}

/* ---------------------------------------------------------------- */
section('16. Nommer la panne, et non la supposer');

{
  // L'alerte disait « exécute la migration 28 » alors que la migration
  // était passée : la base n'avait simplement pas répondu. Les deux
  // n'appellent pas le même geste, donc on ne les confond plus.
  diagnostic(new Error('relation "public.lil_soiree_participants" does not exist')).genre ===
  'migration'
    ? ok('une table absente est reconnue comme une migration à passer')
    : bad('une table absente n’est pas reconnue');

  diagnostic(new Error('TypeError: fetch failed')).genre === 'injoignable'
    ? ok('« fetch failed » est une base injoignable, pas une migration')
    : bad('« fetch failed » mal classé');

  // La vraie cause vit sous deux couches : c'est elle qu'on veut lire la
  // prochaine fois.
  const sous = new Error('fetch failed');
  sous.cause = Object.assign(new Error('Headers Overflow Error'), {
    code: 'UND_ERR_HEADERS_OVERFLOW',
  });
  const vu = diagnostic(sous);
  vu.genre === 'injoignable' && /UND_ERR_HEADERS_OVERFLOW/.test(vu.detail)
    ? ok('la cause enterrée remonte jusqu’au détail affiché')
    : bad('la cause enterrée est perdue', vu.detail);

  const dns = new Error('fetch failed');
  dns.cause = Object.assign(new Error('getaddrinfo ENOTFOUND'), {
    code: 'ENOTFOUND',
    hostname: 'exemple.supabase.co',
  });
  /hostname=exemple\.supabase\.co/.test(diagnostic(dns).detail)
    ? ok('le détail dit quel hôte n’a pas répondu')
    : bad('l’hôte manque au détail', diagnostic(dns).detail);

  diagnostic(new Error('new row violates row-level security policy')).genre === 'autre'
    ? ok('ce qui n’est ni l’un ni l’autre ne se déguise pas')
    : bad('une erreur quelconque a été rangée de force');

  // Une chaîne qui se mord la queue ne doit pas tourner sans fin.
  const boucle = new Error('premier');
  const second = new Error('second');
  boucle.cause = second;
  second.cause = boucle;
  diagnostic(boucle).detail.includes('second')
    ? ok('une chaîne circulaire se déplie sans tourner en rond')
    : bad('la chaîne circulaire a mal fini');
}

/* ---------------------------------------------------------------- */
rmSync(sortie, { recursive: true, force: true });
console.log(
  '\n' +
    (failures.length === 0
      ? '\x1b[32mTout est vert.\x1b[0m'
      : `\x1b[31m${failures.length} échec(s) :\x1b[0m ` + failures.join(' | ')),
);
process.exit(failures.length === 0 ? 0 : 1);
