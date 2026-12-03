import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check, Gift } from "lucide-react";
import heroPhotobook from "@/assets/hero-photobook.png";
import algeriaFlag from "@/assets/algeria-flag.png";
import onboardingCustomize from "@/assets/onboarding-customize.png";
import onboardingDelivery from "@/assets/onboarding-delivery.png";
import styles from "./OnboardingPage.module.css";

interface OnboardingPageProps {
  onDone: () => void;
}

const SLIDES = [
  {
    bg: "var(--gb-pastel-mint)",
    h1Key: "onboarding.slide1.title",
    h1Default: "Vos souvenirs, enfin imprimés",
    pKey: "onboarding.slide1.text",
    pDefault: "Transformez votre pellicule en livres photo que vous tiendrez vraiment entre les mains.",
    art: "frames" as const,
  },
  {
    bg: "var(--gb-pastel-blue)",
    h1Key: "onboarding.slide2.title",
    h1Default: "Créez en quelques minutes",
    pKey: "onboarding.slide2.text",
    pDefault: "Choisissez un format, ajoutez vos photos, et notre éditeur fait la mise en page pour vous.",
    art: "wand" as const,
  },
  {
    bg: "var(--gb-pastel-pink)",
    h1Key: "onboarding.slide3.title",
    h1Default: "Livré chez vous, partout en Algérie",
    pKey: "onboarding.slide3.text",
    pDefault: "Imprimé localement. Paiement à la livraison, livraison dans les 58 wilayas.",
    art: "truck" as const,
  },
];

export const OnboardingPage = ({ onDone }: OnboardingPageProps) => {
  const { t } = useTranslation(["common"]);
  const [idx, setIdx] = useState(0);
  const slide = SLIDES[idx];
  const isLast = idx === SLIDES.length - 1;

  const next = () => {
    if (isLast) {
      onDone();
    } else {
      setIdx((i) => i + 1);
    }
  };

  return (
    <div className={styles.ob}>
      <button className={styles.skip} onClick={onDone}>
        {t("onboarding.skip", "Passer")}
      </button>

      <div className={styles.art} style={{ background: slide.bg }}>
        {slide.art === "frames" && (
          <>
            <div className={styles.heroArtAura} />

            <div className={`${styles.polaroid} ${styles.polaroid1}`}>
              <div
                className={styles.polaroidPhoto}
                style={{ background: "linear-gradient(135deg,#F6B0A2,#FBE3A0)" }}
              />
              <span className={styles.polaroidCaption}>Marriage Amine</span>
            </div>

            <div className={`${styles.polaroid} ${styles.polaroid2}`}>
              <div
                className={styles.polaroidPhoto}
                style={{ background: "linear-gradient(135deg,#B7D3EC,#F7C9D2)" }}
              />
              <span className={styles.polaroidCaption}>Famille 😀</span>
            </div>

            <div className={`${styles.polaroid} ${styles.polaroid3}`}>
              <div
                className={styles.polaroidPhoto}
                style={{ background: "linear-gradient(150deg,#9FD8B4,#F7C9D2)" }}
              />
              <span className={styles.polaroidCaption}>Été à Oran 🌅</span>
            </div>

            <div className={styles.heroPhotoWrap}>
              <img src={heroPhotobook} alt="Livre photo ouvert" className={styles.heroPhotoImg} />
            </div>

            <div className={`${styles.float} ${styles.floatBadge}`}>
              <div className={styles.floatBadgeIc}><Gift size={18} /></div>
              <div>
                <span className={styles.floatBadgeTitle}>-20%</span>
                <span className={styles.floatBadgeSub}>1er livre</span>
              </div>
            </div>

            
          </>
        )}
        {slide.art === "wand" && (
          <img src={onboardingCustomize} alt="Personnalisez votre livre" className={styles.customizeImg} />
        )}
        {slide.art === "truck" && (
          <img src={onboardingDelivery} alt="Livraison partout en Algérie" className={styles.deliveryImg} />
        )}
      </div>

      <div className={styles.body}>
        <div className={styles.dots}>
          {SLIDES.map((_, i) => (
            <i key={i} className={i === idx ? styles.dotOn : styles.dot} />
          ))}
        </div>
        <h1 className={styles.h1}>{t(slide.h1Key, slide.h1Default)}</h1>
        <p className={styles.p}>{t(slide.pKey, slide.pDefault)}</p>
        <div className={styles.nav}>
          <button className={styles.loginBtn} onClick={onDone}>
            {isLast ? t("onboarding.create_account", "Créer un compte") : t("onboarding.login", "Connexion")}
          </button>
          <button className={styles.nextBtn} onClick={next}>
            {isLast ? (
              <Check size={26} strokeWidth={2.6} />
            ) : (
              <ArrowRight size={26} strokeWidth={2.6} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
