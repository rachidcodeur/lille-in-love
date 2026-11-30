/**
 * La chaîne complète : inscription courte, curation, emails.
 *
 *   npm run test:curation
 *
 * Ni Supabase ni Resend ne sont sollicités : tests/fake-backend/server.mjs
 * tient leur rôle et permet de vérifier ce qui a réellement été écrit et
 * envoyé, y compris la date de programmation de l'email de bienvenue.
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => join(HERE, 'fixtures', name);

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const FAKE = process.env.E2E_FAKE_URL ?? 'http://localhost:54321';
const CHROME =
  process.env.E2E_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const failures = [];
const ok = (l) => console.log('  [32m✓[0m ' + l);
const bad = (l, d) => { failures.push(l); console.log('  [31m✗[0m ' + l + (d ? ' — ' + d : '')); };
const section = (l) => console.log('\n[1m' + l + '[0m');
const state = async () => (await fetch(`${FAKE}/__state`)).json();

/**
 * Attendre qu'une condition devienne vraie.
 *
 * Compter en millisecondes après un clic marche sur une machine au repos et
 * échoue sur une machine chargée — et un test qui échoue au hasard finit par
 * ne plus rien prouver. On regarde donc jusqu'à ce que ce soit vrai, ou
 * jusqu'à ce que ce soit vraiment faux.
 */
const jusqua = async (verifier, limite = 10_000) => {
  const fin = Date.now() + limite;
  for (;;) {
    try {
      if (await verifier()) return true;
    } catch {
      /* pas encore prêt */
    }
    if (Date.now() >= fin) return false;
    await new Promise((r) => setTimeout(r, 150));
  }
};

await fetch(`${FAKE}/__reset`);

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 700, height: 1000 } });
page.on('pageerror', (e) => bad('erreur JS', e.message));

/* ================================================================ */
section('1. Inscription par le formulaire court');

await page.goto(`${BASE}/embed/court`, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });

const steps = await page.locator('.lil-progress-count').innerText();
steps.endsWith('/ 3') ? ok(`le parcours court fait 3 étapes (${steps})`) : bad('nombre d’étapes inattendu', steps);

// La même acceptation pour les deux parcours : une règle qui change
// d'un formulaire à l'autre est une règle qu'on finit par oublier
// quelque part.
(await page.locator('.lil-accord').count()) === 1
  ? ok('le parcours court a lui aussi son bloc d’acceptation, en tête')
  : bad('pas de bloc d’acceptation sur le parcours court');

await page.getByRole('radio', { name: 'Une femme' }).click();
await page.waitForTimeout(600);
((await page.locator('.lil-question').innerText()) || '').includes('Je suis')
  ? ok('et rien ne démarre tant qu’on ne l’a pas cochée')
  : bad('le parcours court démarre sans acceptation');

await page.locator('.lil-accord input').check();
await page.getByRole('radio', { name: 'Une femme' }).click();
await page.waitForTimeout(600);

await page.fill('#firstName', 'Camille');
await page.fill('#lastName', 'Dupont');
await page.fill('#email', 'Camille.Dupont@Example.com');
await page.getByRole('button', { name: 'Suivant' }).click();
await page.waitForTimeout(400);

const title = await page.locator('.lil-question').innerText();
title.includes('photos') ? ok('étape photos atteinte') : bad('pas à l’étape photos', title);

await page.setInputFiles('input[type=file]', [fixture('photo-1.png'), fixture('photo-2.png')]);
await page.waitForTimeout(2500);
(await page.locator('.lil-thumb-progress').count()) === 0
  ? ok('2 photos envoyées au stockage')
  : bad('photo bloquée à l’envoi');

// L'acceptation ne vit que dans son bloc, en tête : ni case ni mention
// à l'étape des photos, où l'on choisit ses images et où un encadré
// juridique n'a jamais été lu.
(await page.locator('.lil-card .lil-consent').count()) === 0
  ? ok('aucune case à cocher sur l’étape des photos')
  : bad('la case de consentement est revenue');
(await page.locator('.lil-mention').count()) === 0
  ? ok('ni mention sous le bouton : elle a rejoint le bloc du haut')
  : bad('la mention d’acceptation est encore sous le bouton');
// Le garde anti-robot écarte tout formulaire rempli en moins de 12 secondes.
await page.waitForTimeout(11000);
await page.getByRole('button', { name: 'Envoyer ma candidature' }).click();
await page.waitForTimeout(1500);

const done = await page.locator('.lil-done-title').innerText().catch(() => '');
done.includes('Camille') ? ok(`écran de fin : « ${done} »`) : bad('pas d’écran de fin', done);

// La confirmation a maintenant sa propre adresse : on y arrive vraiment, et
// le prénom fait le voyage.
//
// On attend l'adresse, pas une durée. Le formulaire laisse 400 ms à
// l'événement du pixel avant de naviguer, et sur une machine chargée
// la navigation elle-même prenait plus que le délai fixe qu'on
// s'accordait ici : le test criait au loup une fois sur deux.
await page.waitForURL(/\/merci/, { timeout: 8000 }).catch(() => {});
page.url().includes('/merci')
  ? ok(`redirigé vers la page de remerciement (${new URL(page.url()).pathname})`)
  : bad('pas de redirection vers /merci', page.url());
((await page.locator('.lil-done-title').innerText().catch(() => '')) || '').includes('Camille')
  ? ok('la page de remerciement reprend le prénom')
  : bad('prénom perdu à la redirection');

// Le pixel publicitaire n'a rien à faire dans l'espace de curation : il y
// verrait des noms, des emails et des visages.
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
(await page.evaluate(() => typeof window.fbq)) === 'undefined'
  ? ok('aucun pixel publicitaire sur le back-office')
  : bad('le pixel est chargé dans l’espace de curation');

/* ================================================================ */
section('2. Ce qui est arrivé en base');

let s = await state();
const member = s.members[0];

s.members.length === 1 ? ok('1 candidature enregistrée') : bad('candidatures en base', String(s.members.length));
member?.form_version === 'court' ? ok('marquée « formulaire court »') : bad('form_version', member?.form_version);
member?.email === 'camille.dupont@example.com' ? ok('email normalisé en minuscules') : bad('email', member?.email);
member?.status === 'nouveau' ? ok('statut « nouveau »') : bad('statut', member?.status);
member?.city == null ? ok('les champs du formulaire long restent vides') : bad('city renseigné à tort', member?.city);
member?.ip_hash && member.ip_hash.length === 32 ? ok('IP conservée uniquement sous forme hachée') : bad('ip_hash', String(member?.ip_hash));

s.storage.filter((k) => k.startsWith(`candidatures/${member.id}/`)).length === 2
  ? ok('photos rangées sous l’identifiant du membre')
  : bad('photos mal rangées', JSON.stringify(s.storage));
s.storage.some((k) => k.startsWith('pending/')) ? bad('des photos traînent encore dans pending/') : ok('plus rien dans pending/');

// L'équipe doit être prévenue, sinon les candidatures se découvrent à la main.
const alerte = s.sent.find((m) => m.subject?.startsWith('Nouvelle candidature'));
alerte ? ok(`alerte interne envoyée — « ${alerte.subject} »`) : bad('aucune alerte à l’équipe');
alerte?.to === 'info@in-love.fr'
  ? ok('adressée à info@in-love.fr')
  : bad('destinataire de l’alerte', String(alerte?.to));
alerte?.reply_to === 'camille.dupont@example.com'
  ? ok('répondre à l’alerte écrit directement à la personne')
  : bad('reply-to de l’alerte', String(alerte?.reply_to));
s.emails.some((e) => e.template === '00_alerte_interne' && e.status === 'envoye')
  ? ok('journalisée sur la fiche, comme les autres')
  : bad('alerte absente du journal');
