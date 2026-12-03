import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Bell } from "lucide-react";
import { NotificationDropdown } from "../NotificationDropdown/NotificationDropdown";
import styles from "./NotificationBell.module.css";

export const NotificationBell = () => {
  const { t } = useTranslation(["common"]);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className={styles.container}>
      <button
        className={styles.iconBtn}
        aria-label={t("notifications.title", "Notifications")}
        onClick={() => setIsOpen(!isOpen)}
      >
        <Bell size={20} strokeWidth={2} />
        <span className={styles.badge} />
      </button>

      {isOpen && <NotificationDropdown onClose={() => setIsOpen(false)} />}
    </div>
  );
};
