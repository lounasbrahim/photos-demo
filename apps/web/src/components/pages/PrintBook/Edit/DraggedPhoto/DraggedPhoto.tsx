import { useEffect, useRef } from "react";
import { useSelector } from "@xstate/react";
import { DragOverlay } from "@dnd-kit/core";
import { useBookEditorContext } from "../Context";
import { usePhotoSignedUrl } from "../../hooks/useBookEditorApi";
import styles from "./DraggedPhoto.module.css";

export const DraggedPhoto = () => {
  const { service } = useBookEditorContext();
  const draggedPhotoId = useSelector(service, (s) => s.context.activePhotoId);
  const isModeDragging = useSelector(service, (s) =>
    s.matches({ edit: "draggingPhoto" }),
  );

  // Cache the last-fetched URL so the ghost appears instantly even when
  // the tRPC query hasn't returned yet for the new photo.
  const cachedUrlRef = useRef<Record<string, string>>({});

  const { url: fetchedUrl } = usePhotoSignedUrl(draggedPhotoId ?? "", "thumb");

  const url = fetchedUrl;

  useEffect(() => {
    if (draggedPhotoId && url) {
      cachedUrlRef.current[draggedPhotoId] = url;
    }
  }, [draggedPhotoId, url]);

  const ghostUrl = (draggedPhotoId && (url ?? cachedUrlRef.current[draggedPhotoId])) || undefined;

  return (
    <DragOverlay dropAnimation={null}>
      {isModeDragging && ghostUrl && (
        <img
          className={styles.thumbnailImg}
          src={ghostUrl}
          alt=""
          draggable={false}
        />
      )}
    </DragOverlay>
  );
};