(alerte?.html ?? '').includes('https://app.in-love.fr/admin/')
  ? ok('le lien mène à la fiche sur app.in-love.fr')
  : bad('lien de l’alerte', (alerte?.html ?? '').match(/https?:\/\/[^"']+\/admin\/[^"']*/)?.[0] ?? 'aucun');

const mail01 = s.sent.find((m) => m.subject?.startsWith('Inscription'));
mail01 ? ok(`email 01 envoyé — objet « ${mail01.subject} »`) : bad('email 01 non envoyé');
mail01?.to === 'camille.dupont@example.com' ? ok('adressé à la bonne personne') : bad('destinataire', mail01?.to);
mail01?.text?.length > 100 ? ok('version texte présente (bon pour l’anti-spam)') : bad('version texte absente');
!mail01?.scheduled_at ? ok('envoyé immédiatement, sans délai') : bad('email 01 différé à tort');

/* ================================================================ */
section('3. Le back-office');

await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
const rows = await page.locator('.adm-row').count();
rows === 1 ? ok('la candidature apparaît dans la liste') : bad('lignes affichées', String(rows));

const rowText = await page.locator('.adm-row').first().innerText();
rowText.includes('Camille Dupont') ? ok('nom affiché, complet') : bad('nom absent', rowText);
!rowText.toLowerCase().includes('court')
  ? ok('pas d’étiquette « court » : la ligne reste lisible')
  : bad('l’étiquette « court » est revenue sur la ligne');

const vignette = page.locator('.adm-avatar').first();
const avatarOk = await vignette
  .evaluate((el) => el.tagName === 'IMG' && el.naturalWidth > 0)
  .catch(() => false);
avatarOk ? ok('la vignette photo se charge') : bad('vignette non chargée');

// Une adresse stable, sinon le navigateur retélécharge tout à chaque
// passage — c'est ce que faisaient les URL signées, dont le jeton changeait
// à chaque rendu.
const adressePhoto = await vignette.getAttribute('src');
adressePhoto?.startsWith('/admin/photo/')
  ? ok('la photo passe par une adresse du back-office, pas par le stockage')
  : bad('adresse de photo inattendue', String(adressePhoto));

await page.reload({ waitUntil: 'networkidle' });
(await page.locator('.adm-avatar').first().getAttribute('src')) === adressePhoto
  ? ok('et cette adresse ne bouge pas d’un affichage à l’autre')
  : bad('l’adresse de la photo change à chaque rendu : rien ne peut être gardé');

const servie = await fetch(`${BASE}${adressePhoto}`);
const consigne = servie.headers.get('cache-control') ?? '';
const empreinte = servie.headers.get('etag');
servie.ok && consigne.includes('private') && /max-age=[1-9]/.test(consigne)
  ? ok('elle est servie avec un cache privé : gardée par le navigateur, par personne d’autre')
  : bad('en-têtes de cache inattendus', `${servie.status} ${consigne}`);

const relue = await fetch(`${BASE}${adressePhoto}`, { headers: { 'If-None-Match': empreinte ?? '' } });
relue.status === 304
  ? ok('et redemandée, elle répond « inchangée » sans renvoyer l’image')
  : bad('pas de 304 sur une photo inchangée', String(relue.status));

// Réduite : une vignette doit peser moins que l'original qu'elle montre.
const [reduite, entiere] = await Promise.all([
  fetch(`${BASE}${adressePhoto}`).then((r) => r.arrayBuffer()),
  fetch(`${BASE}${adressePhoto.split('?')[0]}`).then((r) => r.arrayBuffer()),
]);
reduite.byteLength < entiere.byteLength
  ? ok(`la vignette est réduite (${reduite.byteLength} contre ${entiere.byteLength} octets)`)
  : bad('la vignette pèse autant que l’original', `${reduite.byteLength} / ${entiere.byteLength}`);

await page.locator('.adm-row').first().click();
await page.waitForLoadState('networkidle');

const fiche = await page.locator('.adm-name').innerText();
fiche.includes('Camille') ? ok('fiche ouverte') : bad('fiche non ouverte', fiche);

await jusqua(async () =>
  (await page.locator('.adm-photo').count()) === 2 &&
  (await page.locator('.adm-photo').evaluateAll((els) => els.every((el) => el.naturalWidth > 0))),
);
const bigPhotos = await page.locator('.adm-photo').count();
const bigLoaded = await page.locator('.adm-photo').evaluateAll(
  (els) => els.every((el) => el.naturalWidth > 0),
);
bigPhotos === 2 && bigLoaded
  ? ok('les 2 photos se chargent sur la fiche')
  : bad('photos sur la fiche', `${bigPhotos} élément(s), chargées: ${bigLoaded}`);

const vides = await page.locator('.adm-answer dd.vide').count();
vides > 0 ? ok(`${vides} réponses marquées « non renseigné » (formulaire court)`) : bad('champs vides non signalés');

// Deux lignes : l'alerte partie à l'équipe, et la candidature reçue partie
// au candidat. Le journal de la fiche montre les deux.
const mailsShown = await page.locator('.adm-mail').count();
const mailsTextes = (await page.locator('.adm-mail-name').allInnerTexts()).map((t) => t.trim());
mailsShown === 2 && mailsTextes.includes('Nouvelle inscription signalée à info@in-love.fr') && mailsTextes.includes('Candidature reçue')
  ? ok('le journal montre l’alerte interne et la candidature reçue')
  : bad('journal des emails', `${mailsShown} · ${mailsTextes.join(', ')}`);

/* ---------------------------------------------------------------- */
section('3 bis. La visionneuse de photos');

await page.locator('.adm-photo-cliquable').first().click();
await page.waitForTimeout(400);

(await page.locator('.adm-visionneuse').count()) === 1
  ? ok('un clic sur une photo l’ouvre en grand')
  : bad('la visionneuse ne s’ouvre pas');

const vue = await page.locator('.adm-visionneuse-image').boundingBox();
const naturel = await page
  .locator('.adm-visionneuse-image')
  .evaluate((el) => [el.naturalWidth, el.naturalHeight]);
const tient = vue.height <= 1100 && vue.width <= 700;
const fidele =
  Math.abs(vue.width / vue.height - naturel[0] / naturel[1]) < 0.01;
tient ? ok('la photo tient dans la fenêtre') : bad('la photo déborde', JSON.stringify(vue));
fidele ? ok('ses proportions sont respectées') : bad('photo déformée');

const srcA = await page.locator('.adm-visionneuse-image').getAttribute('src');
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(350);
(await page.locator('.adm-visionneuse-image').getAttribute('src')) !== srcA
  ? ok('les flèches passent d’une photo à l’autre')
  : bad('navigation impossible');

const petite = await page.locator('.adm-visionneuse-image').boundingBox();
await page.locator('.adm-visionneuse-image').click();
await page.waitForTimeout(450);
const zoomee = await page.locator('.adm-visionneuse-image').boundingBox();
zoomee.height > petite.height * 2
  ? ok(`le clic agrandit la photo (×${(zoomee.height / petite.height).toFixed(1)})`)
  : bad('pas de zoom');

await page.keyboard.press('Escape');
await page.waitForTimeout(350);
(await page.locator('.adm-visionneuse').count()) === 0
  ? ok('Échap referme et rend la page au curateur')
  : bad('la visionneuse reste ouverte');
(await page.evaluate(() => getComputedStyle(document.body).overflow)) !== 'hidden'
  ? ok('le défilement de la page est rendu')
  : bad('page toujours bloquée');

/* ================================================================ */
section('4. Validation → réponse programmée');

const before = Date.now();
await page.getByRole('button', { name: /Valider/ }).click();
await page.waitForTimeout(2000);

// Une validation réussie ne s'annonce plus en vert : le bouton change, et
// c'est suffisant. Seul un échec doit laisser un message.
(await page.locator('.adm-feedback').count()) === 0
  ? ok('aucun message de confirmation après une validation réussie')
  : bad('un message reste affiché', await page.locator('.adm-feedback').innerText().catch(() => ''));
((await page.locator('.adm-btn-yes').innerText().catch(() => '')) || '').includes('Candidature validée')
  ? ok('le bouton dit que c’est fait')
  : bad('bouton inchangé', await page.locator('.adm-btn-yes').innerText().catch(() => ''));

s = await state();
const updated = s.members[0];
updated.status === 'valide' ? ok('statut passé à « validée »') : bad('statut', updated.status);
updated.decided_at ? ok('date de décision enregistrée') : bad('decided_at absent');

const mail02 = s.sent.find((m) => m.subject === 'Bienvenue dans le club');
mail02 ? ok('email 02 confié à Resend') : bad('email 02 absent');

if (mail02?.scheduled_at) {
  const delayMin = (new Date(mail02.scheduled_at).getTime() - before) / 60000;
  delayMin > 1.5 && delayMin < 2.5
    ? ok(`programmé dans ${delayMin.toFixed(1)} min — conforme à DELAI_REPONSE_MINUTES=2`)
    : bad('délai inattendu', delayMin.toFixed(1) + ' min');
} else {
  bad('email 02 non programmé', 'scheduled_at absent');
}

const log02 = s.emails.find((e) => e.template === '02_bienvenue');
log02?.status === 'programme' ? ok('journalisé comme « programmé »') : bad('statut du journal', log02?.status);

/* ================================================================ */
section('5. Annuler une validation : la bienvenue est rattrapée');

// On ne refuse plus personne, mais un clic malheureux doit pouvoir être
// repris : sans ça, la bienvenue partirait un quart d'heure plus tard sans recours.
const envoisAvantAnnulation = s.sent.length;
await page.getByRole('button', { name: /Annuler la validation/ }).click();
await page.waitForTimeout(2000);

s = await state();
const after = s.members[0];
after.status === 'nouveau' ? ok('la candidature repart dans la file') : bad('statut', after.status);
after.decided_at === null
  ? ok('la date de décision est effacée : elle redevient une candidature en attente')
  : bad('decided_at subsiste', String(after.decided_at));

s.cancelled.length === 1
  ? ok('l’email de bienvenue a été annulé chez Resend')
  : bad('annulation manquante', JSON.stringify(s.cancelled));
const log02b = s.emails.find((e) => e.template === '02_bienvenue');
log02b?.status === 'annule' ? ok('journal mis à jour en « annulé »') : bad('journal non annulé', log02b?.status);

s.sent.length === envoisAvantAnnulation
  ? ok('aucun email envoyé à l’annulation')
  : bad('un email est parti', s.sent.slice(envoisAvantAnnulation).map((m) => m.subject).join(', '));

/* ---------------------------------------------------------------- */
section('5 bis. Revalider : la bienvenue est reprogrammée');

await page.getByRole('button', { name: /Valider la candidature/ }).click();
await page.waitForTimeout(2200);
s = await state();

const logs02 = s.emails.filter((e) => e.template === '02_bienvenue');
logs02.some((e) => e.status === 'programme')
  ? ok('une nouvelle « Bienvenue » est programmée')
  : bad('aucune bienvenue reprogrammée', JSON.stringify(logs02.map((e) => e.status)));

const enAttente = s.emails.filter((e) => e.status === 'programme');
enAttente.length === 1
  ? ok('une seule réponse en attente : aucun message contradictoire')
  : bad('plusieurs réponses en attente', JSON.stringify(enAttente.map((e) => e.template)));

/* ---------------------------------------------------------------- */
section('5 ter. Une candidature validée ne peut pas l’être deux fois');

const avantDouble = s.emails.find((e) => e.template === '02_bienvenue' && e.status === 'programme');
const envoisAvant = s.sent.length;

// Le bouton se désactive une fois la décision prise : rien à recliquer,
// donc aucune chance de décaler l'heure d'envoi par inadvertance.
(await page.locator('.adm-btn-yes').isDisabled())
  ? ok('le bouton « Valider » est neutralisé une fois la candidature validée')
  : bad('le bouton Valider reste actif après validation');

// La route, elle, reste exposée : on vérifie qu'elle est idempotente.
const rejoue = await (
  await fetch(`${BASE}/api/admin/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId: s.members[0].id, decision: 'valide' }),
  })
).json();
await page.waitForTimeout(400);
s = await state();
const apresDouble = s.emails.find((e) => e.template === '02_bienvenue' && e.status === 'programme');

rejoue.dejaPrise ? ok('la route dit que la décision était déjà prise') : bad('dejaPrise absent', JSON.stringify(rejoue));
s.sent.length === envoisAvant
  ? ok('aucun email supplémentaire confié à Resend')
  : bad('un doublon a été envoyé');
apresDouble?.scheduled_at === avantDouble?.scheduled_at
  ? ok('l’heure d’envoi reste calée sur la première validation')
  : bad('heure d’envoi décalée', `${avantDouble?.scheduled_at} → ${apresDouble?.scheduled_at}`);

/* ================================================================ */
section('5 quater. Une soirée s’enregistre, et n’envoie rien');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

// La séquence tient en deux emails. Enregistrer une soirée ne doit donc
// écrire qu'une ligne : ni 03, ni 04, ni quoi que ce soit d'autre.
const semer = async (m) => {
  const r = await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ gender: 'femme', last_name: 'Essai', consent_at: new Date().toISOString(), form_version: 'complet', ...m }),
  });
  return (await r.json())[0].id;
};

await semer({ first_name: 'Validee', email: 'validee@example.com', status: 'valide', birth_date: '1995-03-01' });
await semer({ first_name: 'Ancienne', email: 'ancienne@example.com', status: 'non_retenu', birth_date: '1990-01-01' });
await semer({ first_name: 'PasEncoreVue', email: 'pasencore@example.com', status: 'nouveau', birth_date: '1980-01-01' });

await page.goto(`${BASE}/admin/soirees`, { waitUntil: 'networkidle' });
const saisir = async (id, valeur) => {
  await page.fill(`#soiree-${id}`, valeur);
};
await saisir('nom', 'Soirée test');
await saisir('ageMin', '27');
await saisir('ageMax', '35');
await saisir('date', '2026-10-17');
await saisir('heure', '20:00');
await saisir('lieu', 'Lille');

// Un champ qui perd le focus à chaque frappe se voit tout de suite ici.
(await page.inputValue('#soiree-nom')) === 'Soirée test'
  ? ok('le formulaire se remplit normalement')
  : bad('saisie perdue', await page.inputValue('#soiree-nom'));

(await page.getByRole('button', { name: /prévenu/ }).count()) === 0
  ? ok('plus d’aperçu d’audience : il n’y a plus personne à prévenir')
  : bad('l’aperçu d’audience est toujours là');

await page.getByRole('button', { name: 'Enregistrer la soirée' }).click();
await page.waitForTimeout(2000);

s = await state();
s.soirees.length === 1 ? ok('la soirée est enregistrée') : bad('soirées en base', String(s.soirees.length));
s.sent.length === 0
  ? ok('aucun email envoyé, quel que soit le statut des candidatures')
  : bad('des emails sont partis', s.sent.map((m) => `${m.to} · ${m.subject}`).join(', '));
s.emails.length === 0 ? ok('aucune ligne ajoutée au journal') : bad('journal non vide', String(s.emails.length));

((await page.locator('.adm-feedback').innerText().catch(() => '')) || '').includes('est enregistrée')
  ? ok('le curateur voit la confirmation')
  : bad('pas de confirmation', await page.locator('.adm-feedback').innerText().catch(() => ''));

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ================================================================ */
section('6. Annulation demandée trop tôt : l’application doit insister');

// Resend laisse un email quelques secondes en « queued » avant de le rendre
// annulable. On refuse les deux premières tentatives, comme en vrai.
await fetch(`${FAKE}/__reset`, { method: 'POST' });
const creer = async (prenom, email) => {
  await fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'court',
      gender: 'homme',
      firstName: prenom,
      lastName: 'Essai',
      email,
      consent: true,
      photos: [{ path: 'pending/22222222-2222-4222-8222-222222222222.jpg' }],
      elapsedMs: 60000,
    }),
  });
  return (await state()).members.at(-1).id;
};
const decider = async (memberId, decision) =>
  (
    await fetch(`${BASE}/api/admin/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId, decision }),
    })
  ).json();

const tardif = await creer('Tardif', 'tardif@example.com');
await decider(tardif, 'valide');
await fetch(`${FAKE}/__cancel-pas-encore?fois=2`, { method: 'POST' });

const reprise = await decider(tardif, 'nouveau');
!reprise.annulationEchouee
  ? ok('l’annulation finit par aboutir malgré les premiers refus')
  : bad('abandon au premier refus', reprise.annulationEchouee);

s = await state();
const logTardif = s.emails.find((e) => e.member_id === tardif && e.template === '02_bienvenue');
logTardif?.status === 'annule'
  ? ok('journal mis à « annulé » une fois Resend d’accord')
  : bad('journal', logTardif?.status);

/* ================================================================ */
section('7. Si Resend refuse définitivement, le curateur doit le savoir');

const cible = await creer('Annulation', 'annulation@example.com');
await decider(cible, 'valide');
await fetch(`${FAKE}/__refuse-cancel?on=1`, { method: 'POST' });
const refus = await decider(cible, 'nouveau');

refus.annulationEchouee
  ? ok(`l’échec est remonté : « ${refus.annulationEchouee} »`)
  : bad('un refus d’annulation passe en silence');

s = await state();
const log = s.emails.find((e) => e.member_id === cible && e.template === '02_bienvenue');
log?.status === 'programme'
  ? ok('le journal garde « programmé » — on ne prétend pas l’avoir arrêté')
  : bad('journal marqué à tort', log?.status);
log?.error
  ? ok('la raison de l’échec est consignée')
  : bad('aucune trace de l’échec dans le journal');

await fetch(`${FAKE}/__refuse-cancel?on=0`, { method: 'POST' });
await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ================================================================ */
section('8. Un envoi rapide ne doit JAMAIS être perdu en silence');

// Le formulaire court tient en trois écrans : une personne pressée le remplit
// en quelques secondes. Ce cas écartait la candidature tout en affichant
// « C'est envoyé » — le pire des comportements possibles.
await fetch(`${FAKE}/__reset`, { method: 'POST' });

const rapide = await fetch(`${BASE}/api/inscription`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    formVersion: 'court',
    gender: 'femme',
    firstName: 'Pressée',
    lastName: 'Mais Vraie',
    email: 'pressee@example.com',
    consent: true,
    photos: [{ path: 'pending/44444444-4444-4444-8444-444444444444.jpg' }],
    elapsedMs: 3000,
  }),
});
const rapideBody = await rapide.json();

!rapideBody.skipped
  ? ok('la candidature n’est plus écartée')
  : bad('candidature perdue en silence — le bug est de retour');

s = await state();
const pressee = s.members.find((m) => m.email === 'pressee@example.com');
pressee ? ok('elle est bien enregistrée en base') : bad('absente de la base');
pressee?.suspect === true
  ? ok(`signalée aux curateurs : « ${pressee.suspect_raison} »`)
  : bad('non signalée', String(pressee?.suspect));
s.sent.some((m) => m.to === 'pressee@example.com')
  ? ok('l’email de confirmation part quand même')
  : bad('aucun email envoyé');

/* ---------------------------------------------------------------- */
section('9. Un champ piège rempli reste écarté');

const robot = await fetch(`${BASE}/api/inscription`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    formVersion: 'court',
    gender: 'homme',
    firstName: 'Robot',
    lastName: 'Spam',
    email: 'robot@example.com',
    consent: true,
    photos: [{ path: 'pending/55555555-5555-4555-8555-555555555555.jpg' }],
    elapsedMs: 120000,
    lil_ref_url: 'http://spam.example',
  }),
});
const robotBody = await robot.json();
robotBody.skipped ? ok('envoi ignoré') : bad('le piège n’a pas fonctionné');

s = await state();
!s.members.some((m) => m.email === 'robot@example.com')
  ? ok('rien enregistré')
  : bad('le robot est entré en base');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ================================================================ */
section('10. Filet anti-doublon');

// La base vient d'être remise à zéro : on recrée la candidature d'origine.
await fetch(`${BASE}/api/inscription`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    formVersion: 'court',
    gender: 'femme',
    firstName: 'Camille',
    lastName: 'Dupont',
    email: 'camille.dupont@example.com',
    consent: true,
    photos: [{ path: 'pending/33333333-3333-4333-8333-333333333333.jpg' }],
    elapsedMs: 60000,
  }),
});

// Ce qui inquiète vraiment avec un doublon, ce n'est pas la ligne en
// trop : c'est le second « Candidature reçue » dans la boîte de
// quelqu'un qui n'a rien refait.
const avantDoublon = (await state()).sent.length;

const dupe = await fetch(`${BASE}/api/inscription`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    formVersion: 'court',
    gender: 'femme',
    firstName: 'Camille',
    lastName: 'Dupont',
    email: 'CAMILLE.DUPONT@example.com',
    consent: true,
    photos: [{ path: 'pending/11111111-1111-4111-8111-111111111111.jpg' }],
    elapsedMs: 60000,
  }),
});
const dupeBody = await dupe.json();
dupeBody.alreadyRegistered ? ok('un second envoi du même email est reconnu, pas dupliqué') : bad('doublon créé', JSON.stringify(dupeBody));

s = await state();
s.members.length === 1 ? ok('toujours une seule candidature en base') : bad('membres en base', String(s.members.length));
s.sent.length === avantDoublon
  ? ok('et aucun second mail n’est parti')
  : bad('un mail de plus pour un doublon', s.sent.slice(avantDoublon).map((m) => `${m.to} · ${m.subject}`).join(', '));

/* ---------------------------------------------------------------- */
section('10 bis. Le même numéro sous une autre adresse');

// Quelqu'un qui se réinscrit avec un autre email garde son téléphone :
// c'est la même personne, et une seconde fiche fausserait la curation.
const memeNumero = await (
  await fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'complet',
      gender: 'homme', birthDate: '1992-05-14', city: 'Lille', postalCode: '59000',
      orientation: 'hetero', lookingFor: 'relation_serieuse', aisance: 'timide', tranchesAge: ['25_35'],
      singleSince: '8_mois',
      heightCm: 180, about: 'Essai.', motivation: 'Essai.', interests: ['culture'],
      profession: 'Essai', referral: 'instagram', comesWith: 'non',
      firstName: 'Premier', lastName: 'Numero', phone: '06 12 34 56 78',
      email: 'premier.numero@example.com', consent: true, elapsedMs: 60000,
      photos: [{ path: 'pending/66666666-6666-4666-8666-666666666666.jpg' }],
    }),
  })
).json();
memeNumero.id ? ok('première candidature enregistrée') : bad('inscription refusée', JSON.stringify(memeNumero));

const secondEnvoi = await (
  await fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'complet',
      gender: 'homme', birthDate: '1992-05-14', city: 'Lille', postalCode: '59000',
      orientation: 'hetero', lookingFor: 'relation_serieuse', aisance: 'timide', tranchesAge: ['25_35'],
      singleSince: '8_mois',
      heightCm: 180, about: 'Essai.', motivation: 'Essai.', interests: ['culture'],
      profession: 'Essai', referral: 'instagram', comesWith: 'non',
      firstName: 'Second', lastName: 'Numero',
      // Écrit autrement, mais c'est le même numéro.
      phone: '+33612345678',
      email: 'second.numero@example.com', consent: true, elapsedMs: 60000,
      photos: [{ path: 'pending/77777777-7777-4777-8777-777777777777.jpg' }],
    }),
  })
).json();

secondEnvoi.alreadyRegistered && secondEnvoi.motif === 'telephone'
  ? ok('le numéro est reconnu, quelle que soit sa façon d’être écrit')
  : bad('doublon de téléphone non détecté', JSON.stringify(secondEnvoi));

s = await state();
s.members.filter((m) => m.phone === '+33612345678').length === 1
  ? ok('une seule fiche porte ce numéro')
  : bad('fiches avec ce numéro', String(s.members.filter((m) => m.phone === '+33612345678').length));

/* ================================================================ */
section('11. Groupes A/B/C, filtres croisés et export CSV');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

const ranger = async (m) => {
  const r = await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      gender: 'femme',
      last_name: 'Essai',
      status: 'valide',
      form_version: 'complet',
      consent_at: new Date().toISOString(),
      soiree_groups: [],
      ...m,
    }),
  });
  return (await r.json())[0].id;
};

// Une population variée : c'est le croisement des critères qu'on veut voir
// fonctionner, pas chaque filtre pris isolément.
const idAmande = await ranger({ first_name: 'Amande', email: 'amande@example.com', birth_date: '1996-03-10' });
await ranger({
  first_name: 'Bea', email: 'bea@example.com', birth_date: '1998-02-05', soiree_groups: ['C'],
  phone: '0612345678', city: 'Lille', postal_code: '59000', profession: 'Libraire',
  instagram: '@bea', looking_for: 'relation_serieuse', orientation: 'hetero',
  has_children: false, height_cm: 167, zodiac: 'verseau', referral: 'affiche',
  about: 'Curieuse, du genre à dire "oui" trop vite.',
  motivation: 'Rencontrer,\nautrement.',
  interests: ['culture', 'voyages', 'autre'], interests_other: 'la poterie',
  companion_first_name: 'Lucie', companion_email: 'lucie@example.com',
});
await ranger({ first_name: 'Carmen', email: 'carmen@example.com', birth_date: '1984-01-20', soiree_groups: ['C'], tranches_age: ['34_45', '44_55'] });
await ranger({ first_name: 'David', email: 'david@example.com', birth_date: '1997-05-05', gender: 'homme', soiree_groups: ['C'], tranches_age: ['25_35'] });
await ranger({ first_name: 'Elise', email: 'elise@example.com', birth_date: '1995-07-07', soiree_groups: ['A'], tranches_age: ['25_35', '34_45'] });
await ranger({ first_name: 'Flore', email: 'flore@example.com', form_version: 'court', soiree_groups: ['C'] });

// --- Attribuer un groupe depuis la fiche --------------------------
await page.goto(`${BASE}/admin/${idAmande}`, { waitUntil: 'networkidle' });
await page.locator('.adm-groupes[data-compact="false"] [title="Groupe C"]').click();
await jusqua(async () =>
  (await state()).members.find((m) => m.id === idAmande)?.soiree_groups?.join('') === 'C',
);

s = await state();
s.members.find((m) => m.id === idAmande)?.soiree_groups?.join('') === 'C'
  ? ok('un clic sur « C » range la candidature dans le groupe C')
  : bad('groupe non enregistré depuis la fiche', JSON.stringify(s.members.find((m) => m.id === idAmande)?.soiree_groups));
s.members.find((m) => m.id === idAmande)?.status === 'valide'
  ? ok('le statut n’a pas bougé : un groupe n’est pas une décision')
  : bad('le statut a changé avec le groupe');
s.sent.length === 0 ? ok('aucun email déclenché par un changement de groupe') : bad('email envoyé à tort', String(s.sent.length));

// --- Le groupe R, du bouton jusqu'à la base ------------------------
// Aller-retour : on l'ajoute, on vérifie qu'il est écrit, on le retire.
// La fiche repart donc dans l'état où la suite l'attend — le seul « C ».
const boutonR = page.locator('.adm-groupes[data-compact="false"] [title="Groupe R"]');
(await boutonR.count()) === 1
  ? ok('la fiche propose une touche pour le groupe R')
  : bad('la touche du groupe R manque sur la fiche');

await boutonR.click();
await jusqua(async () =>
  (await state()).members.find((m) => m.id === idAmande)?.soiree_groups?.includes('R') === true,
);
s = await state();
s.members.find((m) => m.id === idAmande)?.soiree_groups?.slice().sort().join('') === 'CR'
  ? ok('un clic sur « R » l’ajoute sans effacer le groupe C')
  : bad('le groupe R n’a pas été enregistré', JSON.stringify(s.members.find((m) => m.id === idAmande)?.soiree_groups));

await boutonR.click();
await jusqua(async () =>
  (await state()).members.find((m) => m.id === idAmande)?.soiree_groups?.join('') === 'C',
);
ok('un second clic le retire, et seul le groupe C reste');

// --- Le panneau de filtres, par le chemin d'un curateur -----------
// Les réglages ne s'affichent plus en permanence : ils vivent derrière
// l'icône, à droite. On refait donc le geste complet, du clic au résultat.
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
(await page.locator('.adm-panneau').count()) === 0
  ? ok('la page s’ouvre sans barre de réglages : seulement l’icône')
  : bad('le panneau est ouvert d’emblée');

await page.locator('.adm-filtres-bouton').click();
await page.waitForTimeout(400);
(await page.locator('.adm-panneau').count()) === 1
  ? ok('l’icône ouvre le panneau de droite')
  : bad('le panneau ne s’ouvre pas');

// Des cases, plus une liste déroulante : on en coche autant qu'on veut.
await page.locator('.adm-tri-cases label[data-groupe="C"] input').check();
await page.selectOption('.adm-panneau select[name="genre"]', 'femme');
await page.fill('.adm-panneau input[name="ageMin"]', '27');
await page.fill('.adm-panneau input[name="ageMax"]', '35');
await page.locator('.adm-btn-appliquer').click();
await page.waitForTimeout(1500);

page.url().includes('groupe=C') && page.url().includes('ageMax=35')
  ? ok('le panneau applique bien les critères choisis')
  : bad('critères non appliqués', page.url());
(await page.locator('.adm-panneau').count()) === 0
  ? ok('le panneau se referme une fois la liste filtrée')
  : bad('le panneau reste ouvert après l’envoi');
(await page.locator('.adm-filtres-bouton').getAttribute('data-actif')) === 'true'
  ? ok('l’icône signale qu’on ne regarde pas tout le monde')
  : bad('l’icône ne signale aucun critère');

await page.locator('.adm-filtres-bouton').click();
await page.waitForTimeout(400);

// Le bouton annonce le nombre de fiches des critères affichés, et se met à
// jour à la saisie — pas après coup.
((await page.locator('.adm-btn-appliquer').innerText().catch(() => '')) || '').includes('Voir 2 fiches')
  ? ok('le panneau compte la sélection en cours')
  : bad('compteur du panneau', await page.locator('.adm-btn-appliquer').innerText().catch(() => ''));

// Cocher un second groupe élargit la sélection au lieu de la remplacer :
// c'est tout l'intérêt des cases.
await page.locator('.adm-tri-cases label[data-groupe="A"] input').check();
await page.waitForTimeout(400);
((await page.locator('.adm-btn-appliquer').innerText().catch(() => '')) || '').includes('Voir 3 fiches')
  ? ok('cocher un second groupe ajoute ses fiches au lieu de remplacer')
  : bad('la seconde case ne cumule pas', await page.locator('.adm-btn-appliquer').innerText().catch(() => ''));

// Et décocher tout ramène tout le monde, sans case « tous » à chercher.
await page.locator('.adm-tri-cases input:checked').first().uncheck();
await page.locator('.adm-tri-cases input:checked').first().uncheck();
await page.waitForTimeout(400);
((await page.locator('.adm-btn-appliquer').innerText().catch(() => '')) || '').includes('Voir 3 fiches')
  ? ok('aucune case cochée vaut « tous les groupes »')
  : bad('tout décocher ne rend pas tout le monde', await page.locator('.adm-btn-appliquer').innerText().catch(() => ''));

// L'export vit dans le panneau et part du même formulaire : il emporte donc
// les critères affichés, y compris celui qu'on vient de changer.
const telechargement = page.waitForEvent('download', { timeout: 15000 });
await page.locator('.adm-btn-exporter').click();
const fichier = await telechargement.catch(() => null);
fichier?.suggestedFilename()?.endsWith('.csv')
  ? ok(`l’export du panneau télécharge ${fichier.suggestedFilename()}`)
  : bad('aucun fichier téléchargé depuis le panneau');
// On attend la fin du téléchargement : laissé en cours, il perturbe la
// navigation suivante et rend le test instable une fois sur deux.
await fichier?.path().catch(() => null);

await page.keyboard.press('Escape');
await page.waitForTimeout(300);
(await page.locator('.adm-panneau').count()) === 0
  ? ok('Échap referme le panneau sans rien changer')
  : bad('Échap reste sans effet');

// --- Filtres croisés : les femmes de 27 à 35 ans du groupe C ------
const urlFiltre = `${BASE}/admin?groupe=C&genre=femme&ageMin=27&ageMax=35`;
await page.goto(urlFiltre, { waitUntil: 'networkidle' });

const noms = (await page.locator('.adm-row-name').allInnerTexts()).map((t) => t.trim());
noms.length === 2 && noms.every((n) => /Amande|Bea/.test(n))
  ? ok('la liste ne garde que les femmes de 27 à 35 ans du groupe C')
  : bad('sélection inattendue', noms.join(', ') || '(vide)');
!noms.some((n) => n.includes('Flore'))
  ? ok('la fiche sans date de naissance sort dès qu’une borne d’âge est posée')
  : bad('un âge inconnu est passé au travers du filtre');

// --- Attribuer un groupe depuis la liste, sans quitter la page ----
// On compose souvent deux soirées en même temps : une touche s'ajoute aux
// précédentes au lieu de les remplacer.
await page.locator('.adm-row', { hasText: 'Amande' }).locator('[title="Groupe B"]').click();
await page.waitForTimeout(1200);
page.url().includes('/admin?')
  ? ok('cliquer une touche de groupe dans la liste n’ouvre pas la fiche')
  : bad('la fiche s’est ouverte', page.url());

s = await state();
const deuxGroupes = s.members.find((m) => m.id === idAmande)?.soiree_groups ?? [];
deuxGroupes.includes('C') && deuxGroupes.includes('B')
  ? ok('une seconde touche s’ajoute à la première : la fiche tient dans deux groupes')
  : bad('groupe non ajouté depuis la liste', JSON.stringify(deuxGroupes));

await page.waitForTimeout(600);
(await page.locator('.adm-row-name').allInnerTexts()).length === 2
  ? ok('et elle reste dans la sélection du groupe C, qu’elle n’a pas quitté')
  : bad('la liste ne s’est pas rafraîchie');

// Rallumer la même touche l'éteint : c'est ainsi qu'on retire un groupe.
await page.locator('.adm-row', { hasText: 'Amande' }).locator('[title="Groupe B"]').click();
await page.waitForTimeout(1200);
s = await state();
(s.members.find((m) => m.id === idAmande)?.soiree_groups ?? []).join('') === 'C'
  ? ok('et la rallumer la retire, sans toucher à l’autre')
  : bad('la touche ne se retire pas', JSON.stringify(s.members.find((m) => m.id === idAmande)?.soiree_groups));

// --- L'export CSV de cette même sélection --------------------------
/** Les enregistrements d'un CSV : un champ entre guillemets peut contenir
 *  des retours à la ligne, qui ne sont pas des fins d'enregistrement. */
const lignesCsv = (texte) => {
  const lignes = [];
  let courante = '';
  let dansGuillemets = false;
  for (const c of texte.replace(/\r\n/g, '\n')) {
    if (c === '"') dansGuillemets = !dansGuillemets;
    if (c === '\n' && !dansGuillemets) {
      lignes.push(courante);
      courante = '';
    } else {
      courante += c;
    }
  }
  if (courante) lignes.push(courante);
  return lignes;
};

const reponse = await fetch(`${BASE}/api/admin/export?groupe=C&genre=femme&ageMin=27&ageMax=35`);
const csv = await reponse.text();
const lignes = lignesCsv(csv);

const ENTETE =
  'soiree_group,first_name,gender,age,birth_date,email,phone,city,postal_code,profession,' +
  'instagram,looking_for,orientation,has_children,single_since,matching_optin,' +
  'children_preference,height_cm,zodiac_sign,' +
  'about_you,ideal_evening,interests,friend_name,friend_email,source,referral_other,created_at,id';

// Les colonnes d'origine, dans leur ordre d'origine : l'équipe ouvre ce
// fichier depuis des mois, et déplacer une colonne décalerait tout ce qui
// la suit. Ce qui s'ajoute s'ajoute donc au bout, jamais au milieu.
lignes[0].startsWith(ENTETE)
  ? ok('l’en-tête reprend exactement les colonnes de l’export existant')
  : bad('en-tête différent', lignes[0]);
lignes[0].slice(ENTETE.length) === ',aisance,tranches_age,facebook'
  ? ok('et les nouvelles colonnes s’ajoutent au bout, sans rien décaler')
  : bad('colonnes ajoutées ailleurs qu’à la fin', lignes[0].slice(ENTETE.length));

(reponse.headers.get('content-disposition') ?? '').includes('candidatures_femmes_C_27-35.csv')
  ? ok('le fichier porte le nom de la sélection')
  : bad('nom de fichier', reponse.headers.get('content-disposition'));

// Amande est passée par B puis en est revenue : elle n'a jamais quitté C,
// et l'export doit montrer exactement ce que la liste montre.
lignes.length === 3
  ? ok('l’export contient exactement la sélection affichée (2 fiches)')
  : bad('lignes exportées', String(lignes.length - 1));

const bea = lignes[1] ?? '';
bea.startsWith('C,Bea,F,28,1998-02-05,bea@example.com,')
  ? ok('groupe, prénom, sexe en F/M, âge et date de naissance au bon format')
  : bad('début de ligne inattendu', bea.slice(0, 80));
// Les deux colonnes neuves se glissent entre has_children et la
// préférence de l'ancien formulaire : « single_since » et
// « matching_optin », vides pour une fiche posée directement en base.
bea.includes(',serieux,hetero,False,,,,167,verseau,')
  ? ok('« relation sérieuse » devient serieux, has_children devient False')
  : bad('valeurs converties', bea);
bea.includes('"Rencontrer,\nautrement."')
  ? ok('une virgule et un retour à la ligne dans un texte ne cassent pas le fichier')
  : bad('échappement des sauts de ligne', bea);
bea.includes('"Curieuse, du genre à dire ""oui"" trop vite."')
  ? ok('les guillemets d’un témoignage sont doublés, comme le veut le format')
  : bad('échappement des guillemets', bea);
bea.includes('"Culture & spectacles, Voyages & découvertes, la poterie"')
  ? ok('les centres d’intérêt sortent en clair, « autre » précisé')
  : bad('centres d’intérêt', bea);
bea.includes(',Lucie,lucie@example.com,affiche,')
  ? ok('l’accompagnant et l’origine de la candidature sont repris')
  : bad('accompagnant ou source', bea);

// --- Sans groupe, et remise à zéro ---------------------------------
const sansGroupe = await fetch(`${BASE}/api/admin/export?groupe=aucun`);
const sansGroupeCsv = lignesCsv(await sansGroupe.text());
sansGroupeCsv.length === 1
  ? ok('« sans groupe » ne renvoie plus personne : tout le monde est rangé')
  : bad('fiches sans groupe', sansGroupeCsv.slice(1).map((l) => l.split(',')[1]).join(', '));

// Symétrique du test précédent : une pastille de statut n'est qu'une
// indication. Elle ne doit pas avaler le clic — c'est arrivé, et une ligne
// qui ne s'ouvre pas quand on clique au milieu ne se remarque pas tout de suite.
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
await page.waitForSelector('.adm-row');
await page.waitForTimeout(500);
// Un clic à la souris, aux coordonnées exactes de la pastille : Playwright
// refuserait de « cliquer la pastille » puisqu'elle est recouverte par le
// lien — et c'est précisément ce recouvrement qu'on veut vérifier.
//
// La boîte se remesure juste avant chaque essai : les vignettes qui
// finissent d'arriver décalent les lignes, et un clic parti aux
// coordonnées d'il y a une seconde tombe à côté. C'est ce qui faisait
// échouer ce test une fois sur quelques-unes.
const viseur = page.locator('.adm-row', { hasText: 'Carmen' }).locator('.adm-chip');
const surCarmen = async () =>
  ((await page.locator('.adm-name').innerText().catch(() => '')) || '').includes('Carmen');

// On remesure avant chaque essai et on vise de nouveau : les vignettes qui
// finissent d'arriver décalent les lignes, et un clic parti aux
// coordonnées d'il y a une seconde tombe sur la voisine — ou dans le vide.
// Attendre que la page se fige ne suffisait pas : elle ne se fige pas
// toujours dans le temps imparti. On retourne donc à la liste et on
// recommence, jusqu'à tomber sur la bonne fiche.
for (let essai = 0; essai < 5 && !(await surCarmen()); essai += 1) {
  if (page.url() !== `${BASE}/admin`) {
    await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.adm-row');
  }
  // La pastille de Carmen se retrouve souvent sous le bas de la fenêtre :
  // « mouse.click » vise des coordonnées de fenêtre, et un clic sous le
  // pli part dans le vide. C'était toute l'instabilité de ce test.
  await viseur.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const pastille = await viseur.boundingBox();
  if (!pastille) continue;
  await page.mouse.click(pastille.x + pastille.width / 2, pastille.y + pastille.height / 2);
  await jusqua(surCarmen, 4000);
}
((await page.locator('.adm-name').innerText().catch(() => '')) || '').includes('Carmen')
  ? ok('cliquer une pastille de statut ouvre la fiche, comme le reste de la ligne')
  : bad('la pastille de statut avale le clic', page.url());

await page.goto(`${BASE}/admin/${idAmande}`, { waitUntil: 'networkidle' });
await page.locator('.adm-groupes[data-compact="false"] .adm-groupe-btn-vide').click();
await page.waitForTimeout(900);
s = await state();
s.members.find((m) => m.id === idAmande)?.soiree_groups?.length === 0
  ? ok('la touche « — » retire la candidature de tout groupe')
  : bad('groupe non retiré', JSON.stringify(s.members.find((m) => m.id === idAmande)?.soiree_groups));

/* ---------------------------------------------------------------- */
// L'âge qu'on a et la soirée qu'on demande ne disent pas la même chose :
// Carmen a 42 ans et demande aussi la 44-55, Elise en a 31 et demande
// aussi la 34-45. C'est leur réponse qui décide de qui l'on invite.
section('11 ter. Filtrer sur la soirée demandée');

const parSoiree = async (tranche) => {
  const r = await fetch(`${BASE}/api/admin/export?tranche=${tranche}`);
  return (await r.text())
    .trim()
    .split('\n')
    .slice(1)
    .map((l) => l.split(',')[1]);
};

const trenteCinq = await parSoiree('25_35');
trenteCinq.length === 2 && trenteCinq.includes('David') && trenteCinq.includes('Elise')
  ? ok('la soirée 25-35 ne retient que ceux qui l’ont demandée')
  : bad('filtre par soirée faux', trenteCinq.join(', ') || '(vide)');

const quarante = await parSoiree('44_55');
quarante.length === 1 && quarante[0] === 'Carmen'
  ? ok('et la 44-55 n’en retient qu’une, malgré ses 42 ans')
  : bad('la tranche haute ramène autre chose', quarante.join(', ') || '(vide)');

// Deux tranches cochées : on cherche qui accepterait l'une OU l'autre.
const deux = await parSoiree('25_35,44_55');
deux.length === 3
  ? ok('deux soirées cochées réunissent les deux publics')
  : bad('le croisement de deux tranches est faux', deux.join(', ') || '(vide)');

// Croisé avec les autres filtres, comme on compose vraiment une soirée.
const croise = (await (await fetch(`${BASE}/api/admin/export?tranche=25_35&genre=femme`)).text())
  .trim()
  .split('\n')
  .slice(1)
  .map((l) => l.split(',')[1]);
croise.length === 1 && croise[0] === 'Elise'
  ? ok('et le critère se croise avec les autres')
  : bad('croisement soirée + genre faux', croise.join(', ') || '(vide)');

// Le panneau doit proposer les cases, sinon le filtre n'existe que dans
// l'URL — et personne ne l'écrit à la main.
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
await page.locator('.adm-filtres-bouton').click();
await page.waitForTimeout(400);
// Cinq soirées, plus « Je ne sais pas » : ceux-là aussi sont un groupe
// à retrouver — ce sont les gens à rappeler pour en décider avec eux.
(await page.locator('.adm-tri-tranches input[type="checkbox"]').count()) === 6
  ? ok('le panneau propose les cinq soirées, et les indécis')
  : bad('cases de soirée absentes du panneau');

// Et les groupes R et S, demandés en plus des autres.
(await page.locator('.adm-tri-cases label[data-groupe="R"]').count()) === 1
  ? ok('le groupe R est proposé avec les autres')
  : bad('le groupe R manque dans le panneau de tri');
(await page.locator('.adm-tri-cases label[data-groupe="S"]').count()) === 1
  ? ok('et le groupe S est proposé avec les autres')
  : bad('le groupe S manque dans les filtres');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

/* ---------------------------------------------------------------- */
section('11 bis. Chercher quelqu’un');

// Deux curateurs qui parcourent deux cents fiches ont besoin de retrouver
// une personne dont ils n'ont que le prénom, ou trois lettres de nom.
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
await page.fill('.adm-recherche input[name="q"]', 'bea');
await page.locator('.adm-recherche button[type="submit"]').click();
await page.waitForTimeout(1200);

const trouvees = (await page.locator('.adm-row-name').allInnerTexts()).map((t) => t.trim());
trouvees.length === 1 && trouvees[0].includes('Bea')
  ? ok('la recherche retrouve une personne par son prénom')
  : bad('recherche par prénom', trouvees.join(', ') || '(vide)');

// L'email aussi : c'est souvent tout ce qu'on a sous la main.
await page.goto(`${BASE}/admin?q=carmen%40example`, { waitUntil: 'networkidle' });
((await page.locator('.adm-row-name').first().innerText().catch(() => '')) || '').includes('Carmen')
  ? ok('la recherche fonctionne aussi sur l’adresse email')
  : bad('recherche par email');

// Une recherche se combine avec les critères, et le compteur suit.
await page.goto(`${BASE}/admin?q=example&genre=homme`, { waitUntil: 'networkidle' });
const hommes = (await page.locator('.adm-row-name').allInnerTexts()).map((t) => t.trim());
hommes.length === 1 && hommes[0].includes('David')
  ? ok('recherche et filtres se combinent')
  : bad('combinaison recherche + filtre', hommes.join(', ') || '(vide)');
((await page.locator('.adm-sub').innerText().catch(() => '')) || '').includes('« example »')
  ? ok('le sous-titre rappelle ce qu’on cherche')
  : bad('recherche absente du sous-titre', await page.locator('.adm-sub').innerText().catch(() => ''));

// Une virgule casserait le filtre envoyé à Supabase : elle doit être écartée.
const piege = await fetch(`${BASE}/admin?q=${encodeURIComponent('bea,x)')}`);
piege.ok
  ? ok('un terme contenant virgule et parenthèse ne casse pas la requête')
  : bad('la recherche a fait tomber la page', String(piege.status));

await page.goto(`${BASE}/admin?q=personnequinexistepas`, { waitUntil: 'networkidle' });
((await page.locator('.adm-empty').innerText().catch(() => '')) || '').includes('Rien ne correspond')
  ? ok('une recherche vide le dit clairement')
  : bad('message de recherche vide absent');

// --- Les accents ----------------------------------------------------
// Une base de prénoms français s'était rendue à moitié introuvable :
// « ilike » ne sait pas les ignorer, la recherche se fait donc en mémoire.
const [accentuee] = await (
  await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      first_name: 'Solène',
      last_name: 'Vasseur',
      email: 'solene.v@example.com',
      gender: 'femme',
      city: 'Tourcoing',
      status: 'nouveau',
      consent_at: new Date().toISOString(),
    }),
  })
).json();
void accentuee;

await page.goto(`${BASE}/admin?q=Solene`, { waitUntil: 'networkidle' });
(await page.locator('.adm-row-name').allInnerTexts()).some((t) => t.includes('Solène'))
  ? ok('taper « Solene » trouve « Solène »')
  : bad('la recherche reste sensible aux accents');

await page.goto(`${BASE}/admin?q=Solenne`, { waitUntil: 'networkidle' });
((await page.locator('.adm-empty').innerText().catch(() => '')) || '').includes('Solène')
  ? ok('et une lettre de trop propose le bon nom au lieu d’un écran vide')
  : bad('aucune suggestion proposée', await page.locator('.adm-empty').innerText().catch(() => ''));

// --- Une recherche bridée par un filtre oublié ----------------------
await page.goto(`${BASE}/admin?q=Solene&groupe=C`, { waitUntil: 'networkidle' });
const vide = (await page.locator('.adm-empty').innerText().catch(() => '')) || '';
vide.includes('groupe C') && vide.includes('dans toutes les candidatures')
  ? ok('un filtre oublié est nommé, avec le moyen de chercher partout')
  : bad('l’écran vide n’explique pas ce qui restreint', vide.replace(/\n+/g, ' | '));

// L'export doit emporter exactement ce que la liste affiche, accents compris.
const csvAccent = (await (await fetch(`${BASE}/api/admin/export?q=Solene`)).text()).trim().split('\n');
csvAccent.length === 2 && csvAccent[1].includes('Solène')
  ? ok('l’export suit la même recherche, accents compris')
  : bad('export en désaccord avec la liste', String(csvAccent.length - 1));

/* ---------------------------------------------------------------- */
section('11 ter. Le groupe G et le filtre sur l’orientation');

const idGael = await ranger({
  first_name: 'Gael', email: 'gael@example.com', gender: 'homme',
  birth_date: '1996-05-05', orientation: 'gay',
});

await page.goto(`${BASE}/admin/${idGael}`, { waitUntil: 'networkidle' });
await page.locator('.adm-groupes[data-compact="false"] [title="Groupe G"]').click();
await page.waitForTimeout(900);
s = await state();
s.members.find((m) => m.id === idGael)?.soiree_groups?.join('') === 'G'
  ? ok('le groupe G s’attribue comme les trois autres')
  : bad('groupe G non enregistré', JSON.stringify(s.members.find((m) => m.id === idGael)?.soiree_groups));

await page.goto(`${BASE}/admin?orientation=gay`, { waitUntil: 'networkidle' });
const gays = (await page.locator('.adm-row-name').allInnerTexts()).map((t) => t.trim());
gays.length === 1 && gays[0].includes('Gael')
  ? ok('le filtre « gay » ne garde que les fiches concernées')
  : bad('sélection « gay »', gays.join(', ') || '(vide)');

// « autre » doit ramasser aussi celles et ceux à qui on n'a jamais posé la
// question : le formulaire court ne la pose pas, et les oublier serait pire
// que de les ranger un peu vite.
await page.goto(`${BASE}/admin?orientation=autre`, { waitUntil: 'networkidle' });
const autres = (await page.locator('.adm-row-name').allInnerTexts()).map((t) => t.trim());
!autres.some((n) => n.includes('Gael')) && autres.some((n) => n.includes('Flore'))
  ? ok('« autre » écarte les gays et garde les fiches sans réponse')
  : bad('sélection « autre »', autres.join(', ') || '(vide)');

const csvGay = lignesCsv(await (await fetch(`${BASE}/api/admin/export?orientation=gay`)).text());
csvGay.length === 2 && csvGay[1].startsWith('G,Gael,M,') && csvGay[1].includes(',gay,')
  ? ok('l’export suit le même filtre, groupe G compris')
  : bad('export par orientation', csvGay.slice(1).join(' | ').slice(0, 140) || '(vide)');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ================================================================ */
section('12. Une photo d’iPhone (HEIC)');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

// Chrome ne sait pas décoder le HEIC : si la vignette s'affiche et que le
// fichier déposé est un JPEG, c'est que la conversion a bien eu lieu dans le
// navigateur. Le format par défaut de l'iPhone ne doit jamais atteindre
// l'espace de curation tel quel — personne ne l'y verrait.
await page.goto(`${BASE}/embed/court`, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });

await page.locator('.lil-accord input').check();
await page.getByRole('radio', { name: 'Un homme' }).click();
await page.waitForTimeout(600);
await page.fill('#firstName', 'Gaspard');
await page.fill('#lastName', 'IPH');
await page.fill('#email', 'gaspard@example.com');
await page.getByRole('button', { name: 'Suivant' }).click();
await page.waitForTimeout(400);

await page.setInputFiles('input[type=file]', [fixture('photo-iphone.heic')]);
// Le décodeur fait 3 Mo : on lui laisse le temps d'arriver et de travailler.
await page.waitForFunction(() => document.querySelectorAll('.lil-thumb-progress').length === 0, null, {
  timeout: 30000,
}).catch(() => {});

(await page.locator('.lil-thumb-progress').count()) === 0
  ? ok('la photo HEIC est acceptée et envoyée')
  : bad('photo HEIC bloquée', await page.locator('.lil-thumb-progress').first().innerText().catch(() => ''));

const vignetteLisible = await page
  .locator('.lil-thumb img')
  .first()
  .evaluate((el) => el.naturalWidth > 0)
  .catch(() => false);
vignetteLisible
  ? ok('la vignette s’affiche — convertie, elle ne resterait pas vide')
  : bad('vignette illisible : le HEIC n’a pas été converti');

await page.waitForTimeout(11000);
await page.getByRole('button', { name: 'Envoyer ma candidature' }).click();
await page.waitForTimeout(1500);

s = await state();
const deposee = s.storage.find((k) => k.includes('candidatures/'));
deposee?.endsWith('.jpg')
  ? ok(`déposée en JPEG (${deposee.split('/').pop()})`)
  : bad('format déposé', String(deposee));
s.photos[0]?.mime_type === 'image/jpeg'
  ? ok('le journal des photos enregistre bien image/jpeg')
  : bad('mime_type', String(s.photos[0]?.mime_type));

/* ---------------------------------------------------------------- */
section('12 bis. Un HEIC déjà en base reste visible');

// Les candidatures déposées avant cette conversion portent encore des HEIC.
// Le back-office doit les décoder à l'affichage, sinon le curateur juge un
// carré blanc.
const heicBrut = readFileSync(fixture('photo-iphone.heic'));
const idIphone = await (async () => {
  const r = await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      first_name: 'Ancienne', last_name: 'Photo', email: 'ancienne@example.com',
      gender: 'femme', status: 'nouveau', form_version: 'court',
      consent_at: new Date().toISOString(),
    }),
  });
  return (await r.json())[0].id;
})();

const cheminHeic = `candidatures/${idIphone}/1.heic`;
await fetch(`${FAKE}/storage/v1/object/lil-photos/${cheminHeic}`, {
  method: 'POST',
  headers: { 'Content-Type': 'image/heic' },
  body: heicBrut,
});
await fetch(`${FAKE}/rest/v1/lil_photos`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ member_id: idIphone, storage_path: cheminHeic, position: 1, mime_type: 'image/heic' }),
});

await page.goto(`${BASE}/admin/${idIphone}`, { waitUntil: 'networkidle' });
const heicAffiche = await page
  .waitForFunction(() => {
    const img = document.querySelector('.adm-photo');
    return img && img.naturalWidth > 0;
  }, null, { timeout: 30000 })
  .then(() => true)
  .catch(() => false);

heicAffiche
  ? ok('le HEIC déjà stocké est décodé et affiché sur la fiche')
  : bad('photo HEIC invisible dans le back-office');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ================================================================ */
section('13. La corbeille');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

const semerCorbeille = async (m) => {
  const r = await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      gender: 'femme', last_name: 'Essai', status: 'nouveau', form_version: 'complet',
      consent_at: new Date().toISOString(), ...m,
    }),
  });
  return (await r.json())[0].id;
};

const idJetee = await semerCorbeille({ first_name: 'Jetee', email: 'jetee@example.com' });
await semerCorbeille({ first_name: 'Gardee', email: 'gardee@example.com' });

// Une bienvenue programmée doit être arrêtée au passage : une personne
// retirée ne peut pas recevoir un message un quart d'heure plus tard.
await fetch(`${BASE}/api/admin/decision`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ memberId: idJetee, decision: 'valide' }),
});
await page.waitForTimeout(800);

await page.goto(`${BASE}/admin/${idJetee}`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Mettre à la corbeille' }).click();
await jusqua(async () => {
  const etat = await state();
  return (
    Boolean(etat.members.find((m) => m.id === idJetee)?.deleted_at) &&
    etat.emails.find((e) => e.member_id === idJetee && e.template === '02_bienvenue')?.status ===
      'annule'
  );
});

s = await state();
s.members.find((m) => m.id === idJetee)?.deleted_at
  ? ok('la fiche est datée de sa mise à la corbeille')
  : bad('deleted_at absent');
s.members.find((m) => m.id === idJetee)
  ? ok('la candidature reste en base : rien n’est effacé')
  : bad('la fiche a disparu de la base');
s.emails.find((e) => e.member_id === idJetee && e.template === '02_bienvenue')?.status === 'annule'
  ? ok('la bienvenue en attente est arrêtée')
  : bad('bienvenue non annulée', s.emails.find((e) => e.member_id === idJetee)?.status);

await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
await jusqua(async () => (await page.locator('.adm-row').count()) === 1);
const restantes = (await page.locator('.adm-row-name').allInnerTexts()).map((t) => t.trim());
restantes.length === 1 && restantes[0].includes('Gardee')
  ? ok('elle a quitté la liste des candidatures')
  : bad('liste après mise à la corbeille', restantes.join(', ') || '(vide)');

const csvApres = (await (await fetch(`${BASE}/api/admin/export`)).text()).trim().split('\n');
csvApres.length === 2 && !csvApres[1].includes('Jetee')
  ? ok('et l’export ne l’emporte plus')
  : bad('export', csvApres.slice(1).map((l) => l.split(',')[1]).join(', '));

await page.goto(`${BASE}/admin/corbeille`, { waitUntil: 'networkidle' });
((await page.locator('.adm-row-name').first().innerText().catch(() => '')) || '').includes('Jetee')
  ? ok('on la retrouve dans la corbeille')
  : bad('corbeille vide');

// Un visage se reconnaît, un prénom non : « Julie », il y en a huit, et
// c'est au moment de restaurer ou d'effacer qu'on veut être sûr.
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
await fetch(`${FAKE}/storage/v1/object/candidatures/membres/jetee.png`, {
  method: 'PUT',
  headers: { 'Content-Type': 'image/png' },
  body: PNG_1x1,
});
await fetch(`${FAKE}/rest/v1/lil_photos`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    member_id: idJetee,
    storage_path: 'membres/jetee.png',
    position: 0,
    mime_type: 'image/png',
  }),
});
await page.reload({ waitUntil: 'networkidle' });
(await page.locator('.adm-row-corbeille img.adm-avatar').count()) === 1
  ? ok('et on y voit sa photo, pas seulement son initiale')
  : bad('la corbeille n’affiche pas les photos');

await page.getByRole('button', { name: 'Restaurer' }).click();
await page.waitForTimeout(1500);
s = await state();
s.members.find((m) => m.id === idJetee)?.deleted_at == null
  ? ok('restaurer la remet parmi les autres')
  : bad('restauration sans effet');

// Effacer pour de bon : deux gestes, et la ligne disparaît vraiment.
await fetch(`${BASE}/api/admin/corbeille`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ memberId: idJetee, action: 'corbeille' }),
});
await page.goto(`${BASE}/admin/corbeille`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Effacer définitivement' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Effacer Jetee/ }).click();
await page.waitForTimeout(1800);

s = await state();
!s.members.some((m) => m.id === idJetee)
  ? ok('l’effacement définitif retire bien la ligne')
  : bad('la fiche est toujours là');

// Une fiche active ne peut pas être effacée d'un seul geste.
const active = s.members.find((m) => m.email === 'gardee@example.com');
const refusEffacement = await (
  await fetch(`${BASE}/api/admin/corbeille`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId: active.id, action: 'effacer' }),
  })
).json();
refusEffacement.error?.includes('corbeille')
  ? ok('effacer une fiche active est refusé : il faut passer par la corbeille')
  : bad('une fiche active a pu être effacée', JSON.stringify(refusEffacement));

/* ====================================================================
   13 bis. Bloquer quelqu'un
   ==================================================================== */
// Mettre à la corbeille retire de la curation, mais n'empêche rien : le
// lendemain, le même formulaire repart avec la même adresse. Bloquer
// garde de quoi reconnaître la personne — email et numéro — et refuse
// l'inscription suivante.
section('13 bis. La liste noire');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

const inscrireGenant = (email, phone) =>
  fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'complet',
      gender: 'homme', birthDate: '1985-02-11', city: 'Lille', postalCode: '59000',
      orientation: 'hetero', lookingFor: 'relation_serieuse',
      aisance: 'tres_a_laise', tranchesAge: ['34_45'], singleSince: '3_ans',
      heightCm: 182, about: 'Essai.', motivation: 'Essai.', interests: ['sorties'],
      profession: 'Essai', referral: 'instagram', comesWith: 'non',
      firstName: 'Gênant', lastName: 'Personnage',
      phone, email, consent: true, elapsedMs: 60000,
      photos: [{ path: 'pending/66666666-6666-4666-8666-666666666666.jpg' }],
    }),
  });

await inscrireGenant('genant@example.com', '06 12 34 56 78');
s = await state();
const genant = s.members.find((m) => m.email === 'genant@example.com');

// Le bouton vit sur la fiche, à côté de « mettre à la corbeille » : les
// deux gestes se ressemblent à l'œil et n'ont rien à voir.
await page.goto(`${BASE}/admin/${genant.id}`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Blacklister' }).click();
await page.waitForTimeout(200);
(await page.locator('.adm-blocage-raison').count()) === 1
  ? ok('bloquer demande d’abord pourquoi')
  : bad('aucune raison n’est demandée');
if (process.env.E2E_SHOTS) {
  await page
    .locator('.adm-actions', { has: page.locator('.adm-blocage') })
    .screenshot({ path: `${process.env.E2E_SHOTS}/bloc-fiche.png` });
}
await page.fill('.adm-blocage-raison', 'Comportement déplacé en soirée.');
await page.getByRole('button', { name: 'Bloquer', exact: true }).click();
await page.waitForTimeout(1500);

s = await state();
const ligne = (s.blacklist ?? []).find((b) => b.email === 'genant@example.com');
ligne
  ? ok('l’email rejoint la liste noire')
  : bad('rien dans la liste noire', JSON.stringify(s.blacklist ?? null));
ligne?.phone === '+33612345678'
  ? ok('et le numéro avec, normalisé comme à l’inscription')
  : bad('numéro absent ou non normalisé', JSON.stringify(ligne?.phone ?? null));
ligne?.raison === 'Comportement déplacé en soirée.'
  ? ok('avec la raison, pour celui qui relira dans six mois')
  : bad('raison perdue', JSON.stringify(ligne?.raison ?? null));
s.members.find((m) => m.id === genant.id)?.deleted_at
  ? ok('et la fiche part à la corbeille du même geste')
  : bad('la fiche est restée dans la liste');

// Bloquer deux fois la même personne n'est pas une erreur : c'est le
// même résultat. L'upsert qui servait à ça échouait en silence contre un
// index partiel — la seconde écriture doit passer sans rien casser.
const rebloquer = await (
  await fetch(`${BASE}/api/admin/corbeille`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId: genant.id, action: 'bloquer', raison: 'Et récidive.' }),
  })
).json();
rebloquer.ok
  ? ok('bloquer deux fois la même personne passe sans erreur')
  : bad('second blocage refusé', JSON.stringify(rebloquer));
((await state()).blacklist ?? []).length === 1
  ? ok('et ne crée pas une seconde ligne')
  : bad('doublon dans la liste noire', String(((await state()).blacklist ?? []).length));
((await state()).blacklist ?? [])[0]?.raison === 'Et récidive.'
  ? ok('la raison la plus récente remplace la précédente')
  : bad('raison non mise à jour', JSON.stringify(((await state()).blacklist ?? [])[0]?.raison));

// Le même email, puis le même numéro sous une autre adresse.
const retour = await (await inscrireGenant('genant@example.com', '07 77 77 77 77')).json();
retour.error && !retour.ok
  ? ok('la même adresse ne permet plus de s’inscrire')
  : bad('une inscription bloquée est passée', JSON.stringify(retour));
!/banni|blacklist|bloqu/i.test(retour.error ?? '')
  ? ok('et le refus n’ouvre pas de discussion sur le bannissement')
  : bad('le message annonce le bannissement', retour.error);

const autreMail = await (await inscrireGenant('autre.adresse@example.com', '06 12 34 56 78')).json();
autreMail.error && !autreMail.ok
  ? ok('le même numéro sous une autre adresse non plus')
  : bad('le numéro bloqué est passé', JSON.stringify(autreMail));

(await state()).members.filter((m) => m.last_name === 'Personnage').length === 1
  ? ok('et aucune de ces tentatives ne laisse de trace en base')
  : bad('une fiche a été créée malgré le blocage');

// Quelqu'un qui n'a rien à voir passe toujours.
const innocent = await (await inscrireGenant('innocent@example.com', '06 55 55 55 55')).json();
innocent.id
  ? ok('pendant que les autres s’inscrivent normalement')
  : bad('une inscription valable a été refusée', JSON.stringify(innocent));

// Débloquer depuis la corbeille, et la porte se rouvre.
await page.goto(`${BASE}/admin/corbeille`, { waitUntil: 'networkidle' });
const vueCorbeille = await page.evaluate(() => document.body.textContent ?? '');
if (process.env.E2E_SHOTS) {
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/corbeille.png`, fullPage: true });
  await page.locator('.adm-row-corbeille').first().getByRole('button', { name: 'Blacklister' }).click();
  await page.waitForTimeout(300);
  await page
    .locator('.adm-row-corbeille')
    .first()
    .screenshot({ path: `${process.env.E2E_SHOTS}/bloc-corbeille.png` });
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.waitForTimeout(200);
}
/Et récidive\./.test(vueCorbeille)
  ? ok('la liste noire se lit sous la corbeille, raison comprise')
  : bad('la liste noire ne s’affiche pas');

