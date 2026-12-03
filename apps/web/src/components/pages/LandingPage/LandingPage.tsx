import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  WandSparkles, MapPin, Play, Gift, Truck,
  Cloud, ListChecks,
  ShoppingBag, Image as ImageIcon,
  Heart, Check, Star, ArrowRight,
  Camera, ThumbsUp, Send, Smartphone, Download, HelpCircle, Plus,
  Type, Share2, MessageCircleHeart,
  Images, Eye, Headset, LayoutTemplate,
  ChevronRight, ChevronLeft, Crop, ArrowUpDown, Palette,
  Cake, Baby, Plane, HeartHandshake, PartyPopper, Users,
} from "lucide-react";

import hikayaLogo from "@/assets/hikaya-logo.png";
import googlePlayLogo from "@/assets/google-play.svg";
import appleLogoSrc from "@/assets/apple-logo.svg";
import heroPhotobook from "@/assets/hero-photobook.png";
import algeriaFlag from "@/assets/algeria-flag.png";
import editorHeroImg from "@/assets/Gemini_Generated_Image_3ut8fv3ut8fv3ut8.png";
import photoPrintsImg from "@/assets/Gemini_Generated_Image_78ej5478ej5478ej.png";
import albumShareModalImg from "@/assets/album-share-modal.jpg";
import albumLikesImg from "@/assets/album-lightbox.jpg";
import albumLikesModalImg from "@/assets/album-float-likes.jpg";
import albumCommentImg from "@/assets/album-float-comment.jpg";
import albumDashboardImg from "@/assets/album-dashboard.jpg";
import albumCardDetailImg from "@/assets/album-float-card.jpg";
import albumGalleryFullImg from "@/assets/album-share-gallery-full.jpg";
import albumNewModalImg from "@/assets/album-new-modal.jpg";
import editorFeatureSmartfillImg from "@/assets/editor-feature-smartfill.jpg";
import editorFeatureFiltersImg from "@/assets/editor-feature-filters.jpg";
import editorFeatureCropImg from "@/assets/editor-feature-crop.jpg";
import editorFeatureCoverImg from "@/assets/editor-feature-cover.jpg";
import editorFeaturePagesLayoutImg from "@/assets/editor-feature-pageslayout.jpg";
import editorFeatureSortImg from "@/assets/editor-feature-sort.jpg";
import editorFeatureAddPagesImg from "@/assets/editor-feature-addpages.jpg";
import editorFeatureCommentsImg from "@/assets/editor-feature-comments.jpg";
import editorFeatureShareImg from "@/assets/editor-feature-share.jpg";
import editorFeatureShareFloatImg from "@/assets/editor-feature-share-float.jpg";
import editorFeaturePreviewVideo from "@/assets/editor-feature-preview.mp4";
import editorFeatureSmartfillFloatImg from "@/assets/editor-feature-smartfill-float.jpg";
import editorFeatureFiltersFloatImg from "@/assets/editor-feature-filters-float.jpg";
import editorFeatureCropFloatImg from "@/assets/editor-feature-crop-float.jpg";
import editorFeatureCropFloat2Img from "@/assets/editor-feature-crop-float2.jpg";
import editorFeatureCoverFloatImg from "@/assets/editor-feature-cover-float.jpg";
import editorFeaturePagesLayoutFloatImg from "@/assets/editor-feature-pageslayout-float.jpg";
import editorFeatureAddPagesFloatImg from "@/assets/editor-feature-addpages-float.jpg";
import editorFeatureCommentsFloatImg from "@/assets/editor-feature-comments-float.jpg";
import editorFeaturePreviewFloatImg from "@/assets/editor-feature-preview-float.jpg";
import styles from "./LandingPage.module.css";
import {
  BOOK_PRODUCT_IDS,
  buildLoginUrl,
} from "@/locales/lib/bookCommons/bookIntent";
import { getBookCatalogEntry } from "@/locales/lib/bookCommons/bookProductCatalog";
import { COVER_THEMES, COVER_TEMPLATES } from "@/locales/lib/bookCommons/coverThemes";
import themeC41MainImg from "@/assets/theme-c41-main.jpg";
import themeC41HoverImg from "@/assets/theme-c41-hover.jpg";
import themeC03MainImg from "@/assets/theme-c03-main.jpg";
import themeC03HoverImg from "@/assets/theme-c03-hover.jpg";

/* Real product-photography shots (flat cover + a lifestyle shot swapped
   in on hover) for the two real "Mariage" templates, keyed by id so the
   showcase stays tied to the real catalog rather than a parallel list. */
const THEME_SHOWCASE_IMG: Record<string, { main: string; hover: string }> = {
  "mariage-2": { main: themeC41MainImg, hover: themeC41HoverImg },
  "mariage-3": { main: themeC03MainImg, hover: themeC03HoverImg },
};

const THEME_ICONS: Record<string, ReactNode> = {
  souvenirs: <Images size={14} />,
  anniversaire: <Cake size={14} />,
  bebe: <Baby size={14} />,
  mariage: <Heart size={14} />,
  voyage: <Plane size={14} />,
  couple: <HeartHandshake size={14} />,
  fetes: <PartyPopper size={14} />,
  famille: <Users size={14} />,
};

const squareBook = getBookCatalogEntry(BOOK_PRODUCT_IDS.square)!;
const portraitBook = getBookCatalogEntry(BOOK_PRODUCT_IDS.portrait)!;

const StarRow = () => (
  <div className={styles.quoteStars}>
    {[0,1,2,3,4].map(i => <Star key={i} size={16} fill="currentColor" />)}
  </div>
);

/* Not a lucide icon — matches the editor's own Filter panel icon exactly
   (three overlapping circles), which no lucide icon reproduces. */
const FilterCirclesIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="6" />
    <circle cx="8" cy="15" r="6" />
    <circle cx="16" cy="15" r="6" />
  </svg>
);

