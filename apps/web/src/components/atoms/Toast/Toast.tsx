import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { classNames } from "@hubside/ui";
import { TriangleAlert, CheckCircle2 } from "lucide-react";
import styles from "./Toast.module.css";

type Props = {
  message: string | null;
  onDismiss: () => void;
  durationMs?: number;
  /** "warning" (default) — pastel yellow, matches every existing caller. */
  variant?: "warning" | "success";
};

/** Bottom-right toast notification, site design tokens (hard outline + shadow). */
export const Toast = ({ message, onDismiss, durationMs = 3200, variant = "warning" }: Props) => {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [message, durationMs, onDismiss]);

  return createPortal(
    <AnimatePresence>
      {message && (
        <motion.div
          className={classNames(styles.toast, variant === "success" && styles.toast_success)}
          role="status"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          <span className={styles.icon}>
            {variant === "success" ? <CheckCircle2 size={16} /> : <TriangleAlert size={16} />}
          </span>
          <span className={styles.message}>{message}</span>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
