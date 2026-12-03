# Fonctionnalités développées (branche non fusionnée sur `main`)

Documentation de toutes les fonctionnalités et correctifs construits sur cette branche
depuis la dernière mise à jour de `CHANGELOG.md` sur `main`. Complète le changelog
(qui liste les changements) en expliquant **comment** chaque fonctionnalité est
construite et **où** trouver le code correspondant.

---

## 1. Éditeur de livre (`PrintBook/Edit`)

### 1.1 Mode de prévisualisation — Défilement / Livre

Deux façons de parcourir le livre en preview :

- **Défilement** : scroll horizontal libre à travers les spreads (pas de scroll-snap,
  volontairement — voir le commentaire dans `BookLayout.module.css` sur
  `spreadsViewport_preview`, le snap gênait le scroll trackpad/deux-doigts).
- **Livre** : feuilletage animé façon vrai livre, flip 3D en CSS via Framer Motion,
  navigation clavier ←/→.

Bascule via `bookEditor.machine.ts` : nouveau contexte `previewViewMode: "scroll" | "book"`
et action `SET_PREVIEW_VIEW_MODE`. Le composant `BookFlipView.tsx` gère le mode Livre ;
`Spreads.tsx` gère le mode Défilement.

Sur desktop, le spread s'affiche à 80% en preview pour voir la page en entier. La
toolbar d'édition est masquée dans tous les sous-modes (`EDIT_PAGE`, `EDIT_LAYOUT`,
`EDIT_SLOT`, `CROP_PHOTO`, `ADD_FILTER`).

**Scrubber & toggle fusionnés en une carte** — Le scrubber de pages (glisser pour
naviguer) et le toggle Défilement/Livre vivaient dans deux pastilles séparées et
flottantes ; ils sont désormais fusionnés dans une seule carte
(`.previewBottomBar`, séparateur vertical fin entre les deux), d'abord sur desktop
puis étendu à toutes les largeurs (suppression du `@media (min-width: 1024px)` qui
gatait cette fusion). `PageScrubber` (dans `BookFlipView.tsx`) et
`PreviewModeToggle` (exporté par `Spreads.tsx`) sont désormais les deux composants
partagés, rendus côte à côte par les deux modes.

Le scrubber lui-même :
- Piste 32px de haut, curseur 18px (22px pendant le drag) — même gabarit que le
  reste du design system.
- **Commit au relâchement, pas en direct** : pendant le drag, seul le curseur/label
  suit le doigt (`dragIndex`, état local) ; le vrai changement de page
  (`scrollToIndex`) ne se déclenche qu'une fois, au `pointerup`, via pointer-capture
  + fallback `window.pointerup` (au cas où le relâchement arrive hors de l'élément).
- `pendingIndex` maintient le curseur à la position de relâchement le temps que le
  scroll-spy (poll à ~8/sec sur `scrollLeft`, pas d'IntersectionObserver — testé
  peu fiable sur onglet non focus) confirme la nouvelle page, évitant un
  "retour en arrière visuel avant de sauter" à l'ancienne position.

### 1.2 En-tête de l'éditeur (`PrintBookView.tsx`)

- Étapes de progression (3 points) centrées avec le titre du livre.
- Bouton **Retour** contextuel : annule le tri ou la preview, sinon retour arrière normal.
- Bouton **Continuer** → livraison (texte en mode preview, chevron en mode édition).
- Bouton **Confirmer** visible uniquement en mode tri.

### 1.3 Rendu des pages (`EditorPageLayout`)

- Guide de pli de dos (ligne pointillée) sur les couvertures avant/arrière, à
  l'emplacement exact de la tranche.
- `BackCoverFooter` rendu automatiquement sur la quatrième de couverture.
- Texture de fond rendue comme `<img>` superposée à la couleur de fond.

### 1.4 Panneaux sidebar

- **Fond de page** (`PanelBackground`) : onglet Couleur (48 couleurs CMYK-safe,
  `printSafeColors.ts`, 8 familles × 6 tons + color picker) et onglet Motif
  (pagination infinie par IntersectionObserver, 7 motifs à la fois).
- **Typographie** (`PanelText`) : police, taille, couleur, gras/italique, overlay de
  fond sur le texte (couleur/padding/opacité/largeur), édition directe dans la
  sidebar.
- **Thèmes** (`PanelCoverThemes`) : 8 thèmes (Souvenirs, Anniversaire,
  Bébé, Mariage, Voyage, Couple, Fêtes, Famille), chacun avec un template
  (fond + police + couleur texte).

**Carrousels — fix de rognage** : `.colorGrid_carousel` (Couleur/Colour/Overlay),
`.textureCarousel` (Motif), `.fontCarousel` (Font) scrollent horizontalement mais
tiraient leur padding visuel d'un conteneur parent non-scrollable (le wrapper de
transition d'onglet, `padding: 8px` dans `PanelBackground.tsx`/`PanelText.tsx`) —
ce qui rognait l'anneau de survol de la première/dernière carte pile au bord.
Corrigé avec le motif **"bleed"** : marge négative annule le padding ambiant,
padding équivalent réappliqué sur le carrousel lui-même, qui devient ainsi partie
du contenu scrollable au lieu d'être coupé par lui.

### 1.5 Commentaires par page

Nouveau système complet de commentaires localisés par page/spread, construit
au-dessus de l'ancien système "commentaires globaux au livre" (toujours supporté,
affiché à part en tant que section "General").

