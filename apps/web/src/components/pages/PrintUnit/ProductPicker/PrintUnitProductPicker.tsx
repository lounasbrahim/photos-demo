import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion } from "framer-motion";
import { ChevronLeft, Check, ArrowRight } from "lucide-react";
import { classNames } from "@hubside/ui";
import { SectionLoader, ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import { trpc } from "@/locales/lib/trpc";
import { usePrintFlowBackUrl } from "@/locales/lib/printFlowBack";
import { PAPER_FINISH_CATALOG, type PaperFinish } from "@/locales/lib/bookCommons";
import { listPrintProducts } from "../printUnitCatalog";
import image10x10 from "@/assets/10x10.png";
import image10x15 from "@/assets/10x15.png";
import image11x15 from "@/assets/11x15.png";
import image15x20 from "@/assets/15x20.png";
import image20x20 from "@/assets/20x20.png";
import image20x30 from "@/assets/20x30.png";
import imageRectoVerso from "@/assets/recto verso.png";

import styles from "./PrintUnitProductPicker.module.css";
// Reuses PrintUnitSelectPage's own header classes (.header/.backBtn/.steps/
// .title/...) rather than duplicating them — this screen is the step right
// before it in the same flow, same header shape, just no order yet.
import headerStyles from "../Select/PrintUnitSelectPage.module.css";

const albumIdFromQuery = () =>
  new URLSearchParams(window.location.search).get("albumId") ?? undefined;

// Set when a pro is creating this print project for a client (see
// CreateClientProductModal) — tagged onto the order once created so it
// shows up in the pro's client project list (PrintBookProductPicker's own
// identical clientId query param does the same for books).
const clientIdFromQuery = () =>
  new URLSearchParams(window.location.search).get("clientId") ?? undefined;

// Set when this project already has a draft order without a format yet
// (see ProService.createClientPrintDraft/ProProjectsPage's own "pending
// print" rows) — picking a format then updates that same order (via
// orders.setProduct) instead of creating a brand new one and leaving the
// original behind as an orphaned duplicate.
const orderIdFromQuery = () =>
  new URLSearchParams(window.location.search).get("orderId") ?? undefined;

// Each format's own pre-made mockup (real print, ruler + cm labels baked
// in, cream backdrop). Recto-verso gets its own dedicated composite
// instead (front photo + green "back" caption card, Recto/Verso arrow
// labels) — that's the actual point of the format, not just a bigger/
// smaller size.
export const FORMAT_IMAGES: Record<string, string> = {
  "photo-print-10x10": image10x10,
  "photo-print-10x15": image10x15,
  "photo-print-11x15": image11x15,
  "photo-print-15x20": image15x20,
  "photo-print-20x20": image20x20,
  "photo-print-20x30": image20x30,
  "photo-print-11x15-rectoverso": imageRectoVerso,
};

// Every mockup image is its own independent composition, all rendered at
// the same frame size regardless of format — nothing about the images
// themselves conveys that a 20×30 print is actually much bigger than a
// 10×15 one. Scaling each one down by sqrt(realArea / largestRealArea)
// (linear size, not area, so it doesn't shrink much faster than it
// visually should) makes the card grid itself carry that size difference
// instead of relying on the cm labels baked into each image alone.
//
// Raw sqrt(area) scaling put the smallest format (10×15) at ~50% — legible
// on its own, but small enough next to the others that it read as "broken"
// rather than "smaller by design". MIN_SCALE remaps the whole range so the
// *smallest* product lands here instead of wherever raw sqrt(area) would
// put it — relative ordering/proportions between formats are preserved,
// just compressed into a range that stays comfortably readable at every
// size.
export const MIN_SCALE = 0.72;

export function formatScale(
  widthMm: number,
  heightMm: number,
  minAreaMm2: number,
  maxAreaMm2: number,
) {
  const raw = Math.sqrt((widthMm * heightMm) / maxAreaMm2);
  const rawMin = Math.sqrt(minAreaMm2 / maxAreaMm2);
  if (rawMin >= 1) return 1;
  const normalized = (raw - rawMin) / (1 - rawMin);
  return MIN_SCALE + (1 - MIN_SCALE) * normalized;
}

export const PrintUnitProductPicker = () => {
  const { t } = useTranslation(["common", "print"]);
  const navigate = useNavigate();
  const albumId = albumIdFromQuery();
  const clientId = clientIdFromQuery();
  const existingOrderId = orderIdFromQuery();
  const backUrl = usePrintFlowBackUrl({ albumId, fallback: "/shop/photo-prints" });

  // "format" picks the print size (photo-print-10x15, ...), same as
  // before; "finish" is the new step right after it (matte/glossy, same
  // choice the book editor's own PaperFinishDialog offers, just asked once
  // up front here instead of a sidebar toggle to revisit later) — one
  // component with an internal step, not a second route, same pattern
  // PrintBookProductPicker's own shape→binding steps already use.
  const [step, setStep] = useState<"format" | "finish">("format");
  const [chosenOrderId, setChosenOrderId] = useState<string | undefined>(undefined);
  // Starts unselected — no finish is pre-chosen by default, the pro has
  // to actually tap one (which commits immediately, see handleChooseFinish
  // below, same "no separate Validate button" gesture as the format step
  // above).
  const [selectedFinish, setSelectedFinish] = useState<PaperFinish | null>(null);

  // Mobile only — same "single shared preview + radiogroup + sticky
  // Validate bar" pattern as PrintBookProductPicker's own shape/binding
  // steps: a phone-sized card can't show a format/finish's meta at a
  // readable size AND its preview together, so picking first (still
  // previewable via the shared image) then confirming reads better than
  // committing on the very first tap, unlike desktop's tap-and-advance grid.
  const isMobile = useMedia("(max-width: 1023px)");
  const [mobileFormatId, setMobileFormatId] = useState<string | null>(null);
  const [mobileFinish, setMobileFinish] = useState<PaperFinish | null>(null);

  // Format options only (7 of them, easily overflowing a phone width) get
  // PrintUnitProductEditDialog's own horizontal scroll-snap carousel
  // instead of a vertical list — same track/wheel-scroll/edge-fade
  // apparatus as that modal's own "Modifier le format" carousel, reused
  // here rather than duplicated with different values. Paper finish (2
  // options) stays a plain vertical list, same as that modal's own
  // .optionsSimpleRow for its finish step.
  const { ref: formatScrollRef, canScrollLeft, canScrollRight } = useHorizontalScrollEdges<HTMLDivElement>();
  useEffect(() => {
    if (!isMobile) return;
    const el = formatScrollRef.current;
    if (!el) return;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      el.style.scrollSnapType = "none";
      const amount = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 40 : e.deltaY * 3;
      el.scrollLeft += amount;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        el.style.scrollSnapType = "";
      }, 150);
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
      if (idleTimer) clearTimeout(idleTimer);
      el.style.scrollSnapType = "";
    };
  }, [isMobile, formatScrollRef]);

  const [submitting, setSubmitting] = useState(false);
  const { data: products, isLoading } = trpc.products.list.useQuery();
  const createOrder = trpc.orders.create.useMutation();
  const setProduct = trpc.orders.setProduct.useMutation();
  const setPaperFinish = trpc.orders.setPaperFinish.useMutation();

  // A project reopened with an orderId (see ProProjectsPage/DashboardHome's
  // own editPath) may already have picked a format on a previous visit —
  // don't make the pro choose again, skip straight to the editor instead.
  // Disabled once "finish" is reached: setProduct above has by then set
  // this same order's productId for the very first time, and this query's
  // own snapshot must never refetch mid-flow and yank the pro back to the
  // editor before they've picked a finish.
  const { data: existingOrder, isLoading: existingOrderLoading } = trpc.orders.getById.useQuery(
    { id: existingOrderId! },
    { enabled: !!existingOrderId && step === "format" },
  );
  useEffect(() => {
    if (step === "format" && existingOrder?.productId) {
      navigate(`/print/${existingOrder.id}/unit/select${albumId ? `?albumId=${albumId}` : ""}`, {
        replace: true,
      });
    }
  }, [existingOrder, albumId, navigate, step]);

  const printProducts = listPrintProducts(products);
  const finishEntries = Object.values(PAPER_FINISH_CATALOG);
  // Re-derived from mobileFormatId/mobileFinish rather than trusted as-is —
  // same reasoning as PrintBookProductPicker's own effectiveMobileShape:
  // always falls back to the first available option so the shared preview/
  // Validate button are never left pointing at nothing.
  const effectiveMobileFormatId =
    (mobileFormatId && printProducts.some((p) => p.id === mobileFormatId) ? mobileFormatId : null) ??
    printProducts[0]?.id ??
    null;
  const effectiveMobileFinish =
    (mobileFinish && finishEntries.some((f) => f.id === mobileFinish) ? mobileFinish : null) ??
    finishEntries[0]?.id ??
    null;
  const areasMm2 = printProducts.map(
    (p) => p.specs.catalog!.widthMm! * p.specs.catalog!.heightMm!,
  );
  const maxAreaMm2 = Math.max(...areasMm2);
  const minAreaMm2 = Math.min(...areasMm2);
  // 10×10 is the smallest format by area, so it would otherwise land at
  // MIN_SCALE on its own — pinned to 10×15's own computed scale instead
  // (a fixed 1.0 didn't reflect that it's still one of the smaller
  // formats, just meant to look the same size as 10×15 specifically).
  const photo10x15 = printProducts.find((p) => p.id === "photo-print-10x15")?.specs.catalog;
  const scale10x15 = photo10x15
    ? formatScale(photo10x15.widthMm!, photo10x15.heightMm!, minAreaMm2, maxAreaMm2)
    : 1;

  const handleChoose = async (productId: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const order = existingOrderId
        ? await setProduct.mutateAsync({ orderId: existingOrderId, productId })
        : await createOrder.mutateAsync({ albumId, productId, clientId });
      setChosenOrderId(order.id);
      setStep("finish");
    } catch {
      // fall through — submitting reset below either way
    } finally {
      setSubmitting(false);
    }
  };

  // Straight-to-commit click, same interaction as handleChoose above (the
  // format step) — no separate Validate button, same "tap it, done"
  // gesture as the book editor's own Cover type step. Takes the finish
  // directly (not selectedFinish) since setSelectedFinish is async —
  // reading it back in the same handler would still see the *previous*
  // value.
  const handleChooseFinish = async (finish: PaperFinish) => {
    if (submitting || !chosenOrderId) return;
    setSubmitting(true);
    try {
      await setPaperFinish.mutateAsync({ orderId: chosenOrderId, paperFinish: finish });
      navigate(`/print/${chosenOrderId}/unit/select${albumId ? `?albumId=${albumId}` : ""}`);
    } catch {
      setSubmitting(false);
    }
  };

  // existingOrderLoading and existingOrder?.productId both keep this on the
  // loader — the latter so the format grid never flashes for a moment
  // before the redirect effect above fires.
  if (isLoading || submitting || existingOrderLoading || (step === "format" && existingOrder?.productId)) {
    return <SectionLoader expanded />;
  }

  if (printProducts.length === 0) {
    return (
      <div className={styles.page}>
        <p>{t("print:unit_product_picker.no_formats", "No print formats available.")}</p>
      </div>
    );
  }

  const headerBack =
    step === "finish" ? (
      // Back within the flow (format step), not out of it — the pro
      // already has a chosen format at this point, no reason to lose it.
      <button
        type="button"
        className={headerStyles.backBtn}
        onClick={() => setStep("format")}
        aria-label={t("common:back", "Back")}
      >
        <ChevronLeft size={20} />
      </button>
    ) : (
      <Link to={backUrl} className={headerStyles.backBtn} aria-label={t("common:back", "Back")}>
        <ChevronLeft size={20} />
      </Link>
    );

  return (
    <div className={styles.page}>
      <header className={headerStyles.header}>
        {headerBack}
        <div className={headerStyles.headerContent}>
          {/* Both sub-steps (format, finish) share the same first dot —
              from the wider print flow's own perspective (Select/Crop/
              Delivery are the other three) this is still all "step 1",
              just with an extra choice inside it now. */}
          <div className={headerStyles.steps}>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={i === 0 ? `${headerStyles.stepDot} ${headerStyles.stepDot_active}` : headerStyles.stepDot}
              />
            ))}
          </div>
          <h1 className={headerStyles.title}>
            {step === "finish"
              ? t("book_paper_finish.title", "Choose your paper finish")
              : t("print:unit_product_picker.title", "Choose a format")}
          </h1>
        </div>
      </header>

      {step === "finish" ? (
        isMobile ? (
          <div className={styles.content}>
            <div className={styles.mobilePreview}>
              {/* Every finish's own preview is mounted up front rather than
                  swapped in/out — switching just translates each one to its
                  slot relative to whichever is current, same pattern as
                  PrintBookProductPicker's own mobile shape/binding preview
                  (see its comment). */}
              {finishEntries.map((entry, i) => (
                <motion.img
                  key={entry.id}
                  src={entry.previewImage}
                  alt=""
                  className={styles.mobilePreviewImg}
                  initial={false}
                  animate={{
                    y: `${(i - finishEntries.findIndex((f) => f.id === effectiveMobileFinish)) * 100}%`,
                  }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                  aria-hidden
                />
              ))}
            </div>
            <div
              className={classNames(styles.mobileOptionList, styles.mobileOptionListWithFixedBtn)}
              role="radiogroup"
              aria-label={t("print:unit_product_picker.finish", "Paper finish")}
            >
              {finishEntries.map((entry) => {
                const isActive = entry.id === effectiveMobileFinish;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    className={classNames(styles.mobileOptionCard, isActive && styles.mobileOptionCard_active)}
                    onClick={() => setMobileFinish(entry.id)}
                  >
                    <span className={styles.mobileOptionText}>
                      <span className={styles.mobileOptionLabel}>{t(entry.nameTKey, entry.nameFallback)}</span>
                      <span className={styles.mobileOptionHint}>
                        {t(entry.descriptionTKey, entry.descriptionFallback)}
                      </span>
                      <span className={styles.mobileOptionPrice}>
                        {entry.priceDeltaDA > 0
                          ? `+${entry.priceDeltaDA.toLocaleString("fr-DZ")} DA`
                          : t("book_paper_finish.included", "Included")}
                      </span>
                    </span>
                    <span
                      className={classNames(styles.mobileOptionCheck, isActive && styles.mobileOptionCheck_on)}
                      aria-hidden
                    >
                      {isActive && <Check size={12} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className={styles.mobileValidateBar}>
              <button
                type="button"
                className={styles.mobileValidateBtn}
                disabled={!effectiveMobileFinish}
                onClick={() => {
                  if (!effectiveMobileFinish) return;
                  setSelectedFinish(effectiveMobileFinish);
                  void handleChooseFinish(effectiveMobileFinish);
                }}
              >
                {t("print:book_paper_finish.validate", "Validate")}
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.content}>
            {/* .finishSection carries the shared max-width:640px/margin:0
                auto centering both the title and the cards now line up
                against — .finishCards used to have that centering on its
                own, which kept the title (still flush against .content's
                own left edge, no centering of its own) noticeably to the
                left of wherever the (centered) cards actually started. */}
            <div className={styles.finishSection}>
              <h2 className={styles.sectionLabel}>
                {t("print:unit_product_picker.finish", "Paper finish")}
              </h2>
              <div className={styles.finishCards}>
              {finishEntries.map((entry) => {
                const isSelected = selectedFinish === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={`${styles.finishCard} ${isSelected ? styles.finishCard_selected : ""}`}
                    onClick={() => {
                      setSelectedFinish(entry.id);
                      void handleChooseFinish(entry.id);
                    }}
                    aria-pressed={isSelected}
                  >
                    <div className={styles.finishPreviewFrame}>
                      <img src={entry.previewImage} alt="" className={styles.formatPreview} aria-hidden />
                      {isSelected && (
                        <span className={styles.finishSelectedBadge}>
                          <Check size={13} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <div className={styles.finishCardBody}>
                      <div className={styles.finishCardName}>{t(entry.nameTKey, entry.nameFallback)}</div>
                      <p className={styles.finishCardDesc}>{t(entry.descriptionTKey, entry.descriptionFallback)}</p>
                      <div className={styles.finishCardPrice}>
                        {entry.priceDeltaDA > 0
                          ? `+${entry.priceDeltaDA.toLocaleString("fr-DZ")} DA`
                          : t("book_paper_finish.included", "Included")}
                      </div>
                    </div>
                  </button>
                );
              })}
              </div>
            </div>
          </div>
        )
      ) : isMobile ? (
        <div className={styles.content}>
          <div className={classNames(styles.mobilePreview, styles.mobilePreview_format)}>
            {printProducts.map((product, i) => (
              <motion.img
                key={product.id}
                src={FORMAT_IMAGES[product.id] ?? image10x15}
                alt=""
                className={styles.mobilePreviewImg}
                initial={false}
                animate={{
                  y: `${(i - printProducts.findIndex((p) => p.id === effectiveMobileFormatId)) * 100}%`,
                }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                aria-hidden
              />
            ))}
          </div>
          <div className={styles.mobileFormatScrollWrap}>
            <div
              ref={formatScrollRef}
              className={styles.mobileFormatScrollArea}
              role="radiogroup"
              aria-label={t("print:unit_product_picker.formats", "Format")}
            >
              {printProducts.map((product) => {
                const catalog = product.specs.catalog!;
                const isActive = product.id === effectiveMobileFormatId;
                return (
                  <button
                    key={product.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    className={classNames(styles.mobileOptionCard, isActive && styles.mobileOptionCard_active)}
                    onClick={() => setMobileFormatId(product.id)}
                  >
                    <span className={styles.mobileOptionText}>
                      <span className={styles.mobileOptionLabel}>{catalog.shortName}</span>
                      <span className={styles.mobileOptionPrice}>
                        {t("print:unit_product_picker.from_price_prefix", "From")}{" "}
                        {catalog.priceDA.toLocaleString("fr-DZ")} DA
                      </span>
                    </span>
                    <span
                      className={classNames(styles.mobileOptionCheck, isActive && styles.mobileOptionCheck_on)}
                      aria-hidden
                    >
                      {isActive && <Check size={12} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
            <ScrollFadeEdges canScrollLeft={canScrollLeft} canScrollRight={canScrollRight} color="var(--gb-cream)" />
          </div>
          <div className={styles.mobileValidateBar}>
            <button
              type="button"
              className={styles.mobileValidateBtn}
              disabled={!effectiveMobileFormatId}
              onClick={() => effectiveMobileFormatId && handleChoose(effectiveMobileFormatId)}
            >
              {t("common:continue", "Continue")}
              <ArrowRight size={16} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.content}>
          <h2 className={styles.sectionLabel}>
            {t("print:unit_product_picker.formats", "Format")}
          </h2>
          <div className={styles.formatGrid}>
            {printProducts.map((product) => {
              const catalog = product.specs.catalog!;
              // Recto-verso's own mockup is a two-card composite (front +
              // verso side by side), not a single bordered print like the
              // others — it reads as too small at the same computed scale
              // as plain 11×15, so it gets a fixed value instead. 20×20 is
              // pinned to the same scale as the largest format (20×30), and
              // 10×10 to the same scale as 10×15 — both on purpose, rather
              // than each one's own (smaller) computed value.
              const scale = catalog.binding === "Recto-Verso"
                ? 1.09
                : product.id === "photo-print-20x20"
                  ? 1
                  : product.id === "photo-print-10x10"
                    ? scale10x15
                    : formatScale(catalog.widthMm!, catalog.heightMm!, minAreaMm2, maxAreaMm2);
              return (
                <button
                  key={product.id}
                  type="button"
                  className={styles.formatCard}
                  onClick={() => handleChoose(product.id)}
                >
                  <div className={styles.formatPreviewFrame}>
                    {catalog.badge && <span className={styles.badge}>{catalog.badge}</span>}
                    <img
                      src={FORMAT_IMAGES[product.id] ?? image10x15}
                      alt=""
                      className={styles.formatPreview}
                      style={{ transform: `scale(${scale})` }}
                      aria-hidden
                    />
                  </div>
                  <div className={styles.formatBody}>
                    <div className={styles.formatName}>{catalog.shortName}</div>
                    <div className={styles.formatMeta}>{catalog.sizeLabel}</div>
                    <div className={styles.formatPrice}>
                      <span className={styles.formatPricePrefix}>
                        {t("print:unit_product_picker.from_price_prefix", "From")}
                      </span>
                      {catalog.priceDA.toLocaleString("fr-DZ")} DA
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