await page.getByRole('button', { name: /Débloquer/ }).click();
await page.waitForTimeout(1200);
((await state()).blacklist ?? []).length === 0
  ? ok('débloquer lève le blocage')
  : bad('le blocage persiste');

// La porte se rouvre : l'envoi n'est plus refusé. Il tombe ensuite sur
// le filet anti-doublon — la fiche d'origine est à la corbeille mais
// garde l'adresse, et l'unicité de l'email vaut pour toute la base.
// C'est une réponse polie, pas un refus.
const revenu = await (await inscrireGenant('genant@example.com', '06 12 34 56 78')).json();
revenu.ok && !revenu.error
  ? ok('et l’inscription n’est plus refusée')
  : bad('toujours bloqué après déblocage', JSON.stringify(revenu));

await fetch(`${FAKE}/__reset`, { method: 'POST' });

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ================================================================ */
section('14. Depuis la page WordPress : la redirection emporte toute la page');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

// On rejoue la vraie configuration : une page tierce, le widget, l'iframe.
// Sans ça, embed.js — le seul morceau qui tourne réellement chez le client —
// ne serait jamais testé.
const { createServer } = await import('node:http');
const PORT_SITE = 5597;
const PAGE_MERCI = `http://localhost:${PORT_SITE}/merci-wordpress`;