- **`BookCommentsView.tsx`** — composant présentationnel partagé, remplace tout le
  canevas de l'éditeur pendant qu'il est ouvert. Un fil par cible
  (`cover` / `combinedCover` / `spread`), navigation par flèches + scrubber dédié,
  scroll horizontal virtualisé (seules les pages à ±2 de la page courante montent
  un vrai `Spread`/`BookPage`, le reste est un placeholder de même taille — un
  livre à 60+ spreads rendait la vue franchement lente au premier essai).
- Deux wrappers fins par contexte : `BookCommentsPanel.tsx` (propriétaire,
  authentifié) et `SharedBookCommentsPanel.tsx` (invité via share link, nom
  demandé/mémorisé localement).
- **Volet latéral (aside)** : sur desktop, panneau fixe à droite. Sur mobile,
  panneau **repliable/étirable** par swipe sur une poignée (`grabHandleRow`) —
  replié = taille d'origine (~45% de l'écran, page toujours visible au-dessus),
  étiré = plein écran. Jamais totalement caché derrière la seule poignée. Toggle
  d'expansion partagé avec le mécanisme équivalent de `CoverEditorScreen`
  (`PanelExpandToggle`).
- Filtre "pages avec commentaires / toutes les pages" (`filter: "all" | "withComments"`),
  avec badge du nombre total de commentaires visible dès le déclencheur "..." de la
  toolbar mobile, avant même d'ouvrir la vue.
