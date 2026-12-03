import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Check, TriangleAlert, X } from "lucide-react";
import { classNames } from "@hubside/ui";
import { useUploadContext } from "@/components/providers";

import styles from "./UploadProgressBanner.module.css";

/**
 * Global, top-centered upload status — driven entirely by UploadContext, so
 * it reflects an upload no matter which flow started it (album page,
 * shared-album drop, book editor's "My photos" panel, ...) without any of
 * those callers needing to render their own progress UI. Mounted once
 * inside UploadProvider itself.
 */
export const UploadProgressBanner = () => {
  const { t } = useTranslation("common");
  const { total, finished, successes } = useUploadContext();
  const [dismissed, setDismissed] = useState(false);
  const prevTotalRef = useRef(0);

  // A new batch starting (0 -> N) always re-shows the banner, even if the
  // previous one was manually dismissed.
  useEffect(() => {
    if (total > 0 && prevTotalRef.current === 0) setDismissed(false);
    prevTotalRef.current = total;
  }, [total]);

  const visible = total > 0 && !dismissed;
  const isDone = finished === total;
  const hasFailures = isDone && successes < total;

  return createPortal(
    <AnimatePresence>
      {visible && (
        <motion.div
          key="upload-progress-banner"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className={classNames(
            styles.banner,
            isDone && (hasFailures ? styles.banner_error : styles.banner_success),
          )}
          role="status"
        >
          <span className={styles.icon} aria-hidden>
            {!isDone ? (
              <Loader2 size={16} className={styles.spinner} />
            ) : hasFailures ? (
              <TriangleAlert size={16} />
            ) : (
              <Check size={16} strokeWidth={3} />
            )}
          </span>
          <span className={styles.text}>
            {!isDone
              ? t("upload_banner.uploading", "{{count}} photo{{suffix}} uploading…", {
                  count: total,
                  suffix: total > 1 ? "s" : "",
                })
              : hasFailures
                ? t("upload_banner.some_failed", "{{count}} of {{total}} photos failed to upload.", {
                    count: total - successes,
                    total,
                  })
                : t("upload_banner.success", "Your photos have been added.")}
          </span>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={() => setDismissed(true)}
            aria-label={t("upload_banner.close_aria", "Close")}
          >
            <X size={14} strokeWidth={2.5} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
