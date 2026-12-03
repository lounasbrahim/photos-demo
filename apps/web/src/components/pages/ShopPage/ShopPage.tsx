import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Gift } from "lucide-react";
import { PageHeader } from "@/components/molecules";
import { SHOP_CATEGORIES } from "@/locales/lib/shopCatalog";
import heroImage from "@/assets/Gemini_Generated_Image_89i04w89i04w89i0.png";

import styles from "./ShopPage.module.css";

export const ShopPage = () => {
  const { t } = useTranslation("shop");

  return (
    <>
      <PageHeader
        title={t("title", "Shop")}
        subtitle={t("subtitle", "Everything for your memories")}
        showNotificationBell
      />

      <div className={styles.content}>
        <div className={styles.hero} style={{ backgroundImage: `url(${heroImage})` }}>
          <span className={styles.heroTag}>{t("hero.tag", "Special offer")}</span>
          <div className={styles.heroTitle}>
            {t("hero.title", "-20% on your first photo book")}
          </div>
          <div className={styles.heroText}>
            {t("hero.text", "Code HIKAYA20 · cash on delivery, all over Algeria")}
          </div>
        </div>

        <p className={styles.sectionTitle}>{t("section_title", "Our products")}</p>

        <div className={styles.grid}>
          {SHOP_CATEGORIES.map(({ id, title, fromPrice, Icon, bg, image, tag }) => (
            <Link to={`/shop/${id}`} key={id} className={styles.card}>
              <div
                className={styles.cardCover}
                style={
                  image
                    ? { backgroundImage: `url(${image})` }
                    : { background: bg }
                }
              >
                {tag === "popular" && (
                  <span className={styles.cardTag}>
                    <Gift size={12} strokeWidth={2.5} />
                    {t("popular", "Popular")}
                  </span>
                )}
                {!image && (
                  <div className={styles.cardIcon}>
                    <Icon strokeWidth={1.75} />
                  </div>
                )}
                <div className={styles.cardOverlay}>
                  <div className={styles.cardTitle}>{title}</div>
                  <div className={styles.cardPrice}>
                    {t("from", "from")} <b>{fromPrice}</b>
                  </div>
                </div>
              </div>
              <div className={styles.cardBelow}>
                <div className={styles.cardTitle}>{title}</div>
                <div className={styles.cardPrice}>
                  {t("from", "from")} <b>{fromPrice}</b>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
};
