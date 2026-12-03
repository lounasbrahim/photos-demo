# Changelog

## [en cours]

### Mode prévisualisation du livre
- Nouveau mode **"Livre"** dans la preview : feuilletage animé 3D (CSS flip via Framer Motion) avec navigation gauche/droite, raccourcis clavier ←/→ et couvertures intégrées dans la séquence
- Toggle **"Défilement / Livre"** en bas de l'écran pour basculer entre vue défilante et vue feuilletage
- `bookEditor.machine.ts` : nouveau contexte `previewViewMode: "scroll" | "book"` et action `SET_PREVIEW_VIEW_MODE`
- Bouton de fermeture de la preview (✕) fixe en haut à droite
- Desktop : spread affiché à 80% en mode preview pour voir la pleine page
- Toolbar masquée dans tous les sous-modes (`EDIT_PAGE`, `EDIT_LAYOUT`, `EDIT_SLOT`, `CROP_PHOTO`, `ADD_FILTER`)

### En-tête de l'éditeur (`PrintBookView`)
- Étapes de progression (3 points) centrées avec titre du livre
- Bouton **Retour** contextuel : annule le tri ou la preview, sinon retourne à la page précédente
- Bouton **Continuer** → livraison (texte « Continuer » en mode preview, chevron en mode édition)
- Bouton **Confirmer** visible uniquement en mode tri

### Rendu des pages (`EditorPageLayout`)
- Guide de **pli de dos** (ligne pointillée) affiché sur la couverture avant/arrière à l'emplacement exact de la tranche
- `BackCoverFooter` rendu automatiquement sur la quatrième de couverture
- Texture de fond rendue comme `<img>` superposée sur la couleur de fond

### Panneaux sidebar du livre

#### Fond de page (`PanelBackground`)
- Onglet **Couleur** : palette de 48 couleurs CMYK-safe (8 familles de teintes × 6 tons, `printSafeColors.ts`) + color picker personnalisé
- Onglet **Motif** : parcours par catégorie + pagination infinie (7 motifs chargés à la fois via IntersectionObserver)

#### Typographie (`PanelText`)
- Sélection de police, taille, couleur du texte, gras, italique
- Overlay de fond sur le texte : couleur, padding, opacité, largeur
- Édition directe du texte dans la sidebar

#### Thèmes (`PanelCoverThemes`)
- 8 thèmes : Souvenirs, Anniversaire, Bébé, Mariage, Voyage, Couple, Fêtes, Famille
- Chaque thème propose un template (couleur fond + police + couleur texte)

### Bibliothèque `bookCommons`
- Nouveau fichier `coverThemes.ts` : définition des 8 thèmes et leurs templates
- Nouveau fichier `fonts.ts` : ~40 polices Google Fonts avec support bold/italic
- Nouveau fichier `printSafeColors.ts` : 48 couleurs garanties dans le gamut CMYK (Fogra39), organisées en 8 familles × 6 tons
- `global.css` : import de toutes les polices (Playfair, Lora, Caveat, Pacifico, Great Vibes, etc.)

### `BookManagerContext` — nouvelles mutations
- `setLayoutForAllPages` : applique un layout à toutes les pages d'un coup
- `setPageFontFamily/Size/TextColor/FontWeight/FontStyle/TextShadow` : contrôle typographique par page
- `setPageTextOverlayColor/Padding/Opacity/Width` : overlay texte par page
- `setPageCoverTemplate` : applique un template de couverture
- `setPageBackgroundTexture` : applique une texture de fond
- `remapPhotosForLayout` : lors d'un changement de layout, recalcule le `cropInfo` pour chaque slot sans perdre le `photoId` ni le `filter`

### Sidebar photos
- Filtrage « masquer les photos déjà placées » et tri récent/ancien
- Bouton d'upload de photos directement depuis la sidebar
- Vignettes en **carré fixe** (`aspect-ratio: 1`, `object-fit: contain`, fond crème) — grille 3 colonnes

