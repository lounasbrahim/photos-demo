import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Lock } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";
import { SectionLoader, Illustrations } from "@/components/atoms";
import { usePrintFlowBackUrl } from "@/locales/lib/printFlowBack";
import { usePrintUnitProduct } from "../hooks/usePrintUnitProduct";
import { type EditorItemMeta } from "../hooks/useSessionStorage";
import { PrintFrameVisual, TextCardContent } from "../Editor/PrintUnitEditorPage";
import gridStyles from "../Editor/PrintUnitEditorPage.module.css";

import selectStyles from "./PrintUnitSelectPage.module.css";
import styles from "./PrintUnitLockedView.module.css";

/**
 * Read-only stand-in for PrintUnitEditorPage, shown once the order's status
 * is anything but CREATING (mirrors the photo book editor's locked/preview
 * mode) — the editor/delivery flow this page normally drives is blocked
 * server-side once submitted (see OrdersService.setShipTo/confirm,
 * printInfo.setMany), so there's nothing left to do here but view the
 * prints that were ordered.
 *
 * Each card replays the exact same border/polaroid/text rendering
 * PrintItemCard uses (via the shared PrintFrameVisual/TextCardContent —
 * see their own doc comments), just without any of the interactive bits:
 * no crop/filter/layout dialogs, no delete/quantity controls, no sidebar.
 * This used to render each print as a plain, un-cropped square thumbnail
 * (LockedPhotoCell, ignoring layoutType/borderWidthMm/cropInfo entirely),
 * which meant a bordered or polaroid print looked nothing like what was
 * actually ordered (and actually printed) once the order was submitted —
 * confirmed against pro/projects, where a submitted photo-print project's
 * "preview" showed bare uncropped squares while a submitted book project's
 * own preview already looked exactly like its live editor.
 */
export const PrintUnitLockedView = ({
  orderId,
  albumId,
}: {
  orderId: string;
  albumId?: string;
}) => {
  const { t } = useTranslation(["common", "print"]);
  const backUrl = usePrintFlowBackUrl({ orderId, albumId, fallback: "/orders" });
  const { data: printInfo, isLoading } = trpc.printInfo.get.useQuery({ orderId });
  const { widthMm, heightMm, isSquare, aspectRatio, isLoading: productLoading } =
    usePrintUnitProduct(orderId);

  const items = printInfo?.items ?? [];

  // selectStyles.page's own background is plain white — shared with
  // PrintUnitProductPicker, which still wants that, so it isn't changed at
  // the class level. This view's own grid (PrintUnitEditorPage.module.css's
  // .grid) paints cream but only across its own content height, so a short
  // order (few prints, one row) left white showing below it instead of
  // cream continuing down to fill the viewport — an inline override here
  // (guaranteed to win over the shared class regardless of CSS bundling
  // order, unlike stacking a second same-specificity class would be) fixes
  // that without touching the picker's own look.
  return (
    <div className={selectStyles.page} style={{ background: "var(--gb-cream)" }}>
      <header className={selectStyles.header}>
        <Link
          to={backUrl}
          className={selectStyles.backBtn}
          aria-label={t("common:back", "Back")}
        >
          <ArrowLeft size={20} />
        </Link>
        <div className={selectStyles.headerContent}>
          <h1 className={selectStyles.title}>
            {t("print:step_selection.locked_title", "Photo prints")}
          </h1>
        </div>
      </header>

      <div className={styles.lockedBanner} role="status">
        <div className={styles.lockedBannerIcon}>
          <Lock size={18} />
        </div>
        <div>
          <div className={styles.lockedBannerTitle}>
            {t("print:step_selection.locked_banner_title", "This order has been submitted")}
          </div>
          <div className={styles.lockedBannerSub}>
            {t(
              "print:step_selection.locked_banner_sub",
              "It can no longer be changed.",
            )}
          </div>
        </div>
      </div>

      {isLoading || productLoading ? (
        <SectionLoader />
      ) : items.length > 0 ? (
        <div className={gridStyles.grid}>
          {items.map((item, index) => (
            <LockedPrintCard
              key={item.id}
              item={item}
              index={index}
              widthMm={widthMm}
              heightMm={heightMm}
              isSquare={isSquare}
              aspectRatio={aspectRatio}
            />
          ))}
        </div>
      ) : (
        <div className={selectStyles.empty}>
          <Illustrations.PhotosEmpty className={selectStyles.emptyIllustration} />
          <p>{t("print:step_selection.no_photos_yet", "No photos selected yet.")}</p>
        </div>
      )}
    </div>
  );
};