- Coins de sélection de page (l'affordance visuelle "cette page est sélectionnée")
  masqués dans ce contexte de preview passive et sur mobile en général —
  `isPageSelected` (dans `BookPage.tsx`) exige désormais aussi `isActive` et
  `!isMobile`, `isActive` étant propagé depuis `disableSharedLayout`
  (`SpreadPage`/`CoverSpreadCanvas`).
- Accès mobile aux commentaires ajouté pour les livres partagés (invités), avec le
  badge de comptage visible aussi côté invité — géré via le nouveau champ
  `shareCanComment` sur `BookContext` (voir §6, permission de partage).

### 1.6 Geste swipe-to-expand (Page/CoverEditorScreen)

Le swipe pour agrandir/réduire le panneau du bas (Layout/Photos) était lent ou ne
répondait pas sur mobile. Cause : `handlePanelPointerDown` réutilisait l'événement
`pointerdown` d'origine (figé au point de contact initial) pour armer le drag de
Framer Motion, alors que le doigt avait déjà parcouru une distance (seuil 8px +
vérification de bord de scroll) avant que ce code ne s'exécute — chaque delta
rapporté par la suite (y compris celui qui décide expand/collapse au relâchement)
était donc systématiquement raccourci de cette distance déjà parcourue. Corrigé en
synthétisant un nouvel événement `pointerdown` avec les coordonnées actuelles du
doigt, au lieu de réutiliser l'ancien. Même correctif appliqué identiquement dans
`CoverEditorScreen.tsx` et `PageEditorScreen.tsx` (logique de geste partagée).

### 1.7 Nouveaux layouts (~50)

Ajoutés dans `layouts.ts` et `hardcover21x21.layouts.ts`, couvrant 2 à 9 photos par
page (voir `CHANGELOG.md` pour la liste complète des identifiants).

---

## 2. Génération PDF

- Remplacement du stockage HTML par une vraie génération PDF via **Playwright** +
  `@photos/book-renderer`.
- Serveur proxy HTTP local exposant photos (MinIO) et textures locales aux URLs
  utilisées par Playwright.
- `cropInfo` converti en pourcentages (0–100) puis reconverti en pixels réels avant
  `sharp().extract()`.

## 3. Bibliothèque `bookCommons` / `book-renderer`

- `coverThemes.ts` (8 thèmes + templates), `fonts.ts` (~40 polices Google Fonts,
  support bold/italic), `printSafeColors.ts` (48 couleurs CMYK Fogra39, 8×6).
- `book-renderer` : `fonts.ts` synchronisé avec `apps/web`, rendu des templates de
  couverture (`FrontCover`/`BackCover`), filtres photo par slot (`LayoutElements`),
  rendu des nouvelles pages multi-photos (`PagesContent`).

## 4. Backend — schéma du livre

- 12 nouveaux champs de style par page dans `PageData` + route `books.save` :
  `coverTemplateId`, `backgroundTexture`, `fontFamily`, `fontSize`, `textColor`,
  `fontWeight`, `fontStyle`, `textShadow`, `textOverlayColor/Padding/Opacity/Width`.
- Nouveau champ `filter` optionnel par slot photo.
- **Partage de livre** — nouvelle colonne `can_comment` sur `book_shares`
  (migration `0013_broken_karnak.sql`, défaut `true`), avec vérification
  systématique côté service (`BooksService.assertCanComment`) dans
  `listSharedComments` et `createSharedComment` — un lien désactivé pour les
  commentaires ne peut ni les lire ni en poster, pas juste voir le champ de saisie
  masqué côté client.

## 5. Sidebar photos

- Filtrage "masquer les photos déjà placées" et tri récent/ancien.
- Bouton d'upload direct depuis la sidebar.
- Vignettes en carré fixe (`aspect-ratio: 1`, `object-fit: contain`, fond crème),
  grille 3 colonnes.

## 6. Partage (Share modals)

### 6.1 Permission "le destinataire peut commenter"

Toggle indépendant de la permission d'édition (une permission "preview" seule peut
quand même autoriser les commentaires) :
- `ShareBookModal.tsx` — même recette visuelle `wtoggle` que `ShareAlbumModal`,
  prend effet immédiatement.
- Sélecteur de permission (Peut modifier / Aperçu seul) **unifié** entre desktop et
  mobile : l'ancien menu déroulant desktop-only a été retiré au profit de la même
  liste de lignes toujours visible que mobile utilisait déjà.
- `shareCanComment` propagé via `BookContext` : masque entièrement (pas juste
  désactive) les points d'entrée Commentaires côté invité quand le partage
  l'interdit — bouton du header, item "..." Options mobile, bouton flottant en
  mode preview verrouillé.
