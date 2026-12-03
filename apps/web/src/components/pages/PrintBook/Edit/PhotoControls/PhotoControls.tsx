import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import { useMedia } from "react-use";
import { Crop, Trash2 } from "lucide-react";
import { useBookEditorContext } from "../Context";
import type { SlotInfo } from "../types";
import { FilterCirclesIcon } from "../Editor/FilterCirclesIcon";
import styles from "./PhotoControls.module.css";

type Props = {
  className?: string;
  openCropDialog: () => void;
  onRemoveClick: () => void;
  openFiltersDialog: () => void;
  slotInfo: SlotInfo;
};

export const PhotoControls = ({
  className,
  openCropDialog,
  onRemoveClick,
  openFiltersDialog,
  slotInfo,
}: Props) => {
  const { t } = useTranslation("print");
  const isMobile = useMedia("(max-width: 1023px)");
  const { service } = useBookEditorContext();

  const openDialog = useCallback(() => {
    service.send("EDIT_SLOT", slotInfo);
  }, [service, slotInfo]);

  if (isMobile) {
    return (
      <button
        className={classNames("on-mobile", styles.controls_mobile)}
        aria-label={t("book_editor.photo_controls.trigger", "Edit photo")}
        onClick={openDialog}
      />
    );
  }

  return (
    <section
      className={classNames("on-desktop", styles.controls_desktop, className)}
      onClick={(e) => e.stopPropagation()}
    >
      <button className={styles.btn} onClick={openCropDialog} title={t("book_editor.photo_controls.crop", "Crop")}>
        <Crop size={16} />
      </button>
      <button className={styles.btn} onClick={openFiltersDialog} title={t("book_editor.photo_controls.filter", "Filter")}>
        <FilterCirclesIcon size={16} />
      </button>
      <button className={styles.btn} onClick={onRemoveClick} title={t("book_editor.photo_controls.remove", "Remove")}>
        <Trash2 size={16} />
      </button>
    </section>
  );
};
