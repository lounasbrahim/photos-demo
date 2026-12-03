import { memo, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { X, Check } from "lucide-react";
import { classNames } from "@hubside/ui";
import { PAPER_FINISH_CATALOG, type PaperFinish } from "@/locales/lib/bookCommons";
import styles from "./PaperFinishDialog.module.css";

const FADE = { duration: 0.2 };
const SHEET_SPRING = { type: "spring", damping: 32, stiffness: 340, mass: 0.85 } as const;

type Props = {
  isOpen: boolean;
  currentFinish: PaperFinish;
  isSaving?: boolean;
  onClose: () => void;
  onValidate: (finish: PaperFinish) => void;
};

export const PaperFinishDialog = memo(
  ({ isOpen, currentFinish, isSaving, onClose, onValidate }: Props) => {
    const { t } = useTranslation("print");
    // Same "mobile" threshold as the Share/Options sheets this now matches
    // the look of — not the dialog's own previous 559px breakpoint, which
    // only applied to the old two-card layout below.
    const isMobile = useMedia("(max-width: 1023px)");
    const [selected, setSelected] = useState<PaperFinish>(currentFinish);

    // Re-sync the local selection whenever the dialog is (re)opened, so a
    // previous unsaved pick doesn't linger the next time it's shown.
    useEffect(() => {
      if (isOpen) setSelected(currentFinish);
    }, [isOpen, currentFinish]);

    if (isMobile) {
      return createPortal(
        <AnimatePresence>
          {isOpen && (
            <>
              {/* Same recipe as ShareBookModal/BookEditorToolbar's Options
                  sheet (overlay blur + spring-driven, drag-to-dismiss
                  sheet) — reached from the same family of mobile actions,
                  so it should read as part of the same system rather than
                  the centred desktop popup below. */}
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
                aria-labelledby="paper-finish-title-mobile"
              >
                <div className={styles.mobileSheetHandle} />
                <div className={styles.mobileSheetHeader}>
                  <span id="paper-finish-title-mobile" className={styles.mobileSheetTitle}>
                    {t("book_paper_finish.title", "Choose your paper finish")}
                  </span>
                  <button
                    type="button"
                    className={styles.closeBtn}
                    onClick={onClose}
                    aria-label={t("common:close", "Close")}
                  >
                    <X size={18} strokeWidth={2.5} />
                  </button>
                </div>
                <div className={styles.mobileSheetDivider} />

                {/* Same persistent-mount, translate-to-slot scroll effect as
                    PrintBookProductPicker's mobile format/cover steps —
                    every option's image stays mounted and just slides to
                    its slot relative to whichever is selected, instead of
                    a fade between two independently mounting/unmounting
                    nodes. */}
                <div className={styles.mobilePreview}>
                  {Object.values(PAPER_FINISH_CATALOG).map((entry, i) => (
                    <motion.img
                      key={entry.id}
                      src={entry.previewImage}
                      alt=""
                      className={styles.mobilePreviewImg}
                      initial={false}
                      animate={{
                        y: `${(i - Object.keys(PAPER_FINISH_CATALOG).indexOf(selected)) * 100}%`,
                      }}
                      transition={{ duration: 0.3, ease: "easeInOut" }}
                      aria-hidden
                    />
                  ))}
                </div>

                {/* Same bordered-card row look as ShareBookModal's mobile
                    permission list (.permissionMenuItem_bordered) — a
                    checkmark circle on the right instead of a segmented
                    switch, each row carrying its own name/description/
                    price, only the image above is shared between them. */}
                <div
                  className={styles.mobileOptionList}
                  role="radiogroup"
                  aria-label={t("book_paper_finish.title", "Choose your paper finish")}
                >
                  {Object.values(PAPER_FINISH_CATALOG).map((entry) => {
                    const isActive = selected === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        className={classNames(styles.mobileOptionCard, isActive && styles.mobileOptionCard_active)}
                        onClick={() => setSelected(entry.id)}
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
                              : t("book_paper_finish.included", "Included")}
                          </span>
                        </span>
                        <span
                          className={classNames(
                            styles.mobileOptionCheck,
                            isActive && styles.mobileOptionCheck_on,
                          )}
                          aria-hidden
                        >
                          {isActive && <Check size={12} strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className={styles.mobileValidateBtn}
                  disabled={isSaving}
                  onClick={() => onValidate(selected)}
                >
                  {isSaving
                    ? t("book_paper_finish.saving", "Saving…")
                    : t("book_paper_finish.validate", "Validate")}
                </button>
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
                aria-labelledby="paper-finish-title"
                onClick={(e) => e.stopPropagation()}
              >
                <div className={styles.scrollArea}>
                  <div className={styles.header}>
                    <h2 id="paper-finish-title" className={styles.title}>
                      {t("book_paper_finish.title", "Choose your paper finish")}
                    </h2>
                    <button
                      type="button"
                      className={styles.closeBtn}
                      onClick={onClose}
                      aria-label={t("common:close", "Close")}
                    >
                      <X size={18} strokeWidth={2.5} />
                    </button>
                  </div>

                  <div className={styles.cards}>
                    {(Object.values(PAPER_FINISH_CATALOG)).map((entry) => {
                      const isSelected = selected === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className={classNames(styles.card, isSelected && styles.card_selected)}
                          onClick={() => setSelected(entry.id)}
                          aria-pressed={isSelected}
                        >
                          <div className={styles.cardPreview}>
                            <img
                              src={entry.previewImage}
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
                            <div className={styles.cardName}>
                              {t(entry.nameTKey, entry.nameFallback)}
                            </div>
                            <p className={styles.cardDesc}>
                              {t(entry.descriptionTKey, entry.descriptionFallback)}
                            </p>
                            <div className={styles.cardPrice}>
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

                <div className={styles.footer}>
                  <button
                    type="button"
                    className={styles.validateBtn}
                    disabled={isSaving}
                    onClick={() => onValidate(selected)}
                  >
                    {isSaving
                      ? t("book_paper_finish.saving", "Saving…")
                      : t("book_paper_finish.validate", "Validate")}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>,
      document.body,
    );
  },
);
PaperFinishDialog.displayName = "PaperFinishDialog";
