## Mise à jour du 18 novembre 2026

La neige animée est désormais réservée à `index.html`. La page de participation
supprime l’introduction redondante directement dans le formulaire et
ne montre plus le texte d’attente ni la note « Un souci d’affichage ? ».
Les attributs `data-lil-reglement` et `data-lil-confidentialite` relient le
consentement aux pages légales de ce dossier, même si le site est dans un sous-dossier.

**Déploiement :** publier également les modifications de l’application
(`public/embed.js`, routes `/embed` et composants du formulaire). Remplacer
uniquement les fichiers HTML ne suffit pas à mettre à jour le contenu de l’iframe.
Les descriptions historiques ci-dessous de la neige sur la page d’inscription
ne s’appliquent plus.

# Page d'accueil « Soirée de Noël »

Page autonome, sans dépendance ni build. `index.html` s'ouvre d'un double-clic.

```
docs/noel/
  index.html        ← la page entière (HTML + CSS + JS)
  images/           ← les photos et les 4 décorations de Noël
    originaux/      ← les PNG de décoration en pleine définition
  LISEZ-MOI.md      ← ce fichier
```

---

## 1. Les images

**Les quatre emplacements sont servis.** Les images sont déclarées *une seule
fois*, en haut de `index.html`, dans `:root` — c'est le seul endroit à
toucher pour en changer une :

```css
--img-hero:     url('images/soiree-boules.jpg');
--img-concept:  url('images/concept-sapin.jpg');
--img-histoire: url('images/soiree-partagee.webp');
--img-soiree:   url('images/hero-noel.jpg');
```

Les noms de fichiers gardent leur sens d'origine, les emplacements ont été
échangés : les boules sont passées en bannière, et le bokeh sombre est passé
derrière la carte. Pour revenir en arrière, échanger les deux `url()`.

| Fichier | Où il sert | Définition | Poids |
|---|---|---|---|
| `soiree-boules.jpg` | **la bannière**, plein écran | 1600 × 1067 | 143 Ko |
| `concept-sapin.jpg` | l'arche, colonne de droite du concept | 1122 × 1402 | 158 Ko |
| `soiree-partagee.webp` | section « Pourquoi Lille in love » | 1023 × 1132 | 99 Ko |
| `hero-noel.jpg` | fond de la carte « Prochaine soirée » | 1536 × 1024 | 45 Ko |
| `concept-sapin-clair.jpg` | *inutilisée* — variante claire de l'arche | 1000 × 1000 | 135 Ko |
| `why-lille-in-love.jpg` | *inutilisée* — photo précédente de cette section | 1000 × 980 | 73 Ko |
| `histoire-trinquer.jpg` | *inutilisée* — photo encore antérieure | 1000 × 800 | 91 Ko |

**`concept-sapin-clair.jpg` n'est posée nulle part.** C'est le même sujet que
`concept-sapin.jpg`, mais photographié de jour, devant une fenêtre. La section
du concept est bordeaux sombre : la version aux bougies s'y fond, la version
claire y ferait un trou blanc. Elle reste là au cas où tu préfères le
contraire — une ligne à changer dans `:root`, rien d'autre.

### Ce qui a été renommé

Les noms d'origine contenaient des espaces. Une URL n'en accepte pas : selon
le serveur, `fond billes noel.jpg` arrive tronqué ou en 404. Trois fichiers
ont donc été renommés, le contenu est intact :

- `pourquoi lille in love.jpg` → `histoire-trinquer.jpg`
- `fond billes noel.jpg` → `soiree-boules.jpg`
- `le concept.jpg` → `concept-sapin-clair.jpg`
- `why lille in love.jpg` → `why-lille-in-love.jpg`

### « Pourquoi Lille in love » : la photo du site, entière

`soiree-partagee.webp` est **celle du site actuel**, reprise telle quelle
depuis `in-love.fr/wp-content/uploads/2026/09/` — ni recompressée, ni
recadrée, ni redimensionnée. 1023 × 1132, 99 Ko.

Pour qu'on la voie **entière**, l'emplacement prend le rapport exact du
fichier :

```css
.histoire-img { aspect-ratio: 1023 / 1132; }
```

C'est la clé. À n'importe quel autre rapport, `background-size: cover` en
rognerait les bords — c'est ce qui se passait avec le 4/3 d'avant — et
`contain` laisserait des bandes vides. **Changer de photo ici demande donc
de changer aussi ces deux nombres.**

Conséquence à connaître : la photo est en portrait, donc la colonne de
gauche est maintenant **bien plus haute que son texte** (588 px contre 293
à 1440). Le texte reste centré en face, et il y a du blanc sous le bouton.
Si ça te gêne, on peut plafonner sa hauteur — mais ce serait la recadrer,
c'est-à-dire exactement ce que tu as demandé d'éviter.

Les deux photos précédentes restent dans `images/` : revenir en arrière ne
demande qu'une ligne dans `:root` — et le rapport qui va avec.

### Ce qui a été ajusté pour les accueillir

- **La carte « Prochaine soirée » a reçu un fond.** Il passe sous un voile
  rouge à 88–94 % d'opacité : assez pour qu'on devine la matière, pas assez
  pour manger le texte blanc.
- **Le voile de la bannière a été creusé.** La photo de boules est plus
  claire que l'ancienne : le surtitre doré y tombait sous le seuil AA sur
  3 % de ses pixels. Le centre du voile est passé de transparent à 34 % de
  noir, et le dégradé vertical de 28 à 42 % à mi-hauteur.
- **La bannière est préchargée.** Posée en fond CSS, l'image n'est découverte
  qu'une fois la feuille de style lue : la bannière restait vide une seconde.
  Un `<link rel="preload">` la demande dès la première ligne du document.
- **L'alternative textuelle de « Pourquoi Lille in love » a suivi.** Elle
  décrivait une cheminée ; elle décrit maintenant ce que montre la photo.

### Si tu changes une image

Les dégradés de secours sont toujours là : tant qu'un fichier manque, la page
reste présentable, sans carré gris. Deux points comptent plus que la
définition :

- **La bannière est recadrée au centre et le texte par-dessus est blanc.**
  Viser une image déjà sombre au milieu — le voile rattrape beaucoup, pas
  tout, et le réglage ci-dessus est calé sur cette photo-là.
- **L'arche est portrait** (4:5). Une image paysage s'y recadrerait de force.

Passer les fichiers dans [squoosh.app](https://squoosh.app) (WebP, qualité 75)
diviserait les 437 Ko actuels par trois, sans différence visible.

---

## 1 bis. Les décorations de Noël

Quatre PNG détourés, posés **uniquement dans les gouttières** — jamais sur
un titre, un paragraphe, un bouton ou un visuel.

### Les fichiers sont recadrés sur leur silhouette

C'est le premier correctif, et il explique pourquoi les décorations
paraissaient petites : **le père Noël perdait 23 % de sa largeur en marges
transparentes.** Une image peut avoir une grande largeur CSS et un petit
dessin dedans.

| | marges transparentes d'origine | silhouette |
|---|---|---|
| père Noël | 10,6 % à gauche, 12,0 % à droite | 619 × 1192 sur 800 × 1200 |
| clochettes | 6,3 % de chaque côté | 700 × 774 |
| cadeaux | 3,6 / 5,3 / 7,3 / 5,6 % | 729 × 697 |
| branche | 2,1 % à gauche | 764 × 772 |

Les quatre sont recadrés au pixel sur leur zone opaque. **La largeur CSS est
donc désormais la largeur du dessin.** C'est aussi ce qui permet à la branche
de toucher réellement le bord gauche.

### Où, et à quelle taille

| Décoration | Section | Emplacement | Largeur à 1440 px |
|---|---|---|---|
| ~~Père Noël~~ | ~~la bannière~~ | **retiré** — voir ci-dessous | — |
| ~~Cadeaux~~ | ~~la bannière~~ | **retiré** — voir ci-dessous | — |
| **Clochettes** | le déroulé | coin haut-droit, au-dessus du titre | 151 px |
| **Branche de sapin** | la FAQ | **angle inférieur gauche**, `left: 0` | 297 px |
| **Bonhomme de neige** | la FAQ | **angle inférieur droit**, face à la branche | 230 px |

> **La bannière n'a plus de décoration.** Le père Noël et les cadeaux ont
> été retirés des deux pages : leur balisage n'existe plus, la bannière est
> nue des deux côtés.
>
> Les règles CSS qui les plaçaient, leurs entrées et leurs boucles **sont
> restées**, inertes. Elles ne coûtent rien, et les remettre ne demande
> alors que de recoller douze lignes de HTML — les images sont toujours
> dans `images/`. Le bloc est repéré dans la feuille de style par un
> commentaire « RETIRÉS DE LA BANNIÈRE ».

La branche est accrochée à la **section** pleine largeur, pas au conteneur
centré. Sa largeur suit la gouttière de l'accordéon.

#### Le bout de la branche, vraiment collé au bord

Le PNG est recadré au pixel : il n'a **aucune marge transparente** (vérifié,
0 px des quatre côtés). Ce n'était donc pas là que se trouvait le jeu.

Le jeu venait du **pivot**. Il était posé à `3% 9%`, vers le haut de la
boîte, alors que le pixel opaque le plus à gauche du dessin — le nœud du
ruban — se trouve à **46 % de la hauteur**. Faire tourner la branche autour
d'un point qui n'est pas son point de contact fait rentrer puis ressortir ce
contact : elle **décollait du bord d'environ trois pixels une fois par
cycle**.

Le pivot est maintenant posé **sur le point de contact**, `transform-origin:
0 46%`. Ce pixel-là ne bouge plus, quel que soit l'angle — vérifié sur
22 instants du cycle : écart au bord **0,00 px** d'un bout à l'autre.

C'est aussi ce qui permet de **tripler l'amplitude** de l'oscillation sans
rouvrir le problème : 1,4° auparavant, 4° maintenant.

#### Le bonhomme lui fait face, les pieds dans la congère