### Gestion d'erreur — projet introuvable
- `PrintBookEditByOrder` : affiche une page d'erreur avec bouton retour si le livre est introuvable (`retry: false` sur la query)
- `PrintBookDelivery` : redirige vers `<NotFoundPage />` si les données de commande sont inaccessibles

### Génération PDF
- Remplacement du stockage HTML par une vraie génération PDF via Playwright + `@photos/book-renderer`
- Serveur proxy HTTP local pour exposer photos (MinIO) et textures locales aux URLs Playwright
- `cropInfo` converti en pourcentages (0–100) ; conversion en pixels réels avant `sharp().extract()`

### Schéma du livre (backend)
- 12 nouveaux champs de style par page dans `PageData` et route `books.save` : `coverTemplateId`, `backgroundTexture`, `fontFamily`, `fontSize`, `textColor`, `fontWeight`, `fontStyle`, `textShadow`, `textOverlayColor/Padding/Opacity/Width`
- Nouveau champ `filter` optionnel par slot photo

### Grilles de photos (refonte)
- Toutes les vignettes passent en **carré fixe** (`aspect-ratio: 1`, `object-fit: contain`, fond crème `#FCF6ED`) pour les photos portrait/paysage/carré — Albums, Uploads, Sidebar livre, Select & Check tirages
- Upload restreint aux formats **PNG et JPEG** uniquement (plus de SVG) dans `UploadPhotosModal`, `NewAlbumModal` et `UploadsPage`
- Sidebar livre : grille photos en **3 colonnes égales** (`grid-template-columns: repeat(3, 1fr)`) au lieu du ratio réel
- Ombre portée sur les vignettes : affichée uniquement au **survol** (`:hover`) — Albums, Tirages Select, Tirages Check

### Layouts livre
- **~50 nouveaux layouts** ajoutés dans `layouts.ts` et `hardcover21x21.layouts.ts` couvrant 2 à 9 photos par page :
  - 2 photos : `2photos3`, `2photos3text1`, `2photos4`, `2photos4text1`
  - 3 photos : `3photos3`, `3photos3text1`, `3photos3text2`, `3photos4`, `3photos4text1`, `3photos5`
  - 4 photos : `4photos3`, `4photos3text1`, `4photos4`, `4photos4text1`
  - 5 photos : `5photos1`, `5photos1text1`, `5photos2`, `5photos3`, `5photos4`, `5photos4text1`, `5photos5`, `5photos6`
  - 6 photos : `6photos1`, `6photos1text1`, `6photos2`, `6photos2text1`, `6photos3`, `6photos4`, `6photos5`, `6photos6text1`, `6photos7`, `6photos8`, `6photos10text1`
  - 7 photos : `7photos1`, `7photos1text1`, `7photos2`, `7photos3`, `7photos4`, `7photos5text1`, `7photos6`, `7photos6text1`
  - 8 photos : `8photos1`, `8photos2`, `8photos3`, `8photos4`, `8photos5text1`, `8photos6text1`
  - 9 photos : `9photos1`, `9photos1text1`
- `6photos6text1` : structure 2 colonnes symétriques (2 petits carrés + 1 grande photo par colonne), centré verticalement
- `7photos1text1`, `7photos5text1`, `7photos6text1` : marges réduites, proportions de photos plus carrées

### Tirages — page Sélection (`/print/unit/select`)
- Bannière « photos trop petites » redessinée comme le book editor : fond jaune pastel, icône ⚠ dans carré blanc, bouton ✕ pour fermer
- Photos inéligibles affichées dans la grille (grisées/désactivées) avec badge ⚠ en bas à gauche pour identification visuelle

### Tirages — page Vérification (`/print/unit/check`)
- Grille de prévisualisation : vignette simple (`object-fit: contain`) sans transformation de recadrage — le recadrage s'effectue uniquement dans la dialog plein écran

### Page de confirmation commande (`PrintUnitSummaryPage`)
- Refonte complète : icône ✓ animée, numéro de commande en badge, livraison estimée avec icône camion
- Timeline de suivi : Confirmé → Impression → Expédié → Livré avec indicateur visuel d'étape active

