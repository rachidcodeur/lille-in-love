# Mise en route

État au 4 octobre 2026.

Le formulaire tourne, la curation aussi. Il reste **des migrations SQL à
passer**, **la reprise des anciennes candidatures** et **le déploiement de
l'application** sur `app.in-love.fr`.

---

## 0. Où on en est

| Élément | État |
| --- | --- |
| Projet Supabase | `sljvoplsedepnecgmjih`, bucket `lil-photos` privé |
| Scripts SQL passés | `01` à `05`, et `08` |
| **À passer d'urgence** | **`10_accompagnant.sql`** — sans lui, toute candidature « je viens accompagné » est refusée |
| **À passer aussi** | **`09_simplification.sql`** (groupe G), **`11_corbeille.sql`**, **`12_anciennes.sql`** |
| **Pour le Crush Time** | **`13_crushtime.sql`** (indispensable), **`14_ordre_photos.sql`**, **`15_duree_manches.sql`**, **`16_code_personnel.sql`**, **`17_notifications.sql`**, **`18_match_vu.sql`**, **`19_questionnaire.sql`** |
| **Pour le formulaire** | **`20_matching.sql`**, **`21_referral_other.sql`**, **`22_matching_apres_envoi.sql`** — aucune n'est bloquante : sans elles l'inscription passe, seules les réponses du matching ne sont pas gardées |
| Resend | domaine **`in-love.fr` vérifié**, clé en place |
| Expéditeur / réponse | `Lille in Love <info@in-love.fr>` |
| `.env.local` | rempli et valide — `/api/health` répond `ok: true` |
| Sur WordPress | le **formulaire autonome** est en ligne sur `/inscription/` |
| Application | **pas encore déployée** |

Tous sont relançables sans risque : ils n'envoient aucun email et ne
modifient aucune candidature.

> **`10_accompagnant.sql` est urgent.** Le schéma d'origine exigeait l'email
> de l'accompagnant dès qu'on cochait « je viens avec quelqu'un ». L'étape 12
> ne demande plus cet email : la base rejette donc ces candidatures, et la
> personne voit « On n'a pas réussi à enregistrer ta candidature ». Ces
> inscriptions-là ne laissent aucune trace — elles sont perdues.

Les pages légales vivent sur **lilleinlove.fr** (`/reglement`,
`/confidentialite`) : les mêmes adresses sur in-love.fr renvoient 404, d'où
les liens du formulaire.

---

## 1. Comment ça marche, en une page

**Deux emails partent au candidat, pas un de plus :**

| Email | Quand |
| --- | --- |
| 01 · Candidature reçue | à l'inscription, tout de suite |
| 02 · Bienvenue dans le club | **25 min après la validation** |

**Un troisième message vient à toi**, pas au candidat : à chaque inscription,
une alerte part sur `info@in-love.fr` avec le nom, l'adresse et un lien vers
la fiche. Répondre à ce message écrit directement à la personne.

**On ne refuse personne.** Chaque candidature est validée, et c'est son
**groupe** — A, B, C ou G (soirées gays) — qui dit à quelle soirée elle
correspond.

**Les soirées n'envoient rien.** On les note pour s'en souvenir ; l'email
d'invitation reste à écrire.

---

## 2. Essayer en local

```bash
npm install
npm run dev
```

| Adresse | Ce que c'est |
| --- | --- |
| `localhost:3000/` | le back-office (la racine y mène) |
| `localhost:3000/embed` | le formulaire complet, 16 étapes |
| `localhost:3000/embed/court` | le formulaire court, 3 écrans |
| `localhost:3000/api/health` | ce qui est configuré, ou ce qui manque |