Il est dans la gouttière **droite** de la même section, `bottom: 0` — c'est
exactement la ligne où la congère se dépose. Il se retrouve donc enneigé
jusqu'aux chevilles, ce qui est bien le moins pour un bonhomme de neige.

**Rien n'a été réglé pour ça.** La congère est peinte sur le calque fixe,
au-dessus de tout le reste : elle passe devant ses pieds sans qu'on ait à le
demander.

Son pivot est sur sa **base** (`transform-origin: 50% 100%`), d'où la
rotation seule en boucle : le moindre déplacement vertical le décollerait
de la neige.

Le PNG perdait **6,8 % de sa largeur** en marges transparentes (16 px à
gauche, 45 à droite sur 900) — recadré comme les quatre autres.

#### Et elle est remontée dans la section

Elle était posée au ras du bas (`bottom: 4px`) — c'est-à-dire exactement là
où la congère se dépose désormais, et là où une branche n'a de toute façon
aucune raison d'être : une branche vient d'en haut.

Elle est maintenant à **`bottom: 25%`**. Le pourcentage se rapporte à la
hauteur de la section, donc elle garde sa place relative quand l'accordéon
s'ouvre et allonge la section.

### Sur petit écran

En dessous d'une certaine largeur, la gouttière d'une décoration disparaît.
On ne la rétrécit pas jusqu'à l'absurde : on la retire.

| | retirée en dessous de | pourquoi |
|---|---|---|
| Branche **et** bonhomme | 1080 px | la gouttière de l'accordéon tombe trop bas ; plus bas encore, le bouton centré occupe la bande inférieure |
| Clochettes | **gardées jusqu'à 320 px** | leur coin reste libre partout |