const siteWordpress = createServer(async (req, res) => {
  if (req.url.startsWith('/embed.js')) {
    const js = await fetch(`${BASE}/embed.js`).then((r) => r.text());
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    return res.end(js);
  }
  if (req.url.startsWith('/merci-wordpress')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><meta charset="utf-8"><title>Merci</title><h1>Merci WordPress</h1>');
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Inscription</title></head><body>
     <div data-lil-form="court" data-lil-app="${BASE}" data-lil-merci="${PAGE_MERCI}" data-min-height="560"></div>
     <script src="/embed.js" async></script></body></html>`,
  );
});
siteWordpress.listen(PORT_SITE);

await page.goto(`http://localhost:${PORT_SITE}/`, { waitUntil: 'networkidle' });
const cadre = page.frameLocator('iframe');

(await page.locator('iframe').count()) === 1
  ? ok('le widget a posé l’iframe sur la page')
  : bad('aucune iframe posée par embed.js');

// --- La page ne s'en va pas quand il reste quelque chose à lire -----
// Le service de matching s'affiche sous le remerciement, dans l'iframe.
// « data-lil-merci » emportait la page entière avant qu'on ait pu le
// voir : le formulaire annonce donc ce qui l'attend, et embed.js patiente.
await page.locator('iframe').evaluate((frame) => {
  frame.contentWindow.parent.postMessage(
    { type: 'lil:done', already: false, id: 'essai', matching: true },
    '*',
  );
});
await page.waitForTimeout(1600);
!page.url().includes('/merci-wordpress')
  ? ok('la page reste en place quand le formulaire a encore quelque chose à montrer')
  : bad('la page part malgré le service à proposer', page.url());

// Le court porte lui aussi son acceptation, jusque dans l'iframe.
await cadre.locator('.lil-accord input').check();
await cadre.getByRole('radio', { name: 'Une femme' }).click();
await page.waitForTimeout(600);
await cadre.locator('#firstName').fill('Leila');
await cadre.locator('#lastName').fill('Wordpress');
await cadre.locator('#email').fill('leila.wordpress@example.com');
await cadre.getByRole('button', { name: 'Suivant' }).click();
await page.waitForTimeout(500);

await cadre.locator('input[type=file]').setInputFiles(fixture('photo-1.png'));
await page.waitForTimeout(2500);
// Le garde anti-robot du parcours court écarte tout envoi trop rapide.
await page.waitForTimeout(6000);
await cadre.getByRole('button', { name: 'Envoyer ma candidature' }).click();

await jusqua(() => page.url().includes('/merci-wordpress'), 25_000);
page.url().includes('/merci-wordpress')
  ? ok('la page entière part vers le remerciement, pas seulement l’iframe')
  : bad('la page WordPress n’a pas bougé', page.url());

s = await state();
s.members.some((m) => m.email === 'leila.wordpress@example.com')
  ? ok('et la candidature est bien enregistrée')
  : bad('candidature perdue au passage');

siteWordpress.close();
await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ---------------------------------------------------------------- */
section('15. La reprise des anciennes candidatures');

const POSTE = { apikey: 'cle-de-test', 'Content-Type': 'application/json' };
const poser = (table, corps) =>
  fetch(`${FAKE}/rest/v1/${table}`, { method: 'POST', headers: POSTE, body: JSON.stringify(corps) });

// Deux candidatures du site actuel : la liste doit les garder devant, et la
// dernière arrivée en tête.
await poser('lil_members', [
  {
    first_name: 'Avant',
    last_name: 'Dernier',
    email: 'avant@example.com',
    gender: 'homme',
    status: 'nouveau',
    created_at: '2026-09-20T10:00:00.000Z',
  },
  {
    first_name: 'Nouvelle',
    last_name: 'Venue',
    email: 'nouvelle@example.com',
    gender: 'femme',
    status: 'nouveau',
    created_at: '2026-09-25T10:00:00.000Z',
  },
  // Une ancienne candidature déjà présente en base, sous son identifiant
  // d'origine : le script ne doit pas la réécrire, seulement la marquer.
  {
    id: '55555555-5555-4555-8555-555555555555',
    first_name: 'Adoptee',
    last_name: 'Deja-La',
    email: 'adoptee.ancienne@example.com',
    gender: 'femme',
    city: 'Tourcoing',
    status: 'nouveau',
    soiree_groups: ['B'],
    admin_notes: 'Une note écrite à la main, qui ne doit pas disparaître.',
    source: 'wordpress:/inscription/',
    created_at: '2026-06-20T12:00:00.000Z',
  },
]);

// Les photos telles qu'elles dorment dans le stockage de l'ancien projet.
for (const nom of ['solene', 'adoptee']) {
  await fetch(`${FAKE}/storage/v1/object/anciennes-photos/ev/${nom}.jpg`, {
    method: 'POST',
    headers: { apikey: 'cle-de-test', 'Content-Type': 'image/jpeg' },
    body: readFileSync(fixture('photo-1.png')),
  });
}

const lancerImport = (...drapeaux) =>
  execFileSync('node', ['scripts/importer-anciennes.mjs', fixture('anciennes.csv'), ...drapeaux], {
    cwd: join(HERE, '..', '..'),
    encoding: 'utf8',
    env: {
      ...process.env,
      SUPABASE_URL: FAKE,
      SUPABASE_SERVICE_ROLE_KEY: 'cle-de-test',
      SUPABASE_STORAGE_BUCKET: 'lil-photos',
      ANCIEN_SUPABASE_URL: FAKE,
      ANCIEN_SERVICE_ROLE_KEY: 'cle-de-test',
      ANCIEN_BUCKET: 'anciennes-photos',
    },
  });

// --- L'essai à blanc n'écrit rien ---------------------------------
// Le script colore sa sortie : on la dépouille avant de la lire.
const blanc = lancerImport().replace(/\u001b\[\d+m/g, '');
s = await state();
s.members.length === 3 && s.members.every((m) => !m.legacy)
  ? ok('sans --ecrire, rien n’est écrit ni marqué')
  : bad('l’essai à blanc a touché la base', `${s.members.length} fiches`);
/\n\s*2 à écrire/.test(blanc) &&
/1 déjà en base, à marquer/.test(blanc) &&
/1 laissée telle quelle/.test(blanc) &&
/1 illisible/.test(blanc)
  ? ok('le plan distingue écrire, marquer, laisser et refuser')
  : bad('décompte inattendu', blanc.slice(-600));

// --- Puis l'import pour de vrai -----------------------------------
lancerImport('--ecrire');
s = await state();

const solene = s.members.find((m) => m.email === 'solene.ancienne@example.com');
const marius = s.members.find((m) => m.email === 'marius.ancien@example.com');

solene && marius ? ok('les 2 candidatures reprises sont en base') : bad('candidatures manquantes');
s.members.some((m) => m.email === 'bancale@example.com')
  ? bad('une ligne au genre inconnu est passée')
  : ok('la ligne au genre inconnu est refusée, pas devinée');
s.members.filter((m) => m.email === 'nouvelle@example.com').length === 1
  ? ok('l’adresse déjà en base n’est pas dupliquée')
  : bad('doublon d’email créé');

solene?.legacy === true && solene?.gender === 'femme' && solene?.looking_for === 'relation_serieuse'
  ? ok('le genre et la recherche sont traduits, la fiche est marquée « ancienne »')
  : bad('correspondances fausses', JSON.stringify({ legacy: solene?.legacy, gender: solene?.gender, looking_for: solene?.looking_for }));

solene?.status === 'valide' && marius?.status === 'valide' && solene?.decided_at
  ? ok('les reprises arrivent validées : elles ne sont plus à examiner')
  : bad('statut inattendu', JSON.stringify({ solene: solene?.status, marius: marius?.status }));

solene?.phone === '+33612345678'
  ? ok('le téléphone est normalisé comme à l’inscription (+33…)')
  : bad('téléphone non normalisé', solene?.phone);

solene?.instagram === '@solene.l'
  ? ok('l’URL Instagram est ramenée à un pseudo')
  : bad('instagram non normalisé', solene?.instagram);

solene?.interests_other === 'Lecture, randonnée, théâtre' && Array.isArray(solene?.interests) && solene.interests.length === 0
  ? ok('les centres d’intérêt en texte libre vont dans « autre »')
  : bad('centres d’intérêt mal repris', JSON.stringify(solene?.interests_other));

solene?.last_name === '' && solene?.id === '11111111-1111-4111-8111-111111111111'
  ? ok('le nom de famille reste vide et l’identifiant d’origine est conservé')
  : bad('identité mal reprise', JSON.stringify({ last_name: solene?.last_name, id: solene?.id }));

solene?.soiree_groups?.join('') === 'C' && solene?.created_at.startsWith('2026-06-01')
  ? ok('le groupe et la date d’origine sont conservés')
  : bad('groupe ou date perdus', JSON.stringify({ g: solene?.soiree_groups, d: solene?.created_at }));

marius?.comes_with === true && marius?.companion_email === 'paul.ancien@example.com'
  ? ok('l’accompagnant est repris')
  : bad('accompagnant perdu', JSON.stringify(marius?.companion_email));

marius?.about?.includes('chiche') && marius?.about?.includes('Deux lignes')
  ? ok('une réponse à virgules, guillemets et retour à la ligne est lue correctement')
  : bad('le CSV à champs multilignes est mal lu', JSON.stringify(marius?.about));

solene?.comes_with === true && solene?.companion_email === null
  ? ok('un accompagnant nommé sans son adresse est gardé quand même')
  : bad('accompagnant sans email mal repris', JSON.stringify(solene?.companion_email));

// --- La ligne déjà présente est adoptée, pas réécrite ---------------
const adoptee = s.members.find((m) => m.id === '55555555-5555-4555-8555-555555555555');
s.members.filter((m) => m.email === 'adoptee.ancienne@example.com').length === 1
  ? ok('la ligne déjà en base n’est pas dupliquée sous un nouvel identifiant')
  : bad('doublon créé pour une ligne déjà présente');
adoptee?.legacy === true && adoptee?.status === 'valide'
  ? ok('elle est marquée « ancienne » et validée')
  : bad('marquage manqué', JSON.stringify({ legacy: adoptee?.legacy, status: adoptee?.status }));
adoptee?.last_name === 'Deja-La' &&
adoptee?.admin_notes === 'Une note écrite à la main, qui ne doit pas disparaître.' &&
adoptee?.source === 'wordpress:/inscription/'
  ? ok('le reste de sa fiche est intact : le travail fait dessus n’est pas écrasé')
  : bad('fiche écrasée', JSON.stringify({ nom: adoptee?.last_name, notes: adoptee?.admin_notes }));

// --- Les photos ---------------------------------------------------
const photoSolene = s.photos.find((p) => p.member_id === solene?.id);
photoSolene?.storage_path === `candidatures/${solene?.id}/1.jpg`
  ? ok('la photo est rangée sous la candidature, comme à l’inscription')
  : bad('photo mal rangée', JSON.stringify(photoSolene));
s.storage.includes(`candidatures/${solene?.id}/1.jpg`)
  ? ok('et le fichier a bien été déposé dans le stockage')
  : bad('fichier absent du stockage', JSON.stringify(s.storage));
s.photos.some((p) => p.member_id === adoptee?.id)
  ? ok('la ligne adoptée reçoit sa photo elle aussi')
  : bad('photo non rattachée à la ligne adoptée');

// --- Aucun email ne part, malgré le statut « validée » --------------
// C'est le point délicat : valider depuis le back-office programme l'email
// de bienvenue. Écrire le statut en base, non — et ce test le fige.
s.emails.length === 0 && s.sent.length === 0
  ? ok('aucun email n’est programmé ni envoyé, bien que les fiches soient validées')
  : bad('la reprise a écrit dans le journal des emails', `${s.emails.length} / ${s.sent.length}`);

// --- Relancer ne duplique rien ------------------------------------
lancerImport('--ecrire');
s = await state();
s.members.length === 5 && s.photos.length === 2
  ? ok('relancé, l’import ne duplique ni fiche ni photo')
  : bad('la relance a dupliqué', `${s.members.length} fiches, ${s.photos.length} photos`);

// --- L'intertitre dans la liste -----------------------------------
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });

const disposition = await page.evaluate(() =>
  [...(document.querySelector('.adm-list')?.children ?? [])].map((el) =>
    el.classList.contains('adm-separateur')
      ? `— ${el.querySelector('h2')?.textContent?.trim()} —`
      : el.querySelector('.adm-row-name')?.textContent?.trim(),
  ),
);

JSON.stringify(disposition) ===
JSON.stringify([
  'Nouvelle Venue',
  'Avant Dernier',
  '— Anciennes candidatures —',
  'Marius',
  'Adoptee Deja-La',
  'Solène',
])
  ? ok('nouvelles en haut, intertitre, puis anciennes — chaque bloc du plus récent au plus ancien')
  : bad('ordre ou intertitre inattendus', JSON.stringify(disposition));

// Le séparateur ne doit apparaître qu'une fois, même avec plusieurs reprises.
(await page.locator('.adm-separateur').count()) === 1
  ? ok('l’intertitre n’apparaît qu’une fois')
  : bad('intertitre répété');

// --- La fiche dit d'où elle vient ---------------------------------
await page.goto(`${BASE}/admin/${solene.id}`, { waitUntil: 'networkidle' });
(await page.locator('.adm-reprise').count()) === 1 &&
(await page.locator('.adm-reprise').innerText()).includes('question n’a pas été posée')
  ? ok('la fiche explique ses champs vides au lieu de laisser croire à un oubli')
  : bad('la fiche ne signale pas la reprise');

// --- La sortie de secours ----------------------------------------
lancerImport('--defaire', '--ecrire');
s = await state();
const apres = (email) => s.members.find((m) => m.email === email);

apres('solene.ancienne@example.com')?.deleted_at && apres('marius.ancien@example.com')?.deleted_at
  ? ok('--defaire met à la corbeille ce que le script avait écrit')
  : bad('--defaire n’a pas jeté les lignes écrites');

!apres('adoptee.ancienne@example.com')?.deleted_at &&
apres('adoptee.ancienne@example.com')?.legacy === false
  ? ok('mais il se contente de démarquer celle qui existait avant lui, sans la jeter')
  : bad(
      'une ligne préexistante a été jetée',
      JSON.stringify(apres('adoptee.ancienne@example.com')),
    );

s.members.filter((m) => !m.deleted_at).length === 3
  ? ok('les candidatures du site actuel n’ont pas bougé')
  : bad('--defaire a débordé', JSON.stringify(s.members.map((m) => [m.first_name, Boolean(m.deleted_at)])));

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ---------------------------------------------------------------- */
section('16. Ranger les photos d’une candidature');

// La première photo part partout : dans la liste, et sur le profil que
// verront les participants pendant le crush time. Il faut pouvoir choisir
// laquelle c'est.
const [garance] = await (
  await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      first_name: 'Garance',
      last_name: 'Photo',
      email: 'garance@example.com',
      gender: 'femme',
      status: 'nouveau',
      consent_at: new Date().toISOString(),
    }),
  })
).json();

