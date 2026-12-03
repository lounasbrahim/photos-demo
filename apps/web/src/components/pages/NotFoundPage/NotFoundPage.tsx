import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import styles from "./NotFoundPage.module.css";

export const NotFoundPage = () => {
  const { t } = useTranslation("common");

  return (
    <div className={styles.container}>
      <p className={styles.code}>404</p>
      <h1 className={styles.message}>{t("not_found", "Page not found")}</h1>
      <Link to="/albums" className={styles.link}>
        {t("go_home", "Go to Albums")}
      </Link>
    </div>
  );
};
