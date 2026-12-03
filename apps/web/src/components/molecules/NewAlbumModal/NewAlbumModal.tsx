import { useState, useRef, type FormEvent, type DragEvent, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { X, ArrowRight, CloudUpload } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";

import styles from "./NewAlbumModal.module.css";

type Props = {
  onClose: () => void;
};

export const NewAlbumModal = ({ onClose }: Props) => {
  const navigate = useNavigate();
  const { t } = useTranslation("albums");
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState("");
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadCount, setUploadCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createAlbum = trpc.albums.create.useMutation({
    onSuccess: (album) => {
      setAlbumId(album.id);
      setStep(2);
    },
  });

  const getUploadUrl = trpc.photos.getUploadUrl.useMutation();
  const confirmUpload = trpc.photos.confirmUpload.useMutation();
  const addPhoto = trpc.albums.addPhoto.useMutation();

  const handleCreateAlbum = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || createAlbum.isPending) return;
    createAlbum.mutate({ title: title.trim() });
  };

  const uploadFiles = async (files: File[]) => {
    if (!albumId || !files.length || uploading) return;
    const images = files.filter((f) => f.type === "image/png" || f.type === "image/jpeg");
    if (!images.length) return;

    setUploading(true);
    setTotalCount(images.length);
    setUploadCount(0);

    for (const file of images) {
      try {
        const { photoId, uploadUrl } = await getUploadUrl.mutateAsync({
          filename: file.name,
          mimeType: file.type,
        });
        await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type },
        });
        // If this exact file already exists (by content hash), the server
        // deletes the "pending" placeholder row and hands back the real,
        // existing photo instead — use its id, not the now-deleted one.
        const { photo } = await confirmUpload.mutateAsync({ photoId });
        await addPhoto.mutateAsync({ albumId, photoId: photo?.id ?? photoId });
        setUploadCount((n) => n + 1);
      } catch (err) {
        console.error("Upload failed:", file.name, err);
      }
    }

    setUploading(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    uploadFiles(Array.from(e.dataTransfer.files));
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    uploadFiles(Array.from(e.target.files ?? []));
    if (e.target) e.target.value = "";
  };

  const handleGoToAlbum = () => {
    if (albumId) navigate(`/albums/${albumId}`);
    onClose();
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !uploading) onClose();
  };

  const progressPct = totalCount > 0 ? Math.round((uploadCount / totalCount) * 100) : 0;

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        {/* Header: step indicators + close */}
        <div className={styles.modalHeader}>
          <div className={styles.steps}>
            <span className={`${styles.step} ${step >= 1 ? styles.step_active : ""}`} />
            <span className={`${styles.step} ${step >= 2 ? styles.step_active : ""}`} />
          </div>
          <button
            className={styles.closeBtn}
            onClick={onClose}
            disabled={uploading}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.body}>
          {/* ── Step 1: Album name ──────────────────────────────────── */}
          {step === 1 && (
            <form onSubmit={handleCreateAlbum}>
              <h2 className={styles.modalTitle}>New Album</h2>
              <p className={styles.modalSub}>Give your album a name to get started</p>

              <div className={styles.field}>
                <span className={styles.fieldLabel}>Album name</span>
                <input
                  type="text"
                  className={styles.input}
                  placeholder={t("album_title_placeholder", { defaultValue: "ex: Mariage d'Amine 2025" })}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                  required
                />
              </div>

              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={!title.trim() || createAlbum.isPending}
              >
                {createAlbum.isPending ? "Creating…" : "Continue"}
                <ArrowRight size={18} strokeWidth={2.5} />
              </button>
            </form>
          )}

          {/* ── Step 2: Drop photos ─────────────────────────────────── */}
          {step === 2 && (
            <>
              <h2 className={styles.modalTitle}>Add Photos</h2>
              <p className={styles.modalSub}>
                Drop your photos or browse — you can always add more later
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
                  <div className={styles.uploadProgressWrapper}>
                    <p className={styles.uploadProgress}>
                      Uploading {uploadCount} / {totalCount}
                    </p>
                    <div className={styles.uploadBar}>
                      <div
                        className={styles.uploadBarFill}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                ) : uploadCount > 0 ? (
                  <div className={styles.dropTextWrapper}>
                    <p className={styles.dropText}>
                      {uploadCount} photo{uploadCount > 1 ? "s" : ""} added
                    </p>
                    <p className={styles.dropSub}>Tap to add more</p>
                  </div>
                ) : (
                  <div className={styles.dropTextWrapper}>
                    <p className={styles.dropText}>Add photos</p>
                    <p className={styles.dropSub}>Select from your library</p>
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
                onClick={handleGoToAlbum}
                disabled={uploading}
              >
                {uploading
                  ? "Uploading…"
                  : uploadCount > 0
                    ? `Go to Album (${uploadCount} photo${uploadCount > 1 ? "s" : ""})`
                    : "Go to Album"}
                <ArrowRight size={18} strokeWidth={2.5} />
              </button>

              {!uploading && uploadCount === 0 && (
                <button className={styles.skipBtn} onClick={handleGoToAlbum}>
                  Skip for now
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