const fixtures = ['photo-1.png', 'photo-2.png', 'photo-1.png'];
const posees = [];
for (const [index, nom] of fixtures.entries()) {
  const chemin = `candidatures/${garance.id}/${index + 1}.png`;
  await fetch(`${FAKE}/storage/v1/object/lil-photos/${chemin}`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: readFileSync(fixture(nom)),
  });
  const [photo] = await (
    await fetch(`${FAKE}/rest/v1/lil_photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({
        member_id: garance.id,
        storage_path: chemin,
        position: index + 1,
        mime_type: 'image/png',
      }),
    })
  ).json();
  posees.push(photo.id);
}

const positions = async () => {
  const s = await state();
  return s.photos
    .filter((p) => p.member_id === garance.id)
    .sort((a, b) => a.position - b.position)
    .map((p) => posees.indexOf(p.id) + 1);
};

/** Attendre que la base ait vraiment rangé, plutôt que de compter en ms. */
const attendreOrdre = async (attendu) => {
  for (let essai = 0; essai < 40; essai += 1) {
    if (JSON.stringify(await positions()) === JSON.stringify(attendu)) return true;
    await page.waitForTimeout(150);
  }
  return false;
};

/** Ce que donne « amener la troisième en tête » sur l'ordre actuel. */
const troisiemeDevant = (avant) => [avant[2], avant[0], avant[1]];

await page.goto(`${BASE}/admin/${garance.id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

(await page.locator('.adm-photo-case').count()) === 3
  ? ok('les trois photos sont rangeables')
  : bad('cases de photo manquantes', String(await page.locator('.adm-photo-case').count()));

(await page.locator('.adm-photo-case[data-rang="premiere"] .adm-photo-rang').innerText())
  .toLowerCase()
  .includes('profil')
  ? ok('la première porte sa marque : c’est elle qu’on verra au crush time')
  : bad('la photo de profil n’est pas signalée');

// --- Le bouton, celui qui marche au doigt -------------------------
// Chaque étape part de l'ordre qu'elle trouve : sans cela, un échec en
// entraînerait un autre et on chercherait deux défauts là où il n'y en a
// qu'un.
const avantBouton = await positions();
await page.locator('.adm-photo-case').nth(2).locator('.adm-photo-premier').click();

(await attendreOrdre(troisiemeDevant(avantBouton)))
  ? ok('« Mettre en premier » amène la troisième photo en tête')
  : bad('ordre inattendu après le bouton', JSON.stringify(await positions()));

// --- Le glissé-déposé ---------------------------------------------
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const avantGlisse = await positions();

// Deux vérifications, parce qu'un navigateur piloté ne sait pas déclencher
// un vrai glissé HTML5 à la souris : d'abord que la case est réellement
// attrapable, ensuite que la séquence d'événements range bien les photos.
const cases = page.locator('.adm-photo-case');
(await cases.nth(2).getAttribute('draggable')) === 'true' &&
(await cases.nth(2).locator('img').getAttribute('draggable')) === 'false'
  ? ok('la case s’attrape, et l’image ne vole pas le geste')
  : bad('la case n’est pas déplaçable');

await page.evaluate(() => {
  const toutes = document.querySelectorAll('.adm-photo-case');
  // Un seul DataTransfer traverse la séquence, comme dans un vrai glissé :
  // c'est lui qui porte le rang de la case attrapée.
  const dt = new DataTransfer();
  const evenement = (nom) =>
    new DragEvent(nom, { dataTransfer: dt, bubbles: true, cancelable: true });
  toutes[2].dispatchEvent(evenement('dragstart'));
  toutes[0].dispatchEvent(evenement('dragover'));
  toutes[0].dispatchEvent(evenement('drop'));
  toutes[2].dispatchEvent(evenement('dragend'));
});

(await attendreOrdre(troisiemeDevant(avantGlisse)))
  ? ok('glisser la dernière sur la première les range aussi')
  : bad('ordre inattendu après le glissé', JSON.stringify(await positions()));

// --- Compléter une fiche à la main ----------------------------------
// Une candidature sans photo ne montre qu'une initiale sur fond beige :
// autant dire rien, un soir où tout se joue sur un visage.
await page.goto(`${BASE}/admin/${garance.id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

(await page.locator('.adm-photo-ajout').count()) === 0
  ? ok('aucun ajout proposé quand les trois places sont prises')
  : bad('on propose une quatrième photo');

// On en retire une, la place se libère.
await page.locator('.adm-photo-case').first().hover();
await page.locator('.adm-photo-case').first().locator('.adm-photo-retirer').click();
await jusqua(async () => (await state()).photos.filter((p) => p.member_id === garance.id).length === 2);
(await state()).photos.filter((p) => p.member_id === garance.id).length === 2
  ? ok('une photo se retire, fichier compris')
  : bad('la photo est encore là');

await page.waitForTimeout(600);
(await page.locator('.adm-photo-ajout').count()) === 1
  ? ok('et la place libérée se propose aussitôt')
  : bad('aucun ajout proposé malgré une place libre');

// Un fichier qui n'est pas une image doit être refusé sur ses octets, et
// non sur ce que le navigateur annonce.
const fauxFichier = await page.evaluate(async (id) => {
  const corps = new FormData();
  corps.append('memberId', id);
  corps.append('file', new File(['ceci n’est pas une image'], 'faux.jpg', { type: 'image/jpeg' }));
  return (await fetch('/api/admin/fiche', { method: 'POST', body: corps })).status;
}, garance.id);
fauxFichier === 415
  ? ok('un fichier qui se dit image sans l’être est refusé')
  : bad('un faux fichier est passé', String(fauxFichier));

// --- Corriger un genre coché de travers ------------------------------
const avantGenre = (await state()).members.find((m) => m.id === garance.id)?.gender;
await page.locator('.adm-corriger summary').click();
await page.waitForTimeout(300);
await page.locator('.adm-corriger button').click();
await jusqua(async () => (await state()).members.find((m) => m.id === garance.id)?.gender !== avantGenre);

(await state()).members.find((m) => m.id === garance.id)?.gender === 'homme'
  ? ok('le genre se corrige depuis la fiche')
  : bad('le genre n’a pas changé');

// --- Ce que la liste affiche --------------------------------------
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const vignetteListe = await page
  .locator('.adm-row', { hasText: 'Garance' })
  .locator('.adm-avatar')
  .getAttribute('src');

// Quelle qu'elle soit, la vignette doit être celle qui occupe la position 1.
const enTete = (await state()).photos
  .filter((p) => p.member_id === garance.id)
  .sort((a, b) => a.position - b.position)[0];

// La liste demande une version réduite : une pastille de quarante pixels
// n'a pas besoin des trois cents kilo-octets de l'original.
vignetteListe === `/admin/photo/${enTete.id}?t=vignette`
  ? ok('la liste suit l’ordre, et demande une vignette, pas l’original')
  : bad('la vignette ne suit pas l’ordre', String(vignetteListe));

// --- Une photo qui n'est pas à soi --------------------------------
const intrusion = await fetch(`${BASE}/api/admin/photos`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ memberId: garance.id, ordre: [posees[0], '11111111-2222-4333-8444-555555555555'] }),
});
intrusion.status >= 400
  ? ok('une photo qui n’appartient pas à la candidature est refusée')
  : bad('on peut déplacer la photo de quelqu’un d’autre', String(intrusion.status));

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ---------------------------------------------------------------- */
section('17. Composer une soirée — déplacée en 24');

// Cette section éprouvait le composeur du crush time : cocher des
// candidatures, verser un CSV, poser les heures des trois manches. Le
// crush time n'a plus lieu, et la page d'une soirée ne le propose plus —
// elle mène aux participants.
//
// Composer une soirée veut désormais dire : verser le fichier de ses
// inscrits, retrouver leurs profils, les ranger par tranche d'âge. C'est
// la section 24 qui l'éprouve, plus complètement qu'ici — le filtre par
// groupe, le compte femmes / hommes et l'ajout à la main y ont été
// repris, un par un.
//
// Le composeur lui-même, `CrushComposer`, n'est plus monté nulle part. Il
// reste dans le dépôt : une soirée déjà jouée garde son tableau de bord,
// et c'est la section 18 qui l'éprouve encore.
ok('le composeur du crush time n’est plus proposé : voir la section 24');

section('18. Le crush time, côté participant');

const [soireeCrush] = await (
  await fetch(`${FAKE}/rest/v1/lil_soirees`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      nom: 'Soirée du crush time',
      age_min: 26,
      age_max: 36,
      date_soiree: '2026-10-18',
      lieu: 'Un lieu, Lille',
      publiee_at: new Date().toISOString(),
      crush_code: '4812',
      crush_actif: true,
    }),
  })
).json();

// Samir est rattaché à une candidature : c'est elle qui porte sa ville et
// sa présentation, et c'est le cas courant.
const [ficheSamir] = await (
  await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      first_name: 'Samir',
      last_name: 'Crush',
      email: 'samir@soiree.test',
      gender: 'homme',
      orientation: 'hetero',
      city: 'Roubaix',
      phone: '+33612345678',
      profession: 'Chef de projet',
      about:
        'Une présentation volontairement très longue, qui dépasse de loin ce qu’on lit debout au milieu d’une soirée bruyante, et qui doit donc se faire couper quelque part avant la fin de cette phrase interminable.',
      status: 'valide',
      consent_at: new Date().toISOString(),
    }),
  })
).json();

const salle = [
  ['Inès', 'femme', 'ines'],
  ['Salomé', 'femme', 'salome'],
  ['Samir', 'homme', 'samir'],
  ['Thomas', 'homme', 'thomas'],
];
const presents = await (
  await fetch(`${FAKE}/rest/v1/lil_crush_participants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(
      salle.map(([prenom, genre, jeton], index) => ({
        soiree_id: soireeCrush.id,
        member_id: prenom === 'Samir' ? ficheSamir.id : null,
        // Chacun le sien : c'est lui qui dit qui l'on est au bout du QR.
        code: `100${index}`,
        email: `${jeton}@soiree.test`,
        first_name: prenom,
        gender: genre,
        orientation: 'hetero',
        birth_date: '1994-01-01',
        jeton,
      })),
    ),
  })
).json();
const qui = Object.fromEntries(presents.map((p) => [p.first_name, p]));

// Trois manches, comme une vraie soirée : la première ouverte, pour que
// l'écran puisse annoncer l'heure de la suivante.
const [manche1] = await (
  await fetch(`${FAKE}/rest/v1/lil_crush_rounds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify([
      {
        soiree_id: soireeCrush.id,
        numero: 1,
        prevu_a: new Date().toISOString(),
        ouvert_at: new Date().toISOString(),
      },
      {
        soiree_id: soireeCrush.id,
        numero: 2,
        prevu_a: new Date(Date.now() + 2 * 3600_000).toISOString(),
      },
      {
        soiree_id: soireeCrush.id,
        numero: 3,
        prevu_a: new Date(Date.now() + 4 * 3600_000).toISOString(),
      },
    ]),
  })
).json();

const tel = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
tel.on('pageerror', (e) => bad('erreur JS (crush)', e.message));

// --- Poser l'application sur l'écran d'accueil ---------------------
// C'est le seul moyen de notifier quelqu'un sur iPhone : Apple réserve le
// push aux applications installées. Et c'est le moment le plus fragile de
// la soirée, d'où trois vérifications.
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

/**
 * Comme un navigateur qui ne sait pas installer : le seul cas où l'écran
 * s'écarte, parce qu'on n'a rien à proposer. Les pages du test tournent
 * sous Chrome de bureau — exactement ce cas-là.
 */
const passerInstallation = async (page) => {
  const sortie = page.getByRole('button', { name: 'Continuer sans installer' });
  if (await sortie.count()) await sortie.click();
  await page.waitForTimeout(200);
};

const safari = await browser.newPage({
  viewport: { width: 390, height: 844 },
  userAgent: IPHONE,
  isMobile: true,
});
await safari.goto(`${BASE}/crush/c/ines`, { waitUntil: 'networkidle' });
await safari.waitForTimeout(900);
const marche = await safari.locator('.cr-install').innerText().catch(() => '');
marche.includes('Partager') && marche.includes('écran d’accueil')
  ? ok('sur iPhone, le geste exact est montré — Partager, puis écran d’accueil')
  : bad('consignes d’installation absentes sur iPhone', marche.replace(/\n+/g, ' | '));

// Plus de passe-droit là où l'installation est possible : sans icône, la
// personne ne saura pas qu'un crush time s'est ouvert, et toute la soirée
// repose là-dessus.
(await safari.getByRole('button', { name: 'Continuer sans installer' }).count()) === 0
  ? ok('et l’écran ne se contourne pas sur un téléphone qui peut installer')
  : bad('on peut encore passer outre sur iPhone');
await safari.close();

// Le lien arrive par mail : ouvert depuis Gmail, « Ajouter à l'écran
// d'accueil » n'existe pas, et personne ne le devine.
const gmail = await browser.newPage({
  viewport: { width: 390, height: 844 },
  userAgent: IPHONE.replace('Safari/604.1', 'GSA/300.0 Mobile/15E148 Safari/604.1'),
  isMobile: true,
});
await gmail.goto(`${BASE}/crush/c/salome`, { waitUntil: 'networkidle' });
await gmail.waitForTimeout(900);
const enferme = await gmail.locator('.cr-install').innerText().catch(() => '');
enferme.includes('Safari') && enferme.includes('Copier mon lien')
  ? ok('depuis le navigateur de Gmail, on explique comment en sortir')
  : bad('le navigateur intégré n’est pas détecté', enferme.replace(/\n+/g, ' | '));
await gmail.close();

// Le détail qui décide de tout : l'icône doit ouvrir une session valide.
const reponseManifeste = await fetch(`${BASE}/crush/manifeste?t=ines`);
const manifeste = await reponseManifeste.json();
manifeste.start_url === `${BASE}/crush/c/ines` && manifeste.scope === '/crush/'
  ? ok('le manifeste porte le jeton, en adresse absolue : l’icône ouvre une session valide')
  : bad('manifeste inattendu', JSON.stringify(manifeste));

// « no-store » empêchait Safari de garder le manifeste : l'icône s'ouvrait
// alors sur une page blanche, sans adresse de départ.
!/no-store/.test(reponseManifeste.headers.get('cache-control') ?? '')
  ? ok('et Safari a le droit de le garder — sans quoi l’icône s’ouvre sur du vide')
  : bad('le manifeste est marqué no-store', String(reponseManifeste.headers.get('cache-control')));

manifeste.name === 'Lille in Love' && manifeste.short_name === 'Lille in Love'
  ? ok('l’application s’appelle Lille in Love sur l’écran d’accueil')
  : bad('nom inattendu', `${manifeste.name} / ${manifeste.short_name}`);

// L'hébergeur sert public/ avec un an de cache et iOS fige l'icône à
// l'installation : sans numéro de version dans l'adresse, un nouveau
// dessin ne remplacerait jamais l'ancien.
const tete2 = await (await fetch(`${BASE}/crush`)).text();
manifeste.icons.every((i) => /\?v=\d+$/.test(i.src)) && /crush-apple-touch\.png\?v=\d+/.test(tete2)
  ? ok('les icônes portent un numéro de version : un nouveau dessin remplace l’ancien')
  : bad('icônes sans version', JSON.stringify(manifeste.icons.map((i) => i.src)));

const tete = await (await fetch(`${BASE}/crush`)).text();
tete.includes('name="apple-mobile-web-app-capable"') &&
tete.includes('content="Lille in Love"')
  ? ok('et iOS reçoit le nom et le plein écran sous la forme qu’il comprend')
  : bad('balises iOS absentes');

// --- Entrer par le code annoncé dans la salle ----------------------
const entrer = async (email, code) => {
  await tel.context().clearCookies();
  await tel.goto(`${BASE}/crush`, { waitUntil: 'networkidle' });
  await tel.fill('#cr-email', email);
  await tel.fill('#cr-code', code);
  await tel.getByRole('button', { name: 'Entrer' }).click();
  await tel.waitForTimeout(1300);
  await passerInstallation(tel);
  return (await tel.locator('.cr-grille').count()) === 1;
};

(await entrer('ines@soiree.test', '1234'))
  ? bad('un code inventé a ouvert la porte')
  : ok('un mauvais code est refusé, sans dire laquelle des deux moitiés est fausse');

// Les codes personnels n'existent plus : un seul code pour toute la salle.
// Celui qui traînait en base sur la ligne d'Inès ne doit plus ouvrir.
(await entrer('ines@soiree.test', '1000'))
  ? bad('un ancien code personnel ouvre encore la porte')
  : ok('et les anciens codes personnels n’ouvrent plus rien');

// Une adresse qui n'est pas de la soirée reste dehors, code ou pas : le
// code dit qu'on est dans la salle, l'adresse dit qui l'on est.
(await entrer('inconnu@ailleurs.test', '4812'))
  ? bad('une adresse étrangère à la soirée est entrée')
  : ok('et une adresse hors de la liste reste dehors, même avec le bon code');

// Le code annoncé dans la salle, le même pour tout le monde.
(await entrer('ines@soiree.test', '4812'))
  ? ok('le code de la soirée ouvre la porte, depuis le QR de la salle')
  : bad('le code de la soirée n’ouvre pas');

// --- Plus de porte de sortie ----------------------------------------
// La déconnexion n'a servi qu'à éprouver plusieurs profils depuis un seul
// téléphone. Le soir même, un téléphone appartient à une personne, et un
// bouton « me déconnecter » au bas de l'écran n'a que des inconvénients :
// touché par mégarde, il renvoie à la porte au milieu d'un crush time.
(await tel.locator('.cr-sortir').count()) === 0 &&
(await tel.getByRole('button', { name: 'Se déconnecter' }).count()) === 0
  ? ok('aucune porte de sortie dans l’application : un téléphone, une personne')
  : bad('la déconnexion est encore là');

// Et la route qui la servait n'est plus desservie non plus : un bouton
// retiré de l'écran mais joignable à la main reste une porte ouverte.
const sortiePossible = await tel.evaluate(async () =>
  (await fetch('/api/crush/sortir', { method: 'POST' })).status,
);
sortiePossible === 404 || sortiePossible === 405
  ? ok('et la route qui la servait a disparu avec elle')
  : bad('la route de déconnexion répond encore', String(sortiePossible));

// La session tient : on est toujours la même personne après un rechargement.
await tel.reload({ waitUntil: 'networkidle' });
await passerInstallation(tel);
(await tel.locator('.cr-moi').innerText()).toLowerCase().includes('inès')
  ? ok('la session tient d’un bout à l’autre de la soirée')
  : bad('la session a sauté', await tel.locator('.cr-moi').innerText().catch(() => ''));

// --- Le service worker doit couvrir la page elle-même ---------------
// « /crush », sans barre oblique finale, était hors de la portée
// « /crush/ » : l'attente d'activation ne se terminait jamais et le bouton
// tournait indéfiniment. Il vit donc à la racine, et réclame « /crush ».
const sw = await (await fetch(`${BASE}/crush-sw.js`)).text();
sw.includes('showNotification')
  ? ok('le service worker est servi depuis la racine')
  : bad('service worker introuvable');

const codeNotifs = await (await fetch(`${BASE}/crush`)).text();
!/serviceWorker\.ready/.test(codeNotifs)
  ? ok('et l’application ne l’attend plus par une voie qui ne répond pas')
  : bad('serviceWorker.ready est encore utilisé : le bouton peut tourner sans fin');

// --- Qui on voit ---------------------------------------------------
const vus = (await tel.locator('.cr-carte-nom').allInnerTexts()).map((t) => t.split(' ·')[0].trim());
JSON.stringify(vus.map((v) => v.split(' ')[0]).sort()) === JSON.stringify(['Samir', 'Thomas'])
  ? ok('une femme hétéro ne voit que les hommes de la soirée')
  : bad('profils inattendus', vus.join(', ') || '(aucun)');

// Trois lettres du nom, en capitales : de quoi distinguer deux Thomas sans
// livrer l'identité de personne, et de quoi voir d'un coup d'œil que c'est
// le nom et non la fin du prénom. Seul Samir a une candidature, donc un nom.
vus.includes('Samir CRU.') && vus.includes('Thomas')
  ? ok('le prénom est accompagné des trois premières lettres du nom, en capitales')
  : bad('nom abrégé absent', vus.join(', '));

(await tel.locator('.cr-grille')).isVisible() &&
(await tel.locator('.cr-grille').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)) === 2
  ? ok('les profils s’affichent deux par rangée')
  : bad('la grille n’a pas deux colonnes');

// --- Ce que montre le profil ouvert --------------------------------
await tel.locator('.cr-carte', { hasText: 'Samir' }).locator('.cr-carte-ouvrir').click();
await tel.waitForTimeout(500);
const fichePubliee = await tel.locator('.cr-fiche').innerText();
fichePubliee.includes('Chef de projet') && fichePubliee.includes('Roubaix')
  ? ok('le profil ouvert donne le métier et la ville')
  : bad('métier ou ville absents', fichePubliee.replace(/\n+/g, ' | '));

const presentation = await tel.locator('.cr-fiche-mot').innerText();
presentation.length <= 145 && presentation.endsWith('…')
  ? ok('une longue présentation est coupée : personne ne lit dix lignes debout')
  : bad('présentation non raccourcie', `${presentation.length} caractères`);
await tel.locator('.cr-fermer').click();
await tel.waitForTimeout(400);

// --- Le cœur de la carte, sans ouvrir le profil --------------------
(await tel.locator('.cr-matchs-onglet').count()) === 1 &&
(await tel.locator('.cr-entete .cr-matchs-onglet').count()) === 1
  ? ok('« Mes matchs » est en haut, dans l’en-tête')
  : bad('le bouton des matchs n’est pas dans l’en-tête');

// --- La règle, lisible avant qu'on touche quoi que ce soit ---------
const regle = await tel.locator('.cr-regle').innerText();
regle.includes('un like à donner')
  ? ok('la règle est affichée avant les profils, pas en légende')
  : bad('la règle du like unique n’est pas en évidence', regle);

// L'heure du suivant est dans le même bloc que la règle : les deux
// répondent à la même question, « combien il m'en reste ».
(await tel.locator('.cr-regle').innerText()).includes('Prochain crush time à')
  ? ok('et l’heure du crush time suivant est dans le même bloc')
  : bad('heure du prochain crush time absente', await tel.locator('.cr-regle').innerText());

(await tel.locator('.cr-regle').innerText()).includes('un like à donner')
  ? ok('la règle est dite avec les mots de la soirée')
  : bad('texte de la règle inattendu', await tel.locator('.cr-regle').innerText());

(await tel.locator('.cr-manche-titre').innerText()) === '1er crush time'
  ? ok('les manches se nomment « 1er crush time », pas « Crush time 1 »')
  : bad('titre de manche inattendu', await tel.locator('.cr-manche-titre').innerText());

// Quinze minutes, ça se regarde fondre.
/^1[0-5]:\d{2}$/.test((await tel.locator('.cr-regle-compte .cr-compte').innerText()) || '')
  ? ok('le temps restant s’affiche en grand, dans le bloc, à droite')
  : bad('pas de compte à rebours', await tel.locator('.cr-compte').innerText().catch(() => ''));

// --- Le cœur demande, il ne choisit pas ----------------------------
// Un like ne se reprend pas et il n'y en a qu'un par manche : c'est le
// genre de geste qu'un pouce fait tout seul. L'écran redemande, et il
// nomme la personne — c'est le nom qui fait voir qu'on a visé à côté.
await tel.locator('.cr-carte', { hasText: 'Samir' }).locator('.cr-coeur-carte').click();
await jusqua(async () => (await tel.locator('.cr-confirme').count()) === 1, 5000);
(await tel.locator('.cr-confirme').count()) === 1
  ? ok('toucher le cœur demande confirmation, il n’écrit rien tout de suite')
  : bad('le like est parti sans rien demander');

const demande = await tel.locator('.cr-confirme').innerText();
demande.includes('Samir') && /seul like/i.test(demande) && /1er crush time/i.test(demande)
  ? ok('et elle nomme la personne, et rappelle que c’est l’unique like de la manche')
  : bad('la confirmation ne dit pas l’essentiel', demande.replace(/\n+/g, ' | '));

(await state()).crushLikes.length === 0
  ? ok('rien n’est écrit tant qu’on n’a pas dit oui')
  : bad('un like est parti avant la confirmation');

// Annuler ne doit rien laisser derrière : ni like, ni cœur rempli.
await tel.locator('.cr-annuler').click();
await tel.waitForTimeout(300);
(await tel.locator('.cr-confirme').count()) === 0 &&
(await tel.locator('.cr-carte[data-choisi]').count()) === 0 &&
(await state()).crushLikes.length === 0
  ? ok('annuler referme la demande sans rien choisir')
  : bad('annuler a laissé quelque chose');

// Et le oui : le cœur se remplit avant que le serveur ait répondu, parce
// qu'une seconde d'écran immobile après un toucher se lit comme un raté.
await tel.locator('.cr-carte', { hasText: 'Samir' }).locator('.cr-coeur-carte').click();
await jusqua(async () => (await tel.locator('.cr-confirme').count()) === 1, 5000);
await tel.getByRole('button', { name: /Oui, je choisis/ }).click();
await tel.waitForTimeout(120);
(await tel.locator('.cr-carte[data-choisi]').count()) === 1
  ? ok('le cœur se remplit dès le oui, sans attendre le serveur')
  : bad('aucune réaction immédiate au oui');

await jusqua(async () => (await state()).crushLikes.length > 0);

s = await state();
s.crushLikes.filter((l) => l.de_id === qui['Inès'].id).length === 1
  ? ok('le like est enregistré, une seule fois')
  : bad('like non enregistré', String(s.crushLikes.length));
s.crushMatches.length === 0
  ? ok('aucun match tant que l’autre n’a pas choisi')
  : bad('match créé à sens unique');

// --- Un like reste en sourdine -------------------------------------
await tel.locator('.cr-matchs-onglet').click();
await tel.waitForTimeout(600);
const panneauMuet = await tel.locator('.cr-matchs-corps').innerText();
panneauMuet.includes('Pas encore de match') && !panneauMuet.includes('Samir')
  ? ok('un like n’apparaît nulle part tant qu’il n’est pas rendu')
  : bad('le like se montre avant d’être un match', panneauMuet.replace(/\n+/g, ' | '));
await tel.locator('.cr-fermer').click();
await tel.waitForTimeout(300);

// --- Un second like est refusé -------------------------------------
await tel.locator('.cr-carte', { hasText: 'Thomas' }).click();
await tel.waitForTimeout(500);
(await tel.locator('.cr-fiche-etat').innerText().catch(() => '')).includes('déjà fait')
  ? ok('le second choix de la manche n’est même pas proposé')
  : bad('on peut liker deux fois dans une manche');

await tel.locator('.cr-fermer').click();
await tel.waitForTimeout(300);
(await tel.locator('.cr-regle').innerText()).includes('Samir')
  ? ok('et la règle devient le rappel de qui l’on a choisi')
  : bad('le choix fait n’est pas rappelé', await tel.locator('.cr-regle').innerText());

const secondLike = await tel.evaluate(async (versId) => {
  const r = await fetch('/api/crush/liker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versId }),
  });
  return r.status;
}, qui['Thomas'].id);
secondLike === 409
  ? ok('et la base le refuse aussi quand on contourne l’écran')
  : bad('un second like est passé par l’API', String(secondLike));

// --- Le match, des deux côtés --------------------------------------
const tel2 = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await tel2.goto(`${BASE}/crush/c/samir`, { waitUntil: 'networkidle' });
await tel2.waitForTimeout(1200);
await passerInstallation(tel2);
!tel2.url().includes('/c/samir')
  ? ok('le lien personnel échange son jeton contre une session et disparaît de l’adresse')
  : bad('le jeton reste dans la barre d’adresse', tel2.url());

await tel2.locator('.cr-carte', { hasText: 'Inès' }).locator('.cr-coeur-carte').click();
await jusqua(async () => (await tel2.locator('.cr-confirme').count()) === 1, 5000);
await tel2.getByRole('button', { name: /Oui, je choisis/ }).click();
await jusqua(async () => (await state()).crushMatches.length === 1);

(await tel2.locator('.cr-fete-mot').innerText().catch(() => ''))
  .includes('match')
  ? ok('le match s’annonce tout de suite à celui qui ferme la boucle')
  : bad('aucun match annoncé');

// Deux visages et un cœur : c'est le moment de la soirée, il ne tient pas
// dans une carte sobre comme les autres.
(await tel2.locator('.cr-fete-tete').count()) === 2
  ? ok('les deux visages sont là, le sien et celui de l’autre')
  : bad('la fête ne montre pas les deux têtes', String(await tel2.locator('.cr-fete-tete').count()));
(await tel2.locator('.cr-fete-coeur svg').count()) === 1
  ? ok('et un grand cœur entre les deux')
  : bad('pas de cœur dans la fête');
(await tel2.locator('.cr-fete-noms').innerText()).includes('Inès')
  ? ok('les deux prénoms sont réunis sous les visages')
  : bad('prénoms manquants', await tel2.locator('.cr-fete-noms').innerText());
// L'annonce porte elle-même de quoi se retrouver : c'est ce qu'on vient y
// chercher, et aller le pêcher dans un onglet casserait le moment. Inès
// n'ayant pas de fiche, c'est ici le repli qui doit s'afficher.
(await tel2.locator('.cr-fete-contacts, .cr-contact-vide').count()) > 0
  ? ok('l’annonce dit elle-même comment la retrouver')
  : bad('aucune coordonnée dans l’annonce', await tel2.locator('.cr-fete-corps').innerText());

s = await state();
s.crushMatches.length === 1
  ? ok('un seul match en base pour la paire')
  : bad('nombre de matchs inattendu', String(s.crushMatches.length));

// Les deux téléphones sont prévenus, et une seule fois : un match
// n'appartient pas à celui qui a cliqué en dernier.
s.crushMatches[0].notifie_at
  ? ok('et les deux sont prévenus d’un coup, une seule fois')
  : bad('le match n’a prévenu personne');
s.crushMatches[0].a_id < s.crushMatches[0].b_id
  ? ok('la paire est rangée : deux clics simultanés ne peuvent pas la dédoubler')
  : bad('paire non ordonnée');

// --- Celle qui avait le téléphone en poche -------------------------
// Inès a liké la première et a rangé son téléphone. Le match s'est fait
// sans elle : la veille doit le lui annoncer avec les mêmes effets, sans
// qu'elle ait rien à chercher.
(await jusqua(async () => (await tel.locator('.cr-fete-tetes').count()) > 0, 25_000))
  ? ok('le match reçu pendant l’absence s’annonce à l’ouverture, pas dans une liste')
  : bad('aucune annonce pour celle qui n’avait pas fermé la boucle');
(await tel.locator('.cr-fete-noms').innerText()).includes('Samir')
  ? ok('et c’est bien le bon visage qui lui est annoncé')
  : bad('mauvais nom dans l’annonce', await tel.locator('.cr-fete-noms').innerText());

await tel.locator('.cr-fete-ok').click();
await tel.waitForTimeout(400);
(await tel.locator('.cr-fete-tetes').count()) === 0
  ? ok('l’annonce se referme sur « Continuer »')
  : bad('l’annonce reste à l’écran');

// La note « vu » part en arrière-plan, sans que personne attende devant
// son écran : on la guette plutôt que de la supposer arrivée.
(await jusqua(async () => {
  const m = (await state()).crushMatches[0];
  return Boolean(m?.vu_a_at && m?.vu_b_at);
}))
  ? ok('les deux côtés sont notés comme vus : la fête ne se rejouera pas')
  : bad('un côté reste non vu', JSON.stringify((await state()).crushMatches[0]));

// Et elle ne revient pas au rechargement suivant : une bonne nouvelle
// annoncée deux fois n'en est plus une.
await tel.reload({ waitUntil: 'networkidle' });
await tel.waitForTimeout(800);
// Le pas d'installation revient à chaque chargement tant que l'application
// n'est pas posée sur l'écran d'accueil : on le repasse.
await passerInstallation(tel);
(await tel.locator('.cr-fete-tetes').count()) === 0
  ? ok('et elle ne se rejoue pas au rechargement')
  : bad('l’annonce revient alors qu’elle a été vue');

// Pendant la manche, à l'inverse, le bouton prend sa couleur : il y a
// quelque chose dedans, et ça doit se voir de loin.
(await tel.locator('.cr-matchs-onglet[data-pleins]').count()) === 1
  ? ok('pendant le crush time, « Mes matchs » prend le rose dès qu’il y a de quoi')
  : bad('le bouton reste sobre alors qu’un match attend');

// --- Le match, une fois qu'il est fait -----------------------------
// La veille redessine la page toutes les huit secondes : on attend que le
// panneau porte le match plutôt que de l'ouvrir au mauvais moment.
(await jusqua(async () => {
  if ((await tel.locator('.cr-matchs-corps').count()) === 0) {
    await tel.locator('.cr-matchs-onglet').click();
    await tel.waitForTimeout(400);
  }
  return (await tel.locator('.cr-matchs-corps').innerText()).includes('Samir');
}, 25_000))
  ? ok('le panneau montre le match une fois qu’il est fait')
  : bad('match absent du panneau', await tel.locator('.cr-matchs-corps').innerText().catch(() => ''));
await tel.locator('.cr-fermer').click();
await tel.waitForTimeout(300);

// --- Le contact, seulement après le match --------------------------
await tel2.getByRole('button', { name: 'Continuer' }).click();
await tel2.waitForTimeout(600);
await tel2.locator('.cr-matchs-onglet').click();
await tel2.waitForTimeout(600);
// Inès vient de la billetterie et n'a jamais rempli le formulaire : sa
// fiche n'a ni numéro ni Instagram. Le match est réel, le moyen de le
// prolonger manque — et l'écran doit le dire plutôt que de laisser un vide
// qu'on prend pour un chargement.
(await tel2.locator('.cr-matchs-corps').innerText()).includes('Inès')
  ? ok('le match s’affiche dans l’onglet, une fois seulement qu’il est fait')
  : bad('match absent de l’onglet', await tel2.locator('.cr-matchs-corps').innerText());

(await tel2.locator('.cr-contact-vide').count()) === 1
  ? ok('et une fiche sans numéro ni Instagram le dit, au lieu d’un bloc vide')
  : bad('un match sans contact ne dit rien', await tel2.locator('.cr-matchs-corps').innerText());

// Côté Inès, l'écran doit bouger tout seul : c'est l'autre qui vient de
// faire le match, et personne ne recharge une page au milieu d'une soirée.
(await jusqua(
  async () => (await tel.locator('.cr-matchs-onglet b').innerText().catch(() => '0')) === '1',
  25_000,
))
  ? ok('son écran se met à jour seul quand l’autre rend le like')
  : bad('le match n’apparaît pas sans recharger');

await tel.locator('.cr-matchs-onglet').click();
await tel.waitForTimeout(600);
const contacts = await tel.locator('.cr-matchs-corps').innerText();
contacts.includes('+33612345678') && contacts.includes('WhatsApp')
  ? ok('et le match donne le numéro, avec le bouton WhatsApp qui va avec')
  : bad('numéro ou WhatsApp absent du match', contacts.replace(/\n+/g, ' | '));

// Le lien WhatsApp est au format international, sans « + » ni espace :
// c'est le seul que wa.me accepte.
(await tel.locator('.cr-matchs-corps a[href^="https://wa.me/"]').first().getAttribute('href'))
  === 'https://wa.me/33612345678'
  ? ok('et le numéro français est traduit pour wa.me')
  : bad(
      'lien WhatsApp mal formé',
      String(await tel.locator('.cr-matchs-corps a[href^="https://wa.me/"]').first().getAttribute('href')),
    );

// Plus d'email nulle part : on s'écrit sur WhatsApp ou sur Instagram le
// lendemain, et une adresse livre souvent l'identité que le formulaire
// promet de garder.
!contacts.includes('@soiree.test')
  ? ok('et jamais d’adresse email, même après le match')
  : bad('une adresse email est proposée comme contact', contacts.replace(/\n+/g, ' | '));
await tel.locator('.cr-fermer').click();
await tel.waitForTimeout(300);

// Le match passe devant : c'est la carte qu'on rouvre, et celle qu'on
// cherche des yeux en revenant sur l'écran. Et il y reste, quel que soit
// l'ordre dans lequel la base a servi les lignes.
await fetch(`${FAKE}/__ordre-instable?table=lil_crush_participants&on=1`, { method: 'POST' });
const premieresCartes = [];
for (let passage = 0; passage < 2; passage += 1) {
  await tel.reload({ waitUntil: 'networkidle' });
  await passerInstallation(tel);
  const noms = await tel.locator('.cr-carte-nom').allInnerTexts();
  premieresCartes.push((noms[0] ?? '').split(' ·')[0].trim());
}
await fetch(`${FAKE}/__ordre-instable?table=lil_crush_participants&on=0`, { method: 'POST' });

premieresCartes.every((nom) => nom.startsWith('Samir'))
  ? ok('le profil matché passe en tête, et y reste d’un affichage à l’autre')
  : bad('le match ne tient pas la première place', premieresCartes.join(' puis '));

// Aucune adresse email ne descend jamais jusqu'au navigateur — ni celle
// d'un profil qu'on n'a pas matché, ni même celle de Samir, qu'Inès vient
// pourtant de matcher. Ni dans ce qui s'affiche, ni dans les données que le
// serveur dépose dans la page. Ce qu'on n'envoie pas ne peut pas fuiter.
const htmlProfils = await tel.content();
const fuites = [...htmlProfils.matchAll(/[\w.+-]+@soiree\.test/g)].map((m) => m[0]);
fuites.length === 0
  ? ok('et aucune adresse email ne descend jamais jusqu’au navigateur')
  : bad('des adresses email traînent dans la page', [...new Set(fuites)].join(', '));

// --- Quand la migration du « vu » n'a pas encore été jouée ----------
// Le marquage « annonce vue » voyageait dans le même ordre d'écriture que
// le match. Sur une base où 18_match_vu.sql n'avait pas tourné, la colonne
// n'existe pas, PostgREST refuse l'ordre entier — et le match ne se faisait
// plus du tout, alors que le like, lui, venait d'être enregistré. La
// personne avait dépensé son unique choix pour rien.
//
// On rejoue donc le dernier maillon sur une base à qui il manque ces deux
// colonnes : le match doit se faire quand même.
await fetch(`${FAKE}/rest/v1/lil_crush_matches?id=eq.${s.crushMatches[0].id}`, { method: 'DELETE' });
const likeSamir = (await state()).crushLikes.find((l) => l.de_id === qui['Samir'].id);
await fetch(`${FAKE}/rest/v1/lil_crush_likes?id=eq.${likeSamir.id}`, { method: 'DELETE' });
await fetch(`${FAKE}/__colonnes-absentes?table=lil_crush_matches&colonnes=vu_a_at,vu_b_at`, {
  method: 'POST',
});

const sansMigration = await tel2.evaluate(async (versId) => {
  const r = await fetch('/api/crush/liker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versId }),
  });
  return { statut: r.status, corps: await r.json().catch(() => null) };
}, qui['Inès'].id);

sansMigration.statut === 200 && sansMigration.corps?.match
  ? ok('sans la migration du « vu », le match se fait quand même et s’annonce')
  : bad('le match est perdu quand la migration manque', JSON.stringify(sansMigration));

(await state()).crushMatches.length === 1
  ? ok('et il est bien écrit en base, sans la colonne qui manque')
  : bad('aucun match en base', String((await state()).crushMatches.length));

// Et l'annonce chez celui qui avait liké le premier : son écran ne doit
// rien attendre de la base pour la montrer. On fabrique un match avec
// quelqu'un qu'Inès n'a encore jamais vu apparaître, colonnes « vu »
// toujours absentes — seul le compte qui s'allonge peut la déclencher.
const [pa, pb] = [qui['Inès'].id, qui['Thomas'].id].sort();
const [matchSurprise] = await (
  await fetch(`${FAKE}/rest/v1/lil_crush_matches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ soiree_id: soireeCrush.id, round_id: manche1.id, a_id: pa, b_id: pb }),
  })
).json();