const ALBUM_FEATURES = [
  {
    icon: <Images size={20} />,
    img: albumDashboardImg,
    t: "Organisation illimitée",
    p: "Créez autant d'albums que vous voulez, gratuitement. Couverture en mosaïque automatique, ou choisissez votre photo préférée.",
  },
  {
    icon: <Share2 size={20} />,
    img: albumShareModalImg,
    t: "Partage à permissions fines",
    p: "Envoyez un lien par WhatsApp, e-mail ou réseaux sociaux : autorisez l'ajout de photos, la suppression, ou les deux. Protégez-le par mot de passe si besoin — sans compte requis.",
  },
  {
    icon: <Heart size={20} />,
    img: albumLikesImg,
    t: "Likes & commentaires",
    p: "Vos proches réagissent ❤️ et commentent vos photos directement dans l'album, même sans créer de compte.",
  },
  {
    icon: <Eye size={20} />,
    img: albumGalleryFullImg,
    t: "Une galerie de partage élégante",
    p: "Une galerie au style épuré et moderne, agréable à parcourir — pensée pour mettre vos photos en valeur.",
  },
];

/* Ordered most-important-first (creative/AI features, then organization,
   then collaboration) — real screenshots from the actual book editor, one
   per feature, per the carousel reference (cap5.png). "Import depuis
   Google Photos" is deliberately left out: that tab exists in the editor
   but is still "Coming soon", not a real feature to advertise yet. */
const EDITOR_FEATURES = [
  {
    icon: <WandSparkles size={20} />,
    img: editorFeatureSmartfillImg,
    floatImg: editorFeatureSmartfillFloatImg,
    t: "Mise en page automatique",
    p: "Importez vos photos, l'éditeur choisit la meilleure mise en page pour chaque page — à ajuster si vous préférez.",
  },
  {
    icon: <FilterCirclesIcon size={20} />,
    img: editorFeatureFiltersImg,
    floatImg: editorFeatureFiltersFloatImg,
    t: "11 filtres et réglages manuels",
    p: "Filtres inspirés des meilleures apps photo, plus la luminosité, le contraste et la saturation à régler à la main.",
  },
  {
    icon: <Crop size={20} />,
    img: editorFeatureCropImg,
    floatImg: editorFeatureCropFloatImg,
    floatImgTop: editorFeatureCropFloat2Img,
    t: "Recadrage précis",
    p: "Zoom, rotation, miroir, et un indicateur de qualité d'impression pour chaque photo avant de valider.",
  },
  {
    icon: <Type size={20} />,
    img: editorFeatureCoverImg,
    floatImg: editorFeatureCoverFloatImg,
    t: "Couverture personnalisée",
    p: "Votre titre, votre police, et la photo de couverture — tout est modifiable.",
  },
  {
    icon: <LayoutTemplate size={20} />,
    img: editorFeaturePagesLayoutImg,
    floatImg: editorFeaturePagesLayoutFloatImg,
    t: "Mises en page variées",
    p: "Une photo pleine page, deux, trois — changez la mise en page de chaque page en un clic.",
  },
  {
    icon: <ArrowUpDown size={20} />,
    img: editorFeatureSortImg,
    t: "Réorganisez en un coup d'œil",
    p: "Vue d'ensemble de toutes les pages : glissez-déposez pour changer l'ordre de votre histoire.",
  },
  {
    icon: <Plus size={20} />,
    img: editorFeatureAddPagesImg,
    floatImg: editorFeatureAddPagesFloatImg,
    t: "Ajoutez des pages",
    p: "Besoin de plus de place ? Choisissez combien de pages ajouter, exactement où vous voulez.",
  },
  {
    icon: <MessageCircleHeart size={20} />,
    img: editorFeatureCommentsImg,
    floatImg: editorFeatureCommentsFloatImg,
    t: "Commentaires et likes",
    p: "Votre famille réagit et commente chaque page directement dans l'éditeur, même sans créer de compte.",
  },
  {
    icon: <Share2 size={20} />,
    img: editorFeatureShareImg,
    floatImg: editorFeatureShareFloatImg,
    t: "Partage collaboratif",
    p: "Lecture seule, ajout de photos, ou modification complète — protégeable par mot de passe. Envoyez email ou réseaux sociaux.",
  },
  {
    icon: <Eye size={20} />,
    video: editorFeaturePreviewVideo,
    floatImg: editorFeaturePreviewFloatImg,
    t: "Aperçu réaliste",
    p: "Visualisez votre livre en mode défilement ou page par page, comme le vrai produit imprimé.",
  },
];

const FAQ_ITEMS = [
  {
    q: "Combien coûte un livre photo ?",
    a: "Le prix dépend du format choisi — Mini, Carré ou Portrait — et du nombre de pages. Vous voyez le prix exact à chaque étape, avant de valider votre commande.",
  },
  {
    q: "Comment fonctionne le paiement à la livraison ?",
    a: "Vous payez en espèces à la réception, ou par carte CIB / Edahabia. Vous ne payez rien avant d'avoir reçu et vérifié votre livre.",
  },
  {
    q: "Où livrez-vous et en combien de temps ?",
    a: "Partout dans les 58 wilayas, à domicile ou en point de retrait (Stop Desk), en 3 à 6 jours.",
  },
  {
    q: "Comment fonctionne l'éditeur de livre ?",
    a: "Importez vos photos depuis votre téléphone ou Google Photos : l'éditeur propose automatiquement une mise en page. Vous pouvez ensuite tout ajuster — ordre des photos, textes, couverture.",
  },
  {
    q: "Puis-je créer mon livre depuis l'application mobile ?",
    a: "Oui, l'application est disponible sur iOS et Android, avec une interface pensée pour le tactile.",
  },
  {
    q: "Y a-t-il une réduction pour mon premier livre ?",
    a: "Oui, -20% avec le code HIKAYA20, appliqué automatiquement à votre première commande.",
  },
  {
    q: "Que se passe-t-il si je ne suis pas satisfait à la livraison ?",
    a: "Comme vous payez à la livraison, vous pouvez vérifier votre livre avant de payer. En cas de problème, contactez notre service client.",
  },
];

/** Reveals `.reveal` elements as they scroll into view (translate + fade),
 * and separately drives the tagline's word by word colour reveal — both
 * IntersectionObserver based, never a scroll listener (see landing-page-design
 * skill's B7). Respects prefers-reduced-motion by skipping straight to the
 * revealed state instead of just shortening the transition. */
