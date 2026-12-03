import { useState, useRef, useEffect, type DragEvent, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { X, ArrowRight, CloudUpload } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";
import { Loader, Toast } from "@/components/atoms";
import { useUploadContext } from "@/components/providers";

import styles from "./UploadPhotosModal.module.css";

type Props = {
  albumId?: string; // Optional: if provided, photos are added to this album
  initialFiles?: File[]; // Files selected before opening the modal (mobile flow)
  onClose: () => void;
  onUploadComplete?: () => void;
};

export const UploadPhotosModal = ({ albumId, initialFiles, onClose, onUploadComplete }: Props) => {
  const { t } = useTranslation(["albums"]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadCount, setUploadCount] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const autoStarted = useRef(false);

  const { onUploadStart, onUploadProgress, onUploadFinish } = useUploadContext();

  const getUploadUrl = trpc.photos.getUploadUrl.useMutation();
  const confirmUpload = trpc.photos.confirmUpload.useMutation();
  const addPhotoToAlbum = trpc.albums.addPhoto.useMutation();

  const uploadFiles = async (files: File[]) => {
    const images = files.filter((f) => f.type === "image/png" || f.type === "image/jpeg");
    if (!images.length || uploading) return;

    setUploading(true);
    setUploadCount(0);
    onUploadStart();

    const codes: number[] = [];
    // A photo already in this album (re-uploading the same file, or one the
    // pro already added earlier) shouldn't silently look like a normal
    // upload — the server (albums.addPhoto) already no-ops instead of
    // duplicating it; this just surfaces that as a message, same as the
    // guest-facing shared album's duplicate toast.
    let duplicateCount = 0;

    for (const file of images) {
      try {
        onUploadProgress(file, { state: "UPLOADING", progress: 0 });

        const { photoId, uploadUrl } = await getUploadUrl.mutateAsync({
          filename: file.name,
          mimeType: file.type,
        });

        await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type },
        });

        onUploadProgress(file, { state: "UPLOADING", progress: 100 });

        // If this exact file already exists (by content hash), the server
        // deletes the "pending" placeholder row and hands back the real,
        // existing photo instead — use its id, not the now-deleted one.
        const { photo } = await confirmUpload.mutateAsync({ photoId });

        if (albumId) {
          const { alreadyInAlbum } = await addPhotoToAlbum.mutateAsync({
            albumId,
            photoId: photo?.id ?? photoId,
          });
          if (alreadyInAlbum) duplicateCount += 1;
        }

        onUploadProgress(file, { state: "FINISHED", progress: 100, code: 201 });
        codes.push(201);
        setUploadCount((n) => n + 1);
      } catch (err) {
        console.error("Upload failed:", file.name, err);
        onUploadProgress(file, { state: "FINISHED", progress: 0, code: 500 });
        codes.push(500);
      }
    }

    onUploadFinish(codes);
    setUploading(false);
    if (onUploadComplete) onUploadComplete();

    if (duplicateCount > 0) {
      setToastMessage(
        duplicateCount === 1
          ? t("upload_modal.duplicate_skipped_one", "This photo has already been added to this album.")
          : t(
              "upload_modal.duplicate_skipped_n",
              "{{count}} photos have already been added to this album.",
              { count: duplicateCount },
            ),
      );
    }
  };

  // Auto-start upload if initial files are provided (Mobile flow)
  useEffect(() => {
    if (initialFiles && initialFiles.length > 0 && !autoStarted.current) {
      autoStarted.current = true;
      uploadFiles(initialFiles);
    }
  }, [initialFiles]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    uploadFiles(Array.from(e.dataTransfer.files));
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    uploadFiles(Array.from(e.target.files ?? []));
    if (e.target) e.target.value = "";
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !uploading) onClose();
  };

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderLeft}>
            <div className={styles.uploadIconSmall}>
              <CloudUpload size={18} strokeWidth={2.5} />
            </div>
            <h2 className={styles.modalTitle}>{t("upload_modal.title", "Upload Photos")}</h2>
          </div>
          <button
            className={styles.closeBtn}
            onClick={onClose}
            disabled={uploading}
            aria-label={t("upload_modal.close_aria", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.body}>
          <p className={styles.modalSub}>
            {albumId
              ? t("upload_modal.subtitle_album", "Add photos directly to your album")
              : t("upload_modal.subtitle_library", "Add photos to your personal library")}
          </p>

          <div
            className={`${styles.dropzone} ${dragOver ? styles.dropzone_over : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => !uploading && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
          >
            <div className={styles.dropIcon}>
              <CloudUpload size={34} strokeWidth={1.6} />
            </div>

            {uploading ? (
              // Detailed count/progress now lives in the global top banner
              // (UploadProgressBanner, driven by the same UploadContext this
              // modal already reports to) — this just needs to read as busy.
              <div className={styles.dropTextWrapper}>
                <p className={styles.dropText}>{t("upload_modal.uploading", "Uploading…")}</p>
              </div>
            ) : uploadCount > 0 ? (
              <div className={styles.dropTextWrapper}>
                <p className={styles.dropText}>
                  {t("upload_modal.uploaded_count", "{{count}} photo{{suffix}} uploaded", {
                    count: uploadCount,
                    suffix: uploadCount > 1 ? "s" : "",
                  })}
                </p>
                <p className={styles.dropSub}>{t("upload_modal.tap_to_add_more", "Tap to add more")}</p>
              </div>
            ) : (
              <div className={styles.dropTextWrapper}>
                <p className={styles.dropText}>{t("upload_modal.add_photos", "Add photos")}</p>
                <p className={styles.dropSub}>{t("upload_modal.select_from_gallery", "Select from your gallery")}</p>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              multiple
              hidden
              onChange={handleFileChange}
            />
          </div>

          <button
            className={styles.primaryBtn}
            onClick={onClose}
            disabled={uploading}
          >
            {uploading
              ? t("upload_modal.uploading", "Uploading…")
              : uploadCount > 0
                ? t("upload_modal.done", "Done")
                : t("cancel", "Cancel")}
            {!uploading && <ArrowRight size={18} strokeWidth={2.5} />}
          </button>
        </div>
      </div>

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>,
    document.body,
  );
};