Les tailles des clochettes sur petit écran ne sont pas choisies à l'œil :
c'est **la plus grande qui ne touche aucun texte**, cherchée largeur par
largeur en faisant varier la taille et en mesurant les collisions.
132 px tiennent de 900 à 730, 92 de 720 à 360, 76 à 320 — en dessous, le
titre centré du déroulé et son sous-titre occupent tout. (Le seuil est
passé de 680 à 720 px : à 700 px, les clochettes mordaient de 7 px sur
« De l'accueil à minuit… ».)

### Trois couches, et pourquoi trois

C'est le point technique de cette version. **Une entrée et une boucle qui
écrivent toutes deux `transform` sur le même élément s'écrasent l'une
l'autre.** Séparées, elles se composent :

```
.ornement           place, dimensionne, oriente — ne bouge jamais
  .ornement-entree  l'arrivée : opacité + déplacement, une seule fois
    .ornement-boucle la vie d'après : rotation ou flottement, sans fin
```

La classe s'appelle `ornement` et non `deco` : **`.deco` était déjà pris**
par l'étincelle dorée de la carte « Prochaine soirée ».

### Les entrées

**Elles arrivent de hors cadre, pas d'à côté.** C'est le principe de cette
version : un déplacement de 70 px sur un objet de 250 se lit comme un
frémissement. À cette taille, il faut que l'objet soit **absent de l'image
au départ** pour qu'on voie réellement quelque chose entrer.

| | geste | durée |
|---|---|---|
| Père Noël | arrive de 150 px à gauche, 46 px plus bas, penché de −9°, échelle 0,82 → 1 | 1150 ms |
| Branche | arrive de 130 px à gauche, pivote de −16° à 0° depuis son point de contact | 1200 ms |
| Cadeaux | **tombent** de 130 px et **rebondissent deux fois** — 24 px, puis 7, puis rien | 1100 ms |
| Clochettes | tombent de 90 px et **sonnent** : −19°, +13°, −8°, +4,5°, −2°, 0 | 1450 ms |
| Bonhomme | **sort de la neige** — monte de 120 px de sous la ligne de congère — puis se balance jusqu'à l'arrêt : +4,5°, −2,8°, +1,4°, 0 | 1250 ms |

Les deux dernières ont leur propre `animation-timing-function` par palier :
une chute accélère (`cubic-bezier(.5,0,.9,.55)`), un rebond décélère. Un
amortissement, ça ne s'écrit pas avec une seule courbe.

Une seule fois par chargement, y compris pour ce qui est **déjà visible au
chargement** : l'observateur signale l'intersection dès la première passe,
donc le père Noël et les cadeaux jouent leur entrée à l'ouverture.

### Les boucles

| | mouvement | période |
|---|---|---|
| Père Noël | flottement vertical de 22 px, inclinaison ±2,6°, respiration d'échelle 2 % | 4,4 s |
| Cadeaux | flottement vertical de 15 px, inclinaison ±1,9° | 3,6 s |
| Clochettes | balancement **±10,5°** autour du nœud du ruban | 2,9 s |
| Branche | oscillation de **+4° à −2,8°** autour de son point de contact | 5,2 s |
| Bonhomme | dandinement de ±3° autour de sa **base** — rotation seule, pas de flottement : un bonhomme de neige ne décolle pas | 4,1 s |

Les amplitudes ont toutes **doublé** par rapport à la version précédente,
et les périodes ont raccourci : à 11 px sur 5 s, le flottement du père Noël
était en dessous du seuil où l'œil remarque un mouvement sans le chercher.

**Chaque boucle part de `transform: none` et y revient.** C'est ce qui évite
le saut au moment où elle prend le relais de l'entrée, et c'est aussi ce qui
rend le raccord fin/début de cycle invisible.

Les périodes sont volontairement **toutes différentes** : deux objets au même
rythme ont l'air mécaniques. Un décalage de phase aurait produit un saut au
démarrage ; des périodes distinctes les désynchronisent sans rien casser.

La boucle ne démarre qu'à la fin de l'entrée (`animationend` → `data-pose`),
et **se met en pause dès que la décoration quitte l'écran**
(`animation-play-state: paused`). L'observateur reste donc attaché après
l'entrée, contrairement à la version précédente — c'est lui qui suit
l'entrée/sortie de champ. L'entrée, elle, est gardée par un attribut : elle
ne peut pas se rejouer.

### L'état par défaut est l'état FINAL

Le CSS affiche les décorations **en place et opaques**. L'état masqué de
préparation n'existe que sous la classe `ornement-prete`, posée par le
script — et seulement si l'observateur peut réellement s'installer.

Sans JavaScript, sans `IntersectionObserver`, ou en mouvement réduit, cette
classe n'est jamais posée : les quatre images restent visibles, immobiles.
**Aucun cas de figure ne les laisse invisibles faute de script.**

### Les fichiers

| | servi (WebP, 2×) | repli PNG (1×) | original |
|---|---|---|---|
| `pere-noel` | 97 Ko, 500 × 963 | 208 Ko, 250 × 481 | `originaux/`, 800 × 1200 |
| `bonhomme-noel` | 57 Ko, 460 × 614 | 109 Ko, 230 × 307 | `originaux/`, 900 × 1125 |
| `branche-sapin` | 184 Ko, 720 × 728 | 187 Ko, 360 × 364 | `originaux/`, 800 × 800 |
| `cadeaux-noel` | 36 Ko, 440 × 421 | 91 Ko, 220 × 210 | `originaux/`, 800 × 800 |
| `clochettes-noel` | 24 Ko, 280 × 310 | 40 Ko, 140 × 155 | `originaux/`, 800 × 800 |

Les sources sont conservées intactes dans `images/originaux/`.

Le WebP est au double de la taille d'affichage, le repli PNG à la taille
simple : un PNG photographique de 500 px de large pèse 800 Ko, ce serait
absurde pour un repli que presque personne ne reçoit. La machine n'a aucun
optimiseur PNG (`pngquant`, `oxipng`…) et `sips` ne recompresse pas.

---

## 1 ter. La parallaxe de la bannière

Trois couches, et c'est le décalage entre elles qui fait la profondeur :

| | bouge ? |
|---|---|
| `.hero-fond` — l'image | **oui**, c'est la seule |
| `.hero-voile` — le dégradé | non |
| `.hero-contenu` — titre, texte, boutons | non |

Le déplacement se lit sur la progression de la bannière dans la fenêtre,
de −1 (elle arrive par le bas) à +1 (elle est sortie par le haut). Il est
donc **continu, et identique en montant et en descendant** — vérifié, les
deux sens donnent les mêmes valeurs à 1,5 px près.

Amplitude : **70 px** sur ordinateur, **20 px** sous 768 px.

**Jamais de bande vide.** La couche d'image déborde en haut et en bas d'une
réserve que le script calcule (`amplitude + 26 px`) et pose en variable CSS.
La réserve est donc toujours plus grande que le déplacement. Vérifié à
19 positions de défilement : la couche couvre la bannière à chacune.

Les mises à jour passent par un `requestAnimationFrame` groupé, et le calcul
s'arrête net dès que la bannière sort du champ.

**Une conséquence qu'il a fallu traiter :** la couche d'image est maintenant
192 px plus haute que la bannière, donc `background-size: cover` recadre la
photo autrement. Le surtitre doré est repassé sous le seuil AA sur 0,79 % de
ses pixels. Le voile a été recreusé (centre à 42 % de noir au lieu de 34 %),
et le contraste est revérifié **à cinq positions de défilement**, puisque
l'image bouge maintenant derrière le texte : pire cas 4,91 : 1, seuil 4,5.

---

## 2. Les prompts, si tu veux refaire une image

À donner tels quels à ChatGPT / DALL·E. Ils sont en anglais : les générateurs
y répondent mieux.

### `hero-noel.jpg` — bokeh sombre (aujourd'hui sous la carte)

> Ultra-wide cinematic photograph of a luxurious private Christmas party
> venue at night, deep burgundy and crimson tones with warm gold accents.
> Out-of-focus bokeh lights filling the frame, red and gold Christmas
> ornaments blurred in the background, soft golden fairy lights. Dark,
> moody, elegant and intimate — no people visible. The centre of the image
> is noticeably darker than the edges, leaving room for white text.
> Shot on 85mm lens, f/1.4, shallow depth of field, rich film grain.
> Aspect ratio 3:2, high resolution.

### `concept-sapin.jpg` — l'arche

> Vertical close-up photograph of an elegant Christmas tree branch decorated
> with deep red and gold baubles, velvet ribbons and warm fairy lights.
> Dark green pine needles, luxurious and refined, warm golden light from the
> left. Dark background, shallow depth of field, bokeh highlights.
> Editorial style, moody and premium. Aspect ratio 4:5, vertical, high
> resolution.

### `histoire-trinquer.jpg` — pourquoi Lille in love

> Warm photograph of four well-dressed adults seen from behind, clinking
> cocktail and champagne glasses in an elegant bar decorated for Christmas.
> A large lit Christmas tree and a garland of red and gold baubles behind
> them, candles on the table, other guests blurred in the background.
> Faces not visible. Rich reds, greens and warm gold tones, low warm light.
> Editorial interior photography. Aspect ratio 4:3, high resolution.

### `soiree-boules.jpg` — boules rouges (aujourd'hui en bannière)

> Close-up photograph of deep red glass Christmas baubles hanging on a pine
> branch, surrounded by warm bokeh fairy lights. Very dark background, rich
> crimson and gold. No text, no people, even composition — this image sits
> behind white text, so it must stay dark and free of bright spots in the
> centre. Aspect ratio 3:2, high resolution.

### Ce qui n'a pas besoin d'image

La neige, les sapins du bas du héros, les étincelles, la guirlande du pied de
page et les boules du déroulé sont **dessinés en code** : rien à fournir, et
ils ne pixelisent à aucune taille d'écran.

En revanche, une **vidéo de fond** pour le héros (boucle de 6–8 s, < 2 Mo)
rendrait très bien à la place de l'image fixe. Si tu en veux une, dis-le :
c'est trois lignes à changer.

---

## 3. Les animations en place

| Quoi | Où |
|---|---|
| Neige légère, quatre plans de profondeur | toute la page |
| **Congère qui se forme sur l'arête de la section** | Vos questions |
| Halos de bokeh qui dérivent | bannière |
| Balayage doré sur « Soirée de Noël » | bannière |
| Étincelles qui scintillent | titres |
| Sapins en silhouette (SVG) | bas de la bannière |
| Apparition au défilement, en cascade | titres et sections |
| **Cartes qui se couchent depuis leur arête haute** | Le concept, la FAQ |
| **Étapes qui entrent par la gauche, boule en rebond** | Le déroulé |
| **Grande carte qui avance vers le lecteur** | Prochaine soirée |
| Carrousel de textes, 3 volets, pause à la lecture | Le concept |
| Cartes qui se soulèvent, icônes qui pivotent | Le concept |
| Lignes qui glissent vers la droite au survol | Le déroulé |
| Accordéon animé sans JavaScript de hauteur | FAQ |
| Guirlande d'ampoules qui s'allument en vague | pied de page |
| Reflet qui traverse les boutons | partout |
| **Entrée des quatre décorations de Noël** | voir la section 1 bis |
| **Boucles : flottement, balancement, oscillation** | les quatre décorations |
| **Parallaxe sur l'image de fond** | la bannière |

### La neige tombe partout, mais peu

Elle est de retour sur toute la page : on la voit en défilant, d'un bout à
l'autre. Mais légèrement — **une cinquantaine de flocons** sur un écran large,
contre cent soixante dans la première version, qui étouffait le site.

Un seul chiffre la commande, en haut du bloc de neige dans `index.html` :

```js
var DENSITE = 26;   // un flocon par 26 px de large
```

Plus grand = moins de neige. À 26, un écran de 1440 porte 55 flocons ; un
téléphone de 390 en porte le minimum, 22.

### La congère de « Vos questions »

Elle se forme **au pied de la section**, là où le crème s'arrête et où le
pied de page sombre reprend. C'est le sens de la chute : la neige traverse
les questions sous les yeux et se dépose en bas, et on la suit du regard
jusqu'à ce qu'elle se pose.

> Elle était auparavant sur l'arête **haute**. Le déplacement change le
> fond sur lequel elle est peinte — du bordeaux sombre, elle est passée au
> crème — et c'est tout le problème de rendu décrit juste en dessous.

**Tous** les flocons s'y déposent, et **aucun ne passe en dessous** : le
pied de page reste vierge. Une garde d'une ligne le tient — rien n'est
dessiné sous la ligne de dépôt, avec une marge de 8 px qui vaut le demi-côté
de la plus grande vignette. Sans cette marge, un flocon centré juste
au-dessus laissait passer sa moitié basse ; mesuré, 21 px peints dans le
pied de page. Vérifié à zéro, à 1440 × 900 comme à 390 × 844.

Une fois descendu dans le pied de page, l'arête est au-dessus de l'écran :
tout l'écran est donc « sous la ligne », et il n'y tombe pas un flocon.

> Le partage deux tiers / un tiers de la version précédente a disparu. Il
> existait quand l'arête était en **haut** de la section, où elle aspirait
> toute la neige et laissait « Vos questions » vide. Au pied de la section,
> tout ce qui est au-dessus de la ligne reçoit déjà de la neige.

La congère est posée **après** tous les flocons, donc par-dessus : un flocon
qui arrive à la ligne disparaît derrière elle au lieu de s'éteindre sur
place. Sa vignette est recopiée à une position **arrondie** — à une ordonnée
fractionnaire, `drawImage` rééchantillonne, et son socle bavait de deux à
trois rangées pleine largeur sous la ligne.

**L'arête est mesurée à chaque image** — pour les FLOCONS, qui ont besoin de
savoir où se déposer. La congère, elle, n'en a plus besoin : elle est dans
la section. Un repère en cache se périme dès que la page
change de hauteur sous nos pieds : le carrousel qui change de volet, une
réponse qui se plie, l'iframe du formulaire qui grandit. Arrivé en bas de
page, le navigateur recadre alors le défilement — et la congère sautait
d'une trentaine de pixels le temps d'une image, donc **dans le pied de
page**. Mesuré : une image sur quarante, de façon reproductible.

Une lecture de `getBoundingClientRect` par image coûte beaucoup moins cher
que ce défaut-là, et elle est faite en début d'image, avant toute écriture
de style — donc sans aller-retour avec le moteur de rendu.

Les **bandes claires** (qui décident de la teinte des flocons) restent, elles,
en cache : un `ResizeObserver` sur `<body>` les reprend quand la hauteur du
document change, et seulement là. Un décalage de quelques pixels y est
invisible, ça ne vaut pas une mesure par image.

Vérifié : écart entre le bas de la congère et le pied de section, **1 px**,
les trois réponses ouvertes comme fermées ; et **0 pixel de flocon** dans le
pied de page sur deux formats et deux passes consécutives.

### Comment elle se lit sur du crème

Blanc sur crème, une masse de neige ne se voit pas. Elle est donc peinte
par son **relief** et non par sa masse, en trois temps :

| | |
|---|---|
| le corps | un dégradé blanc, légèrement froid à la crête, franc au socle — net contre le sombre du pied de page |
| le dessous de la crête | un trait **épais** (15 px) et très pâle qui suit la courbe : c'est lui qui donne du volume |
| l'arête | un trait **fin** (2,2 px) et plus franc, qui la détache du crème |

Les deux traits sont tracés **après** le remplissage et découpés par lui
(`globalCompositeOperation = 'source-atop'`). Ils restent donc strictement à
l'intérieur de la congère. Posés par-dessus, ils déborderaient d'un
demi-pixel sur le crème et feraient un cheveu gris au-dessus de la neige.
C'est aussi ce qui fait marcher le trait épais : sa moitié haute est
découpée, il ne reste que l'ombre sous la crête.

### Comment sa hauteur est régulée

C'est le point délicat : une congère qui monte sans fin finirait par
recouvrir le titre, et une congère nourrie flocon par flocon pousse en pics.
Quatre mécanismes, dans la fonction `regule` :

| Mécanisme | Ce qu'il empêche |
|---|---|
| **Lissage** — chaque colonne tend vers la moyenne de ses voisines | un flocon posé laisse un pic, la crête devient un peigne |
| **Profil visé** — rejoint vite par le bas (8,5 %/image), lentement par le haut (2 %) | elle apparaîtrait d'un bloc, ou mettrait trop longtemps à se former |
| **Tassement** — 0,2 % de hauteur reprise à chaque image | elle monterait jusqu'au plafond et y resterait collée |
| **Plafond dur** — 32 px, en dernier recours | rien ne dépasse, quoi qu'il arrive |

Le tassement et le profil se répondent : la congère trouve son équilibre
autour de 90 % du profil visé, et chaque flocon qui se pose s'y voit encore
avant d'être tassé. C'est ce qui la garde vivante sans la laisser grossir.

### La congère vit DANS sa section, pas sur le calque de neige

C'est le correctif de fond, et il remplace trois rustines successives.

**Avant**, la congère était peinte sur le calque `#neige`, qui est `fixed`.
Elle était donc recalée image par image : « où en est l'arête de la section
par rapport à la fenêtre ? », puis recopiée à cet endroit. Tant que le
navigateur raconte fidèlement où se trouve le contenu, ça marche. Il ne le
raconte pas toujours :

- le **rebond élastique** de fin de page déplace le contenu en laissant
  `scrollY` exactement où il est. Sur Chrome, le déplacement est purement
  graphique — les rectangles ne bougent pas, et aucune mesure ne peut le
  rattraper ;
- la page change de hauteur sous les pieds (carrousel, accordéon, iframe
  du formulaire), le navigateur recadre le défilement, et le repère a une
  image de retard.

**Maintenant**, la congère a sa propre toile, `<canvas class="congere-toile">`,
posée **à l'intérieur de la section** qui porte `data-congere` :

```css
.congere-toile { position: absolute; left: 0; right: 0; z-index: 3; }
```

Sa hauteur et son débord sous l'arête sont écrits par le script depuis
`PLAFOND`, pour que les nombres ne vivent qu'à un seul endroit.

Elle **fait partie de la section**. Elle la suit partout, par construction :
rebond, recadrage, zoom, pliage d'une réponse. Il n'y a plus de position à
calculer, et le dessin par image s'allège d'une recopie pleine largeur.

| ce qui disparaît | ce qui reste |
|---|---|
| `poseLaCongere()` et sa recopie par image | `peintLaCongere()`, une image sur trois |
| le recalage sur `scrollY` | la mesure de l'arête, **pour les flocons seulement** |
| l'écoute du défilement en mouvement réduit | une seule peinture, posée une fois |

Les flocons, eux, restent sur le calque fixe : ils traversent toute la page,
ils n'appartiennent à aucune section.

> **Honnêteté sur la vérification.** Le rebond ne se reproduit pas dans un
> navigateur sans interface. Je l'ai simulé en déplaçant le contenu de 46 px
> sans toucher au défilement, et la congère a suivi au demi-pixel près. Mais
> cette simulation déplace aussi les rectangles — elle valide la nouvelle
> architecture, **elle ne démontre pas l'échec de l'ancienne**. Ce qui la
> condamne est structurel : elle dépendait d'une mesure là où il suffit
> maintenant d'appartenir au bon élément.

Vérifié par ailleurs : 153 positions d'un parcours descente / remontée /
re-descente, **0 anomalie**, montée régulière de 1 à 19 px ; rechargement
direct en bas de page, aller-retour complet, redimensionnement, densité ×3,
retour d'onglet — collée entre 0,4 et 0,5 px de l'arête dans tous les cas.

### Le rebond de fin de page

Arrivé en bas, un geste de défilement de plus **décolle la page** et
découvre le fond du navigateur ; elle se remet en place quand on relâche.
Ce n'est pas un défaut de la page, c'est le rebond élastique du système —
mais il **décroche la congère**, qui est peinte sur un calque *fixe* : le
document bouge, elle non.

```css
html {
  overscroll-behavior-y: none;   /* coupe le rebond */
  background: var(--bordeaux);   /* et le vide n'est plus clair */
}
```

Les deux lignes ci-dessus **restent utiles** — autant ne pas voir la page
décoller du tout — mais elles ne sont plus ce qui tient la congère : depuis
qu'elle vit dans sa section, elle suivrait le rebond même s'il avait lieu.

Deux choses à savoir :

- `overscroll-behavior-y: none` désactive aussi le **« tirer pour
  rafraîchir »** d'Android. Sur une page qui ne se recharge jamais, c'est
  sans conséquence.
- Le fond donné à `html` est la ceinture : si un navigateur ignore la
  première ligne, le vide éventuel prend la couleur du pied de page au lieu
  de celle du corps. Les deux extrémités de la page étant sombres, on ne
  voit plus rien dépasser.

> Le rebond lui-même **ne se reproduit pas en navigateur sans interface** :
> c'est un geste du système. Ce qui est vérifié ici, c'est que la propriété
> est bien appliquée et que la couleur de repli est en place. Le geste
> lui-même est à confirmer à la main.

### Le bug de l'accumulation, et comment il est corrigé

**Symptôme : en défilant à vitesse de lecture, la congère ne se formait
jamais.** On arrivait sur « Vos questions » sans un gramme de neige dessus.
Elle n'apparaissait que si on s'arrêtait pour l'attendre — ce que personne
ne fait.

Mesuré avant correction, épaisseur peinte pendant la traversée de la
section à 900 px/s :

| | avant | après |
|---|---|---|
| 1440 × 900 | 0 px sur toute la traversée, 4 px à la toute fin | montée continue 0 → 18 px |
| 1440 × 620 | 0 px, jamais rien | 0 → 18 px |
| 390 × 844 | 0 px | 0 → 19 px |

**Deux causes, toutes les deux des courses contre l'horloge.**

1. La montée (`avancement`) était pilotée **au temps** : `+1/80` par image,
   soit 1,3 s pour une congère pleine — et elle ne démarrait qu'une fois
   l'arête déjà aux quatre cinquièmes de sa remontée. À 900 px/s il ne
   restait pas une seconde avant qu'elle sorte par le haut.
2. Le rattrapage du tas valait **1,8 % par image dans les deux sens**, soit
   près d'une seconde de retard sur la cible. Même avec une cible correcte,
   le tas serait resté plat.

**Correction 1 — la montée suit la GÉOMÉTRIE, plus l'horloge.** `avancement`
vaut maintenant 0 quand l'arête entre par le bas de l'écran et 1 quand elle
atteint la moitié. La congère est donc formée quand on arrive dessus, quelle
que soit la vitesse à laquelle on descend. Le moteur au temps est gardé en
parallèle, et on retient le plus avancé des deux : si on s'immobilise à
mi-écran, elle finit de monter sous les yeux au lieu de rester à moitié
faite.

**Correction 2 — le rattrapage devient asymétrique.** La neige **remplit
vite** (8,5 %/image, un cinquième de seconde) et **se tasse lentement**
(2 %/image, une seconde). Un taux unique obligeait à choisir entre une
congère qui se forme à temps et des flocons qu'on voit encore une fois
posés. Dans les deux sens, les deux tiennent.

Trois chiffres à bouger si tu veux la régler, tous ensemble en haut du bloc :
`PLAFOND` (32 px, la hauteur maximale), `LARG` (13 px, la finesse du relief)
et le `16` du profil (sa hauteur de croisière).

**En mouvement réduit**, la congère reste — elle ne bouge pas — et les
flocons disparaissent. Se tenir en place n'est pas une animation. Le reste
du décor se coupe aussi ; le contenu, lui, reste entier.

**La neige s'arrête** quand l'onglet passe en arrière-plan : une animation
invisible qui tourne, c'est de la batterie prise à quelqu'un qui fait autre
chose.

### L'entrée des cartes : trois gestes, et pourquoi pas une transition

Les blocs qui sont des **objets** — les cartes, les étapes, la grande carte —
n'entrent plus comme du texte. Chacun a son geste :

| | geste | durée |
|---|---|---|
| Le texte et les images | montent de 44 px, échelle 0,985 → 1 | 820 ms |
| Les quatre cartes du concept, et les trois questions | elles se couchent, pivotant de **26°** depuis leur arête haute (`rotateX`), en cascade de **90 ms** | 850 ms |
| Les six étapes du déroulé | elles entrent par la gauche, de **74 px** ; la boule de Noël **jaillit de zéro en tournant de 120°**, en rebond | 780 / 820 ms |
| « Prochaine soirée » | elle avance vers le lecteur de 66 px, échelle 0,9, légèrement de travers (−1,2°) | 950 ms |

Les amplitudes et les durées ont été **nettement augmentées** : à 34 px sur
620 ms, l'entrée des cartes passait inaperçue dès qu'on défilait un peu
vite. La cascade entre voisins est passée de 45 à 90 ms pour qu'on
l'entende, elle aussi.

Le texte est passé lui aussi **en animation** plutôt qu'en transition, pour
la raison expliquée juste en dessous : l'arche du concept et la photo de
« Notre histoire » portent la classe `.apparait` **et** un survol qui les
déplace. Les deux se seraient marchés dessus.

**Ce sont des animations, pas des transitions, et c'est délibéré.** Une
transition reste accrochée à l'élément : elle s'applique à tout changement
ultérieur de `transform`. Or le survol déplace lui aussi ces blocs — la
carte se soulève, l'étape glisse à droite. Les deux se seraient marchées
dessus, et le survol aurait hérité de la durée de l'entrée.

Une animation déclarée en `animation-fill-mode: backwards` rend la main à la
feuille de style dès qu'elle est finie : le survol retrouve sa transition
d'origine, intacte. La boule reprend le décalage de son étape par
`animation-delay: inherit`.

### Le survol des trois images

Trois blocs portent une photo : la carte « Prochaine soirée », l'arche du
concept, la photo de « Notre histoire ». Les trois ont le **même geste** —
c'est ce qui en fait un système plutôt que trois effets.

| | |
|---|---|
| le bloc | se soulève de 9 à 10 px, son ombre portée se creuse |
| la photo | **zoome de 8 à 9 %**, se sature et s'éclaircit légèrement |
| le liseré doré | s'allume, et un halo doré s'allume à l'intérieur du cadre |

**La photo zoome, pas le bloc.** C'est tout l'intérêt de la découpe en
couches : à zoomer le bloc lui-même, on zoomerait aussi son liseré, son
voile et son texte. La photo est donc sur sa propre couche (`::before`), le
voile et le liseré sur une autre (`::after`), le texte au-dessus. Le cadre
garde sa forme — l'arche garde son arc — pendant que l'image grandit dedans.

Pour la carte « Prochaine soirée », les deux couches sont en **`z-index`
négatif** : elles passent derrière le texte sans qu'on ait à positionner
chaque enfant un par un. Pour qu'elles ne glissent pas *derrière le fond de
section*, la carte doit être son propre contexte d'empilement — d'où
l'`isolation: isolate`. Le repli (le dégradé rouge qu'on voit si la photo
manque) reste sur l'élément lui-même, donc sous tout le reste.