const useScrollReveal = () => {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const targets = document.querySelectorAll(`.${styles.reveal}`);
    if (reduced) {
      targets.forEach((el) => el.classList.add(styles.revealed));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add(styles.revealed);
          io.unobserve(entry.target);
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -60px 0px" },
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
};

/** Slides the sticky nav up on scroll-down and back down on scroll-up
 * (never hidden near the very top). A throttled `scroll` listener is used
 * deliberately here — unlike useScrollReveal above, this needs live scroll
 * *direction*, which IntersectionObserver can't give us — but every read
 * is deferred to a single requestAnimationFrame per tick, and small
 * (<4px) deltas are ignored so trackpad jitter doesn't flicker it. */
const useHideNavOnScroll = () => {
  const navRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const nav = navRef.current;
    if (!nav) return;
    // `.page` (nav's parent), not `window`, is the real scroll container:
    // it sets `overflow-x: hidden` without an explicit `overflow-y`, which
    // per spec forces the computed overflow-y to `auto` — combined with
    // `#root`/`.page` being height-constrained to the viewport, `.page`
    // scrolls internally and `window.scrollY` never moves.
    const scroller = nav.parentElement;
    if (!scroller) return;
    let lastY = scroller.scrollTop;
    let ticking = false;
    const update = () => {
      const y = scroller.scrollTop;
      const delta = y - lastY;
      if (Math.abs(delta) > 4) {
        if (delta > 0 && y > 80) {
          nav.classList.add(styles.navHidden);
        } else {
          nav.classList.remove(styles.navHidden);
        }
        lastY = y;
      }
      ticking = false;
    };
    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(update);
        ticking = true;
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);
  return navRef;
};