// printInfoRepo.findByOrderId's own item shape (see printInfo.repo.ts) —
// duplicated narrowly here rather than imported, since the server package
// isn't reachable from apps/web; only the fields this card actually reads.
type LockedPrintItem = {
  id: string;
  photoId: string;
  // The DB column has no enum-level type (plain text) — printInfo router's
  // own zod schema is what actually constrains it to EditorItemMeta's own
  // union at write time (see printInfo.ts's setMany), so this is safe to
  // assert, not just assume.
  layoutType: string;
  layoutText: string | null;
  layoutColor: string | null;
  layoutBorderColor: string | null;
  layoutTextFont: string | null;
  layoutTextSize: string | null;
  layoutTextBold: boolean;
  layoutTextItalic: boolean;
  borderWidthMm: number;
  filter: string | null;
  cropInfo: EditorItemMeta["cropInfo"];
  photo: { width: number | null; height: number | null };
};

/**
 * One read-only print — same orientation-aware cardRatio PrintItemCard's
 * own photoCardRatio computes (isSquare collapses both branches, a
 * landscape photo prints rotated), sized via the *same* --cell-base grid
 * (gridStyles.printCell/.cellLabel) so a submitted order's grid lines up
 * visually with the live editor's own, not a separately-tuned layout.
 */
const LockedPrintCard = ({
  item,
  index,
  widthMm,
  heightMm,
  isSquare,
  aspectRatio,
}: {
  item: LockedPrintItem;
  index: number;
  widthMm: number;
  heightMm: number;
  isSquare: boolean;
  aspectRatio: number;
}) => {
  const { t } = useTranslation("print");
  const { data: url } = trpc.photos.getSignedUrl.useQuery({
    photoId: item.photoId,
    size: "medium",
  });

  const isPhotoLandscape = (item.photo.width ?? 0) > (item.photo.height ?? 0);
  const cardRatio = isSquare ? 1 : isPhotoLandscape ? 1 / aspectRatio : aspectRatio;

  const itemMeta: EditorItemMeta = {
    quantity: 1,
    captionText: null,
    layoutType: item.layoutType as EditorItemMeta["layoutType"],
    layoutText: item.layoutText,
    layoutColor: item.layoutColor,
    layoutBorderColor: item.layoutBorderColor,
    layoutTextFont: item.layoutTextFont,
    layoutTextSize: item.layoutTextSize,
    layoutTextBold: item.layoutTextBold,
    layoutTextItalic: item.layoutTextItalic,
    borderWidthMm: item.borderWidthMm,
    filter: item.filter,
    cropInfo: item.cropInfo,
  };

  const cellWidthStyle = { width: `calc(var(--cell-base) * ${Math.sqrt(cardRatio)})` };

  return (
    <div className={gridStyles.printCell} style={cellWidthStyle}>
      <div className={gridStyles.cellLabel}>{t("editor.print", "Print {{n}}", { n: index + 1 })}</div>
      {itemMeta.layoutType === "text" ? (
        <div className={gridStyles.textCard} style={{ aspectRatio: cardRatio }}>
          <TextCardContent
            text={itemMeta.layoutText}
            color={itemMeta.layoutColor}
            font={itemMeta.layoutTextFont}
            size={itemMeta.layoutTextSize}
            bold={itemMeta.layoutTextBold}
            italic={itemMeta.layoutTextItalic}
          />
        </div>
      ) : (
        <div className={styles.lockedFrameSizer} style={{ aspectRatio: cardRatio }}>
          <PrintFrameVisual
            itemMeta={itemMeta}
            photoUrl={url?.url}
            naturalWidth={item.photo.width}
            naturalHeight={item.photo.height}
            cardRatio={cardRatio}
            widthMm={widthMm}
            heightMm={heightMm}
            isSquare={isSquare}
          />
        </div>
      )}
    </div>
  );
};