Le voile qui garde le texte lisible n'a pas changé d'une valeur : contraste
revérifié après la refonte, **0,00 % des pixels de lettre sous le seuil AA**
sur les trois textes de la carte.

**En mouvement réduit**, le survol garde sa lumière — liseré, halo, ombre —
mais perd son geste : ni soulèvement, ni zoom.

### L'étoile à quatre branches a été retirée

Le caractère `✦` servait de ponctuation dorée à neuf endroits (le titre de
la bannière, les cinq tranches d'âge, le surtitre du déroulé, le coin de la
carte). **C'est devenu le logo d'un assistant concurrent** : il est remplacé
partout par un flocon `❆`, qui est de toute façon le motif de la page.

Le flocon `❆` (U+2746) est choisi plutôt que `❄` (U+2744) parce que ce
dernier a une **présentation emoji** sur macOS et iOS : il y serait apparu
en bleu, et aurait perdu l'or.

---

## 3 bis. Ce qui a été fait contre la lenteur au défilement

Trois constructions coûtaient cher à chaque image de défilement. Deux sont
retirées, la troisième est allégée.

**Le calque de neige en mode de fusion.** Un calque fixe en
`mix-blend-mode` interdit au navigateur de faire défiler la page sur le
compositeur : à chaque image il doit reprendre le fond, le fusionner,
repeindre. C'est la cause la plus probable de ce qui se sentait. Retiré.