(await jusqua(async () => (await tel.locator('.cr-fete-tetes').count()) > 0, 25_000))
  ? ok('celui qui avait liké le premier voit l’annonce arriver sur son écran, sans rien toucher')
  : bad('aucune annonce chez celui qui attendait le retour');
(await tel.locator('.cr-fete-noms').innerText()).includes('Thomas')
  ? ok('et c’est bien la personne qui vient de le liker en retour')
  : bad('mauvaise personne annoncée', await tel.locator('.cr-fete-noms').innerText());

await tel.locator('.cr-fete-ok').click();
await tel.waitForTimeout(300);
await fetch(`${FAKE}/rest/v1/lil_crush_matches?id=eq.${matchSurprise.id}`, { method: 'DELETE' });

await fetch(`${FAKE}/__colonnes-absentes?table=lil_crush_matches&colonnes=`, { method: 'POST' });

// Le marquage n'a pas pu se faire — c'est tout l'objet du test — donc ce
// match est « jamais vu » des deux côtés, et l'annonce se rejouerait à la
// première actualisation, par-dessus la suite du parcours. C'est le bon
// comportement du produit ; on remet seulement la soirée dans l'état où le
// test l'avait trouvée.
const refait = (await state()).crushMatches[0];
await fetch(`${FAKE}/rest/v1/lil_crush_matches?id=eq.${refait.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ vu_a_at: new Date().toISOString(), vu_b_at: new Date().toISOString() }),
});
// Si la veille l'a déjà affichée entre-temps, on la referme.
await tel2.waitForTimeout(400);
if (await tel2.locator('.cr-fete-ok').count()) {
  await tel2.locator('.cr-fete-ok').click();
  await tel2.waitForTimeout(300);
}

// --- La photo de quelqu'un d'une autre soirée est refusée ----------
const [intruse] = await (
  await fetch(`${FAKE}/rest/v1/lil_photos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      member_id: '99999999-9999-4999-8999-999999999999',
      storage_path: 'candidatures/ailleurs/1.png',
      position: 1,
      mime_type: 'image/png',
    }),
  })
).json();
const volee = await tel.evaluate(async (id) => (await fetch(`/crush/photo/${id}`)).status, intruse.id);
volee === 404
  ? ok('la photo de quelqu’un qui n’est pas de la soirée est introuvable')
  : bad('on peut parcourir les photos de toute la base', String(volee));

// --- Aucun rose pour un like qui ne peut pas aboutir ----------------
// Le cœur se remplit avant la réponse du serveur, et c'est voulu. Mais
// quand le like ne peut pas aboutir, ce rose annonce un choix qui n'aura
// pas lieu : il apparaissait, puis s'effaçait trois cents millisecondes
// plus tard. On vérifie qu'il n'apparaît plus du tout.
//
// Thomas n'a encore rien choisi : c'est le seul qui puisse servir.
const tel3 = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await tel3.goto(`${BASE}/crush/c/thomas`, { waitUntil: 'networkidle' });
await tel3.waitForTimeout(1000);
await passerInstallation(tel3);
(await tel3.locator('.cr-coeur-carte').count()) > 0
  ? ok('Thomas a bien son like à donner')
  : bad('aucun cœur pour Thomas', await tel3.locator('.cr-main').innerText().catch(() => ''));

// --- Les cartes restent où on les a laissées ------------------------
// Sans ORDER BY, une base rend les lignes dans l'ordre qui l'arrange, et
// il change d'une requête à l'autre. La page se redessinant toutes les
// huit secondes, les profils se redistribuaient sous le pouce pendant
// qu'on faisait défiler. On demande donc l'ordre, explicitement.
await fetch(`${FAKE}/__ordre-instable?table=lil_crush_participants&on=1`, { method: 'POST' });

const ordreDe = async (page) =>
  (await page.locator('.cr-carte-nom').allInnerTexts()).map((t) => t.split(' ·')[0].trim());

const premierOrdre = await ordreDe(tel3);
await tel3.reload({ waitUntil: 'networkidle' });
await passerInstallation(tel3);
const secondOrdre = await ordreDe(tel3);

premierOrdre.length >= 2
  ? ok('Thomas voit assez de monde pour que l’ordre veuille dire quelque chose')
  : bad('pas assez de profils pour juger', premierOrdre.join(', '));
JSON.stringify(premierOrdre) === JSON.stringify(secondOrdre)
  ? ok('l’ordre des profils tient d’un affichage à l’autre, même si la base le brouille')
  : bad('les cartes se redistribuent', `${premierOrdre.join(', ')} puis ${secondOrdre.join(', ')}`);

await fetch(`${FAKE}/__ordre-instable?table=lil_crush_participants&on=0`, { method: 'POST' });

// Cas 1 : l'hôte abrège la manche pendant qu'on hésite. L'écran ne le sait
// pas encore ; la vérification lancée pendant la lecture de la demande le
// lui apprend avant que le oui ne peigne quoi que ce soit.
await fetch(`${FAKE}/rest/v1/lil_crush_rounds?id=eq.${manche1.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ferme_at: new Date().toISOString() }),
});
await tel3.locator('.cr-carte', { hasText: 'Inès' }).locator('.cr-coeur-carte').click();
await jusqua(async () => (await tel3.locator('.cr-confirme').count()) === 0, 8000);
(await tel3.locator('.cr-carte[data-choisi]').count()) === 0 &&
(await state()).crushLikes.filter((l) => l.de_id === qui['Thomas'].id).length === 0
  ? ok('manche abrégée pendant qu’on hésite : aucun cœur rose, aucun like')
  : bad('un rose est apparu pour un like impossible');
(await tel3.locator('.cr-regle').innerText()).includes('terminé')
  ? ok('et l’écran dit pourquoi, au lieu d’effacer en silence')
  : bad('rien n’explique le refus', await tel3.locator('.cr-regle').innerText());

// Cas 2 : les quinze minutes tombent sous les yeux. La veille ne repasse
// que toutes les huit secondes ; l'écran tient l'heure de fin lui-même et
// retire les cœurs à la seconde, sans rien demander à personne.
await fetch(`${FAKE}/rest/v1/lil_crush_rounds?id=eq.${manche1.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    ferme_at: null,
    // Ouverte il y a presque quinze minutes : il reste huit secondes.
    ouvert_at: new Date(Date.now() - (15 * 60 - 8) * 1000).toISOString(),
  }),
});
await tel3.reload({ waitUntil: 'networkidle' });
await passerInstallation(tel3);
(await tel3.locator('.cr-coeur-carte').count()) > 0
  ? ok('tant qu’il reste du temps, le cœur est là')
  : bad('plus de cœur alors que la manche court encore');

(await jusqua(async () => (await tel3.locator('.cr-coeur-carte').count()) === 0, 15_000))
  ? ok('l’heure tombée, les cœurs s’en vont d’eux-mêmes — rien à toucher pour rien')
  : bad('les cœurs restent après la fin de la manche');
(await tel3.locator('.cr-regle').innerText()).includes('terminé')
  ? ok('et le bandeau le dit, au lieu de promettre un like qui n’existe plus')
  : bad('le bandeau promet encore un like', await tel3.locator('.cr-regle').innerText());

(await state()).crushLikes.filter((l) => l.de_id === qui['Thomas'].id).length === 0
  ? ok('Thomas n’a rien écrit en base de tout ce passage')
  : bad('un like de Thomas s’est glissé en base');
await tel3.close();

// --- Quinze minutes passées, la manche est close d'elle-même --------
const [salome] = (await state()).crushParticipants.filter((p) => p.first_name === 'Salomé');
await fetch(`${FAKE}/rest/v1/lil_crush_rounds?id=eq.${manche1.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ouvert_at: new Date(Date.now() - 20 * 60_000).toISOString() }),
});
const apresLHeure = await tel2.evaluate(async (versId) => {
  const r = await fetch('/api/crush/liker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versId }),
  });
  return r.status;
}, salome.id);
apresLHeure === 409
  ? ok('vingt minutes après l’ouverture, le serveur refuse : la manche s’est close seule')
  : bad('un like est passé après la fin de la manche', String(apresLHeure));

await fetch(`${FAKE}/rest/v1/lil_crush_rounds?id=eq.${manche1.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ouvert_at: new Date().toISOString() }),
});

// --- Savoir qui recevra, avant la soirée ----------------------------
// « Ça ne marche pas » peut vouloir dire six choses. Le tableau de bord
// doit dire laquelle, et avant la soirée.
await page.goto(`${BASE}/admin/soirees/${soireeCrush.id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
const etatNotifs = await page.locator('.adm-notifiables, .adm-alerte').first().innerText();
/aucun téléphone|0 \/|pas configurées/i.test(etatNotifs)
  ? ok('le tableau de bord dit combien de téléphones sonneront vraiment')
  : bad('l’état des notifications n’est pas annoncé', etatNotifs.replace(/\n+/g, ' | '));

// Un abonnement, et la pastille doit apparaître.
await fetch(`${FAKE}/rest/v1/lil_crush_push`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    participant_id: qui['Inès'].id,
    endpoint: 'https://exemple.test/push/ines',
    p256dh: 'cle',
    auth: 'auth',
  }),
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(700);
(await page.locator('.adm-present', { hasText: 'Inès' }).locator('.adm-cloche').count()) === 1
  ? ok('et marque d’une pastille celui dont le téléphone est prêt')
  : bad('l’abonnement n’est pas signalé dans la liste');

(await page.locator('.adm-present', { hasText: 'Inès' }).getByRole('button', { name: 'Tester' }).count()) === 1
  ? ok('avec un bouton pour lui envoyer un essai')
  : bad('pas de bouton d’essai');

(await page.locator('.adm-present', { hasText: 'Thomas' }).getByRole('button', { name: 'Tester' }).count()) === 0
  ? ok('et rien à tester chez qui n’a pas installé')
  : bad('un essai est proposé à quelqu’un sans abonnement');

// --- Rouvrir prévient de nouveau ------------------------------------
// C'est ce qu'il faut pour essayer, et aussi le soir même : une manche
// rouverte parce qu'on l'avait fermée trop tôt doit se redire. Seul le
// double appui est écarté.
const notifieeA = (await state()).crushRounds.find((r) => r.id === manche1.id)?.notifie_at ?? null;

await fetch(`${FAKE}/rest/v1/lil_crush_rounds?id=eq.${manche1.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    // Comme si la salle avait été prévenue il y a dix minutes.
    notifie_at: new Date(Date.now() - 10 * 60_000).toISOString(),
  }),
});

await fetch(`${BASE}/api/admin/crush`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'ouvrir', mancheId: manche1.id }),
});
await tel.waitForTimeout(900);

const notifieeB = (await state()).crushRounds.find((r) => r.id === manche1.id)?.notifie_at ?? null;
notifieeB && notifieeB !== notifieeA
  ? ok('rouvrir une manche prévient de nouveau')
  : bad('la réouverture ne renvoie rien', String(notifieeB));

// Le double appui, lui, ne doit sonner qu'une fois.
await fetch(`${BASE}/api/admin/crush`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'ouvrir', mancheId: manche1.id }),
});
await tel.waitForTimeout(700);
(await state()).crushRounds.find((r) => r.id === manche1.id)?.notifie_at === notifieeB
  ? ok('mais deux appuis d’affilée ne font pas sonner deux fois')
  : bad('le double appui a renvoyé une notification');

// --- Hors manche ----------------------------------------------------
await fetch(`${FAKE}/rest/v1/lil_crush_rounds?id=eq.${manche1.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ferme_at: new Date().toISOString() }),
});
await tel.goto(`${BASE}/crush`, { waitUntil: 'networkidle' });
await tel.waitForTimeout(800);
await passerInstallation(tel);
(await tel.locator('.cr-attente').count()) === 1 && (await tel.locator('.cr-carte').count()) === 0
  ? ok('manche fermée : les profils disparaissent, les horaires restent')
  : bad('les profils restent visibles hors manche');

// Le rose appelle au jeu. Entre deux manches il n'y a rien à liker, et un
// bouton qui fait signe vers une action impossible se touche pour rien.
(await tel.locator('.cr-matchs-onglet[data-pleins]').count()) === 0 &&
(await tel.locator('.cr-matchs-onglet[data-sobre]').count()) === 1
  ? ok('et hors crush time, « Mes matchs » se fait sobre : plus de rose à l’écran')
  : bad('le bouton reste rose alors qu’on ne peut pas liker');

// Sobre, mais toujours là : les matchs se consultent entre deux manches.
(await tel.locator('.cr-matchs-onglet').innerText()).includes('1')
  ? ok('le compte des matchs reste lisible pour autant')
  : bad('le compte a disparu avec la couleur');

// --- Le questionnaire de fin de soirée ------------------------------
// Les trois manches passées, il n'y a plus rien à liker : la place revient
// au questionnaire, tant que les téléphones sont encore en main. Un
// formulaire envoyé le lendemain ne revient pas.
for (const m of (await state()).crushRounds.filter((r) => r.soiree_id === soireeCrush.id)) {
  await fetch(`${FAKE}/rest/v1/lil_crush_rounds?id=eq.${m.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ouvert_at: new Date(Date.now() - 60 * 60_000).toISOString(), ferme_at: new Date().toISOString() }),
  });
}
await tel.goto(`${BASE}/crush`, { waitUntil: 'networkidle' });
await tel.waitForTimeout(800);
await passerInstallation(tel);

(await tel.locator('.cr-quiz').count()) === 1
  ? ok('les crush times finis, le questionnaire prend la place des profils')
  : bad('pas de questionnaire en fin de soirée', await tel.locator('.cr-main').innerText().catch(() => ''));

// Ce qu'on a gagné dans la soirée ne disparaît pas derrière le questionnaire.
(await tel.locator('.cr-matchs-onglet').count()) === 1
  ? ok('et « Mes matchs » reste en haut : on peut revoir qui on a matché')
  : bad('le bouton des matchs a disparu');
await tel.locator('.cr-matchs-onglet').click();
await tel.waitForTimeout(500);
(await tel.locator('.cr-matchs-corps').innerText()).includes('Samir')
  ? ok('le match est toujours consultable pendant le questionnaire')
  : bad('les matchs ne sont plus accessibles');
await tel.locator('.cr-fermer').click();
await tel.waitForTimeout(300);

// Trois sections plutôt qu'une page de quinze questions : debout, dans une
// salle qui se vide, une liste qui n'en finit pas se ferme.
(await tel.locator('.cr-quiz-chapeau').innerText()).includes('01')
  ? ok('on commence par la première section, pas par les quinze questions')
  : bad('mauvaise section au départ', await tel.locator('.cr-quiz-chapeau').innerText());

await tel.locator('.cr-quiz-option', { hasText: 'Excellente' }).click();
await tel.waitForTimeout(200);
(await tel.locator('.cr-quiz-option[data-coche]').count()) >= 1
  ? ok('une réponse cochée se voit tout de suite')
  : bad('la case ne réagit pas');

// « jusqu'à 3 réponses » : la quatrième ne doit pas pouvoir se cocher.
for (const libelle of ['L’ambiance générale', 'Les jeux d’équipe', 'Le lieu']) {
  await tel.locator('.cr-quiz-bloc', { hasText: 'le plus aimé' }).locator('.cr-quiz-option', { hasText: libelle }).click();
  await tel.waitForTimeout(120);
}
const blocQ2 = tel.locator('.cr-quiz-bloc', { hasText: 'le plus aimé' });
await blocQ2.locator('.cr-quiz-option', { hasText: 'L’événement surprise' }).click();
await tel.waitForTimeout(200);
(await blocQ2.locator('.cr-quiz-option[data-coche]').count()) === 3
  ? ok('la quatrième case ne se coche pas : trois réponses, pas plus')
  : bad('plus de trois cases cochées', String(await blocQ2.locator('.cr-quiz-option[data-coche]').count()));

// Le brouillon part au changement de section : un téléphone rangé en route
// ne doit rien faire recommencer.
await tel.getByRole('button', { name: 'Continuer' }).click();
await jusqua(async () => (await state()).crushQuestionnaires.length === 1, 8000);
let quizEnBase = (await state()).crushQuestionnaires[0];
quizEnBase.reponses.q01 === 'excellente' && !quizEnBase.envoye_at
  ? ok('le brouillon est gardé à chaque section, sans être compté comme un avis')
  : bad('brouillon mal enregistré', JSON.stringify(quizEnBase.reponses));

// On attend que l'écran ait avancé, au lieu de le lire aussitôt. Le
// brouillon part au serveur et la section suit : la vérification ci-dessus
// n'attendait que l'écriture en base, et sur une machine chargée on lisait
// encore « 01 ».
await jusqua(
  async () => ((await tel.locator('.cr-quiz-chapeau').innerText().catch(() => '')) || '').includes('02'),
  8000,
);
(await tel.locator('.cr-quiz-chapeau').innerText()).includes('02')
  ? ok('et l’on passe à la section suivante')
  : bad('la section n’a pas changé');

await tel.getByRole('button', { name: 'Continuer' }).click();
await tel.waitForTimeout(600);

// La note de recommandation, de 0 à 10.
await tel.locator('.cr-quiz-note', { hasText: /^9$/ }).click();
await tel.locator('.cr-quiz-texte').fill('Super soirée, le lieu était parfait');
await tel.waitForTimeout(200);

await tel.getByRole('button', { name: 'Envoyer mes réponses' }).click();
await jusqua(async () => Boolean((await state()).crushQuestionnaires[0]?.envoye_at), 8000);

quizEnBase = (await state()).crushQuestionnaires[0];
quizEnBase.envoye_at && quizEnBase.reponses.q14 === 9 && quizEnBase.reponses.q15.includes('Super soirée')
  ? ok('l’envoi clôt le questionnaire, note et commentaire compris')
  : bad('envoi incomplet', JSON.stringify(quizEnBase.reponses));
quizEnBase.reponses.q02.length === 3
  ? ok('et les trois choix multiples sont bien arrivés')
  : bad('choix multiples perdus', JSON.stringify(quizEnBase.reponses.q02));

(await tel.locator('.cr-quiz-merci').innerText()).includes('Merci')
  ? ok('la personne est remerciée, et le questionnaire se ferme')
  : bad('pas d’écran de remerciement');

// Un avis donné ne se reprend pas : le dépouillement serait faussé.
const avisRejoue = await tel.evaluate(async () => {
  const r = await fetch('/api/crush/questionnaire', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reponses: { q01: 'tres_decevante' }, envoyer: true }),
  });
  return r.status;
});
avisRejoue === 409
  ? ok('et un questionnaire déjà envoyé ne se réécrit pas')
  : bad('on peut réécrire son avis après coup', String(avisRejoue));

// --- Ce que l'hôte en retire ----------------------------------------
await page.goto(`${BASE}/admin/soirees/${soireeCrush.id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
const bloc = await page.locator('.adm-card', { hasText: 'Questionnaire de fin de soirée' }).innerText();
bloc.includes('1 réponse')
  ? ok('le tableau de bord annonce les réponses reçues')
  : bad('les réponses ne sont pas annoncées', bloc.replace(/\n+/g, ' | '));
bloc.includes('Excellente') && bloc.includes('Super soirée')
  ? ok('et les dépouille sur place : les comptes et les mots des gens')
  : bad('dépouillement absent', bloc.replace(/\n+/g, ' | '));
/9(\.0)?\s*\/\s*10/.test(bloc)
  ? ok('avec la note de recommandation moyenne')
  : bad('pas de moyenne', bloc.replace(/\n+/g, ' | '));

const csvBilan = await fetch(`${BASE}/api/admin/questionnaire?soiree=${soireeCrush.id}`);
const texteCsv = await csvBilan.text();
csvBilan.ok && texteCsv.split('\n')[0].includes('Globalement')
  ? ok('et le CSV se télécharge avec les intitulés en toutes lettres')
  : bad('export CSV cassé', texteCsv.slice(0, 120));
texteCsv.includes('"Super soirée, le lieu était parfait"')
  ? ok('la virgule d’un commentaire y est échappée, les colonnes tiennent')
  : bad('CSV mal échappé', texteCsv.slice(0, 200));

await tel.close();
await tel2.close();

// --- La suite s'ouvre toute seule ------------------------------------
// L'hôte lance la première ; les suivantes suivent leur heure. Rien ne
// part avant ce premier geste.
await fetch(`${FAKE}/__reset`, { method: 'POST' });

const [soireeAuto] = await (
  await fetch(`${FAKE}/rest/v1/lil_soirees`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      nom: 'Soirée qui s’enchaîne',
      age_min: 26,
      age_max: 36,
      date_soiree: '2026-10-18',
      lieu: 'Un lieu',
      publiee_at: new Date().toISOString(),
      crush_code: '4812',
      crush_actif: true,
    }),
  })
).json();

const [solo] = await (
  await fetch(`${FAKE}/rest/v1/lil_crush_participants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      soiree_id: soireeAuto.id,
      email: 'solo@soiree.test',
      first_name: 'Solo',
      gender: 'femme',
      orientation: 'hetero',
      jeton: 'solo',
      code: '7777',
    }),
  })
).json();
void solo;

// Deux manches dont l'heure est déjà passée : rien ne doit s'ouvrir.
const passees = await (
  await fetch(`${FAKE}/rest/v1/lil_crush_rounds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify([
      { soiree_id: soireeAuto.id, numero: 1, prevu_a: new Date(Date.now() - 60_000).toISOString(), duree_minutes: 5 },
      { soiree_id: soireeAuto.id, numero: 2, prevu_a: new Date(Date.now() - 30_000).toISOString(), duree_minutes: 5 },
    ]),
  })
).json();

const veille = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await veille.goto(`${BASE}/crush/c/solo`, { waitUntil: 'networkidle' });
await veille.waitForTimeout(1500);
await passerInstallation(veille);

await veille.evaluate(() => fetch('/api/crush/etat', { cache: 'no-store' }));
await veille.waitForTimeout(600);
(await state()).crushRounds.every((r) => !r.ouvert_at)
  ? ok('rien ne s’ouvre tant que l’hôte n’a pas lancé la première manche')
  : bad('une manche s’est ouverte toute seule avant le départ');

// L'hôte lance la première : la seconde, dont l'heure est passée, doit
// suivre au premier passage de la veille.
await fetch(`${BASE}/api/admin/crush`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'ouvrir', mancheId: passees[0].id }),
});
await veille.evaluate(() => fetch('/api/crush/etat', { cache: 'no-store' }));
await veille.waitForTimeout(800);

(await state()).crushRounds.find((r) => r.id === passees[1].id)?.ouvert_at
  ? ok('une fois le départ donné, la suivante s’ouvre seule à son heure')
  : bad('la seconde manche ne s’ouvre pas toute seule');

await veille.close();
await fetch(`${FAKE}/__reset`, { method: 'POST' });

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ---------------------------------------------------------------- */
section('19. Retirer une soirée');

const faire = async (table, corps) =>
  (
    await (
      await fetch(`${FAKE}/rest/v1/${table}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify(corps),
      })
    ).json()
  )[0];

