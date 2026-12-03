import { Fragment, useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useMedia } from "react-use";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Banknote, Minus, Plus, Star } from "lucide-react";
import { getShopCategory } from "@/locales/lib/shopCatalog";
import { EXTRA_PAGE_PRICE_DA } from "@/locales/lib/bookCommons";

import styles from "./ProductDetailPage.module.css";

const parseDA = (price: string): number => Number(price.replace(/[^\d]/g, ""));

// Same locale/format as ProductSummaryBar's own currentPriceDA display in
// the book editor, so the two numbers read identically.
const formatDA = (amount: number): string => `${Math.round(amount).toLocaleString("fr-DZ")} DA`;

export const ProductDetailPage = () => {
  const { t } = useTranslation(["shop"]);
  const { categoryId } = useParams<{ categoryId: string }>();
  const category = getShopCategory(categoryId);
  // Matches MainLayout's own shell breakpoint (sidebar vs. bottom nav) —
  // see its own doc — since this page renders nested under it.
  const isDesktop = useMedia("(min-width: 1024px)");

  const [pageCount, setPageCount] = useState(category?.stepper?.initial ?? 0);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPageCount(category?.stepper?.initial ?? 0);
    setActiveImageIndex(0);
  }, [category]);

  if (!category) return <Navigate to="/shop" replace />;

  const { Icon, stepper } = category;
  const galleryImages = category.images && category.images.length > 1 ? category.images : null;
  const activeImage = galleryImages?.[activeImageIndex] ?? category.image;

  const scrollToImage = (i: number) => {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth === 0) return;
    setActiveImageIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  const showPromoPrice = Boolean(category.promo && category.originalPrice);

  // `price`/`originalPrice` only cover the stepper's base page count
  // (stepper.initial) — every page picked beyond that adds EXTRA_PAGE_PRICE_DA,
  // same rate the book editor itself charges (ProductSummaryBar), so this
  // stays in sync with what the user actually gets charged there instead of
  // inventing a separate number for the shop teaser.
  const extraPages = stepper ? Math.max(0, pageCount - stepper.initial) : 0;
  const pageSurcharge = extraPages * EXTRA_PAGE_PRICE_DA;
  const displayPrice =
    pageSurcharge > 0 ? formatDA(parseDA(category.price) + pageSurcharge) : category.price;
  const displayOriginalPrice =
    pageSurcharge > 0 && category.originalPrice
      ? formatDA(parseDA(category.originalPrice) + pageSurcharge)
      : category.originalPrice;

  // The page-count stepper only applies to photo books — carry the chosen
  // count through so the book gets created with that many pages instead of
  // always defaulting to the product's base page count.
  const ctaHref =
    category.id === "photo-books" ? `/print/book?pages=${pageCount}`
    : category.id === "photo-prints" ? "/print/unit"
    : "/albums";

  const ctaButton = category.implemented ? (
    <Link to={ctaHref} className={styles.cta}>
      {category.cta}
    </Link>
  ) : (
    <button type="button" className={styles.cta} disabled>
      {category.cta}
    </button>
  );

  const buyBox = (
    <div className={styles.buyBox}>
      <div className={styles.rating}>
        <Star size={14} strokeWidth={2.5} className={styles.ratingStar} />
        {category.rating}
      </div>
      <div className={styles.price}>
        {displayPrice}
        {showPromoPrice && <s className={styles.priceOriginal}>{displayOriginalPrice}</s>}
      </div>

      {stepper && (
        <>
          <p className={styles.sectionLabel}>{stepper.label}</p>
          <div className={styles.stepper}>
            <button
              type="button"
              className={styles.stepperBtn}
              disabled={pageCount <= stepper.min}
              onClick={() => setPageCount((c) => Math.max(stepper.min, c - stepper.step))}
              aria-label={t("shop.product_detail.decrease_aria", "Decrease {{label}}", { label: stepper.label.toLowerCase() })}
            >
              <Minus size={15} />
            </button>
            <span className={styles.stepperValue}>
              {pageCount} {stepper.unit}
            </span>
            <button
              type="button"
              className={styles.stepperBtn}
              disabled={pageCount >= stepper.max}
              onClick={() => setPageCount((c) => Math.min(stepper.max, c + stepper.step))}
              aria-label={t("shop.product_detail.increase_aria", "Increase {{label}}", { label: stepper.label.toLowerCase() })}
            >
              <Plus size={15} />
            </button>
          </div>
        </>
      )}

      <div className={styles.panelCta}>
        {ctaButton}
        <div className={styles.paymentNote}>
          <Banknote size={14} /> {t("shop.product_detail.cash_on_delivery", "Cash on delivery available")}
        </div>
      </div>
    </div>
  );

  const specGroups = (
    <>
      {category.specGroups.map((group) => (
        <Fragment key={group.title}>
          <p className={styles.groupTitle}>{group.title}</p>
          <ul className={styles.specList}>
            {group.items.map((item) => (
              <li key={item} className={styles.specItem}>
                {item}
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      {category.tip && <p className={styles.tip}>{category.tip}</p>}
    </>
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/shop" className={styles.backBtn} aria-label={t("shop.product_detail.back_aria", "Back to shop")}>
          <ArrowLeft size={20} />
        </Link>
        <h1 className={styles.title}>{category.title}</h1>
      </header>

      {isDesktop ? (
        <div className={styles.desktopContent}>
          <div className={styles.gallery}>
            <div
              className={styles.galleryHero}
              style={
                activeImage
                  ? { backgroundImage: `url(${activeImage})` }
                  : { background: category.bg }
              }
            >
              {category.promo && <span className={styles.heroPromo}>{category.promo}</span>}
              {!activeImage && <Icon size={48} strokeWidth={1.5} />}
            </div>

            {galleryImages && (
              <div className={styles.thumbs}>
                {galleryImages.map((img, i) => (
                  <button
                    type="button"
                    key={img}
                    className={
                      i === activeImageIndex
                        ? `${styles.thumb} ${styles.thumb_selected}`
                        : styles.thumb
                    }
                    style={{ backgroundImage: `url(${img})` }}
                    onClick={() => setActiveImageIndex(i)}
                    aria-label={t("shop.product_detail.show_photo_aria", "Show photo {{n}}", { n: i + 1 })}
                  />
                ))}
              </div>
            )}
          </div>

          <div className={styles.panel}>
            {buyBox}
            {specGroups}
          </div>
        </div>
      ) : galleryImages ? (
        <div className={styles.content}>
          <div className={styles.carouselWrap}>
            {category.promo && <span className={styles.heroPromo}>{category.promo}</span>}
            <div className={styles.carousel} ref={carouselRef} onScroll={handleCarouselScroll}>
              {galleryImages.map((img) => (
                <div
                  key={img}
                  className={styles.carouselSlide}
                  style={{ backgroundImage: `url(${img})` }}
                />
              ))}
            </div>
            <div className={styles.dots}>
              {galleryImages.map((img, i) => (
                <button
                  type="button"
                  key={img}
                  className={
                    i === activeImageIndex ? `${styles.dot} ${styles.dot_selected}` : styles.dot
                  }
                  onClick={() => scrollToImage(i)}
                  aria-label={`Show photo ${i + 1}`}
                />
              ))}
            </div>
          </div>

          {buyBox}
          {specGroups}
        </div>
      ) : (
        <div className={styles.content}>
          <div
            className={styles.hero}
            style={
              category.image
                ? { backgroundImage: `url(${category.image})` }
                : { background: category.bg }
            }
          >
            {category.promo && <span className={styles.heroPromo}>{category.promo}</span>}
            {!category.image && <Icon size={48} strokeWidth={1.5} />}
          </div>

          {buyBox}
          {specGroups}
        </div>
      )}
    </div>
  );
};