### `NavBar`
- Nouvelle variante `"sidebar"` (navigation latérale desktop) en plus de la barre du bas mobile
- 4 entrées : Albums, Uploads, Commandes, Mon compte — avec icônes Lucide

### `book-renderer` (package)
- `fonts.ts` : ~40 polices synchronisées avec `apps/web` pour le rendu PDF
- `FrontCover` / `BackCover` : rendu des templates de couverture (fond, police, couleur, texture)
- `LayoutElements` : support des filtres photo par slot (`filter` prop)
- `PagesContent` : rendu des nouvelles pages multi-photos

### Correctifs divers
- `BookEditorFilterDialog` : slider de filtre couplé à un input numérique avec clamp au blur
- `BookPage` : z-index du bouton de page passé à 3 pour éviter les chevauchements

### Dépendances
- `apps/server` : `@photos/book-renderer` (workspace), `playwright`, `jsx: react-jsx` dans tsconfig
- `apps/web` : `qrcode.react`

### Assets
- 121 fichiers de textures (`apps/web/src/assets/Textures/`) pour les fonds de page et de couverture

### Scrubber & bascule Défilement/Livre (mode preview)
- Scrubber aligné sur la taille/piste du vrai mode preview, avec validation du déplacement au relâchement (au lieu d'un suivi en direct)
- Fusion du scrubber et du toggle Défilement/Livre en une seule carte, sur desktop puis sur toutes les largeurs
- Corrections : miette du curseur qui revenait au point de départ avant de sauter à la position relâchée, débordement du curseur au niveau de « Cover », padding du volet élargi sur mobile

### Commentaires par page (book editor)
- Nouveau système de **commentaires par page** : un fil de discussion par couverture/spread, badge de nombre de commentaires, filtre « pages avec commentaires / toutes les pages »
- Vue commentaires redessinée : grande page centrale + volet latéral (aside) sur desktop, scroller horizontal une page à la fois avec navigation flèches + scrubber
- Mobile : volet **repliable/étirable** (swipe sur la poignée) — replié = taille d'origine (page toujours visible au-dessus), étiré = plein écran ; header partagé masqué pendant que le volet est étiré
- Accès mobile aux commentaires ajouté pour les livres partagés (share links), y compris le badge de compte visible aux invités
- Champ « votre nom » masqué une fois le nom déjà connu (invités)
- Coins de sélection de page (indicateur visuel) masqués en mode commentaire et sur mobile — n'a de sens qu'en édition normale

### Geste swipe-to-expand (éditeur page/couverture)
- Fix du swipe pour agrandir/réduire le panneau (Page/CoverEditorScreen), lent ou cassé sur mobile — réutilisation d'un évènement pointerdown périmé en était la cause

### Partage (Share modals)
- Nouveau toggle « le destinataire peut commenter » sur le partage de livre, UI de permission unifiée entre desktop et mobile
- Email et WhatsApp s'ouvrent désormais directement l'application (plus d'étape de saisie du destinataire) ; WhatsApp Web sur desktop
- Ajout des canaux **Facebook, Instagram, X, Messenger** (icônes SVG dessinées à la main, mêmes codes visuels que le reste du site)
- Bouton Instagram : ouvre le sharesheet natif (`instagram://sharesheet`) avec le texte pré-rempli, prêt à envoyer en DM — plusieurs itérations pour corriger le blocage de popup silencieux et cibler le bon écran
- Réorganisation de la section permissions de ShareAlbumModal (titre « PERMISSIONS », séparateur, description sous chaque option)
- Modale de commentaires projet (`/pro/projects`) : panneau bottom-sheet sur mobile au lieu de la modale centrée
- Correction des carrousels horizontaux (canaux de partage, panneaux Fond/Texte de l'éditeur) coupés par le padding de leur conteneur

### App mobile native (Capacitor / Android)
- Correction de 3 bugs liés à la status bar : couleur de la status bar ne correspondant pas au header, espace blanc parasite au-dessus des commentaires, contenu de l'éditeur de couverture/page caché derrière la status bar

### Dashboard pro
- Les 4 cartes de statistiques (`statsGrid`) deviennent un carrousel horizontal sur mobile au lieu d'une grille 2×2

---

## [publié] — 2026-06-13

### Accueil, onboarding & landing
- Nouvelle page `LandingPage` (desktop) : hero, polaroids, badges promo/livraison
- Nouvelle page `OnboardingPage` (mobile, premier lancement) + hook `useFirstLaunch`
- `App.tsx` : routage `/` selon profil (visiteur mobile → onboarding, desktop → landing, `/login` toujours `HomePage`)
- Refonte `HomePage` : textes FR, afficher/masquer mot de passe, "Se souvenir de moi", connexion Google/Facebook, panneau hero desktop
- Nouveaux assets : `hero-photobook`, `algeria-flag.png`, `apple-logo.svg`, `google-play.svg`, images onboarding, `favicon.png`, titre renommé "Hikaya"

### Albums
- Boutons "Créer un livre" / "Imprimer des photos" redessinés en pastilles (mint/bleu) sur mobile
- Boutons de fermeture (✕) harmonisés sur toutes les modales (pastille crème, bordure, ombre)
- Ajustements tactiles post-release : bouton "Créer un livre" agrandi (14px, padding 10/18), bouton "..." 41×41px

### Livre photo / Tirages / Commande
- En-têtes de pages centrés uniformément (mobile + desktop) sur édition livre, tirages et checkout
- `BookSidebar` : bouton fermeture mobile redessiné (pastille crème)
- `PhotoControls` : boutons en pastilles blanches (design system)
- `PrintBookPhoto` : bordure pointillée alignée sur les couleurs du design system
- `PrintUnitCheckPage` : bouton recadrage redessiné en pastille

### Assets de design
- Maquettes login (`HikayaBook Login.html`, `LoginScreen.jsx`, `login.css`) et captures d'écran

---

## [publié] — 2026-06-08

### Système de design
- `global.css` intégré sur toutes les pages (Albums, Print Book, Print Unit, Account, Home, Orders, Uploads)

### Albums
- `PageHeader` réutilisable (titre, sous-titre, cloche notifications)
- Modales : `NewAlbumModal`, `EditAlbumModal`, `ShareAlbumModal`, `ConfirmDeleteModal`, `UploadPhotosModal`
- `AlbumCard` : icône de remplacement sans couverture, hauteur égale dans la grille
- Bannière promo "Free Delivery All Year" sur `/albums`
- Illustrations états vides : `album-empty.svg`, `photos-empty.svg`, `orders-empty.svg`

### Notifications
- `NotificationBell` (cloche + badge) et `NotificationDropdown` intégrés au header

### Commandes / Checkout
- `OrderDetailPage` : timeline de suivi Confirmé → Impression → Expédié → Livré
- Refonte checkout : `CheckoutView` + `checkout.module.css`, formulaire wilaya/commune/adresse, mode livraison/paiement
- Helpers `checkoutConvert.ts` et `wilayas.ts`
- Refonte visuelle `OrdersPage` et `DraftOrdersPage`, affichage quantité `× N`
- `PrintUnitDeliveryPage` : sélecteur de quantité avec recalcul total
- Correction calcul crédits : coût = `baseCost × unités (pages/photos) × quantité` (avant : `baseCost × quantité` seulement)

### Backend — suppressions en cascade
- Suppression d'un album → supprime ses commandes brouillon (`CREATING`) automatiquement
- Album vidé de toutes ses photos → idem

### Autres correctifs backend
- Handler `onError` tRPC pour journaliser les erreurs par route
- `cropInfo` arrondi via `Math.round()` avant `sharp().extract()` (évitait crash `extract_area: bad extract area`)
- `print_info_items.photo_id` : `onDelete: cascade`

### Assets de design
- Maquettes et explorations design system, logos Hikaya