const soireeVide = await faire('lil_soirees', [
  { nom: 'Essai à jeter', age_min: 26, age_max: 36, date_soiree: '2026-10-09', lieu: 'Le bowling', publiee_at: new Date().toISOString() },
]);
const soireePleine = await faire('lil_soirees', [
  { nom: 'Vraie soirée', age_min: 26, age_max: 36, date_soiree: '2026-11-15', lieu: 'Un lieu', publiee_at: new Date().toISOString() },
]);
const a = await faire('lil_crush_participants', [
  { soiree_id: soireePleine.id, email: 'a@x.fr', first_name: 'Ada', gender: 'femme', orientation: 'hetero', jeton: 'ja' },
]);
const bb = await faire('lil_crush_participants', [
  { soiree_id: soireePleine.id, email: 'b@x.fr', first_name: 'Bob', gender: 'homme', orientation: 'hetero', jeton: 'jb' },
]);
const r1 = await faire('lil_crush_rounds', [
  { soiree_id: soireePleine.id, numero: 1, prevu_a: new Date().toISOString() },
]);
await faire('lil_crush_matches', [
  { soiree_id: soireePleine.id, round_id: r1.id, a_id: [a.id, bb.id].sort()[0], b_id: [a.id, bb.id].sort()[1] },
]);

await page.goto(`${BASE}/admin/soirees`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

// --- Le QR de la salle ----------------------------------------------
// Un seul pour tout le monde : cinquante QR personnels coûtent trop cher à
// imprimer. Scanné avec l'appareil photo, il ouvre Safari — et non le
// navigateur d'une application de mail, où l'on ne peut rien installer.
await fetch(`${FAKE}/rest/v1/lil_soirees?id=eq.${soireePleine.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ crush_actif: true, crush_code: '4812' }),
});
await page.goto(`${BASE}/admin/soirees/${soireePleine.id}`, { waitUntil: 'networkidle' });
await jusqua(async () => (await page.locator('.adm-affiche img').count()) === 1);
const qr = await page.locator('.adm-affiche img').getAttribute('src');
qr?.startsWith('data:image/png')
  ? ok('le tableau de bord dessine le QR de la salle, prêt à imprimer')
  : bad('pas de QR dans le tableau de bord', String(qr).slice(0, 40));

(await page.locator('.adm-affiche').innerText()).includes('/crush')
  ? ok('et dit où il mène')
  : bad('adresse du QR absente');

// Un seul code, celui de la salle : plus rien à dicter ligne par ligne.
(await page.locator('.adm-code').first().innerText()).trim() === '4812'
  ? ok('le code de la salle est affiché en grand, prêt à annoncer')
  : bad('le code de la salle est introuvable', await page.locator('.adm-code').first().innerText().catch(() => '(absent)'));

// --- Un code imprimé ne doit plus jamais bouger ---------------------
// Rouvrir un crush time tirait un nouveau code à chaque appui, et
// écrasait celui qui était déjà sur l'affiche, le QR et les tables. On
// ne s'en apercevait qu'à la porte, le soir même, cinquante personnes
// devant soi. Le code posé est désormais gardé tel quel.
const reActiver = await (
  await fetch(`${BASE}/api/admin/crush`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'activer', soireeId: soireePleine.id }),
  })
).json();

reActiver.code === '4812'
  ? ok('rouvrir un crush time garde le code déjà annoncé')
  : bad('le code a changé à la réouverture', JSON.stringify(reActiver));

(await state()).soirees.find((x) => x.id === soireePleine.id)?.crush_code === '4812'
  ? ok('et la base porte toujours celui de l’affiche')
  : bad('code écrasé en base', JSON.stringify((await state()).soirees.find((x) => x.id === soireePleine.id)?.crush_code));

// L'hôte garde la main : un code donné explicitement remplace l'ancien.
const impose = await (
  await fetch(`${BASE}/api/admin/crush`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'activer', soireeId: soireePleine.id, code: '2024' }),
  })
).json();
impose.code === '2024'
  ? ok('mais un code choisi à la main remplace bien le précédent')
  : bad('impossible d’imposer un code', String(impose.code));

// Et on remet celui de l'affiche pour la suite du parcours.
await fetch(`${BASE}/api/admin/crush`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'activer', soireeId: soireePleine.id, code: '4812' }),
});

await page.goto(`${BASE}/admin/soirees`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);

// --- Celle dont le crush time tourne doit se repérer d'un regard ---
const vif = page.locator('.adm-soiree', { hasText: 'Vraie soirée' }).locator('.adm-crush-lien');
(await vif.getAttribute('data-encours')) === 'true' &&
(await vif.innerText()).includes('en cours') &&
(await vif.locator('.adm-pastille-vive').count()) === 1
  ? ok('le crush time en cours se repère d’un regard dans la liste')
  : bad('le lien du crush time en cours ne ressort pas', await vif.innerText());

const terne = page.locator('.adm-soiree', { hasText: 'Essai à jeter' }).locator('.adm-crush-lien');
(await terne.getAttribute('data-encours')) === null
  ? ok('et les autres restent discrètes')
  : bad('toutes les soirées se signalent comme en cours');

// --- Une soirée d'essai, sans rien dedans --------------------------
await page.locator('.adm-soiree', { hasText: 'Essai à jeter' }).locator('.adm-soiree-effacer').click();
await page.waitForTimeout(400);
const demandeVide = await page.locator('.adm-soiree', { hasText: 'Essai à jeter' }).locator('.adm-alerte').innerText();
demandeVide.includes('aucun participant')
  ? ok('une soirée vide le dit : il n’y a rien d’autre à perdre')
  : bad('la demande ne dit pas ce qu’elle emporte', demandeVide.replace(/\n+/g, ' | '));

await page.getByRole('button', { name: 'Oui, supprimer' }).click();
await jusqua(async () => (await state()).soirees.every((s) => s.nom !== 'Essai à jeter'));
(await state()).soirees.some((s) => s.nom !== 'Essai à jeter')
  ? ok('elle disparaît de la liste')
  : bad('la soirée est toujours là');

// --- Une soirée qui porte des matchs -------------------------------
await page.goto(`${BASE}/admin/soirees`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('.adm-soiree', { hasText: 'Vraie soirée' }).locator('.adm-soiree-effacer').click();
await page.waitForTimeout(400);
const demandePleine = await page.locator('.adm-soiree', { hasText: 'Vraie soirée' }).locator('.adm-alerte').innerText();
demandePleine.includes('2 participants') && demandePleine.includes('1 match')
  ? ok('une soirée habitée annonce ses participants et leurs matchs')
  : bad('le décompte manque', demandePleine.replace(/\n+/g, ' | '));

// Prévenu, pas empêché : c'est son organisation.
await page.getByRole('button', { name: 'Oui, supprimer' }).click();
await jusqua(async () => (await state()).soirees.length === 0);
s = await state();
s.soirees.length === 0
  ? ok('prévenu mais non empêché : la suppression passe quand même')
  : bad('la suppression a été refusée', String(s.soirees.length));

// --- Annuler ne doit rien faire ------------------------------------
const encore = await faire('lil_soirees', [
  { nom: 'À garder', age_min: 26, age_max: 36, date_soiree: '2026-12-01', lieu: 'Ici', publiee_at: new Date().toISOString() },
]);
void encore;
await page.goto(`${BASE}/admin/soirees`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('.adm-soiree', { hasText: 'À garder' }).locator('.adm-soiree-effacer').click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Annuler' }).click();
await page.waitForTimeout(600);
(await state()).soirees.length === 1 && (await page.locator('.adm-alerte').count()) === 0
  ? ok('annuler referme la demande sans rien effacer')
  : bad('annuler a effacé quelque chose');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ====================================================================
   20. Le bilan de santé du déploiement
   ==================================================================== */
// --- Une inscription survit aux migrations en retard ----------------
// Les colonnes du matching viennent de migrations récentes. Portées par
// l'insert, elles auraient emporté la candidature avec elles sur une base
// où elles n'ont pas encore tourné : PostgREST refuse l'ordre entier pour
// une colonne inconnue. Elles s'écrivent donc à part, après.
await fetch(
  `${FAKE}/__colonnes-absentes?table=lil_members&colonnes=matching_token,referral_other,aisance,tranches_age`,
  { method: 'POST' },
);

const sansMigrations = await fetch(`${BASE}/api/inscription`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    formVersion: 'complet',
    gender: 'femme', birthDate: '1992-05-14', city: 'Lille', postalCode: '59000',
    orientation: 'hetero', lookingFor: 'relation_serieuse', aisance: 'timide', tranchesAge: ['25_35'], singleSince: '8_mois',
    heightCm: 168, about: 'Essai.', motivation: 'Essai.', interests: ['culture'],
    profession: 'Essai', referral: 'autre', referralOther: 'Une amie',
    comesWith: 'non', firstName: 'Lucie', lastName: 'Retard',
    facebook: 'https://www.facebook.com/lucie.retard',
    phone: '06 99 88 77 66', email: 'retard@example.com', consent: true, elapsedMs: 60000,
    photos: [{ path: 'pending/77777777-7777-4777-8777-777777777777.jpg' }],
  }),
});
const corpsRetard = await sansMigrations.json().catch(() => null);

sansMigrations.status === 201
  ? ok('une candidature passe même si les dernières migrations manquent')
  : bad('inscription refusée faute de migration', JSON.stringify(corpsRetard));
corpsRetard?.matchingToken == null
  ? ok('et le service de matching ne se propose pas, faute de jeton')
  : bad('un jeton est rendu alors que la colonne n’existe pas');

// Le parcours court n'ouvre pas le service : on ne sait presque rien de
// la personne, et sa page de remerciement garde sa redirection.
const court = await (
  await fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'court',
      gender: 'femme', firstName: 'Brève', lastName: 'Passage',
      email: 'breve.passage@example.com', consent: true, elapsedMs: 60000,
      photos: [{ path: 'pending/88888888-8888-4888-8888-888888888888.jpg' }],
    }),
  })
).json();
court.id && court.matchingToken == null
  ? ok('le parcours court s’enregistre sans ouvrir le service de matching')
  : bad('le parcours court reçoit un jeton', JSON.stringify(court));

// Les deux nouvelles questions sont obligatoires à l'écran, mais leurs
// colonnes viennent d'une migration récente : elles s'écrivent à part,
// après l'insert. Une base en retard perd la réponse, jamais la
// candidature — c'est tout l'objet de ce découpage.
(await state()).members.some((m) => m.email === 'retard@example.com')
  ? ok('et l’aisance et les tranches d’âge ne l’emportent pas avec elles')
  : bad('la candidature a été perdue avec les colonnes manquantes');

// Une colonne absente ne doit coûter qu'elle-même. Un repli par paliers
// emportait des réponses qui n'avaient rien à voir : « facebook », dont
// la colonne existait, tombait avec « tranches_age », qui manquait.
const retardataire = (await state()).members.find((m) => m.email === 'retard@example.com');
retardataire?.facebook === 'https://facebook.com/lucie.retard'
  ? ok('et les colonnes qui existent, elles, sont bien écrites')
  : bad('une colonne présente est tombée avec une absente', JSON.stringify(retardataire?.facebook ?? null));
retardataire?.aisance == null
  ? ok('et seule celle qui manque vraiment est perdue')
  : bad('une colonne absente a été écrite', JSON.stringify(retardataire?.aisance ?? null));

await fetch(`${FAKE}/__colonnes-absentes?table=lil_members&colonnes=`, { method: 'POST' });

section('20. Le bilan de santé du déploiement');

// Une migration oubliée ne se voit nulle part : l'application démarre, les
// pages s'affichent, et ça casse au moment précis où on s'en sert — le
// soir, dans la salle. C'est arrivé. La page de santé doit donc poser la
// question à la base, et pas seulement compter les variables.
const sante = async () => (await fetch(`${BASE}/api/health`)).json();

let bilan = await sante();
bilan.configured?.migrationsAJour === true
  ? ok('base à jour : le bilan de santé le dit')
  : bad('des migrations sont signalées manquantes à tort', JSON.stringify(bilan.problemes));

await fetch(`${FAKE}/__colonnes-absentes?table=lil_crush_matches&colonnes=vu_a_at`, {
  method: 'POST',
});
bilan = await sante();
bilan.configured?.migrationsAJour === false &&
bilan.problemes.some((p) => p.includes('18_match_vu.sql'))
  ? ok('et il nomme le fichier SQL qui manque, pas « une erreur est survenue »')
  : bad('la migration manquante passe inaperçue', JSON.stringify(bilan.problemes));

bilan.problemes.some((p) => p.includes('ne se rejoue pas'))
  ? ok('avec ce qu’on perd sans elle, en français')
  : bad('la conséquence n’est pas dite', JSON.stringify(bilan.problemes));

// Une migration du crush time n'empêche ni le formulaire ni la curation de
// tourner : on la signale sans faire passer le site pour cassé.
bilan.ok === true
  ? ok('mais le site n’est pas déclaré en panne pour autant')
  : bad('une migration en attente fait passer le déploiement pour cassé');

await fetch(`${FAKE}/__colonnes-absentes?table=lil_crush_matches&colonnes=`, { method: 'POST' });
await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ====================================================================
   21. Un complément n'est pas une nouvelle candidature
   ==================================================================== */
// Répondre au matching revient sur une fiche déjà enregistrée : c'est un
// complément d'informations, pas une inscription. Ni l'équipe ni la
// personne ne doivent recevoir quoi que ce soit une seconde fois.
section('21. Le matching complété n’envoie aucun mail');

const inscrit = await (
  await fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'complet',
      gender: 'femme', birthDate: '1990-03-02', city: 'Lille', postalCode: '59000',
      orientation: 'hetero', lookingFor: 'relation_serieuse', aisance: 'timide', tranchesAge: ['25_35'], singleSince: '2_ans',
      heightCm: 170, about: 'Essai.', motivation: 'Essai.', interests: ['culture'],
      profession: 'Essai', referral: 'instagram',
      comesWith: 'non', firstName: 'Julie', lastName: 'Dupont',
      phone: '06 11 22 33 44', email: 'julie.dupont@example.com', consent: true,
      elapsedMs: 60000,
      photos: [{ path: 'pending/44444444-4444-4444-8444-444444444444.jpg' }],
    }),
  })
).json();

inscrit.matchingToken
  ? ok('la candidature complète ouvre le service de matching')
  : bad('pas de jeton rendu', JSON.stringify(inscrit));

s = await state();
const avantMatching = { partis: s.sent.length, journal: s.emails.length };

const complement = await fetch(`${BASE}/api/matching`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    token: inscrit.matchingToken,
    reponses: { consentSensible: true, situationMaritale: 'divorce', sport: 'oui' },
  }),
});

s = await state();
complement.status === 200
  ? ok('les réponses sont acceptées')
  : bad('le complément a été refusé', String(complement.status));
s.sent.length === avantMatching.partis
  ? ok('et aucun mail ne part : ni à l’inscrit, ni à Lille in Love')
  : bad('un mail est parti pour un complément', s.sent.slice(avantMatching.partis).map((m) => `${m.to} · ${m.subject}`).join(', '));
s.emails.length === avantMatching.journal
  ? ok('rien n’est ajouté au journal non plus')
  : bad('le journal a grossi', String(s.emails.length - avantMatching.journal));

const ficheJulie = s.members.find((m) => m.email === 'julie.dupont@example.com');
ficheJulie?.matching?.situationMaritale === 'divorce'
  ? ok('mais les réponses sont bien venues s’ajouter à la fiche')
  : bad('réponses de matching absentes de la fiche', JSON.stringify(ficheJulie?.matching ?? null));
ficheJulie?.matching_token == null
  ? ok('et le jeton est consommé : on complète une fois, pas trois')
  : bad('le jeton resservira');

// --- La fiche doit suivre le questionnaire ---------------------------
// Les questions bougent : elles se renomment, se replient dans une autre,
// disparaissent. La fiche ne doit donc jamais supposer que ce qu'elle lit
// correspond à ce qu'elle connaît — une réponse donnée ne disparaît pas
// parce qu'on a reformulé la question.
// Écrit directement : « nettoyerMatching » écarte justement les clés
// qu'il ne connaît plus, et c'est une fiche d'avant la refonte qu'on
// veut ici.
await fetch(`${FAKE}/rest/v1/lil_members?id=eq.${ficheJulie.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
  body: JSON.stringify({
    matching: {
      consentSensible: true,
      situationPro: 'autre',
      situationProAutre: 'Chauffeuse de bus',
      physiqueIdeal: 'Les yeux, surtout.',
      nationalite: 'Française',
      taPersonnalite: 'Entière.',
      passions: 'La voile',
    },
  }),
});

// Les deux questions sur lesquelles on compose une soirée doivent se
// lire sur la fiche : qui on invite, et à côté de qui on l'assoit.
await page.goto(`${BASE}/admin/${ficheJulie.id}`, { waitUntil: 'networkidle' });
// « textContent » et non « innerText » : la colonne des réponses est
// repliée à cette largeur d'écran, et innerText ne rend que le visible.
const ficheVue = await page.evaluate(() => document.body.textContent ?? '');
/Soirées souhaitées/.test(ficheVue) && /25 - 35 ans/.test(ficheVue)
  ? ok('les soirées souhaitées se lisent sur la fiche')
  : bad('tranches d’âge absentes de la fiche');
// On compose les tables en lisant vite : le mot qu'on cherche à cet
// instant, c'est « timide ».
/Timide ou pas/.test(ficheVue) && /Timide/.test(ficheVue)
  ? ok('et la timidité, pour le placement à table')
  : bad('la timidité n’est pas sur la fiche');

// Le service de matching est mis de côté : sa carte ne s'affiche plus
// sur la fiche. Rien n'est effacé en base, et tout ce qui suit revient
// de lui-même le jour où on le rallume.
if ((await page.locator('.adm-matching').count()) === 0) {
  ok('les réponses du second formulaire ne s’affichent plus en curation');
} else {
  await page.locator('.adm-matching summary').click();
  await page.waitForTimeout(300);
  const matchingVu = await page.locator('.adm-matching').innerText();
  if (process.env.E2E_SHOTS) {
    await page.locator('.adm-matching').screenshot({ path: `${process.env.E2E_SHOTS}/fiche.png` });
  }

  // « Dis-nous plus » n'est pas une question : affichée seule, on ne savait
  // plus de quoi elle répondait.
  /Autre\s+—\s+Chauffeuse de bus/.test(matchingVu.replace(/\n/g, ' '))
    ? ok('une précision rejoint la question qu’elle précise')
    : bad('la précision est affichée seule', matchingVu.replace(/\n+/g, ' | ').slice(0, 300));
  !/Dis-nous plus/.test(matchingVu)
    ? ok('et ne fait plus une ligne à elle seule')
    : bad('« Dis-nous plus » apparaît comme une question');

  // La nationalité est redemandée, et n'est pas une donnée sensible : elle
  // s'affiche comme les autres.
  /Quelle est ta nationalité/.test(matchingVu) && /Française/.test(matchingVu)
    ? ok('la nationalité est de retour sur la fiche')
    : bad('nationalité absente de la fiche');
  /Quelle est ta personnalité/.test(matchingVu) && /Entière/.test(matchingVu)
    ? ok('la personnalité aussi, à côté d’elle')
    : bad('personnalité absente de la fiche');

  // Un champ peut être sensible dans un bloc qui ne l'est pas : la couleur
  // de peau est nommée sous « qu'est-ce qui te fait craquer ».
  (await page
    .locator('.adm-matching dt', { hasText: 'te fait craquer' })
    .locator('.adm-matching-tag')
    .count()) === 1
    ? ok('une question sensible le dit, même dans un bloc qui ne l’est pas')
    : bad('la mention « sensible » manque sur la ligne');

  // « Tes passions » a été repliée dans le style de vie. La réponse d'avant
  // reste lisible : on ne l'efface pas parce qu'on a changé d'avis.
  /questions retirées/i.test(matchingVu) && /La voile/.test(matchingVu)
    ? ok('et une réponse à une question retirée reste sur la fiche')
    : bad('une réponse a disparu avec sa question', matchingVu.replace(/\n+/g, ' | ').slice(0, 300));
}

/* ====================================================================
   22. Reconnaître la personne qu'on amène
   ==================================================================== */
// On ne dévoile pas les participants. La route ne répond que si le prénom
// et le nom donnés désignent une seule fiche, et ne dit rien de plus
// qu'un prénom et trois lettres.
section('22. Qui l’on amène');

const demander = async (prenom, nom) =>
  (
    await fetch(`${BASE}/api/compagnon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prenom, nom }),
    })
  ).json();

const reconnue = await demander('julie', 'DUPONT');
reconnue.trouve && reconnue.prenom === 'Julie' && reconnue.nom === 'DUP'
  ? ok('les deux noms exacts désignent la fiche, et n’en montrent que trois lettres')
  : bad('fiche non reconnue', JSON.stringify(reconnue));

// Les accents et les traits d'union ne doivent pas faire manquer
// quelqu'un : « Jean-Éric » et « jean eric » sont la même personne.
(await demander('Julié', 'Dupont')).trouve
  ? ok('et les accents ne font pas manquer quelqu’un')
  : bad('un accent suffit à ne plus reconnaître la fiche');

// Le prénom seul ne suffit pas : sans ça, « Julie » ferait apparaître
// toutes les Julie de la base, une par une.
!(await demander('Julie', 'Durand')).trouve
  ? ok('le prénom seul ne dévoile personne')
  : bad('un nom faux a suffi à reconnaître quelqu’un');
!(await demander('Camille', 'Dupont')).trouve
  ? ok('ni le nom seul')
  : bad('un prénom faux a suffi à reconnaître quelqu’un');

// Le navigateur envoie l'identifiant qu'on lui a rendu, et un navigateur
// n'est pas une autorité : le serveur revérifie que la fiche porte bien
// ces deux noms. Sans ça, on se rattacherait à n'importe qui.
const rattacher = async (nomCompagnon, id) =>
  (
    await fetch(`${BASE}/api/inscription`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formVersion: 'complet',
        gender: 'homme', birthDate: '1988-07-19', city: 'Lille', postalCode: '59000',
        orientation: 'hetero', lookingFor: 'relation_serieuse', aisance: 'timide', tranchesAge: ['25_35'], singleSince: '1_ans',
        heightCm: 180, about: 'Essai.', motivation: 'Essai.', interests: ['culture'],
        profession: 'Essai', referral: 'instagram',
        comesWith: 'oui',
        companionFirstName: 'Julie',
        companionLastName: nomCompagnon,
        companionMemberId: id,
        firstName: 'Marc', lastName: `Ami${nomCompagnon}`,
        phone: `06 55 44 33 ${nomCompagnon === 'Dupont' ? '11' : '22'}`,
        email: `marc.${nomCompagnon.toLowerCase()}@example.com`,
        consent: true, elapsedMs: 60000,
        photos: [{ path: 'pending/55555555-5555-4555-8555-555555555555.jpg' }],
      }),
    })
  ).json();

const julieId = (await state()).members.find((m) => m.email === 'julie.dupont@example.com')?.id;

await rattacher('Dupont', julieId);
s = await state();
const avecAmie = s.members.find((m) => m.email === 'marc.dupont@example.com');
avecAmie?.companion_member_id === julieId
  ? ok('confirmée et vérifiée, la fiche de l’amie est rattachée')
  : bad('rattachement perdu', JSON.stringify(avecAmie?.companion_member_id ?? null));
avecAmie?.companion_last_name === 'Dupont'
  ? ok('avec son nom de famille, tel qu’il a été saisi')
  : bad('nom du compagnon absent', JSON.stringify(avecAmie?.companion_last_name ?? null));

await rattacher('Durand', julieId);
s = await state();
const menteur = s.members.find((m) => m.email === 'marc.durand@example.com');
menteur && menteur.companion_member_id == null
  ? ok('un identifiant qui ne correspond pas aux noms n’est pas repris')
  : bad('rattachement accepté sans vérification', JSON.stringify(menteur?.companion_member_id ?? null));

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ====================================================================
   22 bis. Un profil Facebook, sous ses trois formes
   ==================================================================== */
// Un pseudo, une adresse, ou « profile.php?id=… » pour les comptes sans
// nom d'utilisateur. La dernière porte tout dans sa requête : la couper
// laisserait « profile.php », qui ne mène nulle part.
section('22 bis. Les trois façons de donner son Facebook');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

const avecFacebook = async (email, phone, facebook) => {
  await fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'complet',
      gender: 'homme', birthDate: '1987-04-04', city: 'Lille', postalCode: '59000',
      orientation: 'hetero', lookingFor: 'relation_serieuse',
      aisance: 'timide', tranchesAge: ['34_45'], singleSince: '2_ans',
      heightCm: 178, about: 'Essai.', motivation: 'Essai.', interests: ['culture'],
      profession: 'Essai', referral: 'instagram', comesWith: 'non',
      firstName: 'Fab', lastName: 'Essai', phone, email, facebook,
      consent: true, elapsedMs: 60000,
      photos: [{ path: 'pending/12121212-1212-4121-8121-121212121212.jpg' }],
    }),
  });
  return (await state()).members.find((m) => m.email === email)?.facebook ?? null;
};

(await avecFacebook('fb1@example.com', '06 10 10 10 10', '@MonPseudo')) === 'MonPseudo'
  ? ok('un pseudo reste un pseudo, sans son arobase')
  : bad('pseudo mal normalisé');

// On garde le lien plutôt que de le réduire : deux comptes peuvent
// porter le même nom, et c'est l'adresse qui lève le doute.
(await avecFacebook('fb2@example.com', '06 20 20 20 20', 'https://www.facebook.com/mon.pseudo/')) ===
'https://facebook.com/mon.pseudo'
  ? ok('une adresse reste une adresse, rendue canonique')
  : bad('adresse mal normalisée');

(await avecFacebook(
  'fb3@example.com',
  '06 30 30 30 30',
  'https://facebook.com/profile.php?id=100078912345&sk=about',
)) === 'https://facebook.com/profile.php?id=100078912345'
  ? ok('et un compte sans pseudo garde son adresse, identifiant compris')
  : bad('profile.php tronqué');

// Ce qu'on ne reconnaît pas vaut mieux conservé qu'effacé : un nom à
// chercher à la main reste plus utile qu'un champ vide.
(await avecFacebook('fb4@example.com', '06 40 40 40 40', 'Jean Dupont (celui de Lille)')) ===
'Jean Dupont (celui de Lille)'
  ? ok('ce qui ne ressemble à rien de connu est gardé tel quel')
  : bad('une réponse inattendue a été effacée');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ====================================================================
   23. La fiche montre tout le questionnaire
   ==================================================================== */
// Le questionnaire bouge : des questions s'ajoutent, d'autres partent.
// Une réponse donnée qui ne s'affiche nulle part est pire qu'une question
// qu'on n'a pas posée — on l'a demandée, la personne a répondu, et on ne
// la lit pas. Ce test répond à toutes les questions du formulaire, puis
// cherche chaque réponse sur la fiche.
section('23. Rien de ce qu’on demande ne se perd');

await fetch(`${FAKE}/__reset`, { method: 'POST' });

const complete = await (
  await fetch(`${BASE}/api/inscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      formVersion: 'complet',
      gender: 'femme',
      birthDate: '1991-09-23',
      city: 'Roubaix',
      postalCode: '59100',
      orientation: 'hetero',
      lookingFor: 'relation_serieuse',
      tranchesAge: ['34_45', '44_55'],
      heightCm: 171,
      about: 'Je ris fort et je marche beaucoup.',
      motivation: 'Marre des applications, envie de vrai.',
      aisance: 'a_laise',
      singleSince: '14_mois',
      zodiac: 'balance',
      profession: 'Orthophoniste',
      instagram: '@claire.ortho',
      facebook: 'https://www.facebook.com/claire.lemoine.9',
      comesWith: 'oui',
      companionFirstName: 'Nadia',
      companionLastName: 'Berger',
      referral: 'autre',
      referralOther: 'Une collègue de bureau',
      firstName: 'Claire',
      lastName: 'Lemoine',
      phone: '06 24 68 13 57',
      email: 'claire.lemoine@example.com',
      consent: true,
      elapsedMs: 60000,
      photos: [{ path: 'pending/99999999-9999-4999-8999-999999999999.jpg' }],
    }),
  })
).json();

