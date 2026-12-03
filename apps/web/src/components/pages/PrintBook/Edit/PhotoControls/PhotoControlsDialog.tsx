import { memo } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useSelector } from "@xstate/react";
import { Trash2, RefreshCw, Crop } from "lucide-react";

import { useBookEditorContext, useBookContext } from "../Context";
import { useBookPageContext } from "../Layout/PageContext";
import { usePhotoSignedUrl } from "../../hooks/useBookEditorApi";
import { FilterCirclesIcon } from "../Editor/FilterCirclesIcon";
import filterStyles from "../Editor/photoFilters.module.css";
import styles from "./PhotoControlsDialog.module.css";

const SHEET = { duration: 0.25, ease: "easeInOut" };
const SPRING_SHEET = { type: "spring", damping: 32, stiffness: 340, mass: 0.85 };

type Props = { isOpen: boolean; cancel: () => void };

export const PhotoControlsDialog = memo(({ isOpen, cancel }: Props) => {
  const { t } = useTranslation("print");
  const { service } = useBookEditorContext();
  const { bookModel } = useBookContext();
  const { page } = useBookPageContext();

  const slotInfo = useSelector(service, (s) => s.context.editSlot);
  const pagePhoto = slotInfo ? page.photos?.[slotInfo.photoIndex] : null;

  // Fetch the thumbnail URL directly — we show a simple cover preview in the
  // dialog (not the exact crop). Matching v1: the dialog shows the photo so
  // users know which one they're editing; the precise crop is visible in the
  // actual book slot.
  const { url: thumbUrl } = usePhotoSignedUrl(pagePhoto?.photoId ?? "", "medium");

  const filter: string | undefined = (pagePhoto as any)?.filter;
  const filterClass = filter?.startsWith("filter")
    ? (filterStyles as Record<string, string>)[filter]
    : undefined;
  const filterStyle = filter && !filter.startsWith("filter")
    ? { filter }
    : {};

  const items = [
    {
      icon: <Trash2 size={22} />,
      label: t("book_editor.photo_controls.remove_short", "Remove"),
      onClick: () => service.send("REMOVE_PHOTO"),
    },
    {
      icon: <RefreshCw size={22} />,
      label: t("book_editor.photo_controls.replace_short", "Replace"),
      onClick: () => service.send("REPLACE_PHOTO"),
    },
    {
      icon: <FilterCirclesIcon size={22} />,
      label: t("book_editor.photo_controls.filter_short", "Filter"),
      onClick: () =>
        slotInfo && pagePhoto &&
        service.send("ADD_FILTER", { slotInfo, photoId: pagePhoto.photoId }),
    },
    {
      icon: <Crop size={22} />,
      label: t("book_editor.photo_controls.crop_short", "Crop"),
      onClick: () =>
        slotInfo && pagePhoto &&
        service.send("CROP_PHOTO", { slotInfo, photoId: pagePhoto.photoId }),
    },
  ];

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            className={styles.backdrop}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SHEET}
            onClick={cancel}
          />

          <motion.div
            className={styles.sheet}
            initial={{ y: "100%", opacity: 0.95 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0.95 }}
            transition={SPRING_SHEET}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 60 || info.velocity.y > 200) {
                cancel();
              }
            }}
          >
            {/* Photo preview — simple object-fit:cover so max-height works correctly */}
            {pagePhoto && thumbUrl && (
              <div className={styles.photoPreview}>
                <img
                  src={thumbUrl}
                  alt=""
                  className={[styles.previewImg, filterClass].filter(Boolean).join(" ") || undefined}
                  style={filterStyle}
                />
              </div>
            )}

            <div className={styles.handle} />

            <div className={styles.toolbar}>
              {items.map((item) => (
                <button key={item.label} className={styles.toolbarBtn} onClick={item.onClick}>
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
});
PhotoControlsDialog.displayName = "PhotoControlsDialog";
