import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { X, UserPlus, Phone as PhoneIcon, Mail, StickyNote } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";

import styles from "./AddClientModal.module.css";

type Props = {
  onClose: () => void;
};

export const AddClientModal = ({ onClose }: Props) => {
  const { t } = useTranslation("pro");
  const isMobile = useMedia("(max-width: 1023px)");
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const utils = trpc.useUtils();

  const createClient = trpc.pro.clients.create.useMutation({
    onSuccess: () => {
      utils.pro.clients.list.invalidate();
      onClose();
    },
  });

  // Mobile's bottom sheet slides out before actually unmounting — same
  // recipe as ShareBookModal (see its mobile branch) — desktop has no exit
  // animation to wait for, so it closes immediately as before.
  const handleClose = () => {
    if (createClient.isPending) return;
    if (!isMobile) {
      onClose();
      return;
    }
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(onClose, 240);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || createClient.isPending) return;
    createClient.mutate({
      name: name.trim(),
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
      notes: notes.trim() || undefined,
    });
  };

  const title = t("add_client_title", "Add client");
  const subtitle = t("add_client_sub", "Save a client to start a creation.");

  const fields = (
    <>
      <div className={styles.row2}>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t("client_name_label", "Full name")}</span>
          <input
            type="text"
            className={styles.input}
            placeholder={t("client_name_placeholder", "Client name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            required
          />
        </div>

        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t("client_phone_label", "Phone")}</span>
          <PhoneIcon size={16} strokeWidth={2} className={styles.fieldIcon} aria-hidden />
          <input
            type="tel"
            className={styles.input}
            placeholder={t("client_phone_placeholder", "Phone (optional)")}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t("client_email_label", "Email")}</span>
        <Mail size={16} strokeWidth={2} className={styles.fieldIcon} aria-hidden />
        <input
          type="email"
          className={styles.input}
          placeholder={t("client_email_placeholder", "Email (optional)")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t("client_notes_label", "Internal notes")}</span>
        <StickyNote size={16} strokeWidth={2} className={styles.fieldIcon} aria-hidden />
        <textarea
          className={styles.textarea}
          placeholder={t(
            "client_notes_placeholder",
            "Preferences, reminders…",
          )}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />
      </div>

      <button
        type="submit"
        className={styles.saveBtn}
        disabled={createClient.isPending || !name.trim()}
      >
        <UserPlus size={16} strokeWidth={2} />
        {createClient.isPending ? t("saving", "Saving...") : t("save_client", "Add client")}
      </button>
    </>
  );

  if (isMobile) {
    return createPortal(
      <>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: isClosing ? 0 : 1 }}
          transition={{ duration: 0.24, ease: "easeInOut" }}
          className={styles.mobileSheetOverlay}
          onClick={handleClose}
          aria-hidden
        />
        <motion.div
          initial={{ y: "100%", opacity: 0.95 }}
          animate={isClosing ? { y: "100%", opacity: 0.95 } : { y: 0, opacity: 1 }}
          transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
          drag="y"
          dragListener={false}
          dragControls={dragControls}
          dragConstraints={{ top: 0 }}
          dragElastic={{ top: 0, bottom: 0.5 }}
          onDragEnd={(_, info) => {
            if ((info.offset.y > 60 || info.velocity.y > 200) && !createClient.isPending) {
              handleClose();
            }
          }}
          className={styles.mobileSheet}
          role="dialog"
          aria-modal="true"
        >
          {/* dragListener={false} + starting the drag only from here —
              this form's text inputs can trigger the mobile keyboard/
              auto-scroll, which framer-motion was misreading as a
              drag-to-dismiss gesture on the whole sheet otherwise. */}
          <div
            className={styles.mobileSheetHandle}
            onPointerDown={(e) => dragControls.start(e)}
          />
          <div className={styles.mobileSheetHeader}>
            <span className={styles.mobileSheetTitle}>{title}</span>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={handleClose}
              disabled={createClient.isPending}
              aria-label={t("close", "Close")}
            >
              <X size={18} />
            </button>
          </div>
          <div className={styles.mobileSheetDivider} />

          <form className={styles.mobileForm} onSubmit={handleSubmit}>
            <p className={styles.sub}>{subtitle}</p>
            {fields}
          </form>
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div
      className={styles.backdrop}
      onClick={(e) => e.target === e.currentTarget && handleClose()}
      role="presentation"
    >
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.headerIcon}>
              <UserPlus size={18} strokeWidth={2} />
            </div>
            <h2 className={styles.title}>{title}</h2>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={handleClose}
            disabled={createClient.isPending}
            aria-label={t("close", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <form className={styles.body} onSubmit={handleSubmit}>
          <p className={styles.sub}>{subtitle}</p>
          {fields}
        </form>
      </div>
    </div>,
    document.body,
  );
};