**Le flou d'arrière-plan de la barre du haut.** `backdrop-filter: blur(14px)`
sur une barre fixe refiltre la bande à chaque image. Remplacé par un fond un
peu plus opaque (94 % au lieu de 82 %) : à l'œil c'est le même rendu. Les
deux valeurs d'origine sont en commentaire dans la feuille de style.

**La neige elle-même.** Un flocon n'est plus un tracé (`beginPath` + `arc` +
`fill`) mais la recopie d'une petite image préparée une fois pour toutes,
avec son opacité cuite dedans — changer `globalAlpha` entre deux recopies
casse le regroupement que fait le navigateur. La congère est peinte à part,
dans sa propre vignette, et seulement une image sur trois : sa crête bouge
lentement, ce qui bouge à chaque image c'est sa position.

**Et il y en a trois fois moins.** Une cinquantaine de flocons au lieu de
cent soixante : le plus efficace des allègements est celui qu'on ne dessine
pas.

**Et une quatrième chose, qui n'était pas de la lenteur mais s'y ressemblait.**
Les apparitions au défilement se déclenchaient à 92 % de la hauteur de
l'écran, duraient 0,7 s et se décalaient de 80 ms entre voisines : le sixième
point du déroulé finissait d'arriver **1,1 s** après être entré dans l'écran.
On croyait la page en retard sur le doigt ; elle ne l'était pas, elle
arrivait tard. Déclenchement 90 px **avant** l'entrée dans l'écran : c'est
le changement qui se sent le plus, et c'est lui qu'il faut garder.

> **Mise à jour.** Les durées et les décalages réduits à cette occasion
> (0,5 s, 45 ms) ont été **repris à la hausse** depuis — 0,78 à 0,95 s,
> décalage 90 ms — parce qu'ils rendaient les entrées invisibles. Ce qui
> faisait la sensation de retard n'était pas la durée mais le **moment du
> déclenchement**, et celui-là n'a pas bougé : l'animation commence toujours
> 90 px avant l'entrée dans l'écran, donc l'essentiel se joue encore avant
> d'être vu.

---

## 4. Mettre le site en ligne

### Ce qu'il faut envoyer

**Vingt-deux fichiers, 1,6 Mo en tout.** Rien d'autre — ni build, ni
dépendance, ni réglage WordPress.

```
noel/
├── index.html                         118 Ko   l'accueil
├── inscription.html                   106 Ko   le questionnaire
├── faq.html                            38 Ko   les neuf questions
├── mentions-legales.html               37 Ko
├── reglement.html                      36 Ko
├── politique-de-confidentialite.html   52 Ko
├── cgv.html                            41 Ko
├── merci.html                          34 Ko   après l'envoi du formulaire
└── images/
    ├── soiree-boules.jpg              142 Ko   la bannière
    ├── concept-sapin.jpg              157 Ko   l'arche du concept
    ├── hero-noel.jpg                   45 Ko   le fond de « Prochaine soirée »
    ├── soiree-partagee.webp            99 Ko   « Pourquoi Lille in love »
    ├── branche-sapin.png/.webp        371 Ko
    ├── bonhomme-noel.png/.webp        166 Ko
    ├── clochettes-noel.png/.webp       64 Ko
    └── favicon-32/180/192/270.png     113 Ko   le cœur du site
```

**Le favicon est celui de in-love.fr**, repris tel quel : les quatre
tailles que WordPress y déclare — 32 pour l'onglet, 192 pour Android, 180
pour l'écran d'accueil iOS, 270 pour la tuile Windows. Les huit pages les
déclarent en chemin relatif, donc elles suivent le dossier.

**À NE PAS envoyer** : le dossier `images/originaux/` (les sources, 1,2 Mo
inutiles en ligne), `LISEZ-MOI.md`, les fichiers `.DS_Store`, et les images
qui ne servent plus — `pere-noel.*`, `cadeaux-noel.*`,
`why-lille-in-love.jpg`, `histoire-trinquer.jpg`, `concept-sapin-clair.jpg`.
Garde-les ici, sur ta machine.

### La procédure, chez Hostinger

1. **hPanel → Fichiers → Gestionnaire de fichiers**, puis ouvrir
   `public_html/`.
2. Y créer un dossier **`noel`**.
3. Y déposer les **huit pages** et le dossier `images/` avec ses quatorze
   fichiers. Le glisser-déposer du gestionnaire accepte un dossier entier.
4. Vérifier dans le navigateur :
   - `https://in-love.fr/noel/`
   - `https://in-love.fr/noel/inscription.html`
   - et les six autres, atteignables depuis le menu et le pied de page

**Pourquoi ça marche à côté de WordPress sans rien casser.** Le `.htaccess`
de WordPress ne réécrit une adresse que si elle ne correspond à **aucun
fichier ni dossier réel** :

```apache
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.php [L]
```

`public_html/noel/index.html` étant un fichier réel, il est servi tel quel.
WordPress ne le voit même pas.

### Les liens, c'est déjà fait

**Tout est relatif, tout reste dans le dossier.** Les six appels à l'action
d'`index.html` mènent à `inscription.html`, le menu mène à `faq.html`, le
pied de page aux quatre pages légales, et le formulaire renvoie à
`merci.html` une fois envoyé.

Vérifié automatiquement : **tous les liens et toutes les images internes des
huit pages résolvent vers un fichier qui existe**, ancres comprises.

Deux liens restent volontairement absolus, au même endroit : le repli du
formulaire, sur `inscription.html`, renvoie à `https://in-love.fr/inscription/`.
C'est la porte de sortie quand le cadre ne s'affiche pas — elle doit marcher
même si la page est ouverte ailleurs.

### Le cas particulier de `inscription.html`

Cette page-là **doit être servie depuis `in-love.fr`**, et pas d'ailleurs.
Le formulaire est une iframe vers `app.in-love.fr`, et l'application
n'autorise à l'encadrer que deux origines :

```
content-security-policy: frame-ancestors 'self' https://in-love.fr https://www.in-love.fr;
```

Ouverte en double-clic, ou posée sur un autre domaine, la page s'affiche
entièrement — décor, neige, décorations — mais le questionnaire ne s'affiche
pas. Au bout de sept secondes, le cadre est remplacé par un message qui
l'explique, avec le lien vers `in-love.fr/inscription`.

Ce n'est pas une panne, c'est la protection qui fait son travail : sans
elle, n'importe quel site pourrait encadrer le formulaire et récolter des
candidatures sous son propre nom.

Si tu veux la servir d'ailleurs — un autre domaine, un sous-domaine — il
faut ajouter cette origine à la directive `frame-ancestors` **de
l'application**, pas de cette page.

### Ce qu'il reste à vérifier une fois en ligne

| | |
|---|---|
| le questionnaire s'affiche | c'est le seul point qui ne peut pas se tester en local |
| les huit adresses répondent | depuis le menu et le pied de page |
| l'envoi mène bien à `merci.html` | la redirection est relative, elle suit le dossier |
| les images arrivent | une seule manquante se voit : un dégradé prend sa place |
| sur téléphone | la neige, la congère, le menu burger |

### Les autres façons, et pourquoi je ne les conseille pas

**Coller dans une page WordPress** (bloc *HTML personnalisé*, modèle pleine
largeur sans en-tête ni pied) : faisable, mais **les chemins relatifs
cassent** — les images comme les liens entre les huit pages. Il faudrait
téléverser les dix images dans la médiathèque et réécrire chaque adresse, à
la main, dans huit fichiers. Et le thème peut interférer avec la mise en
page.

**Remplacer la page `/inscription/` existante** par celle de Noël : c'est
possible (une redirection ou un changement de modèle), mais ça change
l'adresse que tes visiteurs connaissent et que tes campagnes utilisent
peut-être. Si tu y tiens, mieux vaut une redirection temporaire que tu
retires en janvier.

### Et après Noël

Les huit pages sont dans un dossier à part : les retirer, c'est supprimer
`public_html/noel/`. Rien d'autre du site n'en dépend — le site WordPress
n'a jamais été touché, et aucune de ses pages ne pointe vers le dossier.

### Un rappel, puisque tu vas y revenir

Les **huit pages** sont autonomes et non liées : la base — jetons, boutons,
en-tête, pied — est écrite huit fois. Une couleur changée dans l'une doit
l'être dans les autres. C'est expliqué en section 6.

---

## 5. La typographie

Les tailles ne sont pas inventées : elles ont été **relevées au pixel sur
in-love.fr**, sur les éléments rendus, aux trois largeurs du site. Elementor
pose l'essentiel de ses tailles en ligne, widget par widget — lire la feuille
de style aurait donné de fausses valeurs.