export const LandingPage = () => {
  useScrollReveal();
  const navRef = useHideNavOnScroll();
  const [activeAlbumFeature, setActiveAlbumFeature] = useState(0);
  const editorCarouselRef = useRef<HTMLDivElement | null>(null);
  const scrollEditorCarousel = (dir: 1 | -1) => {
    const el = editorCarouselRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };
  const [canScrollEditorPrev, setCanScrollEditorPrev] = useState(false);
  const [canScrollEditorNext, setCanScrollEditorNext] = useState(false);
  /* A local scroll listener on the track itself (not window) — the only
     way to know how much scrollable content is left on each side, which
     IntersectionObserver can't give us directly here. */
  useEffect(() => {
    const el = editorCarouselRef.current;
    if (!el) return;
    const update = () => {
      setCanScrollEditorPrev(el.scrollLeft > 4);
      setCanScrollEditorNext(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return (
  <div className={styles.page}>
    <a href="#main-content" className={styles.skipLink}>Aller au contenu</a>

    {/* ── NAV ── */}
    <nav ref={navRef} className={styles.nav}>
      <div className={`${styles.wrap} ${styles.navRow}`}>
        <Link to="/" className={styles.logo}>
          <img src={hikayaLogo} alt="" className={styles.logoImg} />
          Hikaya
        </Link>
        <div className={styles.navLinks}>
          <a href="#fonctionne" className={styles.navLink}>Comment ça marche</a>
          <a href="#produits" className={styles.navLink}>Produits</a>
          <a href="#avis" className={styles.navLink}>Avis</a>
        </div>
        <div className={styles.navSpacer} />
        <a href="#app" className={styles.btnCoralSm}>
          <Smartphone size={15} /> Télécharger l'app
        </a>
        <Link to="/login" className={styles.btnWhiteSm}>Connexion</Link>
      </div>
    </nav>

    {/* ── HERO ── */}
    <section id="main-content" className={styles.hero}>
      <div className={`${styles.wrap} ${styles.heroGrid}`}>
        <div>
          <span className={styles.eyebrow}>
            <MapPin size={14} /> Imprimé &amp; livré partout en Algérie
          </span>
          <h1 className={styles.heroH1}>
            Votre livre photo,<br />à votre <mark>façon</mark>.
          </h1>
          <p className={styles.heroLede}>
          Votre album photo sur-mesure, créé en 5 minutes chrono. Sélectionnez vos photos, ajustez la mise en page selon vos envies et commandez en toute sérénité. <b>Zéro risque, payez cash à la livraison</b> ( <b>🇩🇿 58 wilayas </b> ).
          </p>
          <div className={styles.heroCta}>
            <Link to={buildLoginUrl({ bookProductId: BOOK_PRODUCT_IDS.square })} className={styles.btnPrimaryLg}>
              <WandSparkles size={20} /> Créer mon livre
            </Link>
            <a href="#fonctionne" className={styles.btnWhiteLg}>
              <Play size={20} className={styles.playIcon} /> Voir comment
            </a>
          </div>
          <div className={styles.heroTrust}>
            <div className={styles.avatars}>
              <span className={styles.avatar} style={{ background: "linear-gradient(135deg,#B7D3EC,#9FD8B4)" }} />
              <span className={styles.avatar} style={{ background: "linear-gradient(135deg,#F7C9D2,#FBE3A0)" }} />
              <span className={styles.avatar} style={{ background: "linear-gradient(135deg,#9FD8B4,#B7D3EC)" }} />
              <span className={styles.avatar} style={{ background: "linear-gradient(135deg,#FBE3A0,#F6B0A2)" }} />
            </div>
            <div>
              <div className={styles.heroStars}>
                {[0,1,2,3,4].map(i => <Star key={i} size={16} fill="currentColor" />)}
              </div>
              <div className={styles.heroTrustText}>4,8/5 — plus de 12 000 livres imprimés</div>
            </div>
          </div>
        </div>

        {/* Hero art — open photo book + scattered polaroid memories */}
        <div className={styles.heroArt}>
          {/* Warm nostalgic glow */}
          <div className={styles.heroArtAura} />

          {/* Polaroid 1 — top left, Marriage */}
          <div className={`${styles.polaroid} ${styles.polaroid1}`}>
            <div className={styles.polaroidPhoto}
              style={{ background: "linear-gradient(135deg,#F6B0A2,#FBE3A0)" }} />
            <span className={styles.polaroidCaption}>Marriage Amine</span>
          </div>

          {/* Polaroid 2 — top right, Famille */}
          <div className={`${styles.polaroid} ${styles.polaroid2}`}>
            <div className={styles.polaroidPhoto}
              style={{ background: "linear-gradient(135deg,#B7D3EC,#F7C9D2)" }} />
            <span className={styles.polaroidCaption}>Famille 😀</span>
          </div>

          {/* -20% discount badge */}
          <div className={`${styles.float} ${styles.floatBadge}`}>
            <div className={styles.floatBadgeIc}><Gift size={18} /></div>
            <div>
              <span className={styles.floatBadgeTitle}>-20%</span>
              <span className={styles.floatBadgeSub}>1er livre</span>
            </div>
          </div>

          {/* Livre photo — fond transparent, drop-shadow sur la forme */}
          <div className={styles.heroPhotoWrap}>
            <img
              src={heroPhotobook}
              alt="Livre photo ouvert"
              className={styles.heroPhotoImg}
            />
          </div>

          {/* Polaroid 3 — bottom left, Été à Oran */}
          <div className={`${styles.polaroid} ${styles.polaroid3}`}>
            <div className={styles.polaroidPhoto}
              style={{ background: "linear-gradient(150deg,#9FD8B4,#F7C9D2)" }} />
            <span className={styles.polaroidCaption}>Été à Oran 🌅</span>
          </div>

        
        

          <div className={`${styles.float} ${styles.floatFlag}`}>
            <img src={algeriaFlag} alt="Algérie" className={styles.floatFlagImg} />
            <span className={styles.floatFlagLabel}>Livraison <br />58 wilayas</span>
          </div>

        </div>
      </div>
    </section>

    {/* ── QUICK TRUST ── compact icon row right under the hero, reframed
        around the pain points reported for print services in Algeria
        (qualité inconstante, délais imprévisibles, prix pas transparents,
        SAV difficile à joindre) — each claim grounded in a real feature:
        the Check & Crop preview step, the delivery-fee line already shown
        in Pricing, and cash-on-delivery acting as the de facto guarantee */}
    <section className={styles.quickTrust}>
      <div className={styles.quickTrustRow}>
        <div className={`${styles.wrap} ${styles.quickTrustGrid}`}>
          {[
            { icon: <Eye size={22} />, bg: "var(--gb-pastel-mint)", t: "Qualité exceptionnelle", p: "Impression de pointe, papiers et encres de qualité," },
            { icon: <LayoutTemplate size={22} />, bg: "var(--gb-pastel-blue)", t: "Personnalisation facile", p: "Des modèles conçus par des designers, dans un éditeur simple à utiliser." },
            { icon: <Truck size={22} />, bg: "var(--gb-pastel-pink)", t: "Livraison suivie", p: "Délai annoncé de 3 à 6 jours, à domicile ou en Stop Desk." },
            { icon: <Headset size={22} />, bg: "var(--gb-pastel-yellow)", t: "Support disponible 7j/7", p: "Une question ? Notre équipe vous répond tous les jours." },
          ].map(({ icon, bg, t, p }, i) => (
            <div key={t} className={`${styles.quickTrustItem} ${styles.reveal}`} style={{ transitionDelay: `${i * 100}ms` }}>
              <div className={styles.quickTrustIc} style={{ background: bg }}>{icon}</div>
              <div>
                <p className={styles.quickTrustTitle}>{t}</p>
                <p className={styles.quickTrustDesc}>{p}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>

    {/* ── PRODUITS ── two flagship product cards (photo, specs, price+CTA),
        styled after design/Design System's HikayaBook Landing v5.html —
        same Gedebook tokens, real specs. The other 4 categories are already
        live today (not "coming soon" like v5's concept), so they get an
        honest "aussi disponible" bar instead of a waitlist CTA */}
    <section className={`${styles.pad} ${styles.padNoTopBorder}`} id="produits">
      <div className={styles.wrap}>
        <div className={`${styles.secHead} ${styles.reveal}`}>
          <span className={styles.eyebrow}><ShoppingBag size={14} /> Produits</span>
          <h2 className={styles.hSec}>Deux façons de sortir vos photos de l'écran</h2>
          <p className={styles.pSec}>Prix en dinars, affichés avant paiement.</p>
        </div>
        <div className={styles.pcGrid}>
          <Link
            to={buildLoginUrl({ bookProductId: BOOK_PRODUCT_IDS.square })}
            className={`${styles.pc} ${styles.reveal}`}
          >
            <div className={styles.pcImg}>
              <img src={editorHeroImg} alt="Livre photo ouvert, mariage sur la plage" className={styles.pcImgTag} />
              <span className={styles.prodTag}><span className={styles.badgeCoral}>Le plus commandé</span></span>
            </div>
            <div className={styles.pcBody}>
              <p className={styles.pcTitle}>Livre photo</p>
              <p className={styles.pcDesc}>Racontez tout un voyage, un mariage, une année entière.</p>
              <dl className={styles.pcSpecs}>
                <div><dt>Formats</dt><dd>Mini 14×14 · Carré {squareBook.sizeLabel} · Portrait {portraitBook.sizeLabel}</dd></div>
                <div><dt>Pages</dt><dd>12 à {portraitBook.pages} selon le format</dd></div>
                <div><dt>Couverture</dt><dd>Rigide ou souple</dd></div>
              </dl>
              <div className={styles.pcFoot}>
                <span className={styles.pcPrice}>dès 1 700 DA<small>page en plus : 80 DA</small></span>
                <span className={styles.btnPrimarySm}>Créer mon livre <ArrowRight size={16} /></span>
              </div>
            </div>
          </Link>
          <Link
            to={buildLoginUrl()}
            className={`${styles.pc} ${styles.reveal}`}
            style={{ transitionDelay: "100ms" }}
          >
            <div className={styles.pcImg}>
              <img src={photoPrintsImg} alt="Tirages photo, souvenirs de voyage et de famille" className={styles.pcImgTag} />
            </div>
            <div className={styles.pcBody}>
              <p className={styles.pcTitle}>Tirages photo</p>
              <p className={styles.pcDesc}>Vos meilleures photos sur papier photo, prêtes à offrir.</p>
              <dl className={styles.pcSpecs}>
                <div><dt>Formats</dt><dd>10×10 · 10×15 · 15×20 · 20×30</dd></div>
                <div><dt>Finitions</dt><dd>Mat ou brillant</dd></div>
                <div><dt>Quantité</dt><dd>À l'unité, par photo</dd></div>
              </dl>
              <div className={styles.pcFoot}>
                <span className={styles.pcPrice}>dès 15 DA<small>la photo</small></span>
                <span className={styles.btnPrimarySm}>Commander <ArrowRight size={16} /></span>
              </div>
            </div>
          </Link>
        </div>
        <div className={styles.alsoBar}>
          <span className={styles.alsoLabel}>Aussi disponible</span>
          <span className={styles.alsoItems}>Calendriers · Cartes &amp; invitations · Magnets · Posters</span>
          <Link to={buildLoginUrl()} className={styles.btnWhiteSm} style={{ marginInlineStart: "auto" }}>
            Voir la boutique <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </section>

    {/* ── ALBUMS ── free cloud gallery, previously unmentioned on the page —
        each feature is its own bordered card (highlighted + expanded when
        active) instead of a divided accordion list, so the active one can
        carry its own proof chip and, for Organisation illimitée, a small
        rotated screenshot accent — matching the reference composition in
        x.png but rebuilt in the site's own bordered hard-shadow language */}
    <section className={styles.pad}>
      <div className={styles.wrap}>
        <div className={`${styles.secHead} ${styles.reveal}`}>
          <span className={styles.eyebrow}><ImageIcon size={14} /> Albums</span>
          <h2 className={styles.hSec}>Vos photos, toujours organisées</h2>
          <p className={styles.pSec}>Des albums cloud illimités et gratuits — avant, pendant, ou même sans jamais commander de livre.</p>
        </div>
        <div className={styles.albumGrid}>
          <div className={styles.featureList}>
            {/* Each card keeps one stable wrapper element across clicks —
                only its inner content swaps between the active/inactive
                layout — so useScrollReveal's IntersectionObserver (which
                only queries `.reveal` once, on mount) never loses track of
                it. Swapping the wrapper itself between a <button> and a
                <div> on click used to remount it with a fresh, unobserved
                `.reveal` (opacity: 0), making the card silently vanish. */}
            {ALBUM_FEATURES.map((f, i) => {
              const isActive = i === activeAlbumFeature;
              return (
                <div
                  key={f.t}
                  className={`${styles.featureCard} ${styles.reveal}`}
                  data-active={isActive}
                  style={{ transitionDelay: `${i * 100}ms` }}
                >
                  <button
                    type="button"
                    className={styles.featureCardHeader}
                    onClick={() => setActiveAlbumFeature(i)}
                    aria-expanded={isActive}
                  >
                    <span className={styles.featureIc}>{f.icon}</span>
                    <span className={styles.featureTitle}>{f.t}</span>
                    <span className={styles.featureChevron}><ChevronRight size={16} /></span>
                  </button>
                  <div className={styles.featureAccBody}>
                    <div className={styles.featureAccBodyInner}>
                      <p className={styles.featureDescLg}>{f.p}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Single shared visual — swaps to the active feature's screenshot
              instead of repeating one per card. For Organisation illimitée,
              a second screenshot (the "New Album" creation modal) floats
              below the dashboard shot, connected to the "+" tile it opens
              from by a dashed arrow. For Partage à permissions fines, the
              share modal (big, left-anchored) sits beside three cropped
              close-ups (Permissions, Options, Send via) stacked on the
              right, each linked back to it by a dashed connector */}
          <div
            className={`${styles.albumImgWrap} ${styles.reveal}`}
            data-gallery-active={activeAlbumFeature === 3}
            style={{ transitionDelay: "150ms" }}
          >
            <img
              key={activeAlbumFeature}
              src={ALBUM_FEATURES[activeAlbumFeature].img}
              alt={ALBUM_FEATURES[activeAlbumFeature].t}
              className={`${styles.albumImg} ${activeAlbumFeature === 0 ? styles.albumImgHero : activeAlbumFeature === 1 ? styles.albumShareMain : activeAlbumFeature === 2 ? styles.albumLikesMain : activeAlbumFeature === 3 ? styles.albumGalleryMain : ""}`}
            />
            {activeAlbumFeature === 0 && (
              <>
                <svg className={styles.connectorSvg} viewBox="0 0 300 200">
                  <defs>
                    <marker id="albumArrowHead" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M0,0 L10,5 L0,10 z" className={styles.connectorArrowHead} />
                    </marker>
                  </defs>
                  <path
                    d="M47,81 C 40,90 34,98 36,105 C 38,112 48,115 52,110 C 56,105 53,99 46,100 C 41,100 39,104 41,108 C 48,120 64,135 81,158"
                    className={styles.connectorPath}
                    markerEnd="url(#albumArrowHead)"
                  />
                </svg>
                <div className={styles.albumInsetCard}>
                  <img src={albumNewModalImg} alt="Créer un nouvel album" className={styles.albumInsetImg} />
                </div>
              </>
            )}
            {activeAlbumFeature === 1 && (
              <>
                {/* Elbow connector with a dot at each end — one at the
                    vertical center of the modal's whole feature block
                    (Permissions/Options/Send via each span several rows,
                    not just their header), the other at the vertical
                    center of the card explaining it. */}
                <svg className={styles.connectorSvg} viewBox="0 0 300 200" preserveAspectRatio="none">
                  <path d="M151,50 L163,50 L163,27 L180,27" className={styles.connectorPath} />
                  <circle cx="151" cy="50" r="2.2" className={styles.connectorDot} />
                  <circle cx="180" cy="27" r="2.2" className={styles.connectorDot} />
                  <path d="M151,115 L163,115 L163,103 L180,103" className={styles.connectorPath} />
                  <circle cx="151" cy="115" r="2.2" className={styles.connectorDot} />
                  <circle cx="180" cy="103" r="2.2" className={styles.connectorDot} />
                  <path d="M151,180 L163,180 L163,171 L180,171" className={styles.connectorPath} />
                  <circle cx="151" cy="180" r="2.2" className={styles.connectorDot} />
                  <circle cx="180" cy="171" r="2.2" className={styles.connectorDot} />
                </svg>
                <div className={`${styles.albumShareTextItem} ${styles.albumShareTextTop}`}>
                  <p className={styles.albumShareTextTitle}>Permissions</p>
                  <p className={styles.albumShareTextDesc}>Choisissez qui peut ajouter, modifier ou supprimer des photos.</p>
                </div>
                <div className={`${styles.albumShareTextItem} ${styles.albumShareTextMid}`}>
                  <p className={styles.albumShareTextTitle}>Options</p>
                  <p className={styles.albumShareTextDesc}>Expiration automatique, notifications et protection par mot de passe.</p>
                </div>
                <div className={`${styles.albumShareTextItem} ${styles.albumShareTextBottom}`}>
                  <p className={styles.albumShareTextTitle}>Envoi</p>
                  <p className={styles.albumShareTextDesc}>Partagez le lien par e-mail, WhatsApp ou réseaux sociaux.</p>
                </div>
              </>
            )}
            {activeAlbumFeature === 2 && (
              <>
                <div className={`${styles.albumFloatCard} ${styles.albumFloatComments}`}>
                  <img src={albumCommentImg} alt="Commentaires sur une photo" className={styles.albumFloatCardImg} />
                </div>
                <div className={`${styles.albumFloatCard} ${styles.albumFloatLikes}`}>
                  <img src={albumLikesModalImg} alt="Likes sur une photo" className={styles.albumFloatCardImg} />
                </div>
                <div className={`${styles.albumFloatCard} ${styles.albumFloatSnippet}`} style={{border: "1px solid"}}>
                  <img src={albumCardDetailImg} alt="Commentaire d'une proche" className={styles.albumFloatCardImg} />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>

    {/* ── EDITOR & SHARING ── a horizontal carousel of real editor
        screenshots, one per capability, most important first (per
        examples/cap5.png's "Discover features" pattern) — replaces the
        old 4-item accordion, which couldn't fit everything the editor
        actually does. */}
    <section className={styles.pad}>
      <div className={styles.wrap}>
        <div className={`${styles.secHead} ${styles.reveal}`}>
          <span className={styles.eyebrow}><WandSparkles size={14} /> Éditeur intelligent</span>
          <h2 className={styles.hSec}>Un éditeur pensé pour créer à plusieurs</h2>
          <p className={styles.pSec}>Filtres, recadrage, mise en page automatique — et un lien de partage pour avancer ensemble, sans compte.</p>
        </div>
      </div>
      <div className={`${styles.wrap} ${styles.carouselHead}`}>
        <button
          type="button"
          className={styles.carouselArrow}
          onClick={() => scrollEditorCarousel(-1)}
          disabled={!canScrollEditorPrev}
          aria-label="Fonctionnalité précédente"
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          className={styles.carouselArrow}
          onClick={() => scrollEditorCarousel(1)}
          disabled={!canScrollEditorNext}
          aria-label="Fonctionnalité suivante"
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className={styles.carouselTrack} ref={editorCarouselRef}>
        {EDITOR_FEATURES.map((f, i) => {
          const isSmartfill = f.t === "Mise en page automatique";
          const isCover = f.t === "Couverture personnalisée";
          const isFilters = f.t === "11 filtres et réglages manuels";
          const isPagesLayout = f.t === "Mises en page variées";
          const isSort = f.t === "Réorganisez en un coup d'œil";
          const isAddPages = f.t === "Ajoutez des pages";
          const isShare = f.t === "Partage collaboratif";
          const isComments = f.t === "Commentaires et likes";
          const isPreview = f.t === "Aperçu réaliste";
          const isPlainStyle = isSmartfill || isCover || isPagesLayout || isSort || isAddPages || isPreview;
          return (
          <div key={f.t} className={`${styles.carouselCard} ${styles.reveal}`} style={{ transitionDelay: `${Math.min(i, 4) * 80}ms` }}>
            <div className={styles.carouselCardImgWrap}>
              {f.video ? (
                <video
                  src={f.video}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className={`${styles.carouselCardImg} ${isPlainStyle ? styles.carouselCardImgPlain : ""}`}
                />
              ) : (
                <img
                  src={f.img}
                  alt={f.t}
                  className={`${styles.carouselCardImg} ${isPlainStyle ? styles.carouselCardImgPlain : ""} ${isSort ? styles.carouselCardImgFullWidth : ""}`}
                />
              )}
              <div className={`${styles.carouselCardFloatStack} ${isCover ? styles.carouselCardFloatStackTopLeft : ""} ${isFilters ? styles.carouselCardFloatStackWide : ""} ${isPagesLayout ? styles.carouselCardFloatStackNarrow : ""} ${isShare ? styles.carouselCardFloatStackShare : ""}`}>
                {f.floatImgTop && (
                  <div className={`${styles.carouselCardFloat} ${styles.carouselCardFloatQuality}`}>
                    <img src={f.floatImgTop} alt="" className={styles.carouselCardFloatImg} />
                  </div>
                )}
                {f.floatImg && (
                  <div className={`${styles.carouselCardFloat} ${isSmartfill ? styles.carouselCardFloatPlain : ""} ${isAddPages ? styles.carouselCardFloatAddPagesRound : ""} ${isCover ? styles.carouselCardFloatCoverOption : ""} ${isPagesLayout ? styles.carouselCardFloatRadius14 : ""} ${isShare ? styles.carouselCardFloatNoBorder : ""} ${isShare ? styles.carouselCardFloatRadius8 : ""} ${isComments ? styles.carouselCardFloatRadius18 : ""} ${isPreview ? styles.carouselCardFloatPreviewRound : ""}`}>
                    <img
                      src={f.floatImg}
                      alt=""
                      className={`${styles.carouselCardFloatImg} ${isAddPages ? styles.carouselCardFloatImgRound : ""} ${isPagesLayout ? styles.carouselCardFloatRadius14 : ""} ${isShare ? styles.carouselCardFloatRadius8 : ""} ${isComments ? styles.carouselCardFloatRadius18 : ""} ${isPreview ? styles.carouselCardFloatPreviewRound : ""}`}
                    />
                  </div>
                )}
              </div>
            </div>
            <div className={styles.carouselCardBody}>
              <div className={styles.carouselCardHead}>
                <span className={styles.carouselCardIc}>{f.icon}</span>
                <h3 className={styles.carouselCardTitle}>{f.t}</h3>
              </div>
              <p className={styles.carouselCardDesc}>{f.p}</p>
            </div>
          </div>
          );
        })}
      </div>
    </section>

    {/* ── COVER THEMES ── real data from bookCommons/coverThemes.ts (single
        source of truth, avoids this list drifting from what the editor's
        own "Thématique" tab actually offers). Only "Mariage" has real
        templates today — the other 7 themes exist as named categories in
        the editor's own code but have zero templates behind them yet, so
        they're shown as upcoming rather than implying a design that
        doesn't exist. */}
    <section className={styles.pad}>
      <div className={styles.wrap}>
        <div className={`${styles.secHead} ${styles.reveal}`}>
          <span className={styles.eyebrow}><Palette size={14} /> Thèmes</span>
          <h2 className={styles.hSec}>Chaque moment mérite son produit photo</h2>
          <p className={styles.pSec}>On vous aide à trouver ?</p>
        </div>
        <div className={`${styles.themePills} ${styles.reveal}`}>
          {COVER_THEMES.map((theme) => (
            <span
              key={theme.id}
              className={`${styles.themePill} ${theme.id !== "mariage" ? styles.themePillSoon : ""}`}
              style={{ background: theme.color, color: theme.textColor }}
            >
              {THEME_ICONS[theme.id]}
              {theme.label}
              {theme.id !== "mariage" && <span className={styles.themePillSoonBadge}>Bientôt</span>}
            </span>
          ))}
        </div>
        <div className={styles.themeShowcase}>
          {COVER_TEMPLATES.map((tpl, i) => {
            const shots = THEME_SHOWCASE_IMG[tpl.id];
            if (!shots) return null;
            return (
              <div key={tpl.id} className={`${styles.themeCard} ${styles.reveal}`} style={{ transitionDelay: `${i * 100}ms` }}>
                <img src={shots.main} alt={tpl.label} className={styles.themeCardImg} />
                <img src={shots.hover} alt="" className={`${styles.themeCardImg} ${styles.themeCardImgHover}`} />
              </div>
            );
          })}
        </div>
      </div>
    </section>

    {/* ── HOW IT WORKS ── */}
    <section className={`${styles.how} ${styles.pad}`} id="fonctionne">
      <div className={styles.wrap}>
        <div className={`${styles.secHead} ${styles.reveal}`}>
          <span className={styles.eyebrow}><ListChecks size={14} /> En 3 étapes</span>
          <h2 className={styles.hSec}>De votre téléphone à votre salon</h2>
        </div>
        {/* Horizontal 3-column grid, no image — matches design/Design
            System/app/HikayaBook Landing v3.html's "En 4 étapes" section's
            layout, collapsed from 4 steps to 3 (product choice and photo
            import folded into one). Content: "Magic Fill" renamed to
            "Smart Fill" to match the real editor's actual button
            (fill_mode.smart_fill in print.json), not the mockup's
            placeholder name. */}
        <div className={styles.steps}>
          {[
            { n: "1", icon: <ShoppingBag size={20} />, t: "Choisissez & importez", p: "Choisissez votre produit préféré et téléchargez vos plus belles photos pour commencer." },
            { n: "2", icon: <WandSparkles size={20} />, t: "Créez", p: "Smart Fill compose une première version. Vous ajustez ce qui vous plaît — ou rien." },
            { n: "3", icon: <Truck size={20} />, t: "Recevez", p: "Imprimé en Algérie, livré en 3 à 6 jours. Vous payez à la livraison." },
          ].map(({ n, icon, t, p }, i) => (
            <div key={n} className={`${styles.step} ${styles.reveal}`} style={{ transitionDelay: `${i * 100}ms` }}>
              <div className={styles.stepNum}>{icon}</div>
              <h3 className={styles.stepTitle}><span className={styles.stepNumSmall}>{n}<span className={styles.stepDot}>.</span></span> {t}</h3>
              <p className={styles.stepDesc}>{p}</p>
            </div>
          ))}
        </div>
        <div className={styles.howCta}>
          <Link to={buildLoginUrl({ bookProductId: BOOK_PRODUCT_IDS.square })} className={styles.btnDarkLg}>
            <WandSparkles size={20} /> Commencer maintenant
          </Link>
        </div>
      </div>
    </section>

    {/* ── TESTIMONIALS ── */}
    <section className={styles.pad} id="avis">
      <div className={styles.wrap}>
        <div className={`${styles.secHead} ${styles.reveal}`}>
          <span className={styles.eyebrow}><Heart size={14} /> Ils nous adorent</span>
          <div className={styles.ratingBig}>
            <span className={styles.ratingBigNum}>4,8<span className={styles.ratingBigMax}>/5</span></span>
            <div>
              <div className={styles.heroStars}>
                {[0,1,2,3,4].map(i => <Star key={i} size={18} fill="currentColor" />)}
              </div>
              <span className={styles.ratingBigSub}>Note moyenne sur plus de 12 000 avis</span>
            </div>
          </div>
          <h2 className={styles.hSec}>Des milliers de souvenirs imprimés</h2>
        </div>
        <div className={styles.quotes}>
          {[
            { cls: styles.quoteYellow, av: "linear-gradient(135deg,#B7D3EC,#9FD8B4)", name: "Amel B.", city: "Jijel", text: "« J'ai créé le livre de mariage en 20 minutes depuis mon téléphone. La qualité est incroyable et la livraison à Jijel a été rapide ! »" },
            { cls: styles.quoteMint, av: "linear-gradient(135deg,#F7C9D2,#FBE3A0)", name: "Karim M.", city: "Oran", text: "« Payer à la livraison m'a rassuré. Le livre de mon fils est magnifique, toute la famille l'adore. Je recommande à 100%. »" },
            { cls: styles.quoteBlue, av: "linear-gradient(135deg,#9FD8B4,#FBE3A0)", name: "Sara T.", city: "Alger", text: "« Enfin une app algérienne aussi simple que les apps européennes. Prix en dinars, livraison partout. Bravo Hikaya ! »" },
          ].map(({ cls, av, name, city, text }, i) => (
            <div key={name} className={`${cls} ${styles.reveal}`} style={{ transitionDelay: `${i * 100}ms` }}>
              <StarRow />
              <p className={styles.quoteText}>{text}</p>
              <div className={styles.quoteWho}>
                <span className={styles.quoteAvatar} style={{ background: av }} />
                <div>
                  <span className={styles.quoteAuthor}>{name}</span>
                  <span className={styles.quoteCity}>{city}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>

    {/* ── FAQ ── */}
    <section className={styles.pad} id="faq">
      <div className={styles.wrap}>
        <div className={`${styles.secHead} ${styles.reveal}`}>
          <span className={styles.eyebrow}><HelpCircle size={14} /> Questions fréquentes</span>
          <h2 className={styles.hSec}>Tout ce qu'il faut savoir avant de commencer</h2>
        </div>
        <div className={styles.faqList}>
          {FAQ_ITEMS.map(({ q, a }, i) => (
            <details
              key={q}
              className={`${styles.faqItem} ${styles.reveal}`}
              style={{ transitionDelay: `${Math.min(i, 5) * 80}ms` }}
            >
              <summary className={styles.faqSummary}>
                {q}
                <span className={styles.faqPlus}><Plus size={16} /></span>
              </summary>
              <p className={styles.faqAnswer}>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>

    {/* ── CTA BAND ── */}
    <section className={styles.ctaBand} id="app">
      <div className={styles.wrap}>
        <div className={styles.ctaInner}>
          <div>
            <h2 className={styles.ctaH2}>Téléchargez l'application</h2>
            <p className={styles.ctaP}>Créez votre livre photo depuis votre téléphone, en quelques minutes. Payez à la livraison, livré dans les 58 wilayas.</p>
            <div className={styles.ctaFeatures}>
              {[
                "Disponible sur iOS et Android",
                "Paiement à la livraison — zéro risque",
                "-20% sur votre premier livre avec HIKAYA20",
              ].map(f => (
                <div key={f} className={styles.ctaFeature}>
                  <span className={styles.ctaFeatureTick}><Check size={13} /></span>
                  {f}
                </div>
              ))}
            </div>
          </div>
          <div className={styles.stores}>
            <div className={styles.storeBtnWrap}>
              <a className={styles.storeBtn}>
                <div className={styles.storeBtnIconDark}><img src={appleLogoSrc} alt="Apple" width={28} height={28} /></div>
                <div className={styles.storeBtnText}>
                  <span className={styles.storeBtnSub}>Télécharger sur</span>
                  <span className={styles.storeBtnTitle}>App Store</span>
                </div>
                <div className={styles.storeBtnArrow}><Download size={16} /></div>
              </a>
            </div>
            <div className={styles.storeBtnWrap}>
              <a className={styles.storeBtn}>
                <div className={styles.storeBtnIconGreen}><img src={googlePlayLogo} alt="Google Play" width={21} height={28} /></div>
                <div className={styles.storeBtnText}>
                  <span className={styles.storeBtnSub}>Disponible sur</span>
                  <span className={styles.storeBtnTitle}>Google Play</span>
                </div>
                <div className={styles.storeBtnArrow}><Download size={16} /></div>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>

    {/* ── FOOTER ── */}
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footerCols}>
          <div>
            <Link to="/" className={styles.logo}>
              <img src={hikayaLogo} alt="" className={styles.logoImg} />
              Hikaya<span className={styles.logoAccent}></span>
            </Link>
            <p className={styles.footerAbout}>Votre studio de livres photo en ligne. Imprimé localement, livré partout en Algérie, payé à la livraison.</p>
            <div className={styles.socials}>
              <span className={`${styles.socialBtn} ${styles.socialBtnDisabled}`} role="img" aria-label="Instagram — bientôt disponible"><Camera size={18} /></span>
              <span className={`${styles.socialBtn} ${styles.socialBtnDisabled}`} role="img" aria-label="Facebook — bientôt disponible"><ThumbsUp size={18} /></span>
              <span className={`${styles.socialBtn} ${styles.socialBtnDisabled}`} role="img" aria-label="Telegram — bientôt disponible"><Send size={18} /></span>
            </div>
          </div>
          <div>
            <h4 className={styles.footerH4}>Produits</h4>
            <ul className={styles.footerList}>
              {["Livres photo", "Calendriers", "Tirages", "Cartes", "Magnets"].map(l => (
                <li key={l}><Link to="/login" className={styles.footerLink}>{l}</Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className={styles.footerH4}>Aide</h4>
            <ul className={styles.footerList}>
              {[
                { l: "Comment ça marche", href: "#fonctionne" },
                { l: "Livraison & wilayas", href: "#fonctionne" },
                { l: "Paiement", href: "#fonctionne" },
                { l: "FAQ", href: "#faq" },
                { l: "Nous contacter", href: "#faq" },
              ].map(({ l, href }) => (
                <li key={l}><a href={href} className={styles.footerLink}>{l}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className={styles.footerH4}>Société</h4>
            <ul className={styles.footerList}>
              {["À propos", "Blog", "CGV", "Confidentialité"].map(l => (
                <li key={l}>
                  <span className={`${styles.footerLink} ${styles.footerLinkDisabled}`} aria-disabled="true">
                    {l} <span className={styles.footerLinkSoon}>Bientôt</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className={styles.footerBar}>
          <span className={styles.footerCopy}>© 2026 Hikaya — Fait avec ❤️ en Algérie</span>
          <div className={styles.pays}>
            <span className={styles.pay}>Paiement à la livraison</span>
            <span className={styles.pay}>CIB</span>
            <span className={styles.pay}>Edahabia</span>
          </div>
        </div>
      </div>
    </footer>

  </div>
  );
};