- `ShareAlbumModal` : section permissions réorganisée avec un titre "PERMISSIONS",
  un séparateur avant le toggle "peut commenter" (indépendant des permissions
  d'édition), et chaque ligne passée au format riche icône + libellé + légende
  d'aide.

### 6.2 Canaux de partage — ouverture directe

- **Email** et **WhatsApp** ouvrent directement l'application correspondante
  (`mailto:`, `api.whatsapp.com/send?text=` — WhatsApp Web sur desktop, l'app sur
  mobile), sans étape intermédiaire de saisie du destinataire.
- Ajout de 4 nouveaux canaux : **Facebook**, **Instagram**, **X**, **Messenger** —
  icônes SVG dessinées à la main (`fill="currentColor"`), posées sur les mêmes
  pastilles blanches/bordées que le reste du site (pas de tuile colorée par
  marque — choix explicite pour rester cohérent avec le design system), avec
  seulement le glyphe teinté par couleur de marque.
- **Instagram** : ouvre le sharesheet natif de l'app
  (`instagram://sharesheet?text=...`) avec le texte pré-rempli, prêt à choisir un
  destinataire en DM — la bonne cible après plusieurs itérations
  (`instagram.com/` générique ne suffisait pas → `/direct/inbox/` sans pré-remplissage
  possible → `instagram://direct` qui n'ouvrait que l'app sans lancer de flux de
  partage → le sharesheet, qui est le seul schéma acceptant du texte pré-rempli).
  Fallback web timé (`setTimeout` + écouteur `visibilitychange` pour l'annuler si
  l'app s'est bien ouverte), et navigation déclenchée de façon strictement
  synchrone dans le handler de clic (un `await` avant `window.location.href`
  suffit à faire bloquer silencieusement la navigation par le navigateur, le
  "geste utilisateur" n'étant plus considéré comme actif).
- Rangée de canaux affichée en carrousel horizontal (avant : `flex-wrap`).

### 6.3 Modale de commentaires projet (`/pro/projects`)

`ProjectCommentsModal.tsx` : panneau **bottom-sheet** sur mobile (poignée de
glisser, spring Framer Motion, fermeture en swipe vers le bas ou clic sur le fond)
au lieu de la modale centrée à toutes les largeurs — même recette que les modales
de partage (`ShareBookModal`).

### 6.4 Carrousels — fix de rognage

Même correctif "bleed" que §1.4, appliqué à la rangée de canaux de partage
(`ShareSendOptions.module.css`).

## 7. App mobile native (Capacitor / Android)

Trois bugs de status bar/safe-area spécifiques à l'app native (jamais visibles sur
Chrome pour Android — `--safe-top` (`env(safe-area-inset-top)`) ne résout à une
valeur non nulle que dans la WebView native) :

- **Couleur de la status bar ne correspondant pas au header** (écran
  Déplacer/Supprimer des pages) : le padding de sécurité était posé sur le
  conteneur crème (`.overlay`) au lieu du header blanc juste en dessous — la
  status bar affichait donc le crème du conteneur, pas le blanc du header. Corrigé
  en déplaçant le padding sur l'élément qui est réellement le "toit visuel" de
  l'écran (le header sur mobile, la ligne de comptage sur desktop).
- **Espace blanc parasite au-dessus des commentaires** : `BookCommentsView`
  appliquait son propre padding de sécurité alors qu'il se monte toujours *sous*
  le header de `PrintBookView` (qui gère déjà ce dégagement) — double comptage de
  l'inset, laissant une bande blanche vide entre les deux. Padding retiré.
- **Contenu caché derrière la status bar** (éditeur de couverture/page, panneau
  étiré) : le panneau partagé (`panelWrap`, utilisé par `CoverEditorScreen` et
  `PageEditorScreen`) utilisait `height: 100%`, qui se résout contre la boîte de
  remplissage (padding box) du conteneur — laquelle reste la hauteur *totale* de
  l'écran quel que soit le padding de sécurité de ce conteneur (ce padding ne
  déplace que le contenu en flux normal, pas la propre boîte du conteneur). Le
  panneau étiré atteignait donc toujours le vrai haut de l'écran, derrière la
  status bar. Remplacé par un `top: var(--safe-top)` explicite.

## 8. Dashboard pro

Les 4 cartes de statistiques (`statsGrid` — Projets ce mois-ci, Taux de conversion,
Projets clients, Clients) deviennent un **carrousel horizontal** sur mobile au lieu
d'une grille 2×2 statique, trop dense pour des cartes aussi riches en contenu
(icône + libellé, grande valeur, légende). Même recette "bleed" que les autres
carrousels de l'app. Desktop inchangé (grille 4 colonnes).

---

## Références

- Détail changement par changement : voir `CHANGELOG.md`, section `[en cours]`.
- Historique complet des commits de cette branche par rapport à `main` :
  `git log --oneline main..HEAD`.
