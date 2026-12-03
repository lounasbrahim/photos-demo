import { memo, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { X, Check, ArrowRight } from "lucide-react";
import { classNames } from "@hubside/ui";
import { PAPER_FINISH_CATALOG, type PaperFinish } from "@/locales/lib/bookCommons";
import {
  getBookCatalogEntry,
  bindingOf,
  siblingProductId,
  type Binding,
} from "@/locales/lib/bookCommons/bookProductCatalog";
import coverSoupleImage from "@/assets/cover souple.png";
import coverRigideImage from "@/assets/cover rigide.png";
import styles from "./PaperFinishDialog.module.css";

const FADE = { duration: 0.2 };
const SHEET_SPRING = { type: "spring", damping: 32, stiffness: 340, mass: 0.85 } as const;
const BINDINGS: Binding[] = ["rigide", "souple"];
type Step = "finish" | "cover";

type Props = {
  isOpen: boolean;
  currentFinish: PaperFinish;
  /** Current book's product id — its shape (square/portrait) is locked and
   * never shown here, only its binding (hardcover/softcover) half. */
  currentProductId: string;
  isSaving?: boolean;
  onClose: () => void;
  onValidate: (result: { paperFinish: PaperFinish; productId: string }) => void;
};

/** Same "Choose your paper finish" sheet/modal, extended into a 2-step
 * wizard (paper finish, then cover type) — same step-dots recipe as
 * NewAlbumModal — instead of plain PaperFinishDialog's single step. This is
 * what ProductSummaryBar's Edit button opens on an already-created book,
 * letting the owner change paper finish and binding together. Format/shape
 * stays fixed post-creation (pages are laid out against it), so it's never
 * offered here — see BooksService.setProduct on the server. */
export const ProductEditDialog = memo(
  ({ isOpen, currentFinish, currentProductId, isSaving, onClose, onValidate }: Props) => {
    const { t } = useTranslation(["print", "common"]);
    const isMobile = useMedia("(max-width: 1023px)");
    const [step, setStep] = useState<Step>("finish");
    const [selectedFinish, setSelectedFinish] = useState<PaperFinish>(currentFinish);
    const [selectedBinding, setSelectedBinding] = useState<Binding>(bindingOf(currentProductId));

    useEffect(() => {
      if (isOpen) {
        setStep("finish");
        setSelectedFinish(currentFinish);
        setSelectedBinding(bindingOf(currentProductId));
      }
    }, [isOpen, currentFinish, currentProductId]);

    const bindingMeta: Record<Binding, { name: string; description: string; previewImage: string }> = {
      rigide: {
        name: t("print:book_product_picker.binding_rigide_name", "Hardcover"),
        description: t(
          "print:book_product_picker.binding_rigide_desc",
          "Thick, rigid spine — like a traditional bound book.",
        ),
        previewImage: coverRigideImage,
      },
      souple: {
        name: t("print:book_product_picker.binding_souple_name", "Softcover"),
        description: t(
          "print:book_product_picker.binding_souple_desc",
          "Flexible, lightweight cover with no rigid spine.",
        ),
        previewImage: coverSoupleImage,
      },
    };

    const handleValidate = () => {
      onValidate({
        paperFinish: selectedFinish,
        productId: siblingProductId(currentProductId, selectedBinding),
      });
    };

    const stepTitleText =
      step === "finish"
        ? t("print:book_paper_finish.title", "Choose your paper finish")
        : t("print:book_product_picker.step_binding_title", "Choose a cover");

    const header = (
      <div className={isMobile ? styles.mobileSheetHeader : styles.header}>
        <div className={styles.headerLeftGroup}>
          <div className={styles.headerTitleGroup}>
            <h2
              id={isMobile ? "product-edit-title-mobile" : "product-edit-title"}
              className={styles.stepTitle}
            >
              {stepTitleText}
            </h2>
            <div className={styles.steps}>
              <span className={classNames(styles.step, styles.step_active)} />
              <span className={classNames(styles.step, step === "cover" && styles.step_active)} />
            </div>
          </div>
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label={t("common:close", "Close")}
        >
          <X size={18} strokeWidth={2.5} />
        </button>
      </div>
    );

    const finishStepBody = (
      <>
        <div className={styles.mobilePreview}>
          {Object.values(PAPER_FINISH_CATALOG).map((entry, i) => (
            <motion.img
              key={entry.id}
              src={entry.previewImage}
              alt=""
              className={styles.mobilePreviewImg}
              initial={false}
              animate={{
                y: `${(i - Object.keys(PAPER_FINISH_CATALOG).indexOf(selectedFinish)) * 100}%`,
              }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
              aria-hidden
            />
          ))}
        </div>
        <div
          className={styles.mobileOptionList}
          role="radiogroup"
          aria-label={t("print:book_paper_finish.title", "Choose your paper finish")}
        >
          {Object.values(PAPER_FINISH_CATALOG).map((entry) => {
            const isActive = selectedFinish === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                className={classNames(styles.mobileOptionCard, isActive && styles.mobileOptionCard_active)}
                onClick={() => setSelectedFinish(entry.id)}
              >
                <span className={styles.mobileOptionText}>
                  <span className={styles.mobileOptionLabel}>
                    {t(entry.nameTKey, entry.nameFallback)}
                  </span>
                  <span className={styles.mobileOptionHint}>
                    {t(entry.descriptionTKey, entry.descriptionFallback)}
                  </span>
                  <span className={styles.mobileOptionPrice}>
                    {entry.priceDeltaDA > 0
                      ? `+${entry.priceDeltaDA.toLocaleString("fr-DZ")} DA`
                      : t("print:book_paper_finish.included", "Included")}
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
      </>
    );

    const coverStepBody = (
      <>
        <div className={styles.mobilePreview}>
          {BINDINGS.map((binding, i) => (
            <motion.img
              key={binding}
              src={bindingMeta[binding].previewImage}
              alt=""
              className={styles.mobilePreviewImg}
              initial={false}
              animate={{ y: `${(i - BINDINGS.indexOf(selectedBinding)) * 100}%` }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
              aria-hidden
            />
          ))}
        </div>
        <div
          className={styles.mobileOptionList}
          role="radiogroup"
          aria-label={t("print:book_product_picker.step_binding_label", "Cover type")}
        >
          {BINDINGS.map((binding) => {
            const isActive = binding === selectedBinding;
            const product = getBookCatalogEntry(siblingProductId(currentProductId, binding));
            return (
              <button
                key={binding}
                type="button"
                role="radio"
                aria-checked={isActive}
                className={classNames(styles.mobileOptionCard, isActive && styles.mobileOptionCard_active)}
                onClick={() => setSelectedBinding(binding)}
              >
                <span className={styles.mobileOptionText}>
                  <span className={styles.mobileOptionLabel}>{bindingMeta[binding].name}</span>
                  <span className={styles.mobileOptionHint}>{bindingMeta[binding].description}</span>
                  {product && (
                    <span className={styles.mobileOptionPrice}>
                      {product.priceDA.toLocaleString("fr-DZ")} DA
                    </span>
                  )}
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
      </>
    );

    const footerBtn =
      step === "finish" ? (
        <button
          type="button"
          className={isMobile ? styles.mobileValidateBtn : styles.validateBtn}
          onClick={() => setStep("cover")}
        >
          {t("common:continue", "Continue")}
          <ArrowRight size={16} strokeWidth={2.5} />
        </button>
      ) : (
        <button
          type="button"
          className={isMobile ? styles.mobileValidateBtn : styles.validateBtn}
          disabled={isSaving}
          onClick={handleValidate}
        >
          {isSaving ? t("print:book_paper_finish.saving", "Saving…") : t("print:book_paper_finish.validate", "Validate")}
          {!isSaving && <Check size={16} strokeWidth={2.5} />}
        </button>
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
                aria-labelledby="product-edit-title-mobile"
              >
                <div className={styles.mobileSheetHandle} />
                {header}
                <div className={styles.mobileSheetDivider} />

                {step === "finish" ? finishStepBody : coverStepBody}

                {footerBtn}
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
                aria-labelledby="product-edit-title"
                onClick={(e) => e.stopPropagation()}
              >
                <div className={styles.scrollArea}>
                  {header}
                  <div className={styles.cards}>
                    {step === "finish"
                      ? Object.values(PAPER_FINISH_CATALOG).map((entry) => {
                          const isSelected = selectedFinish === entry.id;
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              className={classNames(styles.card, isSelected && styles.card_selected)}
                              onClick={() => setSelectedFinish(entry.id)}
                              aria-pressed={isSelected}
                            >
                              <div className={styles.cardPreview}>
                                <img src={entry.previewImage} alt="" className={styles.cardImg} aria-hidden />
                                {isSelected && (
                                  <span className={styles.selectedBadge}>
                                    <Check size={13} strokeWidth={3} />
                                  </span>
                                )}
                              </div>
                              <div className={styles.cardBody}>
                                <div className={styles.cardName}>
                                  {t(entry.nameTKey, entry.nameFallback)}
                                </div>
                                <p className={styles.cardDesc}>
                                  {t(entry.descriptionTKey, entry.descriptionFallback)}
                                </p>
                                <div className={styles.cardPrice}>
                                  {entry.priceDeltaDA > 0
                                    ? `+${entry.priceDeltaDA.toLocaleString("fr-DZ")} DA`
                                    : t("print:book_paper_finish.included", "Included")}
                                </div>
                              </div>
                            </button>
                          );
                        })
                      : BINDINGS.map((binding) => {
                          const isSelected = selectedBinding === binding;
                          const product = getBookCatalogEntry(siblingProductId(currentProductId, binding));
                          return (
                            <button
                              key={binding}
                              type="button"
                              className={classNames(styles.card, isSelected && styles.card_selected)}
                              onClick={() => setSelectedBinding(binding)}
                              aria-pressed={isSelected}
                            >
                              <div className={styles.cardPreview}>
                                <img
                                  src={bindingMeta[binding].previewImage}
                                  alt=""
                                  className={styles.cardImg}
                                  aria-hidden
                                />
                                {isSelected && (
                                  <span className={styles.selectedBadge}>
                                    <Check size={13} strokeWidth={3} />
                                  </span>
                                )}
                              </div>
                              <div className={styles.cardBody}>
                                <div className={styles.cardName}>{bindingMeta[binding].name}</div>
                                <p className={styles.cardDesc}>{bindingMeta[binding].description}</p>
                                {product && (
                                  <div className={styles.cardPrice}>
                                    {product.priceDA.toLocaleString("fr-DZ")} DA
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                  </div>
                </div>

                <div className={styles.footer}>{footerBtn}</div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>,
      document.body,
    );
  },
);
ProductEditDialog.displayName = "ProductEditDialog";