Inscris-toi avec ta propre adresse, valide ta fiche dans `/admin`, et la
bienvenue part au délai configuré (`DELAI_REPONSE_MINUTES=2` en local, pour
ne pas attendre le quart d'heure).

### Vérifier sans rien casser

```bash
npm run test:curation   # tout, de l'inscription aux emails — sans aucune clé
npm run test:e2e        # le formulaire dans un navigateur (npm run dev à côté)
npm run test:reel       # en conditions réelles, puis efface ses propres traces
```

Les deux premières tournent contre un faux Supabase et un faux Resend : rien
ne sort de la machine, et elles ont leur propre dossier de build — ton
`npm run dev` peut continuer de tourner pendant ce temps. `test:reel` écrit
vraiment dans ta base et envoie vraiment (vers `delivered@resend.dev`, que
personne ne lit), puis supprime ce qu'il a créé.

### Un écran sans aucun style ?

C'est le symptôme d'un `.next` effacé sous un serveur qui tournait. `Ctrl+C`,
puis `npm run dev`.

---

## 3. Déployer sur `app.in-love.fr`

Le plan gratuit de Vercel est réservé à un usage **non commercial** ; Lille in
Love vend des soirées. On passe donc par Hostinger, qui propose « Déployer
Application web » sur les offres Business et Cloud.

### a. Le code est sur GitHub

```bash
git push origin main
```

`.env.local` et `.env.hostinger.local` sont exclus par `.gitignore` : aucune
clé ne part sur GitHub. Ne mets **jamais** de vraie valeur dans
`.env.example`, qui lui est versionné — GitHub bloque les envois contenant
une clé, et un crochet de pré-commit le bloque avant lui.

### b. Créer l'application

hPanel → **Sites web → Ajouter un site web → Déployer Application web →
Importer un dépôt Git**, puis :

| Réglage | Valeur |
| --- | --- |
| Dépôt / branche | `lille-in-love` / `main` |
| Framework | Next.js |
| Version de Node | **20 ou 22** |
| Commande d'installation | `npm ci` |
| Commande de build | `npm run build` |
| Commande de démarrage | `npm run start` |
| Dossier de sortie | `.next` |

### c. Les variables d'environnement

**Le plus simple : importer le fichier tout prêt.** `.env.hostinger.local`, à
la racine du projet, contient les **17 variables** avec les valeurs de
production.

> **Après avoir ajouté ou changé une variable, relance un déploiement
> complet, pas un simple redémarrage.** Celles dont le nom commence par
> `NEXT_PUBLIC_` — dont la clé des notifications — sont inscrites dans le
> code envoyé aux téléphones au moment de la compilation, et non lues au
> démarrage. Sans recompilation, le serveur croit que tout va bien pendant
> que les téléphones ne voient rien. Le tableau de bord d'une soirée le
> signale, mais autant ne pas en arriver là.
Dans le tableau de bord du site : **Variables d'environnement → Importer .env**.

> Ce fichier contient tes clés. Il est exclu de git, ne le partage pas. Il
> comporte un `ADMIN_CODE` tout neuf : si tu en as déjà un chez Hostinger et
> que tu préfères le garder, supprime cette ligne avant d'importer.

À la main, ce sont ces quinze noms — **il les faut tous** :

```
SUPABASE_URL                 RESEND_API_KEY          ADMIN_CODE
SUPABASE_SERVICE_ROLE_KEY    EMAIL_FROM              DELAI_REPONSE_MINUTES
SUPABASE_STORAGE_BUCKET      EMAIL_REPLY_TO          VOTES_REQUIS
IP_HASH_SALT                 ALLOWED_EMBED_ORIGINS   MAX_INSCRIPTIONS_PAR_HEURE
NEXT_PUBLIC_SITE_URL         MAX_PHOTOS_PAR_10MIN    EMAIL_PREVIEW_TOKEN
```

Quatre valeurs diffèrent de ton `.env.local` :

| Variable | En production | Pourquoi |
| --- | --- | --- |
| `DELAI_REPONSE_MINUTES` | **`25`** | 25 min. En local, `2` pour les essais. |
| `ADMIN_CODE` | **un code long** | sans lui, `/admin` est public une fois en ligne |
| `IP_HASH_SALT` | **une nouvelle valeur** | `openssl rand -hex 32` |
| `VOTES_REQUIS` | `1` ou `2` | `2` pour la règle des deux curateurs |

**Après toute modification, redéploie** : les variables sont lues au
démarrage, et `ALLOWED_EMBED_ORIGINS` dès la construction.

> **`EMAIL_FROM` sans guillemets.** Sa valeur contient des espaces et des
> chevrons : `Lille in Love <info@in-love.fr>`. Si l'importateur laisse des
> guillemets autour, Resend refuse l'expéditeur — `/api/health` le signale.

> **`/admin` en ligne sans `ADMIN_CODE`** : n'importe qui trouvant l'adresse
> voit les noms, les emails et les photos des candidats. Renseigne-le.

### d. Si le déploiement échoue

| Ce que dit Hostinger | Ce qui se passe |
| --- | --- |
| `Module not found: Can't resolve '@/…'` | l'installation a sauté les devDependencies. TypeScript est une dépendance normale depuis le 20/09 : ce cas est réglé. |
| `/api/health` liste des variables vides | l'import du `.env` ne s'est pas fait, ou le site n'a pas été redéployé depuis. |
| `"cleSupabase": "anon"` dans `/api/health` | c'est la clé publique qui a été collée à la place de `service_role` : l'application lit, mais n'écrit rien. |
| build interrompu sans message | mémoire ou temps de construction dépassés. Relance : la seconde tentative repart d'un cache chaud. |
| une page répond 404 alors qu'elle existe | le cache d'Hostinger garde l'ancienne réponse. Ajoute `?v=1` à l'adresse pour t'en assurer, puis purge le cache du site. |
| rien ne se déclenche | Hostinger n'est pas sur le dernier commit de `main`. |

Un déploiement complet occupe environ **600 Mo** (400 Mo de dépendances,
170 Mo de build) pour **11 000 fichiers**.

**Supprimer l'application ne perd aucune donnée** : les candidatures, les
photos et les emails sont chez Supabase et Resend. Seuls le sous-domaine et
les variables sont à refaire.

### e. Le sous-domaine

Dans les réglages du site, section **Domaines**, indique `app.in-love.fr`. Le
domaine étant chez Hostinger, le DNS et le certificat HTTPS se configurent
seuls. Compte quelques minutes à quelques heures.

### f. Vérifier

- `https://app.in-love.fr/api/health` → `"ok": true`, `"problemes": []`, et
  `"expediteur"` affiche bien `Lille in Love <info@in-love.fr>` ;
- `https://app.in-love.fr/` → le back-office, qui demande le code ;
- `https://app.in-love.fr/embed` → le formulaire s'affiche.

Chaque `git push` sur `main` redéploie ensuite tout seul.

---

## 4. Brancher la page WordPress

### Aujourd'hui : le formulaire autonome

C'est ce qui est en ligne. Le navigateur écrit directement dans Supabase ; les
candidatures et les photos arrivent bien, **mais aucun email ne part** — cela
demande un serveur.

Pour le mettre à jour, recolle
[`formulaire-autonome-complet.html`](formulaire-autonome-complet.html) (ou
[`-court.html`](formulaire-autonome-court.html)) dans le bloc HTML de la page,
puis **renseigne la ligne `SUPABASE_ANON_KEY`** (Supabase → Settings → API →
clé *anon public*) et purge le cache LiteSpeed.

> **Retire le titre « JE VEUX PARTICIPER » de la page WordPress** : le
> formulaire porte le sien désormais, il apparaîtrait deux fois.

### Une fois l'application déployée : l'iframe

Remplace le contenu du bloc HTML par :

```html
<div data-lil-form="complet"
     data-lil-app="https://app.in-love.fr"
     data-lil-merci="https://in-love.fr/merci/"
     data-min-height="560"></div>
<script src="https://app.in-love.fr/embed.js" async></script>
```

**`data-lil-merci` conduit toute la page** vers le remerciement une fois la
candidature envoyée. Sans cet attribut, le message s'affiche dans l'iframe :
la personne le lit, mais l'adresse du navigateur ne change pas — c'est ce qui
donne l'impression que « la redirection ne marche pas ».

Deux adresses possibles :

| Adresse | Ce que ça donne |
| --- | --- |
| `https://in-love.fr/merci/` | une page WordPress à créer, avec ton texte et **ton pixel** — le mieux pour les campagnes. Colle [`merci-wordpress.html`](merci-wordpress.html) dans un bloc HTML : c'est le même message que dans l'application. |
| `https://app.in-love.fr/merci` | rien à créer, mais on quitte le site et l'habillage WordPress |

Puis exécute `supabase/07_fermer_formulaire_autonome.sql`, qui referme
l'écriture directe depuis le navigateur.

**Garde `data-lil-app`.** LiteSpeed Cache peut regrouper les scripts de la
page : sans cet attribut, le formulaire chercherait l'application sur
in-love.fr et ne s'afficherait pas.

Si rien ne s'affiche :
- message `frame-ancestors` en console → `ALLOWED_EMBED_ORIGINS` ne contient
  pas l'adresse exacte du site ; corrige, puis **redéploie** ;
- rien du tout → LiteSpeed Cache → *Optimisation de page* → exclus `embed.js`
  de l'optimisation JS.

---

## 5. Le formulaire

### Ce que le visiteur voit en arrivant

« Je veux *participer* », puis la carte de la soirée : « La première soirée /
Soirée célibataires », ses repères, **le prix — 20 € par personne** — et,
dessous, une ligne sur le tarif exceptionnel. Le texte est volontairement
neutre : ni tranche d'âge, ni ville.

**La page de remerciement** vit à `/merci`. Après un envoi réussi, le
formulaire y conduit — le prénom voyage dans l'adresse (`/merci?p=Camille`),
rien d'autre.

> Depuis la page WordPress, cette redirection a lieu **dans l'iframe** :
> l'adresse du navigateur ne change pas. Pour que la page entière parte vers
> un remerciement, ajoute `data-lil-merci` au widget (voir § 4).

### Les campagnes publicitaires

Le **pixel Meta** (`2145139243054242`) est chargé sur le formulaire et sur la
page de remerciement, **jamais sur `/admin`** : l'espace de curation montre
des noms, des emails et des visages, qui n'ont rien à faire chez un
annonceur. Un test le vérifie.

Une candidature envoyée déclenche un événement **`Lead`**. Il part deux fois
— depuis l'iframe et depuis la page WordPress, dont le pixel est celui que
Meta rattache au clic publicitaire — avec le **même identifiant
d'événement**, ce qui permet à Meta de n'en compter qu'un. Une candidature
déjà reçue ne compte pas.

Pour couper le suivi sans toucher au code, mets la variable
`NEXT_PUBLIC_FB_PIXEL_ID` à vide et redéploie.

> **Le pixel doit aussi rester sur la page WordPress.** C'est lui qui voit
> l'arrivée depuis la publicité ; celui de l'iframe ne voit que le
> formulaire.

Tout ce bloc se modifie dans **un seul endroit** : `src/lib/brand.ts`,
constante `SOIREE`. Après modification, regénère le formulaire autonome :

```bash
node tools/formulaire-autonome/build.mjs
```

### Deux détails à connaître

**Une personne déjà inscrite est reconnue à son email ou à son numéro.**
Se réinscrire avec une autre adresse mais le même téléphone ne crée pas de
seconde fiche : le message dit lequel des deux a parlé. Le numéro est comparé
sous sa forme normalisée, donc « 06 12 34 56 78 » et « +33612345678 » sont le
même. Une fiche mise à la corbeille ne bloque personne.

**Le nom de famille est demandé en entier**, avec une indication : « au
minimum les trois premières lettres, si tu préfères rester discret·e ». Rien
n'est coupé : qui écrit son nom complet le garde.

**Les photos d'iPhone (HEIC) sont converties dans le navigateur.** Safari sait
lire ce format, ni Chrome ni Android : une photo déposée telle quelle
deviendrait un carré blanc dans l'espace de curation. Les deux formulaires la
convertissent en JPEG avant l'envoi, et le back-office décode à l'affichage
les quelques HEIC déposés avant ce changement.

---

## 6. Le back-office

`https://app.in-love.fr/admin`

### Décider

Une fiche par personne : photos en grand (clic pour agrandir, flèches pour
passer de l'une à l'autre), réponses, et le journal des emails.

Un seul bouton : **Valider la candidature**. Elle programme « Bienvenue dans
le club » vingt-cinq minutes plus tard.

Le second bouton, **« Annuler la validation »**, n'est pas un refus : c'est le
droit à l'erreur. Il n'apparaît qu'après une validation, remet la candidature
dans la file et arrête l'envoi en attente. Si Resend refuse l'annulation —
cela arrive dans les toutes premières secondes — la fiche l'affiche en rouge
avec un bouton **Annuler cet envoi** ; un clic quelques secondes plus tard
suffit toujours.

Une fiche marquée **« à vérifier »** signale un envoi inhabituel (formulaire
rempli très vite). La candidature est conservée : c'est souvent quelqu'un de
pressé.

### Retrouver quelqu'un

Le champ de recherche en haut cherche dans le prénom, le nom, l'email et la
ville, et se combine avec les filtres. Les accents comptent.

### Trier, grouper, exporter

Chaque fiche se range dans un **groupe : A, B, C ou G**. Les touches sont à
droite de chaque ligne, et sur la fiche. C'est une étiquette de travail :
**aucun email ne part, le statut ne change pas**. La touche **—** retire du
groupe.

L'icône **Filtres**, à droite, ouvre un panneau : groupe, femmes/hommes,
orientation (gay ou autre), tranche d'âge. Le compteur se met à jour à la
saisie, et l'icône porte le nombre de critères en cours.

> Une fiche du formulaire court n'a pas de date de naissance : dès qu'une
> borne d'âge est posée, elle sort de la sélection. Le filtre « autre »
> garde en revanche celles qui n'ont pas répondu sur l'orientation.

**Exporter en CSV**, dans le même panneau, télécharge exactement la sélection
affichée, au format des exports que l'équipe utilise déjà : mêmes colonnes,
même ordre, mêmes valeurs (`F`/`M`, `serieux`, `True`/`False`…).

### Retirer une candidature

Sur une fiche, **« Mettre à la corbeille »** la sort de la liste, des
compteurs et de l'export — sans rien effacer, et en arrêtant au passage la
bienvenue encore en attente.

`/admin/corbeille` garde ces fiches. **Restaurer** les remet parmi les
autres. **Effacer définitivement** demande une seconde confirmation qui nomme
la personne, emporte ses photos du bucket, et ne se rattrape pas. Une fiche
active ne peut pas être effacée directement : elle doit passer par la
corbeille.

### Soirées

`/admin/soirees` : nom, écart d'âge, date, heure, lieu, et **les tranches
d'âge que la soirée concerne**. **Aucun email n'est envoyé** — ni à
l'enregistrement, ni plus tard.

**Deux façons de poser une tranche, de même rang.**

Les cinq du formulaire — 18-25, 25-35, 34-45, 44-55, 54-67 — se cochent
d'un clic, parce que ce sont celles auxquelles les gens ont répondu : une
soirée qui les reprend sait tout de suite qui s'est reconnu dedans.

Et **« Écrire une tranche sur mesure »** pour tout le reste : deux âges,
bornes incluses, « Ajouter ». La première soirée allait de 26 à 36 ans, ce
qu'aucune liste ne propose. Une tranche écrite à la main se pose **déjà
cochée**, reste à l'écran même si on la décoche, et ne s'en va qu'avec son
« × ». Elle range les participants exactement comme les cinq autres.

**L'écart d'âge et les tranches sont deux choses.** L'écart (`26` à `36`)
est ce qui s'écrit sur l'invitation ; les tranches sont la façon de
découper la salle. Cocher une tranche remplit l'écart par commodité —
pour qu'un oubli ne laisse pas une soirée « 25-35 » annoncée « 26 à 36
ans ». Mais **dès que tu saisis l'écart toi-même, il ne bouge plus** :
annoncer 26 à 36 ans tout en cochant la 25-35, pour retrouver qui l'avait
demandée, est un choix délibéré, pas une incohérence à corriger.

**Composer la soirée.** Ouvre-la, puis deux portes :

- **Importer un CSV** — le fichier de la billetterie, un export Excel, les
  adresses copiées d'une boîte mail. Il lui faut une seule chose : une
  colonne dont l'en-tête contient « email ». Virgules, points-virgules ou
  tabulations, peu importe. Chaque adresse est rapprochée des candidatures,
  et ce qu'elle y trouve — photo, prénom, âge, ville, groupes, réponses —
  s'affiche sans rien ressaisir. Une date de naissance ou un âge présent
  dans le fichier ne sert qu'aux adresses qu'on ne connaît pas encore.
- **Cocher dans la liste** — quand on a trié les candidatures en groupes et
  qu'on sait qui on veut voir ensemble. Celles déjà attendues restent
  visibles, sans pouvoir se recocher.
- **À la main** — pour quelqu'un que ni le fichier ni les candidatures ne
  connaissent : toi-même, un ami de dernière minute, une place payée à la
  porte. Sans date de naissance, la personne apparaît sous « âge inconnu »,
  ce qui est exact.

Reverser le même fichier deux fois n'ajoute personne deux fois, et ne
défait aucun déplacement fait à la main.

**Le rangement par tranche.** Les participants se rangent tout seuls sur
**leur âge le soir de la soirée** — et non celui du jour de l'import : on
compose des semaines avant, et une année près d'une borne change de
colonne.

Les tranches du formulaire se chevauchent exprès : à 34 ans, les 25-35
comme les 34-45 se défendent. Alors, et seulement alors, **c'est la soirée
que la personne a demandée dans le formulaire qui l'emporte** — elle s'y
est reconnue, elle la connaît mieux que nous. Si elle n'a rien dit, c'est
la tranche dont elle est le plus près du centre. L'âge, lui, ne se discute
pas : personne de 41 ans n'ira à la table des 25-35 parce qu'il l'a
demandée.

Deux cases ne sont jamais masquées, et ce sont celles à regarder :
**« hors des tranches annoncées »** et **« âge inconnu »** — un billet
acheté par quelqu'un qui n'a jamais rempli le formulaire. Les cacher
donnerait une liste où il manque des gens sans dire lesquels.

Le découpage se change à tout moment, en bas de la page de la soirée : les
participants se rerangent sans rien réimporter. Un participant déplacé à la
main, lui, garde sa place — sauf si la tranche où on l'avait mis disparaît.

> **Avant la première soirée composée :** exécute
> `supabase/28_soirees_participants.sql` dans le SQL Editor de Supabase.
> Sans lui, la page le dit et rien ne s'enregistre. `/api/health` le
> rappelle aussi.

---

## 6 bis. Reprendre les candidatures de l'ancien site

Le site précédent a recueilli **117 candidatures** entre mai et septembre.
Elles se reprennent d'un coup, sans envoyer un seul email.

**Avant tout : passe `supabase/10_accompagnant.sql` et
`supabase/12_anciennes.sql`.** Onze de ces candidatures nomment un
accompagnant sans donner son email — sans la migration 10, la base les
refuse toutes.

```bash
# 1. À blanc : le script dit ce qu'il ferait, sans rien écrire
npm run import:anciennes -- "~/Downloads/candidatures_rows.csv"

# 2. Pour de vrai
npm run import:anciennes -- "~/Downloads/candidatures_rows.csv" --ecrire
```

Il traite quatre cas, et l'essai à blanc les compte séparément :

| Cas | Ce qu'il fait |
| --- | --- |
| Identifiant inconnu | il écrit la candidature |
| **Identifiant déjà en base** | il ne réécrit rien : il marque la ligne « ancienne », la valide, et va chercher ses photos. Notes, groupe, tout le travail fait dessus reste |
| Même email ou numéro sous un **autre** identifiant | il n'y touche pas : c'est quelqu'un qui s'est réinscrit sur le site actuel, sa candidature d'aujourd'hui n'a rien d'ancien |
| Ligne illisible | il la refuse plutôt que de deviner |

Il se relance sans rien dupliquer. Pour revenir en arrière,
`npm run import:anciennes -- --defaire --ecrire` met à la corbeille ce
qu'il a écrit et se contente de **démarquer** ce qui existait avant lui —
jeter une ligne qu'il n'a pas créée serait effacer une candidature.

Dans `/admin`, elles apparaissent sous l'intertitre **« Anciennes
candidatures »**, après les inscriptions du site actuel, chaque bloc de la
plus récente à la plus ancienne. Leur fiche porte la mention
« ancienne candidature » et explique ses champs vides : l'ancien
questionnaire ne demandait ni le nom de famille ni les centres d'intérêt à
cocher.

### Les photos

Le CSV ne contient **que les chemins** des photos. Les fichiers eux-mêmes
sont dans le stockage de l'**ancien projet Supabase**
`ftvvarifktyxuqhmuoet`, bucket privé **`candidature-photos`**. Les
**207 photos** annoncées par le CSV y sont toutes — vérifié, chemin par
chemin, aucune manquante.

Le script connaît ce projet et ce bucket. Il ne lui manque que la clé de
lecture, qui est un secret et vit donc dans `.env.local` :

```
ANCIEN_SERVICE_ROLE_KEY=eyJ...
```

Elle y est déjà. **À retirer une fois la reprise terminée** : cette clé
ouvre l'ancien projet en entier, et elle ne sert plus à rien après.

### Le statut des reprises

Elles arrivent **validées**, pas « à examiner » : on ne refuse plus
personne, ce sont les groupes qui disent le type de candidat. Écrire le
statut directement en base **n'envoie aucun email** — la bienvenue n'existe
que si quelqu'un clique « valider » dans le back-office. Un test le fige.

---

## 6 ter. Essayer le Crush Time en ligne

Le crush time fait partie de la même application : **déployer sur
`app.in-love.fr` le rend accessible tout de suite**, sans attendre le
sous-domaine. C'est ce qu'il faut pour l'essayer sur un vrai téléphone —
poser une icône sur l'écran d'accueil et recevoir une notification
demandent du HTTPS, que `localhost` n'a pas.

1. **Exécute `supabase/13_crushtime.sql`.** Sans lui, les pages du crush
   time s'affichent mais disent ce qui manque. Puis `17`, `18` et `19` : sans
   elles, pas de notifications, et un match reçu pendant qu'on n'était pas
   dans l'application ne se rejoue pas à l'ouverture, et le questionnaire
   de fin de soirée ne recueille aucun avis. Rien ne casse —
   l'application retombe sur ce qu'elle sait faire — mais la soirée y perd.
   **`20`, `21` et `22`** portent le formulaire d'inscription et le
   service de matching. Aucune n'est bloquante : ce qu'elles apportent est
   écrit à part, après la candidature, et leur absence ne coûte que les
   réponses du matching. `/api/health` dit lesquelles manquent.

   `14`, `15` et `16` peuvent attendre : l'ordre des photos et la durée
   gardent leurs valeurs par défaut, et la colonne du code personnel n'est
   plus lue depuis qu'un seul code sert à toute la soirée.
2. **Pousse les commits**, puis redéploie chez Hostinger (section 3).
3. Dans `/admin/soirees`, crée une soirée et compose-la — l'onglet
   **« À la main »** permet de s'y ajouter soi-même.

   > **Le crush time ne se compose plus depuis le back-office.** Son
   > composeur n'est plus proposé : une soirée mène à ses participants. Une
   > soirée qui a *déjà* joué garde son tableau de bord entier — code de la
   > salle, QR, manches, bilan — affiché sous ses participants. Pour en
   > ouvrir un nouveau, il faut écrire les lignes de
   > `lil_crush_participants` à la main dans Supabase.
4. Ouvre son Crush Time, appuie sur **« Ouvrir ce crush time »**, puis
   copie ton lien personnel avec le bouton **Lien**.
5. Envoie-le-toi par mail, et ouvre-le **depuis ton iPhone**.

Ce qu'il faut vérifier, dans l'ordre :

- [ ] Le lien ouvert depuis Gmail propose bien « Ouvre ce lien dans Safari »
- [ ] Dans Safari, les trois étapes s'affichent
- [ ] Partager → Sur l'écran d'accueil → Ajouter pose l'icône
- [ ] **L'icône ouvre l'application déjà connectée** — c'est le point à
      vérifier avant tout le reste, tout en dépend
- [ ] Les profils du sexe opposé s'affichent, le cœur réagit au toucher

Rien à ajouter côté variables d'environnement. `NEXT_PUBLIC_CRUSH_URL`
reste vide tant qu'on est sur `app.in-love.fr` : les liens se construisent
sur l'adresse qu'on a sous les yeux.

> **Le sous-domaine viendra après.** `crush.in-love.fr` sépare l'origine du
> back-office : une faille dans l'application des participants ne doit pas
> atteindre la session de curation. Pour un essai entre soi, le chemin
> `/crush` suffit.

---

> **Un port déjà pris ?** `54321` sert aussi à quelques utilitaires
> installés sur un Mac. Plutôt que d'éteindre une application, donne-en
> un autre à la suite de tests :
> `FAKE_PORT=54399 APP_PORT=3199 npm run test:curation`.

## 7. La recette avant d'ouvrir

- [ ] `supabase/10_accompagnant.sql` exécuté (bloquant)
- [ ] `supabase/09_simplification.sql`, `11_corbeille.sql` et `12_anciennes.sql` exécutés
- [ ] `supabase/13_crushtime.sql` exécuté si tu veux le Crush Time
- [ ] **`/api/health` ouvert une fois en ligne** : il relit les variables et
      interroge la base migration par migration. `"ok": true` et
      `"migrationsAJour": true`, et il n'y a plus rien à vérifier à la main.
      Une migration manquante y est nommée par son fichier, avec ce qu'on
      perd sans elle.
- [ ] La reprise des anciennes candidatures lancée (section 8)
- [ ] Une inscription en répondant **« oui, je viens avec quelqu'un »**
- [ ] `DELAI_REPONSE_MINUTES=25` en production
- [ ] `ADMIN_CODE` renseigné
- [ ] `IP_HASH_SALT` différent de celui du poste local
- [ ] `/api/health` répond `ok: true` sur `app.in-love.fr`
- [ ] Une inscription de bout en bout **depuis un iPhone**, photo comprise
- [ ] L'alerte arrive sur `info@in-love.fr`
- [ ] L'email « Candidature reçue » arrive chez le candidat (regarde les spams)
- [ ] La fiche apparaît dans `/admin` avec ses photos
- [ ] Le titre en double retiré de la page WordPress
- [ ] `07_fermer_formulaire_autonome.sql` exécuté si tu passes à l'iframe

Pour relire les deux emails sans rien envoyer :
`https://app.in-love.fr/api/emails/preview?token=<EMAIL_PREVIEW_TOKEN>`

---

## Ce qui reste à construire

- **L'email d'invitation à une soirée**, envoyé aux membres du bon groupe. Son
  texte n'a jamais été rédigé ; c'est la suite de la séquence, et la seule
  raison qui reste d'enregistrer une soirée.
- **La date de naissance dans le formulaire court**, sans laquelle ces
  inscrits ne peuvent être ni classés par âge ni invités.
