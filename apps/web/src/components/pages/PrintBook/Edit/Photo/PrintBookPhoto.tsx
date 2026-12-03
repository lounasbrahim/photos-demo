import { useDroppable } from "@dnd-kit/core";
import { classNames } from "@hubside/ui";
import { useTranslation } from "react-i18next";
import { ImagePlus, TriangleAlert } from "lucide-react";
import { useSelector } from "@xstate/react";
import { useMedia } from "react-use";
import type { GenericBookPage } from "@/locales/lib/bookCommons";
import type { CropInfo } from "@/locales/lib/bookCommons";
import { getPhotoResolutionLevel, getEffectivePhotoDimensions } from "@/locales/lib/bookCommons";
import { useBookContext, useBookEditorContext, useBookActions } from "../Context";
import { useBookEditorUI } from "../BookEditorUIContext";
import { CroppedPhotoInBook } from "../CroppedPhotoInBook";
import { PhotoControls } from "../PhotoControls/PhotoControls";
import { BookEditorMode } from "../types";
import { matchLayoutMode } from "../Context/bookEditorMachine.hooks";
import { useSlot } from "../PageLayout/PageLayout.hooks";
import type { SlotInfo } from "../types";
import styles from "./PrintBookPhoto.module.css";

type Props = {
  page: GenericBookPage;
  slotInfo: SlotInfo;
  pageWidthFraction: number;
  slotSizeMm: { width: number; height: number };
  mask?: "circle" | "square" | "heart" | "rounded";
};

export const PrintBookPhoto = ({ page, slotInfo, pageWidthFraction, slotSizeMm, mask = "square" }: Props) => {
  const { t } = useTranslation("print");
  const { bookModel, photosById } = useBookContext();
  const { service } = useBookEditorContext();
  const { setPagePhotos } = useBookActions();
  const { selectedSlot, setSelectedSlot } = useBookEditorUI();
  const isMobile = useMedia("(max-width: 1023px)");
  const { pageIndex, photoIndex } = slotInfo;
  const isSlotSelected =
    selectedSlot?.pageIndex === pageIndex && selectedSlot?.photoIndex === photoIndex;

  const { isModeEditOrSlotEdit, isModeEditPage, isSlotBeingEdited, isDisappearing } =
    useSlot({ service, slotInfo });

  const { isMessageHidden, isEditModeActive, isSort } = useSelector(
    service,
    (state) => ({
      isMessageHidden:
        state.matches(BookEditorMode.PREVIEW) || state.matches(BookEditorMode.SORT),
      isEditModeActive:
        !isMobile && state.matches({ [BookEditorMode.EDIT_LAYOUT]: "idle" }),
      isSort: state.matches(BookEditorMode.SORT),
    }),
  );

  const { isOver, setNodeRef } = useDroppable({
    id: `page ${pageIndex} slot ${photoIndex}`,
    disabled: !isModeEditOrSlotEdit || isMobile,
    data: { pageIndex, photoIndex, accepts: "photo", page },
  });

  const pagePhoto = page.photos?.[photoIndex];
  // photosById lookup is used for auto-crop only; the image itself is fetched
  // directly by photoId in CroppedPhotoInBook — don't gate rendering on it.
  const photoInAlbum = pagePhoto ? photosById[pagePhoto.photoId] : undefined;

  const effectivePhotoDimensions = photoInAlbum?.metadata?.width && photoInAlbum?.metadata?.height
    ? getEffectivePhotoDimensions(
        photoInAlbum.metadata.width,
        photoInAlbum.metadata.height,
        pagePhoto?.cropInfo as CropInfo | undefined,
      )
    : undefined;

  const resolutionLevel = pagePhoto?.photoId && effectivePhotoDimensions
    ? getPhotoResolutionLevel(
        effectivePhotoDimensions.width,
        effectivePhotoDimensions.height,
        slotSizeMm.width,
        slotSizeMm.height,
      )
    : "ok";

  const awaitPhoto = () => service.send("WAIT_FOR_PHOTO", slotInfo);
  const openCropDialog = () => {
    if (pagePhoto) service.send("CROP_PHOTO", { slotInfo, photoId: pagePhoto.photoId });
  };
  const openFiltersDialog = () => {
    if (pagePhoto) service.send("ADD_FILTER", { slotInfo, photoId: pagePhoto.photoId });
  };
  const removePhoto = () => {
    const newPhotos = [...(page.photos ?? [])];
    newPhotos[photoIndex] = null;
    setPagePhotos(pageIndex, newPhotos);
  };

  const message = isMessageHidden ? null : (
    <div className={classNames(styles.message, pageWidthFraction >= 1 && styles.message_withGap)}>
      <ImagePlus size={28} className={styles.icon} />
      {!isEditModeActive && !isMobile && (
        <span style={{color : "#6b6b6b"}} >{t("book_step_selection.photo_slot.add_photo_desktop", "Drop a photo here")}</span>
      )}
      <button className={classNames("on-mobile", styles.awaitPhotoButton)} onClick={awaitPhoto}>
      </button>
    </div>
  );

  return (
    <div
      className={classNames(
        styles.photo,
        isOver && styles.dragOver,
        !isModeEditOrSlotEdit && styles.dropDisabled,
        mask === "circle" && styles.mask_circle,
        mask === "heart" && styles.mask_heart,
        mask === "rounded" && styles.mask_rounded,
      )}
      ref={setNodeRef}
      aria-label={t("book_step_selection.photo_slot.label", "Photo slot {{number}}", { number: photoIndex + 1 })}
      onClick={() => {
        if (isSort) return;
        setSelectedSlot(slotInfo);
        if (isEditModeActive) {
          service.send("CANCEL_EDIT_LAYOUT_MODE");
        } else if (!isMobile && !pagePhoto?.photoId && isModeEditOrSlotEdit) {
          awaitPhoto();
        }
      }}
    >
      {pagePhoto?.photoId ? (
        <>
          <CroppedPhotoInBook
            photoId={pagePhoto.photoId}
            cropInfo={pagePhoto.cropInfo as CropInfo | undefined}
            filter={(pagePhoto as any).filter}
            size="medium"
            naturalWidth={photoInAlbum?.metadata?.width}
            naturalHeight={photoInAlbum?.metadata?.height}
            cardRatio={slotSizeMm.width / slotSizeMm.height}
          />
          {resolutionLevel !== "ok" && (
            <div
              className={classNames(
                styles.resolutionBadge,
                resolutionLevel === "critical" && styles.resolutionBadge_critical,
              )}
              title={
                resolutionLevel === "critical"
                  ? "Photo trop petite — sera floue à l'impression"
                  : "Photo petite — peut paraître floue à l'impression"
              }
            >
              <TriangleAlert size={15} />
            </div>
          )}
          {(isModeEditOrSlotEdit || isModeEditPage) && (
            <PhotoControls
              className={styles.controls}
              onRemoveClick={removePhoto}
              openCropDialog={openCropDialog}
              openFiltersDialog={openFiltersDialog}
              slotInfo={slotInfo}
            />
          )}
        </>
      ) : (
        message
      )}
      {isSlotSelected && !isSort && <div className={styles.slotSelectedBorder} aria-hidden="true" />}
    </div>
  );
};
