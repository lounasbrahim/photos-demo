import { QRCodeSVG } from "qrcode.react";
import styles from "./EditorPageLayout.module.css";

const SITE_URL = "https://hikaya.app";

/** Fixed branding footer printed on every back cover: QR code + site link. */
export const BackCoverFooter = () => (
  <div className={styles.backCoverFooter}>
    <QRCodeSVG value={SITE_URL} className={styles.backCoverQr} />
    <span className={styles.backCoverCaption}>{SITE_URL.replace("https://", "")}</span>
  </div>
);
