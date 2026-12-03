import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { Package, Gift, Info, ChevronRight } from "lucide-react";
import styles from "./NotificationDropdown.module.css";

type Notification = {
  id: string;
  type: "order" | "news" | "promo";
  title: string;
  description: string;
  date: string;
  read: boolean;
};

const MOCK_NOTIFICATIONS: Notification[] = [
  {
    id: "1",
    type: "order",
    title: "Order #AF42B1 Shipped!",
    description: "Your photo book is on its way to your mailbox.",
    date: "2 hours ago",
    read: false,
  },
  {
    id: "2",
    type: "promo",
    title: "Flash Sale: -20% on Prints",
    description: "Get 20% off all photo prints this weekend only.",
    date: "5 hours ago",
    read: false,
  },
  {
    id: "3",
    type: "news",
    title: "New Product: Metal Prints",
    description: "Discover our new premium metal prints for your best shots.",
    date: "1 day ago",
    read: true,
  },
  {
    id: "4",
    type: "order",
    title: "Order #BE9822 Delivered",
    description: "Your latest album was delivered successfully.",
    date: "2 days ago",
    read: true,
  },
];

const ICON_MAP = {
  order: <Package size={18} />,
  news: <Info size={18} />,
  promo: <Gift size={18} />,
};

const COLOR_MAP = {
  order: "var(--gb-pastel-blue)",
  news: "var(--gb-pastel-mint)",
  promo: "var(--gb-pastel-pink)",
};

interface NotificationDropdownProps {
  onClose: () => void;
}

export const NotificationDropdown = ({ onClose }: NotificationDropdownProps) => {
  const { t } = useTranslation(["common"]);
  // Same breakpoint the old CSS-only mobile layout used for this dropdown —
  // now driving an actual full sheet instead of just repositioning the box.
  const isMobile = useMedia("(max-width: 480px)");
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();

  // Sheet (mobile) slides out before actually unmounting — same recipe as
  // the other mobile sheets in the app (ShareBookModal, AlbumPage's "more
  // options", ...) — the anchored dropdown (desktop) has no exit animation
  // to wait for, so it still closes immediately.
  const handleClose = () => {
    if (!isMobile) {
      onClose();
      return;
    }
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, 240);
  };

  const list = (
    <div className={styles.list}>
      {MOCK_NOTIFICATIONS.map((notif) => (
        <div key={notif.id} className={styles.item}>
          <div
            className={styles.iconWrapper}
            style={{ backgroundColor: COLOR_MAP[notif.type] }}
          >
            {ICON_MAP[notif.type]}
          </div>
          <div className={styles.content}>
            <div className={styles.itemHeader}>
              <span className={styles.itemTitle}>{notif.title}</span>
              {!notif.read && <span className={styles.unreadDot} />}
            </div>
            <p className={styles.itemDescription}>{notif.description}</p>
            <span className={styles.itemDate}>{notif.date}</span>
          </div>
          <ChevronRight size={16} className={styles.chevron} />
        </div>
      ))}
    </div>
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
            if (info.offset.y > 60 || info.velocity.y > 200) handleClose();
          }}
          className={styles.mobileSheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby="notifications-title"
        >
          <div
            className={styles.mobileSheetHandle}
            onPointerDown={(e) => dragControls.start(e)}
          />
          <div className={styles.header}>
            <h3 id="notifications-title" className={styles.title}>
              {t("notifications.title", "Notifications")}
            </h3>
            <button className={styles.markReadBtn}>
              {t("notifications.mark_all_read", "Mark all as read")}
            </button>
          </div>
          {list}
          <button className={styles.viewAllBtn}>
            {t("notifications.view_all", "View all notifications")}
          </button>
        </motion.div>
      </>,
      document.body,
    );
  }

  return (
    <>
      <div className={styles.overlay} onClick={handleClose} />
      <motion.div
        className={styles.dropdown}
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
      >
        <div className={styles.header}>
          <h3 className={styles.title}>{t("notifications.title", "Notifications")}</h3>
          <button className={styles.markReadBtn}>{t("notifications.mark_all_read", "Mark all as read")}</button>
        </div>
        {list}
        <button className={styles.viewAllBtn}>{t("notifications.view_all", "View all notifications")}</button>
      </motion.div>
    </>
  );
};
