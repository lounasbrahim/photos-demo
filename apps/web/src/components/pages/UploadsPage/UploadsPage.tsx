import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import { Loader, SectionLoader } from "@/components/atoms";
import { EmptyPage, PageHeader, UploadPhotosModal } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";

import styles from "./UploadsPage.module.css";

export const UploadsPage = () => {
  const { t } = useTranslation("uploads");
  const utils = trpc.useUtils();
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [mobileFiles, setMobileFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: photos, isLoading } = trpc.photos.list.useQuery(undefined, {
    refetchInterval: 3000,
  });

  const deletePhoto = trpc.photos.delete.useMutation({
    onSuccess: () => utils.photos.list.invalidate(),
  });

  const handleMobileFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) {
      setMobileFiles(files);
      setIsUploadModalOpen(true);
    }
    if (e.target) e.target.value = "";
  };

  const handleUploadClick = () => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile && fileInputRef.current) {
      fileInputRef.current.click();
    } else {
      setMobileFiles([]);
      setIsUploadModalOpen(true);
    }
  };

  return (
    <>
      <PageHeader
        title={t("title", "My Photos")}
        showNotificationBell
        subtitle={
          photos && photos.length > 0
            ? t("n_photos", {
                count: photos.length,
                defaultValue: "{{count}} photos",
              })
            : undefined
        }
      >
        <button 
          className={styles.uploadBtn}
          onClick={handleUploadClick}
        >
          {t("upload", "Upload")}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg"
          multiple
          hidden
          onChange={handleMobileFileChange}
        />
      </PageHeader>

      <div className={styles.content}>
        {isLoading ? (
          <SectionLoader />
        ) : !photos || photos.length === 0 ? (
          <EmptyPage
            title={t("empty", "No photos yet. Upload your first photo!")}
            className={styles.empty}
          />
        ) : (
          <ul className={styles.grid}>
            {photos.map((photo) => (
              <li key={photo.id} className={styles.photoCard}>
                <PhotoThumb photo={photo} />
                <div className={styles.photoOverlay}>
                  <button
                    className={styles.deleteBtn}
                    onClick={() => deletePhoto.mutate({ id: photo.id })}
                    disabled={deletePhoto.isPending}
                    aria-label={t("delete_photo", "Delete photo")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {isUploadModalOpen && (
        <UploadPhotosModal 
          initialFiles={mobileFiles}
          onClose={() => {
            setIsUploadModalOpen(false);
            setMobileFiles([]);
          }}
          onUploadComplete={() => utils.photos.list.invalidate()}
        />
      )}
    </>
  );
};

function PhotoThumb({ photo }: { photo: any }) {
  const isPending = photo.storagePath === "pending";

  const { data } = trpc.photos.getSignedUrl.useQuery(
    { photoId: photo.id, size: "thumb" },
    { enabled: !isPending }
  );

  if (isPending) {
    return (
      <div className={styles.photoPlaceholder} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader />
      </div>
    );
  }

  return data?.url ? (
    <img src={data.url} alt="" className={styles.photoImg} loading="lazy" decoding="async" />
  ) : (
    <div className={styles.photoPlaceholder} />
  );
}