Tout tient dans des jetons `--t-*` en haut de `index.html`, avec deux paliers
(`1024px` et `767px`, ceux d'Elementor). Changer une taille, c'est changer une
ligne.

### Les fontes : celles de la maquette

**On emprunte au site ses tailles, pas ses fontes.** La page garde les deux
familles de la maquette :

| Famille | Emploi |
|---|---|
| **Cormorant Garamond** | logo, titres (héros, sections, cartes, FAQ) |
| **Bricolage Grotesque** | menu, boutons, paragraphes, déroulé, questions, pied |
| **Great Vibes** | « Soirée de Noël » et « Je veux participer » — *voir juste en dessous, elle a remplacé Pinyon Script* |

Pour mémoire, le site tourne lui avec cinq familles — DM Serif Text,
Diphylleia, Bricolage Grotesque, Epilogue et Poppins. Rien de tout cela
n'est chargé ici, ce qui allège d'autant la page.

### Les titres sont agrandis d'un cran

Cormorant Garamond a une **hauteur d'x basse** : à taille égale, elle paraît
plus petite que la DM Serif Text du site. Les titres sont donc agrandis d'un
facteur unique, posé en haut du fichier :

```css
--echelle-titres: 1.22;   /* mettre 1 pour revenir exactement au site */
```

Les tailles du site restent écrites à côté, en clair, dans chaque `calc()`.
Un seul chiffre à bouger pour les régler tous.

| | site | ici (×1,22) |
|---|---|---|
| Titre du héros | 55 → 30 | **67,1 → 36,6** |
| Titre FAQ | 44 → 30 | **53,7 → 36,6** |
| Carte « soirée » | 36 → 17 | **43,9 → 20,7** |
| Grandes phrases | 30 → 22 | **36,6 → 26,8** |
| Titres de section | 29 → 20 | **35,4 → 24,4** |
| Titres de cartes | 22 → 18 | **24 → 19** (à part : quatre de front) |
| Logo, titres du pied, questions | — | **inchangés**, au format du site |

### L'échelle (les tailles du site, base des `calc()`)

| | desktop | tablette | mobile |
|---|---|---|---|
| Titre du héros | 55 / lh 1 / ls −5 | 55 | 30 / ls −2,7 |
| Titre FAQ | 44 / ls −2,7 | 44 | 30 / ls −1,8 |
| Carte « soirée » | 36 / lh 54 | 36 | 17 |
| Grande phrase | 30 / lh 38 / ls −1,2 | 30 | 22 / lh 28,6 |
| Titre de section | 29 / ls −2 | 29 | 20 / ls −0,2 |
| Logo | 27 / ls −1,9 | 27 | 27 |
| Logo du pied | 24 / lh 30 | 24 | 24 |
| Titre de carte | 22 / ls −0,7 | 22 | 18 |
| Pastille d'âge | 21 | 21 | 15 |
| Titre du pied | 20 / lh 30 | 20 | 17 |
| Déroulé (titre 700 / texte 500) | 19,2 / lh 26,88 | 16,8 / lh 23,52 | 16,8 |
| Question FAQ | 18 / ls −0,7 | 18 | 18 |
| Paragraphe de fond | 17 / lh 25,5 | 17 | 14 / lh 21 |
| Lien de menu | 16 / lh 24 | 16 | 16 |
| Sur-titre | 16 | 16 | 12 |
| Numéro d'étape | 16 / lh 24 | 16 | 14,4 |
| Bouton | 15 | 15 | 15 (13 dans le menu) |
| Petits textes | 15 / lh 22,5 | 15 | 15 |
| Lien du pied | 15 / lh 24 | 15 | 13 / lh 20 |
| Copyright | 14 / lh 26 | 14 | 12 |

### Les approches (letter-spacing) — elles, ne se copient pas

Le site serre ses grands titres jusqu'à **−5 px** sur le héros. Cette valeur
est taillée pour **DM Serif Text**, une fonte large au dessin lâche.
Reportée sur **Cormorant Garamond**, étroite et déjà serrée de nature, elle
fait *littéralement se toucher les lettres* — constaté à l'écran, pas
supposé.

Une approche appartient au dessin de la fonte, pas à la taille : elle ne se
transpose pas. Les titres gardent donc l'approche qui convient à Cormorant.

| | approche |
|---|---|
| Titre du héros | −0,012 em |
| Titre FAQ | −0,01 em · logo +0,01 em |
| Titres de section, cartes, grandes phrases | normale |
| Menu, boutons, pastilles, déroulé, pied | normale |
| Question de FAQ | **−0,7 px, reprise du site** (même fonte : Bricolage) |
| Intertitres dorés en capitales | **0,14 em, reprise du site** |

Ce 0,14 em n'est pas inventé : c'est l'approche du seul libellé en capitales
du site, « ★ Le déroulé » (2,128 px sur 15,2 px). Exprimée en em, elle se
transpose, elle.

### Graisses et lisibilité

Les titres en Cormorant sont en **500** (600 pour le logo et les titres de
cartes) : un cran au-dessus du régulier, assez pour tenir sur le bordeaux
sans tomber dans la serif grasse.

Les textes posés sur le bordeaux sont volontairement **très clairs** — deux
jetons les gouvernent tous :

```css
--sur-sombre:        rgba(255, 248, 243, 0.92);  /* paragraphes */
--sur-sombre-faible: rgba(255, 248, 243, 0.76);  /* textes secondaires */
```

Contrastes mesurés sur les fonds réels (dégradés compris) : de **5,95:1** au
plus bas — le copyright — à **14,56:1**, tous au-dessus du seuil AA. Le texte
le plus serré, « Bientôt annoncée » sur le rouge de la carte, est à 7,54:1.

Vérifié : **les 23 repères de taille concordent avec le site** aux trois
largeurs, et la page ne déborde à aucune largeur entre 320 et 1600 px.

**Deux écarts assumés**, signalés en commentaire dans le fichier :

- **L'interligne de la carte « soirée » sur mobile.** Le site descend à
  15,3 px pour 17 px de corps (0,9). Sur son titre d'une seule ligne ça passe ;
  sur deux lignes les jambages se chevaucheraient. Taille gardée, interligne à
  1,15.
- **Le menu passe en burger à 900 px**, pas à 767. À 16 px — la taille du
  site — les quatre liens, le logo et le bouton ne tiennent plus sur une ligne
  en dessous de 900.

Et une différence de style, pas de mesure : **le titre du héros est tout en
italique sur le site**, alors que la maquette met la première ligne droite et
la seconde en italique. C'est la maquette qui a été suivie.

## 5 bis. Deux réglages de barre et de titre

**Le menu est au milieu de la barre.** Trois colonnes de grille — logo à
gauche, liens au centre, bouton à droite — et les deux colonnes extérieures
font la même largeur. C'est ce qui met les liens au milieu de la *barre*, et
non au milieu de la place qui reste une fois le logo posé. Sous 900 px, tout
redevient un panneau déroulant.

**Le titre d'ouverture n'était plus doré du bas.** Son interligne valait 1, soit
exactement la taille de la fonte ; or une anglaise dessine bien plus haut —
mesurée, son encre réclame 86 px là où la boîte en faisait 74. Et comme l'or
est un dégradé *découpé sur le texte*, il n'est peint que sur la boîte : le
bas du « J » et du « y » en sortait et perdait sa couleur. Le texte avait
l'air coupé. L'interligne couvre maintenant l'encre, et des marges en `em`
rattrapent les 26 px gagnés pour que rien ne bouge autour.

---

## 5 ter. Le titre d'ouverture

« Joyeux Noël » est devenu **« Soirée de Noël »** : le titre nomme
maintenant l'événement au lieu de souhaiter la fête, et il s'accorde avec
le titre de l'onglet et avec la carte « Prochaine soirée ».

Quatre formulations ont été mesurées, à 1440, 768, 390 et
320 px : « Joyeux Noël », « Soirée Noël », « Soirée de Noël » et « La soirée
de Noël ». **Les quatre tiennent sur une ligne partout**, avec la même marge
de 2 à 3 px entre la boîte et l'encre — donc aucune ne se fait couper par le
découpage du dégradé doré. Le choix était éditorial, pas technique.

« Soirée Noël » a été écartée : elle sonne télégraphique à côté du reste de
la page.

Le surtitre a perdu sa mention « Soirée de Noël », devenue redondante, et
gagné « Lieu privatisé » — il tient de nouveau sur une seule ligne.

### Et l'anglaise a changé : le « S » se lisait « f »

**Pinyon Script dessine un S capital qui descend sous la ligne de base et
se referme comme un f long.** « Soirée » y devenait « foirée ». Ce n'est pas
une affaire de goût : c'est une ambiguïté de lecture sur le premier mot de
la page, et elle ne se voyait pas tant que le titre disait « Joyeux Noël ».

Quatre anglaises ont été comparées au même corps, dans les mêmes ors :

| | le S | verdict |
|---|---|---|
| Pinyon Script | descend et boucle — se lit « f » | le défaut |
| **Great Vibes** | **rond, fermé, posé sur la ligne** | **retenue** |
| Allura | net, mais le trait est trop fin à cette taille | écartée |
| Parisienne | même queue descendante que Pinyon | écartée |
| Cormorant Garamond italique | parfaitement lisible | écartée : c'est déjà la fonte du titre juste en dessous, la hiérarchie s'écrasait |

Great Vibes est une seule graisse, comme Pinyon : le remplacement ne coûte
rien au chargement. Les métriques ont été remesurées — boîte 100 px, encre
93 px, 3,0 px de marge en haut et 3,9 en bas — donc l'or découpé sur le
texte ne coupe toujours rien.

> **Une règle inerte trouvée au passage.** `.script-or`, qui devait mettre
> « Notre histoire » en anglaise, ne s'est jamais appliquée :
> `.histoire-texte p` est plus spécifique et déclarée plus bas. Le surtitre
> s'affiche donc en petite sans-serif — ce qui lui va bien, et c'est le
> rendu validé jusqu'ici. La règle est laissée en place et signalée dans la
> feuille de style : l'activer est un choix de dessin, pas une correction.

---

## 5 quater. Le rouge est devenu un bordeaux

Les trois rouges de la page tiraient sur le vermillon et juraient avec les
grands aplats de section, qui sont du vin.

| jeton | avant | après | ce qu'il porte |
|---|---|---|---|
| `--rouge` | `#b5121e` | **`#6e1726`** | boutons, pastilles, icônes « + » |
| `--rouge-clair` | `#cf1b29` | **`#8a1f33`** | leur survol |
| `--rouge-profond` | `#8c0d17` | **`#5a1220`** | titres de section, « + » déplié |

Le fond de la carte « La soirée de Noël » suit : son dégradé passe de
`#a81321 → #8c0d17 → #6d0a13` à `#6e1726 → #561220 → #3f0c17`. Les ombres
portées qui citaient l'ancien rouge en dur ont été reprises aussi.

**Deux exceptions, voulues.**

- **Les boules de Noël du déroulé** gardent leur rouge vif (`#b5121e` écrit
  en clair dans `.boule-rouge`). Ce sont des ornements en verre, pas des
  commandes : les éteindre les aurait rendues ternes. Elles ne suivent donc
  plus le jeton.
- **Les deux « quart d'heure américain »** portent maintenant la **même
  boule verte**. C'est le même moment, une fois dans un sens et une fois
  dans l'autre : il n'y avait pas de raison que l'un soit vert et l'autre
  doré. Les quatre autres gardent des couleurs différentes.

Le contraste y gagne partout, la carte surtout : son titre passe de 9,15:1
à **12,96:1**, sa date de 7,30 à **10,26**, son étiquette de 6,94 à **9,83**.
Blanc sur bouton : **11,58:1**.

---

## 5 quinquies. La bannière et « Le concept », refaits

### Le carrousel du concept a été retiré

Trois diapositives, trois puces, une minuterie de 6,5 s : tout est parti.
À la place, **ton texte**, en deux paragraphes, et rien d'autre.

- « Le concept » était un surtitre doré en petites capitales ; c'est
  maintenant le **titre de la section**, à la taille de « Pourquoi Lille in
  love » (36,6 px à 1440). La balise `h2` est la même, son dessin a changé.
- « haut standing » et « Pas de speed dating » sont en **gras**. C'est une
  mise en forme, pas une retouche : pas un mot n'a bougé.
- Le code du carrousel **reste**, inerte, gardé par `diapos.length` : sans
  diapositive, aucune minuterie ne tourne et aucun écouteur n'est posé.
  Vérifié sur 8 s, soit plus qu'un tour complet.
- Ses styles, eux, sont partis — `.puces` et la grande serif de
  `.concept-haut h2`. Laissée en place, cette dernière aurait repris le
  titre et l'aurait rendu illisible en étiquette.

### La bannière, allégée

Elle ne garde que ce qui annonce : le titre, deux lignes de mentions, la
date, les boutons.

| | |
|---|---|
| **retiré** | « Il suffit d'une soirée pour arrêter de swiper » |
| **retiré** | « Pour les fêtes, Lille in Love ouvre les portes d'un lieu privatisé… » |
| **ajouté** | la ligne de parité, entre parenthèses |

La ligne de parité se range **sous le premier segment du surtitre
seulement** — « Évènement pour célibataires à Lille » — et pas sur toute
la ligne. Elle porte sa couleur, et elle est **centrée dans sa colonne** :
alignée à gauche, ses deux lignes finissaient en escalier sous un surtitre
centré.

### Comment elle tient sous ce segment, sans largeur écrite en dur

Le surtitre est devenu une **grille en ligne** : chaque segment et chaque
puce occupe sa colonne, sur la rangée 1. La parité est assignée à la
colonne 1, rangée 2.

```css
.annonce { display: inline-grid; grid-auto-flow: column;
           grid-template-rows: auto auto; }
.annonce > span, .annonce > i { grid-row: 1; }
.annonce .parite { grid-row: 2; grid-column: 1;
                   width: 0; min-width: 100%; text-align: center; }
```

**`width: 0; min-width: 100%` est ce qui rend la chose automatique.** À
largeur nulle, la parité ne pèse rien dans le calcul de la colonne, qui
est donc dimensionnée par le seul premier segment ; une fois ce calcul
fait, `min-width` la fait remplir la colonne obtenue. Aucun nombre en dur :
le jour où le premier segment change de texte, la parité suit toute seule.

Le segment mesure 353 px et le texte de la parité 491 px à 16 px : il se
replie donc sur deux lignes dans cette largeur. Vérifié sur douze
largeurs — **centres alignés à 0,5 px près, zéro débordement latéral**.

Sous 900 px, le surtitre passe sur plusieurs lignes et la grille n'a plus
de sens : la parité redevient un paragraphe centré sous l'ensemble.

### Les écarts, élargis

La bannière fait un plein écran et son contenu y flottait en bloc serré :
308 px de contenu pour 311 de vide au-dessus et 281 en dessous. Ce sont
les **écarts entre éléments** qui ont été élargis, pas le vide qui a été
réduit — un titre collé en haut de l'écran n'aurait rien arrangé.

| | avant | après |
|---|---|---|
| titre → surtitre | 7 px | **23 px** |
| surtitre → parité | 7 px | 7 px *(inchangé : c'est un bloc)* |
| parité → date | 30 px | **64 px** |
| date → boutons | 30 px | **52 px** |

Le contenu passe de 308 à 386 px, le vide de 311/281 à 272/242.

> Les écarts de la **page d'inscription** n'ont pas bougé : sa bannière
> est courte pour faire remonter le questionnaire, et ses propres règles
> (`.hero-court …`, section 16) l'emportent sur celles-ci. Vérifié : le
> cadre du formulaire est toujours à 488 px du haut.

### Le titre : le S capital, et l'air entre les mots

« Spécial » prend une capitale, et les mots sont espacés de **0,22 em** —
une anglaise aux déliés longs a besoin d'air pour que les mots se
détachent.

Les deux changements coûtent de la place, et il n'y en avait plus : avec le
S capital, le titre occupait déjà **770 px sur 772 disponibles**. Neuf
couples corps / espacement ont été mesurés ; **68 px et 0,22 em** donnent
752 px, soit 20 px de marge. Le corps maximal passe donc de 74 à 68.

Vérifié sur onze largeurs : une seule ligne jusqu'à 600 px, deux en
dessous, **0 débordement partout**, et 2 à 3 px entre la boîte et l'encre
— l'or découpé ne coupe rien.

Le titre scripté est devenu le **`h1`** de la page : une page garde un titre
de niveau un. Il a fallu lui redonner sa fonte et son or — `.hero h1`
(0-1-1) est plus spécifique que `.joyeux` (0-1-0) et lui reprenait tout,
couleur comprise, ce qui aurait effacé l'or découpé sous un blanc plein.

### Le surtitre tient sur une ligne

Il lui fallait **828 px pour 772 disponibles** à 1440. Six réglages ont été
mesurés ; celui retenu ne touche **pas au corps** — 45 % de chasse en moins
et des écarts de 5 px au lieu de 7, soit 743 px et 29 px de marge.
L'interlettrage reste large : 1,23 px sur un corps de 16.

---

## 6. La page d'inscription — `inscription.html`

La page `in-love.fr/inscription/` habillée pour Noël. Même livrée que
l'accueil : mêmes jetons, même en-tête, même pied, même neige, mêmes
décorations.

### Ce qu'elle contient

| | |
|---|---|
| **la bannière** | courte, et sans décoration |
| **le formulaire** | l'iframe de `app.in-love.fr`, dans un écrin doré sur fond clair, **visible dès le premier écran** |
| **« Comment il fonctionne »** | quatre blocs sur fond bordeaux, branche à gauche et bonhomme de neige à droite |
| **« Ce qui se passe ensuite »** | les trois questions d'après-envoi, clochettes dans l'angle haut-droit, congère au pied |

### Le formulaire n'est pas habillable

**C'est une iframe**, servie par `app.in-love.fr`. Rien de ce qui est écrit
dans cette page n'atteint son intérieur : ni ses couleurs, ni ses fontes, ni
ses boutons. Tout ce que fait `inscription.html`, c'est l'**entourer** — son
cadre, son fond, ce qu'il y a au-dessus et en dessous.

L'habiller en rouge et or demanderait de toucher à l'application, pas à
cette page. C'est faisable, mais c'est un autre chantier : le formulaire est
servi à d'autres endroits, et le repeindre ici le repeindrait partout.

Voir aussi la section 4 : **elle ne s'affiche que servie depuis in-love.fr.**

### Savoir si le questionnaire vit, et le dire

Une iframe refusée par `frame-ancestors` **existe quand même** dans le
document : la chercher ne prouve rien, et le navigateur ne dit pas au
document encadrant qu'il a refusé. On ne peut donc pas constater l'échec.

Mais on peut constater la **réussite**. `embed.js` pose l'iframe à sa
hauteur minimale, puis l'application lui envoie un message `lil:height` à
chaque étape. Ce message est la preuve qu'elle est vivante.

| | |
|---|---|
| le message arrive | rien ne change, le questionnaire est là |
| **silence après 7 s** | le cadre vide est retiré et remplacé par une explication : « le questionnaire ne s'affiche que depuis in-love.fr », avec le lien |
| message d'une **autre origine** | ignoré — l'origine est vérifiée, sans quoi n'importe quelle page encadrée pourrait faire croire que tout va bien |
| **sans JavaScript** | rien ne change non plus : le repli attend *derrière* le formulaire, pas devant |

Sept secondes : assez pour une connexion lente, assez peu pour ne laisser
personne devant un rectangle vide sans explication.

### Faire remonter le questionnaire

Il démarrait à **1001 px** du haut — 101 px sous la ligne de flottaison
d'un écran de 900, 281 sur un portable de 720. Il est maintenant à
**695 px**, donc visible au premier écran partout, y compris sur un
téléphone (767 px sur 844).

Les 306 px ont été repris ligne par ligne, sans rien supprimer d'utile :

| | gagné |
|---|---|
| marges de la bannière, 148/92 → 92/36 | 112 px |
| le titre scripté passe de 74 à 54 px sur cette page | 28 px |
| l'accroche passe de trois lignes à deux | 26 px |
| les écarts internes de la bannière, resserrés | 30 px |
| le titre « Le formulaire » et son sous-titre, remplacés par une ligne | 80 px |
| la marge haute de la section, 76 → 26 | 50 px |
| le second bouton, retiré | 0 px sur ordinateur, **70 px sur téléphone** |

Le second bouton renvoyait au déroulé, c'est-à-dire **ailleurs**, depuis la
page qui demande justement de rester. Le menu garde le lien.

Conséquence mesurée : la bannière raccourcie fait descendre le titre à
hauteur du père Noël — c'est pourquoi la paire partait à 1080 px ici et non
à 1000. Depuis qu'elle est retirée, la question ne se pose plus.

### Les deux fichiers sont jumeaux, pas liés

`index.html` et `inscription.html` sont **chacun autonomes** : aucun fichier
CSS ou JS partagé, aucun build, un double-clic suffit. C'est ce qui permet
de coller l'un ou l'autre dans un bloc HTML WordPress sans rien installer.

Le prix, c'est que la base est **écrite deux fois**. Les sections 1 à 13 bis
de la feuille de style et la totalité du script sont identiques au caractère
près — ils sont d'ailleurs recopiés mécaniquement depuis `index.html`.

> **Si tu changes une couleur, un jeton, l'en-tête ou le pied dans
> `index.html`, reporte-le dans `inscription.html`.** C'est le seul
> entretien que demande ce choix.

Si ça devient pénible, le remède tient en une demi-heure : sortir la base
dans un `commun.css` et un `commun.js`, et faire pointer les deux pages
dessus. Toujours sans build, toujours sans dépendance — mais trois fichiers
à déposer au lieu d'un, et un bloc HTML WordPress ne suffit plus.

### Ce qui est propre à cette page

Tout tient dans la **section 16** de sa feuille de style, tout en bas :
la bannière courte, le cadre du formulaire, les quatre blocs, les trois
cartes claires, et les emplacements de décoration.

Les gouttières ne sont pas celles de l'accueil, donc les seuils non plus :

| | |
|---|---|
| branche | sur la section **sombre**, dont la grille s'arrête à 920 px — c'est la plus large gouttière de la page. Essayée en bas de page, elle mordait de 115 px sur « Je n'ai pas reçu de réponse ». Retirée en dessous de 1240 px |
| bonhomme | sur la **même section que la branche**, donc la section sombre ici, et non le bas de page comme sur l'accueil. Pas de congère à ses pieds de ce côté : il se tient sur l'arête de la section. Retiré sous 1240 px, avec elle |
| clochettes | sur la dernière section claire. Sous 430 px, « Ce qui se passe ensuite » passe sur deux lignes et vient les chercher : le titre descend de 56 px plutôt que de retirer la décoration — c'est la seule qui tienne sur un téléphone |
| père Noël et cadeaux | retirés, comme sur l'accueil |

### Le contenu a bougé sur un point

Le bloc **« Anti-spam »** de la page d'origine décrit les champs pièges et
**donne leur position exacte** (« avant les questions 4, 5, 13, 15 et 16 »).
Un piège dont on publie l'emplacement n'est plus un piège : il suffit de le
lire pour l'éviter.

Il est remplacé ici par un bloc **« Vos réponses »**, qui dit ce qu'il
advient des données. Si tu veux le texte d'origine, le voici tel quel :

> **Anti-spam** — champs pièges (« Ne remplissez pas ce champ ») insérés
> avant les questions 4, 5, 13, 15 et 16, ainsi qu'en tête de formulaire.

Le même bloc est toujours en ligne sur `in-love.fr/inscription/` : ça vaut
peut-être la peine de l'y retirer aussi.

---

## 6 bis. La date de la soirée

Elle est annoncée : **mercredi 9 décembre**. Les mentions « Bientôt
annoncée » ont disparu.

### Elle a sa propre pastille

Glissée dans le surtitre, elle se perdait au milieu de trois mentions en
capitales — et poussait la ligne à passer sur deux rangs. Elle a maintenant
sa pastille à elle, posée **juste au-dessus des boutons** : c'est le dernier
endroit que l'œil traverse avant de cliquer, et « c'est quand ? » est la
dernière question qu'on se pose avant de s'inscrire.

```
        ┌──────────────────────────────────┐
        │ RENDEZ-VOUS   Mercredi 9 décembre │   liseré doré, fond translucide
        └──────────────────────────────────┘
      [ Je veux participer ]   [ Voir le déroulé ]
```

Pas de `backdrop-filter` dessus : un calque filtré refait son fond à chaque
image de défilement, et c'est exactement ce qu'on a retiré de la barre du
haut pour la fluidité. Un fond translucide suffit.

Sous 430 px, « Rendez-vous » passe au-dessus de la date au lieu d'être à
côté : à cette largeur, les garder sur une ligne obligerait à réduire la
date, et c'est elle qu'on veut lisible.

### Les trois endroits

| Fichier | Où | Traitement |
|---|---|---|
| `index.html` | la bannière | la pastille, `<time datetime="2026-12-09">` |
| `index.html` | la carte « Prochaine soirée » | **serif, or, 20 à 26 px** — elle était en petit texte gris-blanc sous un titre deux fois plus gros, on ne la voyait pas |
| `inscription.html` | la bannière | la même pastille |

Le `<time>` n'est pas décoratif : il donne la date en clair aux moteurs de
recherche et aux lecteurs d'écran, dans un format qu'ils savent lire.

> **Au passage, une erreur de mon banc de mesure.** Le relevé de contraste
> prenait la *couleur CSS* du texte comme avant-plan. Sur un titre doré par
> `background-clip: text`, cette couleur vaut `transparent` : la mesure
> donnait 1:1. Il lit désormais le **pixel réellement peint**. Et son seuil
> de détection des pixels de lettre, calibré sur une romaine blanche à
> trait épais, laissait passer les bords adoucis d'une anglaise — un bord
> couvert à 35 % comptait pour une lettre et se mesurait forcément mal.
> Relevé juste : le titre est à **5,00:1** au pire, 0,00 % sous le seuil.

Contraste mesuré sur la pastille : **11,6:1** au pire pour la date,
**9,6:1** pour « Rendez-vous », 0,00 % des pixels de lettre sous le seuil.
Son fond opaque la met à l'abri de ce qui passe derrière.

**Le lieu, lui, reste tu** — « l'adresse est communiquée aux inscrits » n'a
pas bougé, c'est volontaire.

> Le formulaire affiche toujours « La date et le lieu seront communiqués aux
> membres inscrits ». Ce texte est **dans l'iframe**, servi par
> `app.in-love.fr` : il se change là-bas, pas ici.

---

## 6 ter. Les six pages de texte

`faq.html`, `mentions-legales.html`, `reglement.html`,
`politique-de-confidentialite.html`, `cgv.html`, `merci.html`.

### Le texte vient du site, mot pour mot

Il est **repris tel quel** de `in-love.fr`, page par page. Je n'ai
reformulé aucune phrase, et surtout aucune ligne des pages légales : sur
des mentions, un règlement, des CGV ou une politique de confidentialité,
une reformulation est une modification de fond, et ce n'est pas à moi de
la décider.

**Une seule chose a changé : les liens internes.** Partout où le texte
renvoyait à une page qui existe maintenant ici, l'adresse est devenue
relative :

| avant | après |
|---|---|
| `https://in-love.fr/mentions-legales/` | `mentions-legales.html` |
| `https://in-love.fr/reglement/` | `reglement.html` |
| `https://in-love.fr/politique-de-confidentialite/` | `politique-de-confidentialite.html` |
| `https://in-love.fr/cgv/` | `cgv.html` |
| `https://in-love.fr/faq/` | `faq.html` |
| `https://in-love.fr/inscription/` | `inscription.html` |
| **`https://lilleinlove.fr/confidentialite`** | `politique-de-confidentialite.html` |

> **Celle en gras mérite ton œil.** Dans tes mentions légales, le renvoi
> vers la politique de confidentialité pointe sur `lilleinlove.fr`, et le
> paragraphe sur les cookies parle du « site lilleinlove.fr » alors que
> tout le reste de la page parle d'`in-love.fr`. Je l'ai fait pointer sur
> la page locale pour que la version HTML se tienne — mais **l'incohérence
> existe aussi sur le site en ligne**, et là, elle, je ne peux pas la
> corriger d'ici.

### Ce qu'elles n'ont pas

Ni neige, ni congère, ni décorations, ni carrousel, ni parallaxe. Ce sont
des pages qu'on vient **lire** : le décor y serait du bruit, et le moteur
de neige pèse plus que le texte qu'il entourerait.

Elles gardent en revanche la livrée : le bandeau sombre, le titre doré en
anglaise, le crème, l'en-tête et le pied de page avec sa guirlande.

### Leur ossature

| | |
|---|---|
| le bandeau | bande sombre courte, surtitre doré, titre en Great Vibes |
| le corps | une colonne de 760 px, un filet doré sous chaque `h2` pour que les pages longues se parcourent avant de se lire |
| le pied | identique aux deux autres pages |
| le script | l'année, la barre qui se pose, le menu des petits écrans, la guirlande, et l'accordéon — rien de plus |

`faq.html` réutilise l'accordéon de l'accueil : ses **neuf questions** sont
celles du site, dans le même ordre.

`merci.html` est la page d'arrivée après l'envoi du formulaire. Elle est en
`noindex, nofollow` — comme les quatre pages légales, qui sont en
`noindex, follow` : elles n'ont rien à faire dans les résultats de
recherche, mais leurs liens doivent rester suivis.

### Vérifié

Dix largeurs de 1600 à 320 px sur chacune : **0 débordement**, aucune
erreur JavaScript. Contraste du corps de texte **15,67:1**, des titres
**12,71:1**, des questions **6,89:1** — seuil 4,5. Un seul `<h1>` par page,
l'accordéon s'ouvre même en mouvement réduit, le menu burger fonctionne.

---

## 7. Ce qui reste à valider

- **Les trois réponses de la FAQ** : la maquette ne montrait que les
  questions, replié. Les réponses sont une proposition.
- **Les deux textes supplémentaires du carrousel** du concept : la maquette
  n'en montrait qu'un, avec des puces. Les deux autres sont une proposition.
- **Le bouton « Je veux participer »** pointe partout sur
  `https://in-love.fr/inscription/`.
- **`concept-sapin-clair.jpg` reste en réserve** : c'est l'arche de jour, qui
  ferait un trou clair dans une section bordeaux. À toi de trancher — voir la
  section 1.
