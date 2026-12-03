import { memo, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { X, Check, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { classNames } from "@hubside/ui";
import { ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import { trpc } from "@/locales/lib/trpc";
import { PAPER_FINISH_CATALOG, type PaperFinish } from "@/locales/lib/bookCommons";
import { listPrintProducts } from "../printUnitCatalog";
import { FORMAT_IMAGES } from "../ProductPicker/PrintUnitProductPicker";
import styles from "./PrintUnitProductEditDialog.module.css";

const FADE = { duration: 0.2 };
const SHEET_SPRING = { type: "spring", damping: 32, stiffness: 340, mass: 0.85 } as const;
type Step = "format" | "finish";

type Props = {
  isOpen: boolean;
  currentProductId: string;
  currentFinish: PaperFinish;
  isSaving?: boolean;
  onClose: () => void;
  onValidate: (result: { productId: string; paperFinish: PaperFinish }) => void;
};

/** Same 2-step wizard as the book editor's own ProductEditDialog (format,
 * then paper finish, with step dots + Continue/Validate) — both steps
 * share this dialog's own one split-pane layout (preview left, options
 * list right), swapping in paper-finish data for the second step rather
 * than switching to a different (e.g. card-grid) look per step. */
export const PrintUnitProductEditDialog = memo(
  ({ isOpen, currentProductId, currentFinish, isSaving, onClose, onValidate }: Props) => {
    const { t } = useTranslation(["print", "common"]);
    const isMobile = useMedia("(max-width: 1023px)");
    const [step, setStep] = useState<Step>("format");
    const [selectedProduct, setSelectedProduct] = useState<string>(currentProductId);
    const [selectedFinish, setSelectedFinish] = useState<PaperFinish>(currentFinish);

    const { data: products } = trpc.products.list.useQuery();

    useEffect(() => {
      if (isOpen) {
        setStep("format");
        setSelectedProduct(currentProductId);
        setSelectedFinish(currentFinish);
      }
    }, [isOpen, currentProductId, currentFinish]);

    const handleValidate = () => {
      onValidate({ productId: selectedProduct, paperFinish: selectedFinish });
    };

    // A plain mouse wheel only ever produces a vertical deltaY, but this
    // carousel only scrolls horizontally (overflow-y:hidden) — without
    // this, scrolling over it with a wheel (not a trackpad's own
    // horizontal swipe) does nothing. Needs a real DOM listener with
    // passive:false, not React's own onWheel — that one's passive by
    // default since React 17, so preventDefault() inside it is silently
    // ignored and the page behind the modal scrolls instead.
    // canScrollLeft/Right (shared with every other horizontal carousel in
    // the app via this hook) drive both the edge fades and the two nav
    // arrows below — only the direction(s) that still have something to
    // scroll to, not a fixed pair/pair of fades always shown regardless
    // of scroll position.
    const { ref: scrollAreaRef, canScrollLeft, canScrollRight } = useHorizontalScrollEdges<HTMLDivElement>();
    useEffect(() => {
      const el = scrollAreaRef.current;
      if (!el) return;

      // .optionsScrollArea's own scroll-snap-type:x mandatory (below)
      // actively fights any wheel-driven scroll: confirmed directly that
      // a native smooth scrollBy silently no-ops while it's active.
      // Turning snapping off for the *duration of the gesture* sidesteps
      // that fight entirely — normal snap-to-nearest-card behavior comes
      // back once the wheel goes quiet for a moment (debounced below),
      // rather than being gone for good.
      //
      // Direct scrollLeft += (not scrollBy(..., {behavior:"smooth"})) —
      // a real wheel/trackpad gesture fires many events per second, and
      // starting a *new* smooth-scroll animation on every single one
      // cancels/restarts whichever animation was still mid-flight from
      // the previous event, which is exactly what read as jerky/stuttery
      // rather than one continuous motion (confirmed live). An instant,
      // uneased jump per event is what native page/trackpad scrolling
      // itself actually does too — the events' own high frequency during
      // a real gesture is what makes the *cumulative* motion read as
      // smooth, no animation needed on top.
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      const handleWheel = (e: WheelEvent) => {
        if (e.deltaY === 0) return;
        e.preventDefault();
        el.style.scrollSnapType = "none";
        // Raw deltaY alone barely moved this — a plain mouse wheel's own
        // per-notch delta is small (confirmed live: scrolling read as
        // "stuck"/barely nudging one card at a time), and DOM_DELTA_LINE
        // mode (some mice/OS combos, unlike a trackpad's own smooth
        // DOM_DELTA_PIXEL) reports an even tinier line-count instead of
        // pixels. Amplified into a distance that actually reads as a
        // real scroll step regardless of which mode fired.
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
      // isOpen is a real dependency, not just step: this component stays
      // mounted the whole time (its parent only toggles isOpen, see
      // PrintUnitEditorPage), so .optionsScrollArea itself only actually
      // exists in the DOM once isOpen — and step — put the format step on
      // screen. Without isOpen here, opening the dialog after having once
      // been closed never re-ran this effect (step alone doesn't change
      // when isOpen flips), leaving scrollAreaRef.current permanently null
      // from the one time this ran while still closed.
    }, [step, isOpen]);

    // Desktop-only prev/next arrows (see the JSX below, !isMobile-gated
    // same as e.g. PrintCommentsView's own identical navControls — mobile
    // already has native touch/swipe scrolling, floating arrow buttons
    // would just clutter the narrow sheet there). One step = exactly one
    // column over on .optionsScrollArea's own 2-row grid (200px card +
    // 12px gap). Reuses the same snap-toggle-then-scrollBy technique as
    // the wheel handler below — scroll-snap-type:mandatory blocks a
    // native smooth scrollBy the same way regardless of what triggered it.
    const scrollNav = (direction: -1 | 1) => {
      const el = scrollAreaRef.current;
      if (!el) return;
      el.style.scrollSnapType = "none";
      el.scrollBy({ left: direction * 212, behavior: "smooth" });
      window.setTimeout(() => {
        el.style.scrollSnapType = "";
      }, 350);
    };

    if (!products) return null;

    const printProducts = listPrintProducts(products);
    // Unlike the "Choose a format" picker (PrintUnitProductPicker's own
    // formatScale) — that one shrinks smaller formats down *relative to*
    // the others because it shows every format side by side in one grid,
    // where relative size is the whole point. This dialog only ever shows
    // one format's mockup at a time (swapped by selectedProduct, no other
    // format visible to compare against), so shrinking 10x10 down here
    // just made its own preview tiny inside a big empty pane for no
    // reason — object-fit:contain on .previewImg already fills the frame
    // on its own. Only Recto-Verso still gets a scale: not a cross-format
    // comparison, just that composite image's own internal padding
    // reading small at the default size.
    const selectedCatalog = printProducts.find((p) => p.id === selectedProduct)?.specs.catalog;
    const selectedScale = selectedCatalog?.binding === "Recto-Verso" ? 1.09 : 1;
    // Same step-dots recipe as the book editor's own ProductEditDialog —
    // one dot per step, format always "reached" (it's step 1), finish only
    // lit up once actually on it.
    const stepDots = (
      <div className={styles.steps}>
        <span className={classNames(styles.step, styles.step_active)} />
        <span className={classNames(styles.step, step === "finish" && styles.step_active)} />
      </div>
    );
    const stepTitleText =
      step === "format"
        ? t("print:editor.sidebar.edit_format", "Modifier le format")
        : t("print:book_paper_finish.title", "Choose your paper finish");

    // One header row — title/dots on the left, close on the right — used
    // as-is on both mobile and desktop now, sitting above .previewPane
    // rather than split across it (title inside the pane) and .optionsPane
    // (just the close button, floating oddly at the top of the *second*
    // block once .splitLayout became a single stacked column instead of
    // a side-by-side row).
    const header = (
      <div className={styles.header} style={{ paddingBottom: 10 }}>
        <div className={styles.headerLeftGroup}>
          <div className={styles.headerTitleGroup}>
            <h2 id="print-unit-format-edit-title" className={styles.stepTitle}>
              {stepTitleText}
            </h2>
            {stepDots}
          </div>
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label={t("common:close", "Close")}
        >
          <X size={20} strokeWidth={2.5} />
        </button>
      </div>
    );

    // Left pane's own preview image — the selected format's mockup on step
    // 1, the selected paper finish's own texture photo on step 2 (no
    // per-format scale math needed there, just a plain full-frame image).
    const previewSrc =
      step === "format"
        ? FORMAT_IMAGES[selectedProduct] ?? FORMAT_IMAGES["photo-print-10x15"]
        : PAPER_FINISH_CATALOG[selectedFinish].previewImage;
    const previewScale = step === "format" ? selectedScale : 1;

    const formatOptions = printProducts.map((product) => {
      const catalog = product.specs.catalog!;
      const isSelected = selectedProduct === product.id;
      return (
        <button
          key={product.id}
          type="button"
          className={classNames(styles.optionCard, isSelected && styles.optionCard_active)}
          onClick={() => setSelectedProduct(product.id)}
          aria-pressed={isSelected}
        >
          <div className={styles.optionText}>
            <span className={styles.optionLabel}>{catalog.shortName}</span>
            <span className={styles.optionPrice}>
              {t("print:unit_product_picker.from_price_prefix", "From")} {catalog.priceDA.toLocaleString("fr-DZ")} DA
            </span>
          </div>
          <span className={styles.optionCheck}>
            {isSelected && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
      );
    });

    const finishOptions = Object.values(PAPER_FINISH_CATALOG).map((entry) => {
      const isSelected = selectedFinish === entry.id;
      return (
        <button
          key={entry.id}
          type="button"
          className={classNames(styles.optionCard, isSelected && styles.optionCard_active)}
          onClick={() => setSelectedFinish(entry.id)}
          aria-pressed={isSelected}
        >
          <div className={styles.optionText}>
            <span className={styles.optionLabel}>{t(entry.nameTKey, entry.nameFallback)}</span>
            <span className={styles.optionPrice}>
              {entry.priceDeltaDA > 0
                ? `+${entry.priceDeltaDA.toLocaleString("fr-DZ")} DA`
                : t("book_paper_finish.included", "Included")}
            </span>
          </div>
          <span className={styles.optionCheck}>
            {isSelected && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
      );
    });

    const footerBtn =
      step === "format" ? (
        <button
          type="button"
          className={isMobile ? styles.mobileValidateBtn : styles.desktopValidateBtn}
          onClick={() => setStep("finish")}
        >
          {t("common:continue", "Continue")}
          <ArrowRight size={16} strokeWidth={2.5} />
        </button>
      ) : (
        <button
          type="button"
          className={isMobile ? styles.mobileValidateBtn : styles.desktopValidateBtn}
          disabled={isSaving}
          onClick={handleValidate}
        >
          {isSaving ? t("print:book_paper_finish.saving", "Saving…") : t("print:book_paper_finish.validate", "Validate")}
          {!isSaving && <Check size={18} strokeWidth={2.5} />}
        </button>
      );

    const body = (
      <div className={styles.splitLayout}>
        {header}
        <div className={classNames(styles.previewPane, step === "finish" && styles.previewPane_finish)}>
          <div className={styles.previewImgContainer}>
            <img
              src={previewSrc}
              alt=""
              className={styles.previewImg}
              style={{ transform: `scale(${previewScale})` }}
              aria-hidden
            />
          </div>
        </div>

        <div className={styles.optionsPane}>
          {step === "format" ? (
            <div className={styles.optionsScrollWrap}>
              <div ref={scrollAreaRef} className={styles.optionsScrollArea}>
                {formatOptions}
              </div>
              <ScrollFadeEdges canScrollLeft={canScrollLeft} canScrollRight={canScrollRight} />
              {!isMobile && canScrollLeft && (
                <button
                  type="button"
                  className={classNames(styles.navControlBtn, styles.navControlBtn_left)}
                  onClick={() => scrollNav(-1)}
                  aria-label={t("common:previous", "Previous")}
                >
                  <ChevronLeft size={20} />
                </button>
              )}
              {!isMobile && canScrollRight && (
                <button
                  type="button"
                  className={classNames(styles.navControlBtn, styles.navControlBtn_right)}
                  onClick={() => scrollNav(1)}
                  aria-label={t("common:next", "Next")}
                >
                  <ChevronRight size={20} />
                </button>
              )}
            </div>
          ) : (
            // Only 2 options (matte/glossy) — no need for the format list's
            // own horizontal scroll-snap carousel, that's built for a long,
            // overflowing list. A plain row both fit in comfortably.
            <div className={styles.optionsSimpleRow}>{finishOptions}</div>
          )}
          {footerBtn}
        </div>
      </div>
    );

    if (isMobile) {
      return createPortal(
        <AnimatePresence>
          {isOpen && (
            <>
              <motion.div
                className={styles.mobileSheetOverlay}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.24, ease: "easeInOut" }}
                onClick={onClose}
                aria-hidden
              />
              <motion.div
                className={styles.mobileSheet}
                initial={{ y: "100%", opacity: 0.95 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "100%", opacity: 0.95 }}
                transition={SHEET_SPRING}
                drag="y"
                dragConstraints={{ top: 0 }}
                dragElastic={{ top: 0, bottom: 0.5 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 60 || info.velocity.y > 200) onClose();
                }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="print-unit-format-edit-title"
              >
                <div className={styles.mobileSheetHandle} />
                {body}
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body,
      );
    }

    return createPortal(
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              className={styles.backdrop}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE}
              onClick={onClose}
            />
            <motion.div
              className={styles.backdropInner}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ ...FADE, ease: "easeOut" }}
              onClick={onClose}
            >
              <div
                className={styles.modal}
                role="dialog"
                aria-modal="true"
                aria-labelledby="print-unit-format-edit-title"
                onClick={(e) => e.stopPropagation()}
              >
                {body}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>,
      document.body,
    );
  },
);

PrintUnitProductEditDialog.displayName = "PrintUnitProductEditDialog";
