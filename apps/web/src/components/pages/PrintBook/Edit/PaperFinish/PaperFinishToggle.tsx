import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import { PAPER_FINISH_CATALOG, type PaperFinish } from "@/locales/lib/bookCommons";
import styles from "./PaperFinishToggle.module.css";

type Props = {
  currentFinish: PaperFinish;
  /** Clicking either segment opens the full paper finish picker — the actual
   * choice always happens (and gets validated) there, not inline. */
  onOpen: () => void;
  disabled?: boolean;
};

export const PaperFinishToggle = ({ currentFinish, onOpen, disabled }: Props) => {
  const { t } = useTranslation("print");

  return (
    <div className={styles.toggle} role="radiogroup" aria-label={t("book_paper_finish.title", "Choose your paper finish")}>
      {Object.values(PAPER_FINISH_CATALOG).map((entry) => {
        const isActive = currentFinish === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            role="radio"
            aria-checked={isActive}
            disabled={disabled}
            className={classNames(styles.toggleBtn, isActive && styles.toggleBtn_active)}
            onClick={onOpen}
          >
            {t(entry.nameTKey, entry.nameFallback)}
          </button>
        );
      })}
    </div>
  );
};