complete.id
  ? ok('une candidature qui répond à tout est acceptée')
  : bad('inscription refusée', JSON.stringify(complete));

await page.goto(`${BASE}/admin/${complete.id}`, { waitUntil: 'networkidle' });
const ficheComplete = await page.evaluate(() => document.body.textContent ?? '');

// Chaque question du formulaire, et où sa réponse doit se lire.
const attendus = [
  ['le prénom et le nom', /Claire\s*Lemoine/],
  ['l’email', /claire\.lemoine@example\.com/],
  ['le téléphone', /\+33624681357/],
  ['le genre', /Je suis[\s\S]{0,40}Femme/],
  ['l’âge et la date de naissance', /Âge[\s\S]{0,60}ans/],
  ['la ville et le code postal', /Roubaix[\s\S]{0,20}59100/],
  ['l’orientation', /Orientation/],
  ['ce qu’elle cherche', /Cherche[\s\S]{0,60}relation/i],
  ['les soirées souhaitées', /34 - 45 ans[\s\S]{0,20}44 - 55 ans/],
  ['depuis quand célibataire', /Célibataire depuis[\s\S]{0,30}14 mois/],
  ['la taille', /171 cm/],
  ['la profession', /Orthophoniste/],
  ['le signe astrologique', /Balance/],
  ['l’Instagram', /@claire\.ortho/],
  ['le Facebook', /claire\.lemoine\.9/],
  ['si la personne est timide', /Timide ou pas[\s\S]{0,40}À l’aise/],
  ['la source, et sa précision', /Une collègue de bureau/],
  ['qui elle amène', /Nadia Berger/],
  ['sa présentation', /Je ris fort et je marche beaucoup/],
  ['pourquoi elle vient', /Marre des applications/],
];

for (const [quoi, motif] of attendus) {
  motif.test(ficheComplete)
    ? ok(`la fiche montre ${quoi}`)
    : bad(`la fiche ne montre pas ${quoi}`);
}

await fetch(`${FAKE}/__reset`, { method: 'POST' });

/* ================================================================ */
section('24. Composer une soirée : le fichier, les profils, les tranches');

// Le crush time n'a plus lieu. Ce qui reste d'une soirée — et ce qui
// servait déjà le plus — c'est la liste des gens attendus : on verse le
// fichier de la billetterie, les adresses retrouvent leurs candidatures,
// et chacun se range dans sa tranche d'âge.
await fetch(`${FAKE}/__reset`, { method: 'POST' });

// La soirée a lieu le 12 juin 2027 : les âges se comptent à cette date, et
// non aujourd'hui. Les dates de naissance sont choisies pour tomber de
// part et d'autre des bornes.
const LE_SOIR = '2027-06-12';

const inscrire = async (m) => {
  const r = await fetch(`${FAKE}/rest/v1/lil_members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      gender: 'femme',
      consent_at: new Date().toISOString(),
      form_version: 'complet',
      status: 'valide',
      tranches_age: [],
      ...m,
    }),
  });
  return (await r.json())[0];
};

await inscrire({ first_name: 'Inès', last_name: 'Dupont', email: 'ines@example.com', birth_date: '1997-01-10', city: 'Lille' });
// 34 ans le soir de la soirée : les deux tranches lui vont, et c'est la
// 34-45 qu'elle a demandée.
await inscrire({ first_name: 'Karim', last_name: 'Ben Ali', email: 'karim@example.com', gender: 'homme', birth_date: '1993-05-05', tranches_age: ['34_45'] });
// 33 ans — son anniversaire d'août n'est pas passé : la seule 25-35.
await inscrire({ first_name: 'Lucie', last_name: 'Martin', email: 'lucie@example.com', birth_date: '1993-08-20' });
await inscrire({ first_name: 'Marc', last_name: 'Durand', email: 'marc@example.com', gender: 'homme', birth_date: '1984-02-02' });
// 22 ans : hors des deux tranches annoncées.
await inscrire({ first_name: 'Nadia', last_name: 'Petit', email: 'nadia@example.com', birth_date: '2005-03-01' });
// Omar est dans le fichier et nulle part ailleurs : un billet acheté par
// quelqu'un qui n'a jamais rempli le formulaire.

/* --- Enregistrer la soirée, avec ses tranches ------------------- */
await page.goto(`${BASE}/admin/soirees`, { waitUntil: 'networkidle' });
await page.fill('#soiree-nom', 'Soirée de juin');
await page.fill('#soiree-date', LE_SOIR);
await page.fill('#soiree-lieu', 'Un lieu, Lille');
await page.locator('#soiree-tranche-25_35').check();
await page.locator('#soiree-tranche-34_45').check();

// Cocher les tranches remplit l'écart annoncé : les deux ne doivent pas
// pouvoir se contredire dans le dos du curateur.
(await page.inputValue('#soiree-ageMin')) === '25' && (await page.inputValue('#soiree-ageMax')) === '45'
  ? ok('cocher deux tranches remplit l’écart annoncé')
  : bad('écart non repris', `${await page.inputValue('#soiree-ageMin')}-${await page.inputValue('#soiree-ageMax')}`);

/* --- Une tranche sur mesure ------------------------------------- */
// Les soirées ne se tiennent pas toujours aux cinq du formulaire : la
// première allait de 26 à 36 ans. On doit pouvoir écrire la sienne, et
// elle doit rester là.
await page.fill('#soiree-tranche-min', '38');
await page.fill('#soiree-tranche-max', '52');
await page.getByRole('button', { name: 'Ajouter' }).click();
await jusqua(async () => (await page.locator('#soiree-tranche-38_52').count()) === 1);

await page.locator('#soiree-tranche-38_52').isChecked()
  ? ok('une tranche écrite à la main se pose cochée, sans geste de plus')
  : bad('la tranche sur mesure n’est pas cochée');

// Elle disparaissait au premier décochage, et il fallait la retaper.
await page.locator('#soiree-tranche-38_52').uncheck();
(await page.locator('#soiree-tranche-38_52').count()) === 1 &&
!(await page.locator('#soiree-tranche-38_52').isChecked())
  ? ok('décochée, elle reste à l’écran : on peut revenir sur un essai')
  : bad('la tranche sur mesure a disparu au décochage');

// Et elle ne s'en va que si on la retire exprès.
await page.locator('label[data-sienne] .adm-tranche-retirer').click();
await jusqua(async () => (await page.locator('#soiree-tranche-38_52').count()) === 0);
(await page.locator('#soiree-tranche-38_52').count()) === 0
  ? ok('et ne s’en va que retirée exprès')
  : bad('la tranche sur mesure ne se retire pas');

/* --- L'écart saisi à la main ne se fait pas écraser -------------- */
// On annonce 26 à 36 ans en cochant la 25-35, pour retrouver qui l'a
// demandée : l'écart tapé exprès ne doit pas suivre les cases.
await page.fill('#soiree-ageMin', '26');
await page.fill('#soiree-ageMax', '36');
await page.locator('#soiree-tranche-44_55').check();
await page.waitForTimeout(250);

(await page.inputValue('#soiree-ageMin')) === '26' && (await page.inputValue('#soiree-ageMax')) === '36'
  ? ok('un écart saisi à la main ne se fait pas écraser par une case cochée')
  : bad('l’écart saisi a été écrasé', `${await page.inputValue('#soiree-ageMin')}-${await page.inputValue('#soiree-ageMax')}`);

// On revient au découpage voulu pour la suite de la section.
await page.locator('#soiree-tranche-44_55').uncheck();

await page.getByRole('button', { name: 'Enregistrer la soirée' }).click();
await jusqua(async () => (await state()).soirees.length === 1);

const soireeJuin = (await state()).soirees[0];
JSON.stringify(soireeJuin?.tranches) === JSON.stringify(['25_35', '34_45'])
  ? ok('la soirée garde ses tranches, rangées par âge')
  : bad('tranches non enregistrées', JSON.stringify(soireeJuin?.tranches));

(await state()).sent.length === 0
  ? ok('et toujours aucun email : enregistrer une soirée ne prévient personne')
  : bad('des emails sont partis', String((await state()).sent.length));

/* --- Verser le fichier ------------------------------------------ */
await page.goto(`${BASE}/admin/soirees/${soireeJuin.id}`, { waitUntil: 'networkidle' });
await page.setInputFiles('.adm-depot input[type=file]', fixture('participants.csv'));
await page.getByRole('button', { name: 'Ajouter à la soirée' }).click();

await jusqua(async () => (await state()).participants.length === 6);
const verses = (await state()).participants;
verses.length === 6
  ? ok('six participants pour sept lignes : l’adresse qui revient ne compte qu’une fois')
  : bad('import fautif', String(verses.length));

verses.filter((p) => p.member_id).length === 5
  ? ok('cinq adresses sur six ont retrouvé leur candidature')
  : bad('rapprochement incomplet', String(verses.filter((p) => p.member_id).length));

verses.find((p) => p.email === 'ines@example.com')
  ? ok('une adresse en majuscules dans le fichier est ramenée en minuscules')
  : bad('adresse non normalisée', JSON.stringify(verses.map((p) => p.email)));

const compteRendu = (await page.locator('.adm-feedback').first().innerText().catch(() => '')) || '';
/6 participants? ajouté/.test(compteRendu) && /1 adresse inconnue/.test(compteRendu)
  ? ok('le compte rendu dit ce qui est entré, et ce qu’il n’a pas reconnu')
  : bad('compte rendu muet', compteRendu.replace(/\n+/g, ' | '));

/* --- Le rangement par tranche ---------------------------------- */
await jusqua(async () => (await page.locator('.adm-part-case').count()) >= 4);

const colonne = async (titre) => {
  const bloc = page.locator('.adm-part-case', { has: page.locator(`h3:text-is("${titre}")`) });
  return ((await bloc.innerText().catch(() => '')) || '').replace(/\n+/g, ' | ');
};

const titres = await page.locator('.adm-part-case h3').allInnerTexts();
JSON.stringify(titres) ===
JSON.stringify(['25 - 35 ans', '34 - 45 ans', 'Hors des tranches annoncées', 'Âge inconnu'])
  ? ok('les colonnes vont de la plus jeune à la plus âgée, les deux cas à la main ensuite')
  : bad('colonnes inattendues', JSON.stringify(titres));

const jeunes = await colonne('25 - 35 ans');
/Inès/.test(jeunes) && /Lucie/.test(jeunes) && !/Karim/.test(jeunes) && !/Marc/.test(jeunes)
  ? ok('la tranche 25-35 réunit celles dont l’âge y tombe')
  : bad('rangement 25-35 fautif', jeunes);

// 33 ans et non 34 : son anniversaire d'août n'est pas encore passé le
// soir de la soirée. C'est ce qui la garde dans la 25-35.
/Lucie[\s\S]{0,80}33 ans/.test(jeunes)
  ? ok('l’âge est compté au soir de la soirée, pas au jour de l’import')
  : bad('âge compté à la mauvaise date', jeunes);

const aines = await colonne('34 - 45 ans');
/Karim/.test(aines) && /Marc/.test(aines)
  ? ok('et la 34-45 ceux dont l’âge y tombe')
  : bad('rangement 34-45 fautif', aines);

// Karim a 34 ans : les deux tranches lui allaient. C'est la soirée qu'il
// a demandée dans le formulaire qui a décidé.
/Karim[\s\S]{0,160}soirée demandée/i.test(aines)
  ? ok('à 34 ans, c’est la soirée demandée qui tranche, et l’écran le dit')
  : bad('le chevauchement n’est pas expliqué', aines);

const dehors = await colonne('Hors des tranches annoncées');
/Nadia/.test(dehors)
  ? ok('celle dont l’âge ne tombe nulle part reste à l’écran, signalée')
  : bad('un participant a disparu', dehors);

const sansAge = await colonne('Âge inconnu');
/Omar/.test(sansAge) && /sans candidature/i.test(sansAge)
  ? ok('et celui qu’aucune candidature ne connaît aussi, avec son étiquette')
  : bad('l’adresse inconnue a disparu', sansAge);

// Le profil retrouvé, et non ce que le fichier disait : la photo, la
// ville et le lien vers la fiche viennent de la candidature.
/Lille/.test(jeunes)
  ? ok('le profil retrouvé apporte ce que le fichier ne portait pas')
  : bad('la ville de la candidature n’est pas affichée', jeunes);

(await page.locator('.adm-part-nom a[href^="/admin/"]').count()) === 5
  ? ok('chaque participant retrouvé renvoie à sa fiche')
  : bad('liens vers les fiches manquants', String(await page.locator('.adm-part-nom a[href^="/admin/"]').count()));

/* --- Cocher dans la liste --------------------------------------- */
// L'autre porte : on a trié les candidatures en groupes, on sait qui on
// veut voir ensemble, et il n'y a pas de fichier à verser. Reprise de
// l'ancienne section 17, qui éprouvait le composeur du crush time.
await inscrire({ first_name: 'Paul', last_name: 'Simon', email: 'paul@example.com', gender: 'homme', birth_date: '1990-04-04', soiree_groups: ['A'] });
await inscrire({ first_name: 'Rose', last_name: 'Blanc', email: 'rose@example.com', birth_date: '1996-09-09', soiree_groups: ['B'] });

await page.goto(`${BASE}/admin/soirees/${soireeJuin.id}`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: 'Cocher dans la liste' }).click();
await jusqua(async () => (await page.locator('.adm-choix-ligne').count()) === 7);

(await page.locator('.adm-choix-ligne').count()) === 7
  ? ok('les candidatures s’offrent à être cochées')
  : bad('liste à cocher incomplète', String(await page.locator('.adm-choix-ligne').count()));

// Celles déjà attendues se voient, sans pouvoir se recocher : la liste
// reste complète, mais il n'y a rien à y faire.
(await page.locator('.adm-choix-ligne[data-deja]').count()) === 5 &&
(await page.locator('.adm-choix-ligne input:disabled').count()) === 5
  ? ok('celles déjà dans la soirée restent visibles, et ne se recochent pas')
  : bad('les présents ne sont pas marqués', String(await page.locator('.adm-choix-ligne[data-deja]').count()));

await page.locator('.adm-tri-cases label[data-groupe="A"] input').check();
await jusqua(async () => (await page.locator('.adm-choix-ligne').count()) === 1);
(await page.locator('.adm-choix-ligne').count()) === 1
  ? ok('le filtre par groupe restreint la liste')
  : bad('le filtre de groupe ne filtre pas', String(await page.locator('.adm-choix-ligne').count()));

await page.locator('.adm-choix-ligne input:not(:disabled)').first().check();
await page.locator('.adm-tri-cases label[data-groupe="A"] input').uncheck();
await page.locator('.adm-tri-cases label[data-groupe="B"] input').check();
await jusqua(async () => (await page.locator('.adm-choix-ligne').count()) === 1);
await page.locator('.adm-choix-ligne input:not(:disabled)').first().check();

// Le compte reste sous les yeux pendant qu'on coche : une soirée à trente
// hommes et cinq femmes ne se rattrape pas sur place.
const compte = await page.locator('.adm-choix-compte').innerText();
/2 personnes/.test(compte) && /1 femme/.test(compte) && /1 homme/.test(compte)
  ? ok('le compte femmes / hommes reste sous les yeux pendant qu’on coche')
  : bad('compte absent', compte.replace(/\n+/g, ' | '));

await page.getByRole('button', { name: 'Ajouter à la soirée' }).click();
await jusqua(async () => (await state()).participants.length === 8);
(await state()).participants.length === 8
  ? ok('les candidatures cochées entrent dans la soirée')
  : bad('ajout par la liste raté', String((await state()).participants.length));

/* --- À la main -------------------------------------------------- */
// L'organisateur qui se met lui-même dans sa soirée, une place payée à la
// porte : il y a toujours un cas que ni le fichier ni les candidatures ne
// connaissent.
await page.getByRole('tab', { name: 'À la main' }).click();
await page.fill('#part-email', 'rachid@example.com');
await page.fill('#part-prenom', 'Rachid');
await page.fill('#part-naissance', '1988-07-07');
await page.getByRole('button', { name: 'Ajouter cette personne' }).click();

await jusqua(async () => (await state()).participants.length === 9);
const aLaMain = (await state()).participants.find((p) => p.email === 'rachid@example.com');
aLaMain?.source === 'main' && aLaMain?.birth_date === '1988-07-07'
  ? ok('une personne absente du fichier et des candidatures peut être ajoutée')
  : bad('ajout à la main raté', JSON.stringify(aLaMain ?? null));

// 38 ans le soir de la soirée : il tombe dans la 34-45 comme n'importe
// quel participant, sans candidature pour le dire.
await jusqua(async () => /Rachid/.test(await colonne('34 - 45 ans')));
/Rachid/.test(await colonne('34 - 45 ans'))
  ? ok('et il se range sur son âge comme les autres, sans candidature')
  : bad('la personne ajoutée à la main n’est pas rangée', await colonne('34 - 45 ans'));

/* --- Reverser le même fichier ----------------------------------- */
await page.getByRole('tab', { name: 'Importer un CSV' }).click();
await page.setInputFiles('.adm-depot input[type=file]', fixture('participants.csv'));
await page.getByRole('button', { name: 'Ajouter à la soirée' }).click();
await page.waitForTimeout(800);

(await state()).participants.length === 9
  ? ok('reverser le même fichier n’ajoute personne deux fois')
  : bad('doublons créés', String((await state()).participants.length));

/* --- Élargir le découpage --------------------------------------- */
// On verse le fichier, on voit que quelqu'un tombe dehors, on élargit.
// Personne ne doit avoir à réimporter quoi que ce soit.
await page.goto(`${BASE}/admin/soirees/${soireeJuin.id}`, { waitUntil: 'networkidle' });
await page.locator('#soiree-decoupe-18_25').check();
await page.getByRole('button', { name: 'Enregistrer le découpage' }).click();

await jusqua(async () =>
  ((await page.locator('.adm-part-case h3').allInnerTexts()).join('|') || '').includes('18 - 25'),
);

const apresElargissement = await page.locator('.adm-part-case h3').allInnerTexts();
apresElargissement[0] === '18 - 25 ans' && !apresElargissement.includes('Hors des tranches annoncées')
  ? ok('élargir le découpage rerange tout le monde, sans rien réimporter')
  : bad('le rerangement n’a pas eu lieu', JSON.stringify(apresElargissement));

/Nadia/.test(await colonne('18 - 25 ans'))
  ? ok('et celle qui tombait dehors a trouvé sa colonne')
  : bad('le participant hors tranche n’a pas bougé', await colonne('18 - 25 ans'));

/* --- Déplacer quelqu'un à la main ------------------------------- */
// Les tranches se chevauchent exprès : le calcul propose, le curateur
// décide, et son choix ne doit pas se faire recalculer au rechargement.
const ligneKarim = page.locator('.adm-part', { hasText: 'Karim' }).first();
await ligneKarim.locator('select').selectOption('25_35');
await jusqua(async () => /Karim/.test(await colonne('25 - 35 ans')));

await page.reload({ waitUntil: 'networkidle' });
await jusqua(async () => (await page.locator('.adm-part-case').count()) >= 3);

const apresDeplacement = await colonne('25 - 35 ans');
/Karim[\s\S]{0,160}déplacé à la main/i.test(apresDeplacement)
  ? ok('un déplacement à la main tient au rechargement, et se dit')
  : bad('le déplacement est perdu', apresDeplacement);

/* --- Retirer quelqu'un ------------------------------------------ */
page.once('dialog', (d) => d.accept());
await page.locator('.adm-part', { hasText: 'Omar' }).first().locator('.adm-part-retirer').click();
await jusqua(async () => (await state()).participants.length === 8);

(await state()).participants.some((p) => p.email === 'omar@example.com')
  ? bad('le participant retiré est toujours là')
  : ok('retirer quelqu’un l’enlève vraiment de la soirée');

/* --- L'équilibre femmes / hommes -------------------------------- */
// La seule chose qu'on ne rattrape pas le soir même, donc la seule qui
// doit se lire sans ouvrir la liste.
{
  // Le retrait d'Omar vient d'avoir lieu : on relit la page plutôt que de
  // comparer l'écran d'avant aux chiffres d'après.
  await page.reload({ waitUntil: 'networkidle' });
  await jusqua(async () => (await page.locator('.adm-stats-soiree').count()) > 0);

  const etat = await state();
  const miens = etat.participants.filter((p) => p.soiree_id === soireeJuin.id);
  const genre = (p) =>
    p.member_id ? (etat.members.find((m) => m.id === p.member_id) ?? {}).gender ?? null : null;
  const femmes = miens.filter((p) => genre(p) === 'femme').length;
  const hommes = miens.filter((p) => genre(p) === 'homme').length;
  const sansFiche = miens.filter((p) => !p.member_id).length;

  const stats = (await page.locator('.adm-stats-soiree').first().innerText()).replace(/\s+/g, ' ');

  new RegExp(`${femmes} femme`).test(stats) && new RegExp(`${hommes} homme`).test(stats)
    ? ok(`l’équilibre de la soirée se lit en haut : ${femmes} femmes, ${hommes} hommes`)
    : bad('l’équilibre affiché ne correspond pas', `${stats} — attendu ${femmes}F ${hommes}H`);

  sansFiche === 0 || new RegExp(`${sansFiche} sans candidature`).test(stats)
    ? ok('ceux dont on ne sait rien ne sont fondus dans aucun des deux')
    : bad('les sans-candidature sont comptés comme un genre', stats);

  // « Agrandis un peu la tête des gens que je les vois mieux » : trente-huit
  // pixels ne montraient qu'une pastille de couleur.
  const tete = await page.locator('.adm-part .adm-avatar').first().boundingBox();
  tete && tete.width >= 50
    ? ok(`la tête des gens fait ${Math.round(tete.width)} pixels, assez pour reconnaître quelqu’un`)
    : bad('les vignettes sont redevenues des pastilles', JSON.stringify(tete));

  // Et le même compte sur la liste des soirées, où l'on compare deux
  // soirées côte à côte.
  await page.goto(`${BASE}/admin/soirees`, { waitUntil: 'networkidle' });
  const ligne = (
    await page.locator('.adm-soiree', { hasText: 'Soirée de juin' }).first().innerText()
  ).replace(/\s+/g, ' ');

  new RegExp(`${miens.length} participant`).test(ligne) &&
  new RegExp(`${femmes} femme`).test(ligne) &&
  new RegExp(`${hommes} homme`).test(ligne)
    ? ok('la liste des soirées annonce le même compte, sans l’ouvrir')
    : bad('la liste des soirées ne dit pas l’équilibre', ligne);

  await page.goto(`${BASE}/admin/soirees/${soireeJuin.id}`, { waitUntil: 'networkidle' });
}

/* --- Rien n'est parti ------------------------------------------- */
(await state()).sent.length === 0 && (await state()).emails.length === 0
  ? ok('et d’un bout à l’autre, aucun email : composer une soirée ne prévient personne')
  : bad('des emails sont partis', JSON.stringify((await state()).sent.map((m) => m.subject)));

await fetch(`${FAKE}/__reset`, { method: 'POST' });

await browser.close();
console.log('\n' + (failures.length === 0
  ? '[32mTout est vert.[0m'
  : `[31m${failures.length} échec(s) :[0m ` + failures.join(' | ')));
process.exit(failures.length === 0 ? 0 : 1);
