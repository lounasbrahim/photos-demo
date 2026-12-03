import { Fragment, memo, useState, useEffect, useMemo, useRef, forwardRef, useImperativeHandle, type UIEvent } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { Trash2, Plus, Minus, ChevronLeft, ChevronRight, Crop, LayoutTemplate, X, TriangleAlert, CircleAlert, Pencil, ArrowUp, ArrowUpDown, GripVertical, Share2, MessageCircleHeart, MoreHorizontal, ImagePlus, CalendarArrowDown, CalendarArrowUp, Hash, Check, CheckCheck, History, Columns2, RectangleVertical, RotateCcw } from "lucide-react";
import { AnimatePresence, motion, useMotionValue, animate } from "framer-motion";
import { classNames } from "@hubside/ui";
import {
  DndContext,
  closestCenter,
  useSensor,
  useSensors,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { FilterCirclesIcon } from "./FilterCirclesIcon";
import { Loader, SectionLoader, Illustrations } from "@/components/atoms";
import { PhotoSelectionModal, ConfirmDeleteModal, ShareOrderModal, PhotoCommentsPanel, PhotoLikersPanel, GuestNameModal, ProjectActivityModal } from "@/components/molecules";
import type { PhotoFeedbackComment, PhotoLiker } from "@/components/molecules";
import { PhotoFeedbackBadges } from "@/components/pages/shared/PhotoFeedbackBadges";
import { PrintCommentsPanel } from "./PrintCommentsPanel";
import { SharedPrintCommentsPanel } from "./SharedPrintCommentsPanel";
import type { PrintCommentTarget } from "./PrintCommentsView";
import { trpc } from "@/locales/lib/trpc";
import { getSharedPassword } from "@/locales/lib/sharePassword";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";
import { usePrintFlowBackUrl } from "@/locales/lib/printFlowBack";
import { isPhotoPrintable, minPixelsForPrint, calcDefaultCrop, computeRotatedCropTransform, computeCropWindowRatio, type PrintCropInfo } from "../PrintUnit.utils";
import {
  useSaveCuratedPhotos,
  useLoadCuratedPhotos,
  useSaveEditorMeta,
  useLoadEditorMeta,
  useClearPrintUnitDraft,
  type EditorMeta,
  type EditorItemMeta,
} from "../hooks/useSessionStorage";
import { usePrintUnitProduct } from "../hooks/usePrintUnitProduct";
import { usePrintItemsSave, type PrintItemSaveInput } from "../hooks/usePrintItemsSave";
import { UNIT_PRINT_PRODUCT_ID, POLAROID_PAD_BOTTOM, PRINT_WIDTH_MM, PRINT_HEIGHT_MM } from "../PrintUnit.const";
import { PrintUnitLockedView } from "../Select/PrintUnitLockedView";
import { PrintUnitSidebar, type PrintLayoutType } from "./PrintUnitSidebar";
import { PrintUnitProductEditDialog } from "./PrintUnitProductEditDialog";
import { PrintUnitFormatChangeConfirmDialog } from "./PrintUnitFormatChangeConfirmDialog";
import { PrintUnitCropDialog } from "./PrintUnitCropDialog";
import { PrintUnitFilterDialog } from "./PrintUnitFilterDialog";
import { COVER_FONTS, resolveTextSizeScale, type PaperFinish } from "@/locales/lib/bookCommons";
import { useLoadCoverFonts } from "../../PrintBook/hooks/useLoadCoverFonts";

// Same locally-declared convention as ShareBookModal.tsx's own
// SharePermission — the web app has no direct dependency on @photos/db to
// import the real enum type from.
type SharePermission = "preview" | "add_photos" | "edit";

import styles from "./PrintUnitEditorPage.module.css";

// ─── Types ───────────────────────────────────────────────────────────────────

type Photo = {
  id: string;
  filename: string | null;
  width: number | null;
  height: number | null;
  createdAt: string | null;
};

const CAPTION_MAX = 200;
// A sanity ceiling on the per-print quantity stepper, not a credits
// check — the account's own remaining print-credit balance is enforced
// at checkout instead (see the "+" button's own comment below).
const MAX_QUANTITY = 99;
// .header/.productSummaryMobile reappear once .scrollArea's own scrollTop
// drops back below this — see chromeHidden's own comment.
const CHROME_REVEAL_SCROLL_TOP_PX = 200;
// Every layout whose margin is driven by the sidebar's border-width slider
// (see PrintUnitSidebar's own hasBorderWidth) — matches PrintItemCard's own
// frameStyle branches below.
const BORDERED_LAYOUT_TYPES = new Set<EditorItemMeta["layoutType"]>([
  "photo_border",
  "photo_color_border",
  "photo_half_color_border",
  "polaroid_border",
]);

// Every layout with its own "Texte" pill in the sidebar (PrintUnitSidebar's
// own tabs array) instead of "Couleurs" — a real text card or a polaroid,
// both editing the same layoutText/font/size/bold/italic/colour fields
// through the same rich editor. Used by selectPhoto below and
// PrintItemCard's own caption click routing.
const TEXT_TAB_LAYOUT_TYPES = new Set<EditorItemMeta["layoutType"]>([
  "text",
  "polaroid",
  "polaroid_border",
]);

const DEFAULT_ITEM_META: EditorItemMeta = {
  quantity: 1,
  captionText: null,
  layoutType: "photo",
  layoutText: null,
  layoutColor: null,
  layoutBorderColor: null,
  layoutTextFont: null,
  layoutTextSize: null,
  layoutTextBold: false,
  layoutTextItalic: false,
  borderWidthMm: 0,
  filter: null,
  cropInfo: null,
};

// ─── Page ────────────────────────────────────────────────────────────────────

/**
 * Single unified editor replacing the old two-step Select photos / Check &
 * Crop flow — one grid, each print shown at its own natural orientation
 * (portrait/landscape, whichever the source photo itself is closer to;
 * locked to square for a square product) with a quantity stepper, plus a
 * Recto/Verso pair per print for the Recto-Verso format. Selecting a print
 * opens the same Layout/Couleurs sidebar as the book editor; hovering one
 * (desktop) reveals Crop/Filter/Layout quick actions, matching
 * PhotoControls there.
 */
export const PrintUnitEditorPage = () => {
  const { orderId } = useParams<{ orderId?: string }>();
  const albumId = new URLSearchParams(window.location.search).get("albumId") ?? undefined;
  const { data: order, isLoading } = trpc.orders.getById.useQuery(
    { id: orderId! },
    { enabled: !!orderId },
  );

  if (orderId && isLoading) return <SectionLoader expanded immediate />;
  if (orderId && order && order.status !== "CREATING") {
    return <PrintUnitLockedView orderId={orderId} albumId={albumId} />;
  }

  return <PrintUnitEditorPageEditable />;
};

type PrintUnitEditorPageEditableProps = {
  /** Set when mounted from a share-link session (SharedPrintPage, no
   * login) instead of the authenticated route — every owner-only trpc call
   * below gets a guest-mode branch when this is set. Undefined for the
   * normal owner flow, so every existing call site is unaffected. */
  shareToken?: string;
  /** "add_photos" or "edit" only — SharedPrintPage never mounts this
   * component for a "preview" share (that stays the read-only gallery). */
  sharePermission?: SharePermission;
  /** SharedPrintPage's own enteredPassword, forwarded straight through — this
   * component's getShared call below is a second, independent query from
   * SharedPrintPage's own (different input, so no cache sharing despite the
   * doc comment there), and OrdersService.getSharedPrint's password gate
   * applies to every call, not just the first. Without this, a
   * password-protected add_photos/edit share got stuck on this component's
   * own perpetual loading spinner right after the parent's password gate
   * already let the guest through. */
  password?: string;
};

export const PrintUnitEditorPageEditable = ({ shareToken, sharePermission, password }: PrintUnitEditorPageEditableProps = {}) => {
  const { orderId: routeOrderId } = useParams<{ orderId?: string }>();
  // A guest session has no orderId route param (SharedPrintPage lives at
  // /print/shared/:token, not /print/:orderId/unit/select) — the order is
  // identified by shareToken instead, resolved server-side.
  const orderId = shareToken ? undefined : routeOrderId;
  const navigate = useNavigate();
  const { t } = useTranslation(["common", "print"]);

  // Anonymous per-browser id — declared up here (not down by the rest of
  // the add_photos guest state below) because the getShared query just
  // below needs it too: without guestId in that call, OrdersService.
  // getSharedPrint has no guest to resolve favoritedItemIds/
  // commentedPhotoIds against and silently returns them empty (see its own
  // `guestId ? ... : []` branches) — every card then reads as "not mine",
  // regardless of this guest's real activity, same SharedPrintPage.tsx's
  // own sharedPrintInput always includes it to avoid.
  const [guestId] = useState(() => getOrCreateGuestId());
  // Also declared up here (not down with the rest of the add_photos guest
  // state) — usePrintItemsSave below needs it too, to attribute a guest
  // Save's own activity-feed rows (add_photo/remove_photo/reorder) to a
  // name.
  const [guestName, setGuestName] = useState<string | null>(() => getSavedGuestName());

  // Guest mode's single data source — already bundles order+product+items+
  // the add_photos pool in one round trip (see OrdersService.getSharedPrint),
  // vs the owner path's several separate protectedProcedure calls below,
  // none of which a guest session could ever call. Same query key
  // SharedPrintPage's own gallery/isLocked computation uses, so React Query
  // shares the cache instead of double-fetching.
  const { data: sharedData, isLoading: sharedLoading } = trpc.orders.getShared.useQuery(
    { token: shareToken!, guestId, password: password ?? (shareToken ? getSharedPassword(shareToken) : undefined) },
    { enabled: !!shareToken, refetchInterval: shareToken ? 15000 : false },
  );
  // Only the owner may add/remove prints' style, or the pro's own curated
  // pool at all — this is the same "recompute a local boolean from raw
  // shareToken/sharePermission" idiom the book editor's own guest gating
  // uses (see BookSidebar's canEditStructure/canManagePhotos), not a new
  // context layer. The server independently re-validates regardless (see
  // OrdersService.setPrintItemsByShare/applyAddPhotosLock) — this only
  // controls what's shown.
  const canEditStyle = !shareToken || sharePermission === "edit";
  const canManagePhotos = !shareToken || sharePermission !== "preview";
  // Text-layout cards render with COVER_FONTS families (same set the Texte
  // sidebar tab picks from) — this kicks off loading all of them up front,
  // same as the book editor's own PrintBook.tsx.
  useLoadCoverFonts();
  const isMobile = useMedia("(max-width: 1023px)");
  // Desktop-only, collapsed to an icon-only rail by default — NOT
  // persisted (plain useState, not useLocalStorage as this briefly was):
  // this is contextual to "is a print currently open for editing", not a
  // standing UI chrome preference like MainLayout's own nav sidebar, so it
  // must reset to collapsed on every fresh page load and every newly
  // created print (see handlePhotoSelectionConfirm's own
  // setIsSidebarCollapsed(true)) — persisting it made an expanded panel
  // stick around for prints nobody had actually opened yet. Mobile ignores
  // this entirely (its own bottom sheet only appears once something's
  // selected regardless).
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);

  const albumId = new URLSearchParams(window.location.search).get("albumId") ?? undefined;
  const backUrl = usePrintFlowBackUrl({ orderId, albumId, fallback: "/shop/photo-prints" });

  // These two only feed PhotoSelectionModal's own internal "My photos"/"My
  // Albums" tabs (it does its own trpc calls, see its Props) — unused by
  // anything else in this component. Guest sessions skip them entirely:
  // they're protectedProcedure (would just 401) — PhotoSelectionModal
  // itself shows a "Connect" prompt for those two tabs when shareToken is
  // set, same as it already does for book shares.
  const { data: album } = trpc.albums.getById.useQuery({ id: albumId! }, { enabled: !!albumId && !shareToken });
  const { data: libraryPhotos } = trpc.photos.list.useQuery(undefined, { enabled: !albumId && !shareToken });

  const utils = trpc.useUtils();
  const createOrder = trpc.orders.create.useMutation({
    onSuccess: () => utils.orders.list.invalidate(),
  });
  const setPaperFinish = trpc.orders.setPaperFinish.useMutation();
  const setProduct = trpc.orders.setProduct.useMutation();
  const printItemsSave = usePrintItemsSave(shareToken, guestId, guestName);

  // Same "create silently on mount if not handed one" fallback as the old
  // SelectPage — only actually exercised by an old bookmarked link straight
  // to /print/unit/select; PrintUnitProductPicker creates the order itself
  // (with the chosen format) before ever navigating here now. A guest
  // session never creates an order — it's editing one that already exists
  // (share links are only ever generated for a real, already-created draft).
  const [createdOrderId, setCreatedOrderId] = useState<string | undefined>(undefined);
  const activeOrderId = shareToken ? sharedData?.order.id : (orderId ?? createdOrderId);
  // Per-share "allow comments" toggle (ShareOrderModal's own canComment) —
  // undefined while sharedData hasn't loaded yet, so the `!== false` checks
  // below default to showing Comments rather than flashing it away and back.
  const shareCanComment = shareToken ? sharedData?.canComment : undefined;
  // "add_photos" tier keeps this whole editable grid (it still needs to add
  // photos, unlike "preview"), but gets the read-only preview's own per-
  // card like/comment badges instead of "edit" tier's richer header dialog
  // (PrintCommentsView) — a photo it can't reorder/style yet shouldn't need
  // a whole sidebar just to react to it. Same per-card badge/dialog trio
  // SharedPrintPage.tsx's own locked view uses (PhotoFeedbackBadges/
  // PhotoCommentsPanel/PhotoLikersPanel), wired to the same photoId-keyed
  // shared* endpoints PrintCommentsView itself now also uses.
  const isAddPhotosGuest = !!shareToken && sharePermission === "add_photos";
  // Header's own Comments & Likes button/dialog (PrintCommentsView) — owner
  // or "edit" tier only now; "add_photos" gets the per-card badges below
  // instead (see isAddPhotosGuest's own doc).
  const canOpenCommentsDialog = !!activeOrderId && shareCanComment !== false && (!shareToken || sharePermission === "edit");
  const [openCommentsPhotoId, setOpenCommentsPhotoId] = useState<string | null>(null);
  const [openLikersPhotoId, setOpenLikersPhotoId] = useState<string | null>(null);
  const [pendingFavoritePhotoId, setPendingFavoritePhotoId] = useState<string | null>(null);
  // favoritedItemIds (sharedData's own) is printInfoItemId-keyed — this
  // grid only ever knows a card by its photoId, so it's remapped through
  // sharedData.items the same way feedbackBadgeCount above already does.
  const favoritedPhotoIds = useMemo(() => {
    if (!isAddPhotosGuest || !sharedData) return new Set<string>();
    const favoritedItemIds = new Set(sharedData.favoritedItemIds);
    return new Set(
      sharedData.items.filter((it) => favoritedItemIds.has(it.id)).map((it) => it.photoId),
    );
  }, [isAddPhotosGuest, sharedData]);
  const commentedPhotoIds = useMemo(
    () => new Set(isAddPhotosGuest ? sharedData?.commentedPhotoIds ?? [] : []),
    [isAddPhotosGuest, sharedData],
  );
  const feedbackCountsByPhotoId = useMemo(() => {
    const map: Record<string, { favoriteCount: number; commentCount: number }> = {};
    (sharedData?.items ?? []).forEach((it) => {
      map[it.photoId] = { favoriteCount: it.favoriteCount, commentCount: it.commentCount };
    });
    return map;
  }, [sharedData]);
  // The photo viewer route (SharedPrintPhotoViewerPage, same one "preview"
  // tier links to from its own read-only gallery) is keyed by printInfoItemId
  // in its URL, not photoId — same remap as favoritedPhotoIds above.
  const printInfoItemIdByPhotoId = useMemo(() => {
    const map: Record<string, string> = {};
    (sharedData?.items ?? []).forEach((it) => {
      map[it.photoId] = it.id;
    });
    return map;
  }, [sharedData]);
  const toggleGuestFavorite = trpc.orders.sharedToggleFavoriteByPhoto.useMutation({
    onSuccess: () => utils.orders.getShared.invalidate(),
  });
  const handleToggleGuestFavorite = (photoId: string) => {
    if (!guestName && !favoritedPhotoIds.has(photoId)) {
      setPendingFavoritePhotoId(photoId);
      return;
    }
    toggleGuestFavorite.mutate({ token: shareToken!, photoId, guestId, guestName: guestName ?? undefined });
  };
  const { data: openPhotoLikers, isLoading: photoLikersLoading } = trpc.orders.sharedGetFavoriteLikersByPhoto.useQuery(
    { token: shareToken ?? "", photoId: openLikersPhotoId ?? "" },
    { enabled: isAddPhotosGuest && !!openLikersPhotoId },
  );
  const { data: openPhotoComments, isLoading: photoCommentsLoading } = trpc.orders.sharedGetPhotoComments.useQuery(
    { token: shareToken ?? "", photoId: openCommentsPhotoId ?? "" },
    { enabled: isAddPhotosGuest && !!openCommentsPhotoId },
  );
  const createGuestPhotoComment = trpc.orders.sharedCreatePhotoComment.useMutation({
    onSuccess: () => {
      utils.orders.getShared.invalidate();
      if (openCommentsPhotoId) {
        utils.orders.sharedGetPhotoComments.invalidate({ token: shareToken ?? "", photoId: openCommentsPhotoId });
      }
    },
  });
  const creatingOrderRef = useRef(false);
  useEffect(() => {
    if (shareToken || activeOrderId || creatingOrderRef.current) return;
    creatingOrderRef.current = true;
    createOrder
      .mutateAsync({ albumId, productId: UNIT_PRINT_PRODUCT_ID })
      .then((order) => {
        setCreatedOrderId(order.id);
        navigate(`/print/${order.id}/unit/select${albumId ? `?albumId=${albumId}` : ""}`, { replace: true });
      })
      .catch(() => {
        creatingOrderRef.current = false;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareToken]);

  const ownerProduct = usePrintUnitProduct(shareToken ? undefined : activeOrderId);
  // Derived straight off sharedData's own bundled product (getSharedPrint),
  // same extraction usePrintUnitProduct itself does internally — a guest
  // session can't call the protectedProcedure orders.getById/products.getById
  // that hook uses, and doesn't need to: the product's already right there.
  const guestCatalog = sharedData?.order.product?.specs?.catalog;
  const guestProduct = shareToken
    ? {
        productId: sharedData?.order.product?.id ?? UNIT_PRINT_PRODUCT_ID,
        widthMm: guestCatalog?.widthMm ?? PRINT_WIDTH_MM,
        heightMm: guestCatalog?.heightMm ?? PRINT_HEIGHT_MM,
        aspectRatio: (guestCatalog?.widthMm ?? PRINT_WIDTH_MM) / (guestCatalog?.heightMm ?? PRINT_HEIGHT_MM),
        sizeLabel: guestCatalog?.sizeLabel ?? "10×15 cm",
        priceDA: guestCatalog?.priceDA ?? 15,
        isRectoVerso: guestCatalog?.binding === "Recto-Verso",
        isSquare: (guestCatalog?.widthMm ?? PRINT_WIDTH_MM) === (guestCatalog?.heightMm ?? PRINT_HEIGHT_MM),
      }
    : null;
  const { widthMm, heightMm, aspectRatio, isRectoVerso, isSquare, sizeLabel, priceDA, productId } =
    guestProduct ?? ownerProduct;
  // "Texte" only makes sense on these three formats — everything else
  // (15x20, 20x20, 20x30, the Recto-Verso pair) keeps its own dedicated
  // look instead.
  const allowText =
    productId === "photo-print-10x10" ||
    productId === "photo-print-10x15" ||
    productId === "photo-print-11x15";
  // Polaroid (with/without a border, both always with a caption) — same
  // three formats as allowText.
  const allowPolaroid =
    productId === "photo-print-10x10" ||
    productId === "photo-print-10x15" ||
    productId === "photo-print-11x15";

  // shareToken sits ahead of albumId/"draft" in the fallback chain — a
  // guest has no orderId route param, and falling all the way to "draft"
  // before sharedData resolves would briefly collide with an unrelated
  // fresh-draft session in the same browser.
  const uniqueId = activeOrderId ?? shareToken ?? albumId ?? "draft";
  const saveCurated = useSaveCuratedPhotos(uniqueId);
  const storedCurated = useLoadCuratedPhotos(uniqueId);
  const saveMeta = useSaveEditorMeta(uniqueId);
  const storedMeta = useLoadEditorMeta(uniqueId);
  // Only cleared from handleSubmit below, right after a successful save —
  // an unconditional cleanup-on-unmount effect used to sit here instead,
  // which silently wiped curatedPhotoIds/meta from sessionStorage on
  // *every* unmount (navigating away, a re-render remount, not just a real
  // submit), causing intermittent draft data loss.
  const clearDraft = useClearPrintUnitDraft(uniqueId);

  const [curatedPhotoIds, setCuratedPhotoIdsState] = useState<string[] | null>(storedCurated);
  const setCuratedPhotoIds = (ids: string[] | null) => {
    setCuratedPhotoIdsState(ids);
    saveCurated(ids ?? []);
  };
  // A guest session never auto-opens the "choose your photos" flow on first
  // visit — its curatedPhotoIds gets hydrated from the already-persisted
  // server items instead (see the sharedData hydration effect below), not
  // from an empty first-run prompt the way a brand-new owner draft does.
  const [showPhotoSelection, setShowPhotoSelection] = useState(!shareToken && storedCurated === null);
  const [isProductEditOpen, setProductEditOpen] = useState(false);
  const [isChangingFormat, setIsChangingFormat] = useState(false);
  // Set instead of applying the format change immediately whenever there
  // are already photos placed — changing format/ratio invalidates every
  // photo's own crop (computed against the *old* ratio), so this holds
  // the pending choice until the user actually confirms losing those crops
  // (see the ConfirmDeleteModal instance below) rather than silently
  // resetting them.
  const [pendingFormatChange, setPendingFormatChange] = useState<{
    productId: string;
    paperFinish: PaperFinish;
  } | null>(null);

  const [meta, setMetaState] = useState<EditorMeta>(storedMeta ?? {});
  // Accepts either a full replacement or an updater over the *latest*
  // committed state — PrintItemCard below is memoized with a comparator
  // that deliberately ignores the onIncrement/onDecrement/etc. callback
  // props (see printItemCardPropsEqual), so an untouched card can keep
  // rendering with quantity-button handlers from an earlier render whose
  // closure captured an older `meta`. Every caller here that derives its
  // next value from the current `meta` uses the updater form so a stale
  // closure merges onto whatever state is actually current instead of
  // clobbering a sibling's concurrent update (e.g. bumping print #2's
  // quantity reverting print #1's just-applied change).
  const setMeta = (next: EditorMeta | ((prev: EditorMeta) => EditorMeta)) => {
    setMetaState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      saveMeta(resolved);
      return resolved;
    });
  };
  const getItemMeta = (photoId: string): EditorItemMeta => meta[photoId] ?? DEFAULT_ITEM_META;
  const updateItemMeta = (photoId: string, patch: Partial<EditorItemMeta>) => {
    setMeta((prev) => ({ ...prev, [photoId]: { ...(prev[photoId] ?? DEFAULT_ITEM_META), ...patch } }));
  };

  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  // Only fetched for PrintPreviewOverlay's own non-text render path (a live
  // photo/border look, not just the wireframe swatches PrintUnitSidebar's
  // Mises en page tab shows) — the grid's own PrintItemCard fetches its own
  // copy independently, this is a second request for the same photo while
  // it's the selected one, not a shared cache read. Declared here with
  // selectedPhotoId itself (not down where it's actually read) for the
  // same reason as isAtTop above — this component has an early `return
  // <SectionLoader />` further down, and every hook has to run
  // unconditionally before that point on every render.
  const { data: selectedPhotoUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId: selectedPhotoId!, size: "medium" },
    { enabled: !!selectedPhotoId && !shareToken },
  );
  // Controlled (not internal to PrintUnitSidebar) specifically so
  // selecting a text card can jump straight to the Texte tab instead of
  // always landing on Mises en page — see selectPhoto below.
  // "border" is mobile-only and only ever reached via PrintUnitSidebar's
  // own top row (its own tabs array, gated on isMobile) — this state just
  // has to be able to hold it too, since PrintUnitSidebar's onChangeActiveTab
  // feeds straight back into setSidebarTab here.
  const [sidebarTab, setSidebarTab] = useState<"layout" | "color" | "text" | "border">("layout");
  // Highlighted card after jumping to it from the ineligibleBanner's own
  // "Print N" link — see highlightPhoto below.
  const [highlightedPhotoId, setHighlightedPhotoId] = useState<string | null>(null);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Desktop only — picking a layout from the docked sidebar assumes the
  // selected card is already visible in the grid (see the live-preview
  // overlay's own comment further down), which isn't true once the grid's
  // been scrolled past it. block:"nearest" is a no-op if it's already
  // fully in view, so this only ever scrolls when it actually needs to.
  const scrollPhotoIntoView = (photoId: string) => {
    document
      .querySelector<HTMLElement>(`[data-photo-id="${photoId}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  // Scroll + a brief pulse on the card itself — the ineligibleBanner's own
  // "Print N" links (low-res warning) used to just scroll, which on a
  // dense grid still left the guest hunting for which card the banner
  // actually meant; the highlight makes "here it is" unambiguous. Cleared
  // by its own timeout, not on next interaction, so it reads as a one-shot
  // cue rather than a sticky selection state.
  const highlightPhoto = (photoId: string) => {
    document
      .querySelector<HTMLElement>(`[data-photo-id="${photoId}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    setHighlightedPhotoId(null);
    highlightTimeoutRef.current = setTimeout(() => {
      setHighlightedPhotoId(photoId);
      highlightTimeoutRef.current = setTimeout(() => setHighlightedPhotoId(null), 2400);
    }, 400);
  };
  const selectPhoto = (photoId: string) => {
    setSelectedPhotoId(photoId);
    setSidebarTab(TEXT_TAB_LAYOUT_TYPES.has(getItemMeta(photoId).layoutType) ? "text" : "layout");
    // The collapsed rail has no Layout/Couleurs/Texte tabs to show at all
    // — selecting something to edit needs the panel actually open.
    setIsSidebarCollapsed(false);
  };
  // PrintPreviewOverlay's own carousel (mobile, see its call site below) —
  // photoNavRow's tap buttons further down use this to trigger the same
  // slide-then-commit animation a swipe does, instead of jumping straight
  // to selectPhoto with no transition at all.
  const carouselRef = useRef<PhotoCarouselHandle | null>(null);
  // Same as selectPhoto, but always lands on "layout" regardless of the
  // item's own layoutType — used by a text card's own Layout shortcut in
  // its qtyRow (PrintItemCard), which needs to reach Mises en page
  // specifically. Tapping the card itself (onSelect/selectPhoto above)
  // still lands on Texte for a text card, unchanged — this is a second,
  // explicit way in past that default, not a replacement for it.
  const openPhotoLayout = (photoId: string) => {
    setSelectedPhotoId(photoId);
    setSidebarTab("layout");
    setIsSidebarCollapsed(false);
  };
  // Bumped every time the zoomed text card's own empty-state "Ajouter un
  // texte" is clicked (see TextCardContent's onAddTextClick below) —
  // PrintUnitSidebar's own focus effect depends on this in addition to
  // activeTab, so clicking it still (re)focuses the textarea even when
  // the Texte tab was already open (selectPhoto above already lands there
  // for a text card, so activeTab alone wouldn't change to retrigger it).
  const [focusTextSignal, setFocusTextSignal] = useState(0);
  const focusTextArea = () => {
    setSidebarTab("text");
    setFocusTextSignal((n) => n + 1);
  };
  // Hides the zoomed text card's own "Ajouter un texte" placeholder box
  // while the sidebar's textarea has focus — its own placeholder (same
  // string) already shows the hint then, so both at once just duplicated
  // it. See PrintUnitSidebar's own onTextFocusChange.
  const [isTextAreaFocused, setIsTextAreaFocused] = useState(false);
  const [activeCropId, setActiveCropId] = useState<string | null>(null);
  // Which way the last onPrev/onNext click walked the grid, for the dialog's
  // own slide transition (left/right) — 0 means "not a prev/next switch",
  // which its variants read as the plain fade+rise open/close animation
  // instead. Reset to 0 on every close (see closeCrop/setActiveFilterId(null)
  // below) so a later *fresh* open never inherits a stale slide direction
  // from whatever prev/next walk happened last time it was open.
  const [cropDirection, setCropDirection] = useState<1 | -1 | 0>(0);
  const [filterDirection, setFilterDirection] = useState<1 | -1 | 0>(0);
  // Clicking a (non-text) print's own body opens it full-screen straight
  // into the crop tool — same "click a card, it opens alone and big"
  // gesture as a text card's own PrintPreviewOverlay, just landing on
  // cropping instead of text entry. Still selects it too, so the sidebar
  // stays in sync once the dialog closes. The hover overlay's own Layout
  // icon keeps the old select-only behaviour (see PrintItemCard).
  const openPhotoCrop = (photoId: string) => {
    // Selects the photo (so the docked desktop sidebar's collapsed rail
    // still highlights the right target once the dialog closes) but
    // deliberately skips both selectPhoto's own sidebarTab switch AND its
    // setIsSidebarCollapsed(false) — clicking the photo itself opens the
    // crop tool, not the Layout tab, so the sidebar shouldn't auto-expand
    // into the Layout panel behind the dialog only to be revealed once
    // it's closed, without the Layout button ever having been clicked. If
    // the sidebar was already expanded on some other tab, it stays exactly
    // as it was (just now reflecting this photo).
    setSelectedPhotoId(photoId);
    setActiveCropId(photoId);
  };
  const [activeFilterId, setActiveFilterId] = useState<string | null>(null);
  // Closing the crop dialog (save or cancel) on mobile — openPhotoCrop above
  // also selects the photo (so the sidebar stays in sync on desktop, where
  // it's a docked side panel), but on mobile that same selection makes
  // PrintUnitSidebar's own bottom sheet gated on selectedPhotoId pop back
  // open underneath, landing the user on the Mises en page panel instead of
  // back on the plain grid they expect. Desktop keeps the old behaviour
  // (selection — and the docked sidebar — stays put).
  const closeCrop = () => {
    setActiveCropId(null);
    setCropDirection(0);
    if (isMobile) setSelectedPhotoId(null);
  };

  // Guest mode never fires this — photos.getById is protectedProcedure.
  const curatedPhotoQueries = trpc.useQueries((t) =>
    (shareToken ? [] : (curatedPhotoIds ?? [])).map((id) => t.photos.getById({ id })),
  );
  // Guest mode: width/height come from sharedData's own already-saved
  // items where available; a photoId the guest just added this session
  // (via PhotoSelectionModal, upload or otherwise) has no server-side
  // record yet, so it gets a dimensionless stub instead — same tolerance
  // books' own guest-upload flow relies on (square/portrait-default
  // fallback shape until the next Save round-trips real dimensions back).
  // Without this stub, allCuratedPhotos' own `.filter(Boolean)` below would
  // silently drop a freshly-added photo from the grid entirely.
  const sourcePhotosById = useMemo(() => {
    const byId: Record<string, Photo> = {};
    if (shareToken) {
      for (const item of sharedData?.items ?? []) {
        byId[item.photoId] = {
          id: item.photoId,
          filename: null,
          width: item.photo.width,
          height: item.photo.height,
          createdAt: item.photo.createdAt ?? null,
        };
      }
      for (const id of curatedPhotoIds ?? []) {
        if (!byId[id]) byId[id] = { id, filename: null, width: null, height: null, createdAt: null };
      }
      return byId;
    }
    curatedPhotoQueries.forEach((q) => {
      if (q.data) byId[q.data.id] = q.data as Photo;
    });
    return byId;
  }, [shareToken, sharedData, curatedPhotoIds, curatedPhotoQueries]);

  // Guest mode's own per-photo signed-URL source — orders.getSharedSignedUrl
  // is public (any share tier), so this covers every photo in the guest's
  // current working set uniformly, including one just added this session
  // that sharedData's own bundled items array doesn't know about yet (same
  // "live per-photo query" shape as the owner path's curatedPhotoQueries
  // above, just against the guest-safe endpoint instead of photos.getById).
  const guestPhotoUrlQueries = trpc.useQueries((t) =>
    shareToken
      ? (curatedPhotoIds ?? []).map((id) => t.orders.getSharedSignedUrl({ token: shareToken, photoId: id, size: "medium" }))
      : [],
  );
  const guestPhotoUrlsById = useMemo(() => {
    if (!shareToken) return {};
    const byId: Record<string, string> = {};
    (curatedPhotoIds ?? []).forEach((id, i) => {
      const url = guestPhotoUrlQueries[i]?.data?.url;
      if (url) byId[id] = url;
    });
    return byId;
  }, [shareToken, curatedPhotoIds, guestPhotoUrlQueries]);

  const minPixels = useMemo(() => minPixelsForPrint(widthMm, heightMm), [widthMm, heightMm]);

  const allCuratedPhotos: Photo[] = (curatedPhotoIds ?? [])
    .map((id) => sourcePhotosById[id])
    .filter((p): p is Photo => !!p);

  // Every curated photo prints now, even a too-small one — it just carries
  // a quality-warning badge in the grid instead (PrintItemCard's own
  // isQualityDegraded, which now also covers the no-manual-crop case) —
  // so `eligible` is simply every curated photo. `ineligible` sticks
  // around only to size the dismissible low-resolution banner above the
  // grid, not to exclude anything from it anymore.
  const { eligible, ineligible } = useMemo(() => {
    const ineligible: Photo[] = [];
    allCuratedPhotos.forEach((p) => {
      if (!isPhotoPrintable(p, minPixels.short, minPixels.long)) ineligible.push(p);
    });
    return { eligible: allCuratedPhotos, ineligible };
  }, [allCuratedPhotos, minPixels]);

  // Same clamped, walk-the-grid-order navigation as the crop dialog's own
  // cropPrevId/cropNextId — surfaced on PrintPreviewOverlay's own zoomed
  // preview (mobile only, see its call site below) since that's the one
  // thing still visible once PrintUnitSidebar's bottom sheet covers the
  // grid entirely there, with no other way left to reach a neighbouring
  // print without closing the sheet first. Computed up here (not next to
  // selectedPhoto/selectedMeta below, past the early SectionLoader
  // return) so the two signed-URL prefetch queries just below — real
  // hooks, which must run unconditionally on every render — can actually
  // depend on them.
  const selectedIndex = selectedPhotoId ? eligible.findIndex((p) => p.id === selectedPhotoId) : -1;
  const selectedPrevId = selectedIndex > 0 ? eligible[selectedIndex - 1].id : null;
  const selectedNextId = selectedIndex >= 0 && selectedIndex < eligible.length - 1 ? eligible[selectedIndex + 1].id : null;
  // Prefetched so PrintPreviewOverlay's own windowed carousel (mobile
  // only) can keep prev/current/next all mounted and already loaded at
  // once — dragging between them then tracks the finger continuously
  // instead of revealing a fresh, not-yet-loaded photo only once the drag
  // actually commits. Desktop never drags between photos at all, so
  // there's nothing to prefetch for there.
  const { data: prevPhotoUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId: selectedPrevId!, size: "medium" },
    { enabled: isMobile && !!selectedPrevId && !shareToken },
  );
  const { data: nextPhotoUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId: selectedNextId!, size: "medium" },
    { enabled: isMobile && !!selectedNextId && !shareToken },
  );
  // Guest mode sources these from guestPhotoUrlsById instead (orders.
  // getSharedSignedUrl, not the owner-only photos.getSignedUrl queries
  // above).
  const selectedPhotoUrlValue = shareToken
    ? (selectedPhotoId ? guestPhotoUrlsById[selectedPhotoId] : undefined)
    : selectedPhotoUrl?.url;
  const prevPhotoUrlValue = shareToken
    ? (selectedPrevId ? guestPhotoUrlsById[selectedPrevId] : undefined)
    : prevPhotoUrl?.url;
  const nextPhotoUrlValue = shareToken
    ? (selectedNextId ? guestPhotoUrlsById[selectedNextId] : undefined)
    : nextPhotoUrl?.url;

  // Sum of every eligible item's own quantity (not eligible.length — a
  // single photo printed 3x counts as 3 here) — the product bar/collapsed
  // rail show priceDA * this (totalPriceDA below), the *total* cost for
  // this format across the whole order, not just one unit's own price.
  const totalQuantity = eligible.reduce((sum, p) => sum + getItemMeta(p.id).quantity, 0);
  const totalPriceDA = priceDA * totalQuantity;

  // Every eligible curated photo is a print item — being curated *is* being
  // an item now (no separate checkbox step). New ids default to quantity 1;
  // an existing id keeps whatever quantity/caption/layout it already had.
  const autoDecidedIdsRef = useRef<Set<string>>(new Set(Object.keys(storedMeta ?? {})));
  useEffect(() => {
    const pending = eligible.filter((p) => !autoDecidedIdsRef.current.has(p.id));
    if (pending.length === 0) return;
    pending.forEach((photo) => autoDecidedIdsRef.current.add(photo.id));
    setMeta((prev) => {
      const next = { ...prev };
      for (const photo of pending) {
        if (!next[photo.id]) next[photo.id] = DEFAULT_ITEM_META;
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible]);

  // Hydrate from the order's server-saved items when there's nothing in
  // sessionStorage to resume from — same "fills the gap, doesn't fight a
  // live local session" rule as the old SelectPage's own hydration. Guest
  // mode hydrates from sharedData's own items instead (below) — printInfo.get
  // is protectedProcedure, a guest session could never call it.
  const existingPrintInfoQuery = trpc.printInfo.get.useQuery(
    { orderId: activeOrderId! },
    { enabled: !!activeOrderId && !shareToken },
  );
  // Real per-order value (printInfos.paperFinish) — read here once, reused
  // by both PrintUnitSidebar's own collapsed-rail label and the format/
  // finish edit dialog below, instead of two separate "?? glossy" copies.
  const currentPaperFinish = existingPrintInfoQuery.data?.paperFinish ?? "glossy";
  const [serverHydrationChecked, setServerHydrationChecked] = useState(false);
  // Collapse of .header and the mobile product summary bar while scrolling
  // down .scrollArea — hidden as soon as the user scrolls down past a
  // small threshold, reappearing once they've scrolled back to near the
  // top (CHROME_REVEAL_SCROLL_TOP_PX, not scrollTop 0 itself — a little
  // slack so it's back before the very last few px of scroll, not the
  // exact instant .ineligibleBanner's own top edge is reached). Same
  // recipe as PrintBookView's own isAtTop, but wired via a plain onScroll
  // on .scrollArea itself (rendered right in this same component) rather
  // than that version's DOM query + listener, needed there only because
  // its own scroll container lives several components away. Declared up
  // here with the component's other hooks
  // (not right before the JSX that reads it) — this component has an
  // early `return <SectionLoader />` further down while data is still
  // loading, and every hook has to run unconditionally on every render
  // *before* that point, or React loses track of hook order the first
  // time a render actually reaches past it.
  const [chromeHidden, setChromeHidden] = useState(false);
  // On mobile, PrintUnitSidebar's own bottom sheet takes over as a
  // full-screen-ish editor (its own designCarouselRow top-row, matching the
  // book editor's own combinedCoverView) — the page's own header/product
  // bar have to get out of the way the same way book editor's
  // CoverEditorScreen/PageEditorScreen hide the app's normal header
  // entirely while open, or the sheet would be fighting two different
  // chrome bars for the same vertical space above it. Reuses the exact
  // same collapse-to-0 treatment scrolling already does (header_hidden/
  // productSummaryMobile_hidden) rather than a third state — see the
  // header/productSummaryMobile classNames below.
  const mobileSheetOpen = isMobile && selectedPhotoId !== null;
  // How much of the sheet's own bottom region is currently actually
  // visible (its peek height while collapsed, or its full height once
  // expanded) — fed back up from PrintUnitSidebar's own onPeekHeightChange
  // and reserved as bottom space on PrintPreviewOverlay below, so the live
  // preview grows to fill whatever's genuinely left above the sheet
  // instead of centering inside the *entire* screen height (unaware the
  // sheet is covering its own bottom portion) and leaving a dead gap of
  // bare background between the photo and the sheet's own top edge.
  const [sheetPeekHeight, setSheetPeekHeight] = useState(0);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const handleScrollAreaScroll = (e: UIEvent<HTMLDivElement>) => {
    setChromeHidden(e.currentTarget.scrollTop > CHROME_REVEAL_SCROLL_TOP_PX);
  };
  // Same "Back to top" FAB as SharedAlbumPage's own — scrolls .scrollArea
  // (this page's real scroll container) instead of window.
  const scrollToTop = () => scrollAreaRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  const hydratedFromServerRef = useRef(false);
  useEffect(() => {
    if (hydratedFromServerRef.current) return;
    if (shareToken ? sharedLoading : !activeOrderId || existingPrintInfoQuery.isLoading) return;
    hydratedFromServerRef.current = true;
    if (storedCurated === null) {
      const items = shareToken ? (sharedData?.items ?? []) : (existingPrintInfoQuery.data?.items ?? []);
      if (items.length > 0) {
        const ids = items.map((item) => item.photoId);
        const hydratedMeta: EditorMeta = {};
        items.forEach((item: any) => {
          hydratedMeta[item.photoId] = {
            quantity: item.quantity ?? 1,
            captionText: item.captionText ?? null,
            layoutType: item.layoutType ?? "photo",
            layoutText: item.layoutText ?? null,
            layoutColor: item.layoutColor ?? null,
            layoutBorderColor: item.layoutBorderColor ?? null,
            layoutTextFont: item.layoutTextFont ?? null,
            layoutTextSize: item.layoutTextSize ?? null,
            layoutTextBold: item.layoutTextBold ?? false,
            layoutTextItalic: item.layoutTextItalic ?? false,
            borderWidthMm: item.borderWidthMm ?? 0,
            filter: item.filter ?? null,
            cropInfo: item.cropInfo ?? null,
          };
          autoDecidedIdsRef.current.add(item.photoId);
        });
        setCuratedPhotoIds(ids);
        setMeta(hydratedMeta);
        setShowPhotoSelection(false);
      }
    }
    setServerHydrationChecked(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    shareToken,
    activeOrderId,
    sharedLoading,
    sharedData,
    existingPrintInfoQuery.isLoading,
    existingPrintInfoQuery.data,
    storedCurated,
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  // Share is owner only — sharing a share link from within an already-
  // shared session makes no sense. Comments is different: only "preview"
  // permission guests get routed to a separate read-only like/comment view
  // (SharedPrintPage) — "add_photos"/"edit" guests land in this exact
  // editable component instead (see SharedPrintPage.tsx's own isLocked
  // branch), so this is their only way to reach Comments/Likes at all; see
  // shareCanComment's own doc for the one thing that still gates it.
  // ShareOrderModal is reused as-is (already product-agnostic). Comments
  // uses PrintCommentsPanel (below) instead of the flatter
  // ProjectCommentsModal — same per-target browse+thread UX as
  // BookCommentsPanel/BookCommentsView, just keyed by photoId instead of a
  // book page.
  const [showShareModal, setShowShareModal] = useState(false);
  const [showComments, setShowComments] = useState(false);
  // Owner-only entry point into the project's own whole-history activity
  // feed (see the header button's own doc comment) — ProjectActivityModal
  // itself, reused as-is.
  const [showActivity, setShowActivity] = useState(false);
  // Badge for that button's own icon — same protectedProcedure gate as the
  // feed itself, so only fetched for the owner.
  const { data: activityCount } = trpc.orders.getActivityCount.useQuery(
    { orderId: activeOrderId ?? "" },
    { enabled: !shareToken && !!activeOrderId, refetchInterval: 20000 },
  );
  // Seeds PrintCommentsPanel/PrintCommentsView's own initialPhotoId/
  // initialView when a ProjectActivityModal row's "Print N" is clicked for
  // a comment/favorite entry (handleOpenPrintFromActivity below) — null
  // the rest of the time, so the header's own Comments & Likes button (no
  // specific print to jump to) still opens to the first target as before.
  const [activityJumpTarget, setActivityJumpTarget] = useState<{ photoId: string; view: "comments" | "likes" } | null>(null);
  // ProjectActivityModal's own onOpenPrint (only passed when mounted from
  // inside this editor, see that component's own doc comment) —
  // "comments"/"likes" close the Activity modal and open Comments & Likes
  // browsed straight to that print's own thread/likers tab (see
  // activityJumpTarget's own doc comment just above); "highlight" scrolls
  // the grid to it and pulses it instead, same as the ineligibleBanner's
  // own "Print N" links (add_photo/remove_photo/edit_* rows, see
  // highlightPhoto's own doc comment). No exit animation — same
  // immediate-unmount ProjectActivityModal's own doc comment on
  // onOpenPrint describes.
  const handleOpenPrintFromActivity = (photoId: string, action: "comments" | "likes" | "highlight") => {
    setShowActivity(false);
    if (action === "highlight") {
      highlightPhoto(photoId);
    } else {
      setActivityJumpTarget({ photoId, view: action });
      setShowComments(true);
    }
  };
  // Bulk "set quantity for all prints" dialog — see applyQuantityToAll's
  // own doc comment.
  const [showQuantityForAll, setShowQuantityForAll] = useState(false);
  // Inline drag-to-reorder mode — the print-editor equivalent of the book
  // editor's own Sort mode (BookLayout.tsx/BookEditorToolbar's Sort
  // button): dragging happens right in the grid itself, not a separate
  // popup, same as there. Entered via enterReorderMode below (header
  // button / mobile options entry), exited via the header's own Done
  // button while active.
  const [isReorderMode, setIsReorderMode] = useState(false);
  const enterReorderMode = () => {
    // No forced setIsSidebarCollapsed here anymore — the rail is left
    // exactly as it was (collapsed or expanded), same "don't touch it"
    // call as Comments & Likes opening (see sidebarVisible's own comment).
    setSelectedPhotoId(null);
    setIsReorderMode(true);
  };
  // Same dnd-kit sensor set as the book editor's own Sort mode
  // (BookEditorContext.tsx) — MouseSensor's activation distance is what
  // lets a plain tap still register as a tap instead of always being
  // swallowed as a drag.
  const reorderSensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Auto-sort menu (header, reorder mode only) — an alternative to manual
  // drag for the common "just put them in date order" case. Applies
  // immediately through the same handleReorder as a manual drag-end, so it
  // persists via the same autosave effect, no separate confirm step.
  // Portaled to <body> (position: fixed, computed from the trigger button's
  // own rect) rather than rendered inline — .header has its own
  // overflow: hidden (its height/padding animate on scroll, see
  // chromeHidden), which otherwise clipped an inline absolutely-positioned
  // menu the moment it extended past the header's bottom edge. Same recipe
  // as PrintUnitSidebar's own fontMenuPosition/createPortal dropdown.
  const [showSortMenu, setShowSortMenu] = useState(false);
  // null until the pro actually picks a direction (sortReorderByDate below)
  // — see SortTriggerIcon's own doc comment for how this drives the trigger
  // button's icon.
  const [activeSortDirection, setActiveSortDirection] = useState<"newest" | "oldest" | null>(null);
  const sortMenuBtnRef = useRef<HTMLButtonElement>(null);
  const sortMenuListRef = useRef<HTMLDivElement>(null);
  const [sortMenuPosition, setSortMenuPosition] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!showSortMenu) return;
    const updatePosition = () => {
      const btn = sortMenuBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      setSortMenuPosition({ top: rect.bottom + 8, left: rect.right - 220 });
    };
    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [showSortMenu]);
  useEffect(() => {
    if (!showSortMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sortMenuBtnRef.current?.contains(target)) return;
      if (sortMenuListRef.current?.contains(target)) return;
      setShowSortMenu(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showSortMenu]);
  const sortReorderByDate = (direction: "newest" | "oldest") => {
    const sorted = [...eligible].sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return direction === "newest" ? timeB - timeA : timeA - timeB;
    });
    handleReorder(sorted.map((p) => p.id));
    setActiveSortDirection(direction);
    setShowSortMenu(false);
  };
  // Which direction the grid is actually sorted by right now, if any —
  // drives which arrow the Sort trigger button itself shows (down for
  // newest-first, up for oldest-first), same "reflect current state, not
  // just the action" convention as a column-header sort indicator. Not
  // persisted (session-local, resets on reload) and not re-validated
  // against the actual current order — a manual drag reorder after sorting
  // silently invalidates it, same trade-off a plain "last sort applied"
  // flag always has without diffing the live order against a fresh sort
  // every render just to keep an icon honest.
  const SortTriggerIcon = activeSortDirection === "oldest" ? CalendarArrowUp : CalendarArrowDown;
  // Recto-Verso only — page-level display mode for every pair in the
  // grid at once (its own header toggle, next to Sort by date): "single"
  // shows one side at a time (each card's own flip button in its qty
  // pill picks which), "pair" shows both side by side. View-only, same
  // as showSortMenu/activeSortDirection above — has no effect on any
  // saved item (see PrintItemCard's own pairViewMode prop doc), so this
  // stays local state, not round-tripped through the server.
  const [pairViewMode, setPairViewMode] = useState<"single" | "pair">("single");
  // Tooltips for the header's own icon-only buttons (Sort by date,
  // Comments, Activity, Share) — same portal + fixed-position recipe as
  // showSortMenu/sortMenuPosition just above, and for the same reason:
  // .header's own overflow: hidden (needed for its scroll-collapse
  // animation, see chromeHidden) clips a plain CSS-pseudo-element tooltip
  // the moment it pokes past the header's 70px-tall box in either
  // direction, so it's rendered to <body> instead, positioned from the
  // trigger button's own rect on hover/focus. No live scroll/resize
  // tracking (unlike sortMenuPosition) — a hover tooltip is transient and
  // dismisses on mouseleave/blur, it doesn't need to survive a scroll the
  // way an open dropdown does.
  const [headerTooltip, setHeaderTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showHeaderTooltip = (target: HTMLElement, label: string) => {
    const rect = target.getBoundingClientRect();
    setHeaderTooltip({ label, top: rect.bottom + 8, left: rect.left + rect.width / 2 });
  };
  const hideHeaderTooltip = () => setHeaderTooltip(null);
  // Mobile only — Share/Comments move out of the header (no room there
  // once the header's own back/title/step-dots/Continue button already
  // fill it) into this bottom sheet instead, alongside Add photos — same
  // "Options" sheet recipe as the book editor's own BookEditorToolbar.tsx
  // (handle/header/divider/row-list), copied rather than shared since
  // there's no existing generic ActionSheet primitive in this codebase to
  // hook into yet.
  const [showMobileOptions, setShowMobileOptions] = useState(false);
  // Second-level sheet opened from the Options sheet's own "Sort" row —
  // same nested-sheet pattern as the book editor's own Sort submenu, kept
  // separate from showMobileOptions so the two can cross-fade (one closes,
  // the other opens) instead of the newest/oldest choices being just two
  // more flat rows cluttering the main Options list.
  const [showMobileSortSheet, setShowMobileSortSheet] = useState(false);
  const { data: commentCount } = trpc.orders.getCommentCount.useQuery(
    { orderId: activeOrderId! },
    { enabled: !shareToken && !!activeOrderId, refetchInterval: 20000 },
  );
  // Per-photo like counts for the whole order — same query
  // PrintCommentsPanel itself uses for the Likes tab, reused here just to
  // sum a single order-wide total for the header/options-sheet badge below
  // (comments + likes combined, not comments alone).
  const { data: favoriteCountsByPhoto } = trpc.orders.getFavoriteCounts.useQuery(
    { orderId: activeOrderId! },
    { enabled: !shareToken && !!activeOrderId, refetchInterval: 20000 },
  );
  const likeCount = favoriteCountsByPhoto
    ? Object.values(favoriteCountsByPhoto).reduce((sum, n) => sum + n, 0)
    : 0;
  // getCommentCount/getFavoriteCounts above are owner-only (disabled for
  // shareToken), so a guest sums the same per-item counts getSharedPrint
  // already bundles into sharedData.items instead of a second round trip.
  const feedbackBadgeCount = shareToken
    ? (sharedData?.items ?? []).reduce((sum, it) => sum + (it.commentCount ?? 0) + (it.favoriteCount ?? 0), 0)
    : (commentCount ?? 0) + likeCount;
  // Guest-only — replaces the owner's navigate-to-Delivery step (an
  // authenticated payment route a guest session must never reach) with an
  // inline confirmation instead.
  const [savedConfirmation, setSavedConfirmation] = useState(false);
  useEffect(() => {
    if (!savedConfirmation) return;
    const id = setTimeout(() => setSavedConfirmation(false), 2500);
    return () => clearTimeout(id);
  }, [savedConfirmation]);

  // Previously gated by printCredits (the account's whole remaining
  // balance across every order, not a per-order allowance — comparing it
  // against this single order's own total quantity meant the "+" button
  // could end up permanently disabled well below any quantity a user
  // would reasonably want, depending on unrelated past activity on the
  // account). Credits are enforced at checkout instead; editing stays
  // free to draft, capped only by MAX_QUANTITY as a sanity ceiling.
  const changeQuantity = (photoId: string, delta: number) => {
    const current = getItemMeta(photoId);
    if (delta > 0 && current.quantity >= MAX_QUANTITY) return;
    const nextQuantity = current.quantity + delta;
    if (nextQuantity <= 0) {
      // Down to zero removes this print entirely, same as the trash icon.
      removeItem(photoId);
      return;
    }
    updateItemMeta(photoId, { quantity: nextQuantity });
  };

  // Absolute counterpart to changeQuantity's delta — .qtyValue's own typed
  // input (below) sets a specific number directly rather than nudging it,
  // so it doesn't go through 0 (removeItem) the way holding decrement down
  // to zero does; it just clamps to the same 1..MAX_QUANTITY floor/ceiling
  // the +/- buttons already enforce.
  const setQuantityDirect = (photoId: string, quantity: number) => {
    const clamped = Math.min(Math.max(Math.round(quantity), 1), MAX_QUANTITY);
    updateItemMeta(photoId, { quantity: clamped });
  };

  // Used to soft-remove (stash in removedPhotoIds, stay in curatedPhotoIds,
  // restorable) back when PrintUnitSidebar had its own Photos panel to
  // restore from. That panel is gone now — with no restore path left, a
  // soft removal just orphaned the photo (invisible, but still occupying
  // a curatedPhotoIds slot forever). Delegates to handlePhotoSelectionRemove
  // below instead, so removing a print here is the same real removal as
  // unchecking it in the "Choisir mes photos" modal.
  const removeItem = (photoId: string) => {
    handlePhotoSelectionRemove([photoId]);
  };

  // Gates every "remove this print" trigger (qty pill's trash icon, crop
  // dialog's own delete button) behind a confirmation modal instead of
  // removing straight away — see confirmDeletePhoto below, which actually
  // calls removeItem once the user confirms. Two different modal *looks*
  // share this same state: the grid's own trash icon keeps the app's usual
  // centred ConfirmDeleteModal, while the crop dialog (its own full-screen
  // dark editor) gets the native-gallery-style dark bottom sheet instead —
  // pendingDeleteFromCrop picks which one renders below.
  const [pendingDeletePhotoId, setPendingDeletePhotoId] = useState<string | null>(null);
  const [pendingDeleteFromCrop, setPendingDeleteFromCrop] = useState(false);
  const requestRemoveItem = (photoId: string, fromCrop = false) => {
    setPendingDeletePhotoId(photoId);
    setPendingDeleteFromCrop(fromCrop);
  };

  const applyLayoutToAll = () => {
    if (!selectedPhotoId) return;
    const source = getItemMeta(selectedPhotoId);
    setMeta((prev) => {
      const next = { ...prev };
      eligible.forEach((photo) => {
        next[photo.id] = {
          ...(prev[photo.id] ?? DEFAULT_ITEM_META),
          layoutType: source.layoutType,
          layoutText: source.layoutText,
          layoutColor: source.layoutColor,
          layoutBorderColor: source.layoutBorderColor,
          layoutTextFont: source.layoutTextFont,
          layoutTextSize: source.layoutTextSize,
          layoutTextBold: source.layoutTextBold,
          layoutTextItalic: source.layoutTextItalic,
          borderWidthMm: source.borderWidthMm,
        };
      });
      return next;
    });
  };

  // Bulk quantity — same "one action, every eligible print" shape as
  // applyLayoutToAll above, just for quantity instead of layout: lets the
  // pro set every print's copy count at once (QuantityForAllDialog below)
  // instead of opening each card and bumping its own +/- one by one.
  const applyQuantityToAll = (quantity: number) => {
    const clamped = Math.min(Math.max(Math.round(quantity), 1), MAX_QUANTITY);
    setMeta((prev) => {
      const next = { ...prev };
      eligible.forEach((photo) => {
        next[photo.id] = { ...(prev[photo.id] ?? DEFAULT_ITEM_META), quantity: clamped };
      });
      return next;
    });
    setShowQuantityForAll(false);
  };

  const handlePhotoSelectionConfirm = (photoIds: string[]) => {
    setCuratedPhotoIds(Array.from(new Set([...(curatedPhotoIds ?? []), ...photoIds])));
    setShowPhotoSelection(false);
    // Newly created prints — nobody's clicked Layout on any of them yet,
    // so the desktop sidebar shouldn't already be sitting expanded on
    // whatever tab was last open for a previous print.
    setIsSidebarCollapsed(true);
  };

  const handlePhotoSelectionSkip = () => {
    if (curatedPhotoIds === null) setCuratedPhotoIds([]);
    setShowPhotoSelection(false);
  };

  // The inline reorder grid's own onDragEnd (isReorderMode) — it only ever
  // reorders the ids it renders (eligible's own, see the grid's call site
  // below), so any curatedPhotoIds entry not yet resolved in
  // sourcePhotosById (excluded from eligible, see the eligible/ineligible
  // memo above) gets appended back unchanged rather than silently dropped.
  const handleReorder = (orderedIds: string[]) => {
    const missing = (curatedPhotoIds ?? []).filter((id) => !orderedIds.includes(id));
    setCuratedPhotoIds([...orderedIds, ...missing]);
  };
  // Applied immediately on every drag-end — same "no separate Save step"
  // convention as the book editor's own Sort mode (BookEditorContext's
  // updateOrder → reorderPages), which this page's own autosave effect
  // (depends on curatedPhotoIds) then persists shortly after.
  const handleReorderDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = eligible.map((p) => p.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    handleReorder(arrayMove(ids, oldIndex, newIndex));
  };

  const handlePhotoSelectionRemove = (photoIds: string[]) => {
    const toRemove = new Set(photoIds);
    setCuratedPhotoIds((curatedPhotoIds ?? []).filter((id) => !toRemove.has(id)));
    setMeta((prev) => {
      const next = { ...prev };
      photoIds.forEach((id) => delete next[id]);
      return next;
    });
    if (selectedPhotoId && toRemove.has(selectedPhotoId)) {
      setSelectedPhotoId(null);
      setIsSidebarCollapsed(true);
    }
  };

  // Shared by handleSubmit and the owner-only autosave effect below — the
  // exact printInfo.setMany/sharedSetPrintItems payload for the current
  // local draft state.
  const buildItemsPayload = (): PrintItemSaveInput[] =>
    eligible.map((photo, i) => {
      const itemMeta = getItemMeta(photo.id);
      const cropInfo: PrintCropInfo | null =
        itemMeta.cropInfo ??
        (photo.width && photo.height
          ? calcDefaultCrop(
              photo.width,
              photo.height,
              computeCropWindowRatio(
                itemMeta.layoutType,
                widthMm,
                heightMm,
                isSquare,
                photo.width,
                photo.height,
                itemMeta.borderWidthMm,
              ),
            )
          : null);
      return {
        photoId: photo.id,
        position: i,
        cropInfo,
        quantity: itemMeta.quantity,
        captionText: isRectoVerso ? itemMeta.captionText : null,
        layoutType: itemMeta.layoutType,
        layoutText: itemMeta.layoutText,
        layoutColor: itemMeta.layoutColor,
        layoutBorderColor: itemMeta.layoutBorderColor,
        layoutTextFont: itemMeta.layoutTextFont,
        layoutTextSize: itemMeta.layoutTextSize,
        layoutTextBold: itemMeta.layoutTextBold,
        layoutTextItalic: itemMeta.layoutTextItalic,
        borderWidthMm: itemMeta.borderWidthMm,
        filter: itemMeta.filter,
      };
    });

  // Applies a format/finish change to the *current* order in place — no
  // new order, no navigation, photos stay exactly as curated. Only the
  // per-photo cropInfo gets cleared: buildItemsPayload above already
  // falls back to computing a fresh default crop from scratch whenever
  // cropInfo is null (against whatever widthMm/heightMm the order's
  // *current* product resolves to — usePrintUnitProduct re-reads that
  // reactively off orders.getById, invalidated below), so clearing it here
  // is what makes the next autosave persist a crop that actually matches
  // the new ratio instead of the old one stretched/cropped wrong.
  const applyFormatChange = async (newProductId: string, newFinish: PaperFinish) => {
    if (!activeOrderId) return;
    setIsChangingFormat(true);
    try {
      await setProduct.mutateAsync({ orderId: activeOrderId, productId: newProductId });
      await setPaperFinish.mutateAsync({ orderId: activeOrderId, paperFinish: newFinish });
      setMeta((prev) =>
        Object.fromEntries(Object.entries(prev).map(([id, m]) => [id, { ...m, cropInfo: null }])),
      );
      utils.orders.getById.invalidate({ id: activeOrderId });
      utils.printInfo.get.invalidate({ orderId: activeOrderId });
      setProductEditOpen(false);
      setPendingFormatChange(null);
    } finally {
      setIsChangingFormat(false);
    }
  };

  const handleSubmit = async () => {
    if (eligible.length === 0 || !activeOrderId) return;
    setSubmitting(true);
    try {
      await printItemsSave.mutateAsync({
        orderId: activeOrderId,
        items: buildItemsPayload(),
      });
      clearDraft();
      if (shareToken) {
        setSubmitting(false);
        setSavedConfirmation(true);
      } else {
        navigate(`/print/${activeOrderId}/unit/delivery${albumId ? `?albumId=${albumId}` : ""}`);
      }
    } catch {
      setSubmitting(false);
    }
  };

  // Owner-only autosave — persists the local draft to the server shortly
  // after every edit, instead of only on the final "Continue" click. Before
  // this, a share link created (or opened) while the owner still had
  // unsubmitted local changes showed stale/empty data to the guest, since
  // getSharedPrint reads printInfoItems straight from the DB — the owner's
  // own sessionStorage-only draft was invisible to anyone else. Mirrors the
  // book editor's own owner-path behavior (BookManagerContext's
  // useOptimisticMutations auto-saves on every edit there too — see its own
  // doc comment); guest sessions keep the explicit "Save changes" button
  // instead, same as books' own shareToken path.
  const autosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (shareToken || !activeOrderId || !serverHydrationChecked) return;
    if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
    autosaveTimeoutRef.current = setTimeout(() => {
      printItemsSave.mutateAsync({ orderId: activeOrderId, items: buildItemsPayload() }).catch(() => {});
    }, 1200);
    return () => {
      if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareToken, activeOrderId, serverHydrationChecked, meta, curatedPhotoIds]);

  const curatedLoading = shareToken
    ? sharedLoading
    : curatedPhotoIds !== null && curatedPhotoQueries.some((q) => q.isLoading);
  if (!activeOrderId || curatedLoading || !serverHydrationChecked) {
    return <SectionLoader expanded immediate />;
  }

  const selectedPhoto = selectedPhotoId ? sourcePhotosById[selectedPhotoId] : null;
  const selectedMeta = selectedPhotoId ? getItemMeta(selectedPhotoId) : null;
  // The windowed carousel's own neighbouring panels (mobile only) — see
  // selectedPrevId/selectedNextId's own doc comment above (moved ahead of
  // the early SectionLoader return) for why those two live further up.
  const prevPhoto = selectedPrevId ? sourcePhotosById[selectedPrevId] : null;
  const prevMeta = selectedPrevId ? getItemMeta(selectedPrevId) : null;
  const nextPhoto = selectedNextId ? sourcePhotosById[selectedNextId] : null;
  const nextMeta = selectedNextId ? getItemMeta(selectedNextId) : null;
  // Same orientation-aware ratio as PrintItemCard/PrintPreviewOverlay's
  // own inline cardRatio — computed per-photo now (current/prev/next each
  // get their own) rather than sharing one, so the carousel's own
  // neighbouring panels show a landscape/portrait photo in *its own*
  // shape while dragging past it, instead of squeezed into whichever
  // shape the currently-selected photo happens to be (confirmed live:
  // that's exactly what made a landscape neighbour flash portrait-shaped
  // for a moment, only snapping to its real shape once the swipe actually
  // committed and PhotoCarouselStrip remounted with a fresh cardRatio).
  const photoCardRatio = (photo: Photo | null | undefined) =>
    isSquare ? 1 : (photo?.width ?? 0) > (photo?.height ?? 0) ? 1 / aspectRatio : aspectRatio;

  // PrintCommentsPanel's own per-print browse targets — one per eligible
  // print, in the same grid order, keyed by photoId (see PrintCommentsView's
  // own doc comment for why that's the stable choice here, not
  // printInfoItemId). Owner-only (see the header button's own gating), so
  // no shareToken-mode variant needed.
  const commentTargets: PrintCommentTarget[] = eligible.map((photo, i) => ({
    photoId: photo.id,
    label: t("print:editor.print", "Print {{n}}", { n: i + 1 }),
    itemMeta: getItemMeta(photo.id),
    photoWidth: photo.width,
    photoHeight: photo.height,
    cardRatio: photoCardRatio(photo),
  }));
  // Shared between the carousel's current/prev/next panels — only the
  // current one is actually interactive (onAddTextClick/onCaptionClick
  // both jump into the sidebar's own Texte tab, which only makes sense
  // for whatever's actually selected); the neighbours are just a read-only
  // peek while dragging past them.
  const renderPreviewContent = (
    meta: EditorItemMeta | null,
    photo: Photo | null | undefined,
    photoUrl: string | null | undefined,
    interactive: boolean,
  ) => {
    if (!meta) return null;
    return meta.layoutType === "text" ? (
      <TextCardContent
        text={meta.layoutText}
        color={meta.layoutColor}
        font={meta.layoutTextFont}
        size={meta.layoutTextSize}
        bold={meta.layoutTextBold}
        italic={meta.layoutTextItalic}
        onAddTextClick={interactive ? focusTextArea : undefined}
        hidePlaceholder={interactive && isTextAreaFocused}
      />
    ) : (
      <PrintFrameVisual
        itemMeta={meta}
        photoUrl={photoUrl}
        naturalWidth={photo?.width}
        naturalHeight={photo?.height}
        cardRatio={photoCardRatio(photo)}
        widthMm={widthMm}
        heightMm={heightMm}
        isSquare={isSquare}
        onCaptionClick={interactive ? focusTextArea : undefined}
      />
    );
  };
  // Safe fallback for the sidebar's own layout/text/colour props while
  // nothing is selected — never actually shown (the Layout/Couleurs/Texte
  // tabs aren't in PrintUnitSidebar's own tabs list without a selection),
  // just keeps those props non-nullable instead of threading `| null`
  // through every one of them.
  const activeMeta = selectedMeta ?? DEFAULT_ITEM_META;
  const updateActiveMeta = (patch: Partial<EditorItemMeta>) => {
    if (selectedPhotoId) updateItemMeta(selectedPhotoId, patch);
  };
  const cropPhoto = activeCropId ? sourcePhotosById[activeCropId] : null;
  const filterPhoto = activeFilterId ? sourcePhotosById[activeFilterId] : null;
  // Same orientation-aware ratio as PrintItemCard/PrintPreviewOverlay's own
  // cardRatio — lets the filter dialog's preview box match the crop
  // rectangle's true shape instead of defaulting to square.
  const filterCardRatio = isSquare
    ? 1
    : (filterPhoto?.width ?? 0) > (filterPhoto?.height ?? 0)
      ? 1 / aspectRatio
      : aspectRatio;
  // Next/prev within the crop dialog walk the same order as the grid
  // itself (eligible) — clamped, not wrapping (no button at either end),
  // same convention as AlbumPhotoViewerPage's own prevPhoto/nextPhoto.
  const cropIndex = activeCropId ? eligible.findIndex((p) => p.id === activeCropId) : -1;
  const cropPrevId = cropIndex > 0 ? eligible[cropIndex - 1].id : null;
  const cropNextId = cropIndex >= 0 && cropIndex < eligible.length - 1 ? eligible[cropIndex + 1].id : null;
  // Keeps the current selection in sync with whichever photo the crop
  // dialog is showing, same as opening it from the grid does. direction
  // drives the dialog's own slide transition (see cropDirection above).
  const goToCropPhoto = (photoId: string, direction: 1 | -1) => {
    setActiveCropId(photoId);
    setSelectedPhotoId(photoId);
    setCropDirection(direction);
  };
  const closeDeleteConfirm = () => {
    setPendingDeletePhotoId(null);
    setPendingDeleteFromCrop(false);
  };
  // Actually removes the pending photo once the confirm modal is accepted.
  // Same "stay in the crop flow on whichever neighbour is still there"
  // behaviour as before confirmation was added — only closes the crop
  // dialog if this was the last print left to crop.
  const confirmDeletePhoto = () => {
    const photoId = pendingDeletePhotoId;
    if (!photoId) return;
    removeItem(photoId);
    if (photoId === activeCropId) {
      if (cropNextId) goToCropPhoto(cropNextId, 1);
      else if (cropPrevId) goToCropPhoto(cropPrevId, -1);
      else closeCrop();
    }
    closeDeleteConfirm();
  };
  // Same prev/next-within-the-grid navigation as the crop dialog above —
  // filtering one photo then wanting to filter the next one used to mean
  // closing this dialog and reopening it from that card's own hover menu.
  const filterIndex = activeFilterId ? eligible.findIndex((p) => p.id === activeFilterId) : -1;
  const filterPrevId = filterIndex > 0 ? eligible[filterIndex - 1].id : null;
  const filterNextId = filterIndex >= 0 && filterIndex < eligible.length - 1 ? eligible[filterIndex + 1].id : null;
  const goToFilterPhoto = (photoId: string, direction: 1 | -1) => {
    setActiveFilterId(photoId);
    setSelectedPhotoId(photoId);
    setFilterDirection(direction);
  };

  const ContinueButton = ({ className }: { className?: string }) => (
    <button className={className} disabled={eligible.length === 0 || submitting || (!!shareToken && !canManagePhotos)} onClick={handleSubmit}>
      {submitting ? (
        <Loader />
      ) : (
        <>
          <span>
            {shareToken
              ? t("print:editor.save_changes", "Save changes")
              : t("print:step_check.continue", "Continue")}
          </span>
          <ChevronRight size={20} />
        </>
      )}
    </button>
  );

  // Exactly one of these ever applies — .scrollArea_sidebarOpen's own 340px
  // padding assumes the panel is at full width, so a collapsed desktop
  // panel needs its own smaller reservation instead of both stacking.
  // Neither Comments nor Reorder mode affect this anymore — the rail stays
  // exactly as it was in both cases (see PrintUnitSidebar, which dropped
  // isCommentsOpen and isReorderMode), and whatever needs the extra room
  // (Comments & Likes view) sits on top of it via z-index instead of the
  // grid reflowing into reclaimed space.
  const sidebarVisible = !isMobile || selectedPhotoId;
  const sidebarPaddingClass = !sidebarVisible
    ? null
    : !isMobile && isSidebarCollapsed
      ? styles.scrollArea_sidebarCollapsed
      : styles.scrollArea_sidebarOpen;

  return (
    <div className={styles.page}>
      <header
        className={classNames(
          styles.header,
          (chromeHidden || mobileSheetOpen) && styles.header_hidden,
          // Matches BookCommentsView's own equivalent editor-header swap
          // exactly (font-size, height) — see .header_comments' own doc
          // comment — rather than this page's own default, taller/larger
          // header used everywhere else.
          showComments && styles.header_comments,
        )}
      >
        {isReorderMode ? (
          // Same "swap the whole header's chrome out" treatment as the book
          // editor's own Sort mode (BookEditorToolbar hides, PrintBookView's
          // header takes over) — here condensed to one bar since there's no
          // Move/Delete split to switch between, just a title, hint and Done.
          <>
            <button
              type="button"
              className={styles.backBtn}
              onClick={() => setIsReorderMode(false)}
              aria-label={t("common:close", "Close")}
            >
              <X size={20} />
            </button>
            <div className={styles.headerContent}>
              <h1 className={styles.title}>{t("print:editor.reorder.title", "Reorder prints")}</h1>
            </div>
            <div className={styles.headerActions}>
              <button
                type="button"
                className={styles.headerContinueBtn}
                onClick={() => setIsReorderMode(false)}
              >
                <Check size={16} strokeWidth={2.5} />
                {t("print:editor.reorder.apply", "Apply")}
              </button>
            </div>
          </>
        ) : showComments ? (
          // Same "swap the whole header's chrome out" treatment as the book
          // editor's own comments mode (PrintBookView.tsx) — the normal
          // title/steps/product-count/Continue read wrong while the
          // Comments & Likes panel covers the rest of the page below this
          // header. Desktop and mobile alike, not just mobile — the panel
          // is a full-view takeover on both.
          <>
            <button
              type="button"
              className={styles.backBtn}
              onClick={() => {
                setShowComments(false);
                setActivityJumpTarget(null);
              }}
              aria-label={t("common:close", "Close")}
            >
              <X size={20} />
            </button>
            <div className={styles.headerContent}>
              <h1 className={classNames(styles.title, styles.title_comments)}>
                {t("print:editor.comments_title", "Comments & likes")}
              </h1>
            </div>
            <div className={styles.headerActions} />
          </>
        ) : (
          <>
            <Link to={backUrl} className={styles.backBtn} aria-label={t("common:back", "Back")}>
              <ChevronLeft size={20} />
            </Link>
            {/* Three tiers, all CSS-driven off .headerContent_main/
                .title_main/.mainHeaderDivider's own media queries (see
                each's comment) — mobile (<1024px) stays the normal
                in-flow centred layout; 1024–1395px goes left-aligned
                right next to the back button (a real .mainHeaderDivider
                marks that boundary there); ≥1396px centres on the
                *page's own* full width instead (position:absolute), wide
                enough there that the back button/headerActions no longer
                crowd a truly centred title the way they would at the
                narrower desktop tier. Rendered unconditionally — the
                divider is invisible outside its own 1024–1395px range,
                no JS gate needed. */}
            <span className={classNames(styles.actionsDivider, styles.mainHeaderDivider)} />
            <div className={classNames(styles.headerContent, styles.headerContent_main)}>
              <div className={styles.steps}>
                {[0, 1, 2].map((i) => (
                  <span key={i} className={classNames(styles.stepDot, i === 0 && styles.stepDot_active)} />
                ))}
              </div>
              <h1 className={classNames(styles.title, styles.title_main)}>
                {t("print:unit_delivery.item_title", "Tirages photo")}
                {/* Desktop only — mobile already shows its own count in
                    .productSummaryMobileLine1 just below, showing it twice
                    there was redundant. totalQuantity (every print's own
                    quantity summed), not eligible.length (distinct print
                    cards) — a card with quantity 3 is 3 prints, not 1, so
                    this reads as "how many physical prints" rather than
                    "how many different photos". */}
                {!isMobile && totalQuantity > 0 &&
                  ` · ${t("print:unit_delivery.print_count", "{{count}} print{{suffix}}", {
                    count: totalQuantity,
                    suffix: totalQuantity !== 1 ? "s" : "",
                  })}`}
              </h1>
            </div>
            <div className={styles.headerActions}>
              {/* Desktop only — mobile reaches these through the "More options"
                  bottom sheet instead (see productSummaryMobile's own trigger
                  button below), there's no room for two more icon buttons in
                  the mobile header alongside back/title/Continue. */}
              {!isMobile && (
                <>
                  {/* Sort by date — Reorder mode's own header dropped this
                      (just Close/title/Apply there now, no room for a
                      fourth control at that width), so it only lives here.
                      Also hidden while the Comments & Likes panel is open
                      (!showComments) — same "no grid-affecting action while
                      that surface is up" call as reorder mode, and sorting
                      isn't meaningful when the grid itself isn't in view.
                      Sits left of Comments/Share (its own group, separated
                      by .actionsDivider) — grid-affecting actions first,
                      social/sharing actions second. */}
                  {!showComments && eligible.length > 1 && (
                    <div className={styles.reorderSortWrap}>
                      <button
                        type="button"
                        ref={sortMenuBtnRef}
                        className={styles.headerShareBtn}
                        onClick={() => {
                          setShowSortMenu((v) => !v);
                          hideHeaderTooltip();
                        }}
                        onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("print:editor.reorder.sort_by_date", "Sort by date"))}
                        onMouseLeave={hideHeaderTooltip}
                        onFocus={(e) => showHeaderTooltip(e.currentTarget, t("print:editor.reorder.sort_by_date", "Sort by date"))}
                        onBlur={hideHeaderTooltip}
                        aria-label={t("print:editor.reorder.sort_by_date", "Sort by date")}
                      >
                        <SortTriggerIcon size={18} strokeWidth={2.5} />
                      </button>
                      {showSortMenu && sortMenuPosition && createPortal(
                        <div
                          ref={sortMenuListRef}
                          className={styles.reorderSortMenu}
                          style={{ position: "fixed", top: sortMenuPosition.top, left: sortMenuPosition.left }}
                        >
                          <button
                            type="button"
                            className={styles.reorderSortMenuItem}
                            onClick={() => sortReorderByDate("newest")}
                          >
                            <CalendarArrowDown size={16} strokeWidth={2} />
                            {t("print:editor.reorder.sort_newest", "Plus récent d'abord")}
                          </button>
                          <button
                            type="button"
                            className={styles.reorderSortMenuItem}
                            onClick={() => sortReorderByDate("oldest")}
                          >
                            <CalendarArrowUp size={16} strokeWidth={2} />
                            {t("print:editor.reorder.sort_oldest", "Plus ancien d'abord")}
                          </button>
                        </div>,
                        document.body,
                      )}
                    </div>
                  )}
                  {/* Recto-Verso only — page-level toggle for every pair in
                      the grid at once (see PrintUnitEditorPage's own
                      pairViewMode/setPairViewMode). Sits right next to Sort
                      by date, same "grid-affecting action" group, hidden
                      the same way while the Comments & Likes panel covers
                      the grid. Icon reflects the mode a click switches
                      *to*, not the current one — same convention as the
                      per-card flip button this replaced. */}
                  {!showComments && isRectoVerso && (
                    <button
                      type="button"
                      className={styles.headerShareBtn}
                      onClick={() => {
                        setPairViewMode((m) => (m === "single" ? "pair" : "single"));
                        hideHeaderTooltip();
                      }}
                      onMouseEnter={(e) =>
                        showHeaderTooltip(
                          e.currentTarget,
                          pairViewMode === "single"
                            ? t("print:editor.view_pair", "Show recto and verso together")
                            : t("print:editor.view_single", "Show recto and verso one at a time"),
                        )
                      }
                      onMouseLeave={hideHeaderTooltip}
                      onFocus={(e) =>
                        showHeaderTooltip(
                          e.currentTarget,
                          pairViewMode === "single"
                            ? t("print:editor.view_pair", "Show recto and verso together")
                            : t("print:editor.view_single", "Show recto and verso one at a time"),
                        )
                      }
                      onBlur={hideHeaderTooltip}
                      aria-pressed={pairViewMode === "pair"}
                      aria-label={
                        pairViewMode === "single"
                          ? t("print:editor.view_pair", "Show recto and verso together")
                          : t("print:editor.view_single", "Show recto and verso one at a time")
                      }
                    >
                      {pairViewMode === "single" ? <Columns2 size={18} strokeWidth={2.5} /> : <RectangleVertical size={18} strokeWidth={2.5} />}
                    </button>
                  )}
                  {!showComments && (eligible.length > 1 || isRectoVerso) && canOpenCommentsDialog && (
                    <span className={styles.actionsDivider} />
                  )}
                  {canOpenCommentsDialog && (
                    <button
                      type="button"
                      className={styles.headerShareBtn}
                      onClick={() => {
                        // Always a fresh, non-jump open/close from this
                        // general entry point — a stale activityJumpTarget
                        // left over from an earlier Activity-row click
                        // would otherwise silently keep steering this
                        // button's own next open to that old print/tab
                        // instead of the default first target.
                        setActivityJumpTarget(null);
                        setShowComments((v) => !v);
                        hideHeaderTooltip();
                      }}
                      onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("print:editor.open_comments", "Comments & Likes"))}
                      onMouseLeave={hideHeaderTooltip}
                      onFocus={(e) => showHeaderTooltip(e.currentTarget, t("print:editor.open_comments", "Comments & Likes"))}
                      onBlur={hideHeaderTooltip}
                      aria-label={t("print:editor.open_comments", "Comments & Likes")}
                    >
                      <MessageCircleHeart size={21} strokeWidth={2} />
                      {!!feedbackBadgeCount && (
                        <span className={styles.headerCommentBadge}>
                          {feedbackBadgeCount > 99 ? "99+" : feedbackBadgeCount}
                        </span>
                      )}
                    </button>
                  )}
                  {/* Owner only — orders.getActivity (ProjectActivityModal's
                      own query) is a protectedProcedure, no guest session
                      (even "edit" tier) can call it. Reuses the exact same
                      ProjectActivityModal ProProjectsPage's own Activity
                      menu item opens — the project's whole guest-activity
                      history, not just this editing session's own — rather
                      than a second, editor-scoped implementation. */}
                  {!shareToken && activeOrderId && (
                    <button
                      type="button"
                      className={styles.headerShareBtn}
                      onClick={() => {
                        setShowActivity(true);
                        hideHeaderTooltip();
                      }}
                      onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("print:editor.open_activity", "Activity"))}
                      onMouseLeave={hideHeaderTooltip}
                      onFocus={(e) => showHeaderTooltip(e.currentTarget, t("print:editor.open_activity", "Activity"))}
                      onBlur={hideHeaderTooltip}
                      aria-label={t("print:editor.open_activity", "Activity")}
                    >
                      <History size={19} strokeWidth={2} />
                      {!!activityCount && (
                        <span className={styles.headerCommentBadge}>
                          {activityCount > 99 ? "99+" : activityCount}
                        </span>
                      )}
                    </button>
                  )}
                  {!shareToken && activeOrderId && (
                    <button
                      type="button"
                      className={styles.headerShareBtn}
                      onClick={() => {
                        setShowShareModal(true);
                        hideHeaderTooltip();
                      }}
                      onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("print:order_share.open_modal", "Share draft"))}
                      onMouseLeave={hideHeaderTooltip}
                      onFocus={(e) => showHeaderTooltip(e.currentTarget, t("print:order_share.open_modal", "Share draft"))}
                      onBlur={hideHeaderTooltip}
                      aria-label={t("print:order_share.open_modal", "Share draft")}
                    >
                      <Share2 size={18} strokeWidth={2.5} />
                    </button>
                  )}
                  {canOpenCommentsDialog || eligible.length > 1 ? (
                    <span className={styles.actionsDivider} />
                  ) : null}
                </>
              )}
              <ContinueButton className={styles.headerContinueBtn} />
            </div>
          </>
        )}
      </header>

      {headerTooltip && createPortal(
        <div
          className={styles.headerTooltipBubble}
          style={{ position: "fixed", top: headerTooltip.top, left: headerTooltip.left }}
        >
          {headerTooltip.label}
        </div>,
        document.body,
      )}

      {/* Mobile only (desktop keeps this inside PrintUnitSidebar's own
          docked panel instead — see PrintUnitSidebar.tsx's desktopContent)
          — same shape/role as the book editor's own mobile
          ProductSummaryBar: a persistent product/format context bar right
          below the header, not tied to any selection state, collapsing
          away on scroll rather than via any close button. */}
      <div className={classNames(styles.productSummaryMobile, (chromeHidden || mobileSheetOpen || (isMobile && showComments) || isReorderMode) && styles.productSummaryMobile_hidden)}>
        <div className={styles.productSummaryMobileText}>
          <div className={styles.productSummaryMobileLine1}>
            {sizeLabel} ·{" "}
            {/* totalQuantity (every print's own quantity summed), not
                eligible.length (distinct print cards) — same "how many
                physical prints, not how many different photos" reasoning
                as the desktop header's own identical count just above,
                same translation key/wording reused for consistency. */}
            {totalQuantity > 0 &&
              `${t("print:unit_delivery.print_count", "{{count}} print{{suffix}}", {
                count: totalQuantity,
                suffix: totalQuantity !== 1 ? "s" : "",
              })} · `}
            {totalPriceDA.toLocaleString("fr-DZ")} DA
          </div>
          <div className={styles.productSummaryMobileLine2}>
            {/* Recto-Verso is a format/binding trait, not a paper finish —
                shown right before the real finish (Glossy, the only one
                this catalog offers today) rather than replacing it, since
                a Recto-Verso print still gets printed on glossy paper.
                Plain text, not .productSummaryMobileFinish's own uppercase
                treatment — that's reserved for the actual finish name. */}
            {isRectoVerso && <span>{t("print:editor.sidebar.recto_verso", "Recto-Verso")} · </span>}
            <span className={styles.productSummaryMobileFinish}>{t("print:book_paper_finish.glossy_name", "Glossy")}</span>
            {/* Format/product change spins up a brand-new order via the
                authenticated orders.create — not just "editing this print",
                but creating a new one under the *owner's* account. Even an
                edit-tier guest can't legitimately do that (it would 401),
                so this is gated on !shareToken specifically, not
                canEditStyle. */}
            {!shareToken && (
              <button type="button" onClick={() => setProductEditOpen(true)} className={styles.productSummaryMobileEditBtn}>
                <Pencil size={13} strokeWidth={2.5} />
                {t("print:editor.sidebar.edit_format", "Modifier")}
              </button>
            )}
          </div>
        </div>
        {/* Add photos moved to the always-visible fabStack FAB below (see
            its own doc comment) — this button now opens the "More options"
            sheet (Add photos/Share/Comments) instead, so the mobile header
            row doesn't need three separate icon buttons crammed into it. */}
        <button
          type="button"
          className={styles.productSummaryMobileAddBtn}
          onClick={() => setShowMobileOptions(true)}
          aria-label={t("print:editor.more_options", "More options")}
        >
          <MoreHorizontal size={18} strokeWidth={2.5} />
          {!!feedbackBadgeCount && (
            <span className={styles.headerCommentBadge}>
              {feedbackBadgeCount > 99 ? "99+" : feedbackBadgeCount}
            </span>
          )}
        </button>
      </div>

      {/* ─── Body — everything below the header. position:relative so
          PrintUnitSidebar's .desktopPanel and PrintPreviewOverlay's own
          overlay (both position:absolute now, not position:fixed — see
          PrintUnitEditorPage.module.css's .body comment) resolve against
          *this* instead of drifting with MainLayout's motion.div. ────────── */}
      <div className={styles.body}>
      <div
        ref={scrollAreaRef}
        className={classNames(styles.scrollArea, sidebarPaddingClass)}
        onScroll={handleScrollAreaScroll}
      >
      {ineligible.length > 0 && !bannerDismissed && (
        <div className={styles.ineligibleBanner} role="alert">
          <CircleAlert size={16} className={styles.ineligibleBannerIcon} />
          <span className={styles.ineligibleBannerText}>
            {t("print:step_selection.non_eligible_message", {
              defaultValue: "{{count}} photo(s) have low resolution and may print at reduced quality.",
              count: ineligible.length,
            })}
            {" "}
            {ineligible.map((photo, i) => (
              <Fragment key={photo.id}>
                {i > 0 && ", "}
                <button
                  type="button"
                  className={styles.ineligibleBannerLink}
                  // Scroll + highlight only — not selectPhoto, which would
                  // also open the sidebar onto that print's Layout/Texte
                  // tab. This is just "show me which one", not "let me
                  // edit it".
                  onClick={() => highlightPhoto(photo.id)}
                >
                  {t("print:editor.print", "Print {{n}}", {
                    n: eligible.findIndex((p) => p.id === photo.id) + 1,
                  })}
                </button>
              </Fragment>
            ))}
          </span>
          <button
            className={styles.ineligibleBannerClose}
            onClick={() => setBannerDismissed(true)}
            aria-label={t("common:close", "Close")}
          >
            ×
          </button>
        </div>
      )}

      {eligible.length === 0 ? (
        <div className={styles.empty}>
          <Illustrations.PhotosEmpty className={styles.emptyIllustration} />
          <p>{t("print:step_selection.no_photos_yet", "No photos selected yet.")}</p>
          <button
            type="button"
            className={styles.addPhotosBtn}
            onClick={() => setShowPhotoSelection(true)}
          >
            <Plus size={14} strokeWidth={2.5} />
            {t("print:step_selection.add_photos", "Add photos")}
          </button>
        </div>
      ) : (
        <div
          className={classNames(
            styles.grid,
            !isMobile && isSidebarCollapsed && styles.grid_sidebarCollapsed,
            isRectoVerso && pairViewMode === "pair" && styles.grid_pairView,
          )}
          onClick={(e) => {
            // Only when the click landed directly on the grid's own empty
            // space (gaps/padding, not bubbled up from a card or a
            // button inside one) — e.target === e.currentTarget is the
            // standard "clicked the background, not a child" check.
            // Desktop only: the sidebar is always visible there anyway
            // (see PrintUnitEditorPage's own idle-Photos-tab change), so
            // clicking away from a card is a natural way to deselect it;
            // on mobile the sidebar is a bottom sheet with its own close
            // button instead.
            if (!isMobile && e.target === e.currentTarget) {
              setSelectedPhotoId(null);
              setIsSidebarCollapsed(true);
            }
          }}
        >
          {eligible.map((photo, i) => {
            const itemMeta = getItemMeta(photo.id);
            return (
              <PrintItemCard
                key={photo.id}
                index={i}
                photo={photo}
                itemMeta={itemMeta}
                aspectRatio={aspectRatio}
                isSquare={isSquare}
                widthMm={widthMm}
                heightMm={heightMm}
                minPixels={minPixels}
                isRectoVerso={isRectoVerso}
                pairViewMode={pairViewMode}
                isSelected={selectedPhotoId === photo.id}
                // add_photos guests can't edit style (canEditStyle is
                // false for them), so a tap opens the same read-only
                // photo previewer the "preview" tier links to from its
                // own gallery (SharedPrintPhotoViewerPage) instead of
                // the edit sidebar.
                onSelect={
                  isAddPhotosGuest
                    ? () => {
                        const itemId = printInfoItemIdByPhotoId[photo.id];
                        if (itemId) navigate(`/print/shared/${shareToken}/photos/${itemId}`);
                      }
                    : () => selectPhoto(photo.id)
                }
                onIncrement={() => changeQuantity(photo.id, 1)}
                onDecrement={() => changeQuantity(photo.id, -1)}
                onSetQuantity={(quantity) => setQuantityDirect(photo.id, quantity)}
                onRemove={() => requestRemoveItem(photo.id)}
                onEditCaption={() => {
                  selectPhoto(photo.id);
                  setSidebarTab("text");
                  setFocusTextSignal((n) => n + 1);
                }}
                onOpenCrop={() => openPhotoCrop(photo.id)}
                onOpenFilter={() => setActiveFilterId(photo.id)}
                onOpenLayout={() => openPhotoLayout(photo.id)}
                canEditStyle={canEditStyle}
                photoUrl={shareToken ? guestPhotoUrlsById[photo.id] : undefined}
                feedback={
                  isAddPhotosGuest
                    ? {
                        isFavorited: favoritedPhotoIds.has(photo.id),
                        onToggleFavorite: () => handleToggleGuestFavorite(photo.id),
                        favoriteCount: feedbackCountsByPhotoId[photo.id]?.favoriteCount ?? 0,
                        onOpenLikers: () => setOpenLikersPhotoId(photo.id),
                        commentCount: feedbackCountsByPhotoId[photo.id]?.commentCount ?? 0,
                        onOpenComments: () => setOpenCommentsPhotoId(photo.id),
                        isCommentedByMe: commentedPhotoIds.has(photo.id),
                        canComment: shareCanComment !== false,
                      }
                    : undefined
                }
                isHighlighted={highlightedPhotoId === photo.id}
              />
            );
          })}
          {/* .printCell itself as the wrapper (see .addMoreCell's own
              comment) — hidden cellLabel/qtyRow spacers either side keep
              this tile's own total height identical to a real card's, so
              .grid's align-items:flex-end lands its photo-shaped button at
              the same height as every other card's photo, not lower. The
              qtyRow spacer only applies when real cards have one too
              (canEditStyle) — add_photos guests' own cards render no
              qtyRow at all (PrintItemCard's own quantityControl is null
              for them), so keeping this tile's own spacer made it taller
              than its actual neighbours, throwing off flex-end's own
              bottom alignment for that row. This tile has no real photo to
              orient against (unlike photoCardRatio, which flips to match
              each photo's own portrait/landscape), so it just takes the
              product's own natural shape — square formats stay square,
              a portrait or landscape format's own widthMm/heightMm ratio
              otherwise. */}
          <div
            className={classNames(styles.printCell, styles.addMoreCell)}
            style={{ width: `calc(var(--cell-base) * ${Math.sqrt(isSquare ? 1 : aspectRatio)})` }}
          >
            <div className={classNames(styles.cellLabel, styles.addMoreCellSpacer)}>&nbsp;</div>
            <button
              type="button"
              className={styles.addMoreBtn}
              style={{ aspectRatio: isSquare ? 1 : aspectRatio }}
              onClick={() => setShowPhotoSelection(true)}
            >
              <span className={styles.addMoreBtnInner}>
                <Plus size={26} strokeWidth={2.5} />
                {t("print:step_selection.add_photos", "Add photos")}
              </span>
            </button>
            {canEditStyle && (
              <div className={classNames(styles.qtyRow, styles.addMoreCellSpacer)} aria-hidden="true">
                <span className={styles.qtyBtn} />
                <span className={styles.qtyValue}>1</span>
                <span className={styles.qtyBtn} />
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      {/* Live zoomed preview while editing a selected print — scoped to the
          grid's own area (below the page header, right of the sidebar on
          desktop), not a full-screen takeover, so the header stays
          reachable. On desktop this only shows for text cards (the sidebar
          itself sits docked beside the grid there, so every *other* card
          is already visible without it — this is just a bigger look at
          text specifically, where the grid's own wireframe bars don't show
          the real thing). On mobile the sidebar becomes a bottom sheet
          that covers the grid entirely instead, so *every* layout type
          needs this to see its own live layout/colour changes while
          editing, not just text — matching the book editor's own mobile
          page-edit screen (preview up top, options panel below). cardRatio
          here is the *real* format ratio (10x15/10x10/11x15/...'s own
          widthMm/heightMm, via aspectRatio/isSquare from
          usePrintUnitProduct) — not the grid's own stylised 303:202 look,
          which would show every format at the same shape instead of each
          one's true proportions. Orientation (landscape/portrait) still
          follows *this specific* photo, same as the grid card itself. */}
      {selectedPhotoId && selectedMeta && (selectedMeta.layoutType === "text" || isMobile) && (
        <PrintPreviewOverlay
          photoKey={selectedPhotoId}
          carouselRef={carouselRef}
          title={t("print:editor.print", "Print {{n}}", {
            n: selectedIndex + 1,
          })}
          cardRatio={photoCardRatio(selectedPhoto)}
          // The carousel's own neighbouring panels each need their *own*
          // photo's orientation-aware ratio too, not this one shared —
          // see photoCardRatio's own doc comment for why.
          prevCardRatio={photoCardRatio(prevPhoto)}
          nextCardRatio={photoCardRatio(nextPhoto)}
          hideBar={isMobile}
          bottomReserve={isMobile ? sheetPeekHeight : 0}
          // Mobile only — same neighbouring-print walk as the photo-nav
          // pill's own buttons, just triggered by a swipe/drag on the
          // frame itself (the windowed carousel below) instead of a tap.
          onPrev={isMobile && selectedPrevId ? () => selectPhoto(selectedPrevId) : null}
          onNext={isMobile && selectedNextId ? () => selectPhoto(selectedNextId) : null}
          prevChildren={renderPreviewContent(prevMeta, prevPhoto, prevPhotoUrlValue, false)}
          nextChildren={renderPreviewContent(nextMeta, nextPhoto, nextPhotoUrlValue, false)}
          onClose={() => {
            setSelectedPhotoId(null);
            setIsSidebarCollapsed(true);
          }}
        >
          {renderPreviewContent(selectedMeta, selectedPhoto, selectedPhotoUrlValue, true)}
        </PrintPreviewOverlay>
      )}

      {/* Prev/next print + "N / total" — a standalone element, not part of
          PrintPreviewOverlay (which it sits below/outside of) nor of
          PrintUnitSidebar's own mobileSheet (which it sits above/outside
          of) — genuinely between the two, not nested in either. Positioned
          against .body directly (position:relative — see its own CSS)
          using the exact same sheetPeekHeight the sheet's own
          onPeekHeightChange already feeds up, so it tracks the sheet's
          current collapsed/expanded height without needing to be inside
          it. Mobile only — desktop's sidebar docks beside the grid
          instead of covering it, so every neighbouring card is already
          one click away there without this. */}
      {isMobile && selectedPhotoId && (selectedPrevId || selectedNextId) && (
        <div className={styles.photoNavRow} style={{ bottom: sheetPeekHeight }}>
          {selectedPrevId && (
            <button
              type="button"
              className={styles.photoNavBtn}
              onClick={() => (carouselRef.current ? carouselRef.current.triggerPrev() : selectPhoto(selectedPrevId))}
              aria-label={t("print:crop.prev_photo", "Previous photo")}
            >
              <ChevronLeft size={18} />
            </button>
          )}
          <span className={styles.photoNavCounter}>
            {selectedIndex + 1} / {eligible.length}
          </span>
          {selectedNextId && (
            <button
              type="button"
              className={styles.photoNavBtn}
              onClick={() => (carouselRef.current ? carouselRef.current.triggerNext() : selectPhoto(selectedNextId))}
              aria-label={t("print:crop.next_photo", "Next photo")}
            >
              <ChevronRight size={18} />
            </button>
          )}
        </div>
      )}

      {/* Always mounted now, on both desktop and mobile — desktop already
          was (collapsed to an icon-only rail until a photo is selected,
          see selectPhoto/onClose below). Mobile used to mount/unmount the
          whole sheet per selection instead, which meant every tap on
          "Layout" paid for a full fresh mount (refs, ResizeObservers, the
          layout grid) at the exact moment its own slide-up spring started
          — competing with the animation for main-thread time and reading
          as stutter. PrintUnitSidebar now parks itself off-screen
          (translateY 100%) via its own hasSelection check instead of being
          unmounted, so opening it is just a transform animation on an
          already-painted subtree. */}
      <PrintUnitSidebar
          activeTab={sidebarTab}
          onChangeActiveTab={setSidebarTab}
          focusTextSignal={focusTextSignal}
          onTextFocusChange={setIsTextAreaFocused}
          isCollapsed={!isMobile && isSidebarCollapsed}
          sizeLabel={sizeLabel}
          priceDA={totalPriceDA}
          isRectoVerso={isRectoVerso}
          paperFinish={currentPaperFinish}
          allowText={allowText}
          allowPolaroid={allowPolaroid}
          selectedPhotoId={selectedPhotoId}
          printLabel={
            selectedPhotoId
              ? t("print:editor.print", "Print {{n}}", {
                  n: eligible.findIndex((p) => p.id === selectedPhotoId) + 1,
                })
              : ""
          }
          onAddPhotos={() => setShowPhotoSelection(true)}
          onEditFormat={shareToken ? null : () => setProductEditOpen(true)}
          onEnterReorderMode={canManagePhotos && eligible.length > 1 ? enterReorderMode : null}
          onSetQuantityForAll={canEditStyle && eligible.length > 1 ? () => setShowQuantityForAll(true) : null}
          layoutType={activeMeta.layoutType as PrintLayoutType}
          // Recto-Verso's own verso side shares this exact rich editor
          // (font/size/bold/italic/colour) with a real text card, but its
          // own text content lives in a separate field — captionText, not
          // layoutText — since layoutType here still describes the
          // *recto* side's own presentation (photo/photo_border/etc, see
          // allowText's own comment: Recto-Verso never allows layoutType
          // "text"), not "this print is a text card". PrintUnitSidebar
          // itself stays unaware of the distinction — it only ever reads/
          // writes whichever field this prop points at.
          layoutText={isRectoVerso ? (activeMeta.captionText ?? "") : (activeMeta.layoutText ?? "")}
          layoutColor={activeMeta.layoutColor}
          layoutBorderColor={activeMeta.layoutBorderColor}
          layoutTextFont={activeMeta.layoutTextFont}
          layoutTextSize={activeMeta.layoutTextSize}
          layoutTextBold={activeMeta.layoutTextBold}
          layoutTextItalic={activeMeta.layoutTextItalic}
          borderWidthMm={activeMeta.borderWidthMm}
          onChangeLayoutType={(type) => {
            updateActiveMeta({
              layoutType: type,
              // Defaults to the "Fine" preset (2.5mm, PrintUnitSidebar's
              // own BORDER_WIDTH_PRESETS) for every bordered layout — a
              // fresh switch to one of them would otherwise start at the
              // old default of 0, matching none of the three presets.
              ...(BORDERED_LAYOUT_TYPES.has(type) && activeMeta.borderWidthMm < 1 ? { borderWidthMm: 2.5 } : {}),
            });
            // Desktop's sidebar is docked beside the grid (not a takeover
            // overlay like mobile's), so seeing the change means the
            // selected card actually being in view — see
            // scrollPhotoIntoView's own comment.
            if (!isMobile && selectedPhotoId) scrollPhotoIntoView(selectedPhotoId);
          }}
          onChangeLayoutText={(text) =>
            isRectoVerso
              ? updateActiveMeta({ captionText: text.slice(0, CAPTION_MAX) || null })
              : updateActiveMeta({ layoutText: text.slice(0, 300) || null })
          }
          onChangeColor={(color) => updateActiveMeta({ layoutColor: color })}
          onChangeBorderColor={(color) => updateActiveMeta({ layoutBorderColor: color })}
          onChangeTextFont={(font) => updateActiveMeta({ layoutTextFont: font })}
          onChangeTextSize={(size) => updateActiveMeta({ layoutTextSize: size })}
          onChangeTextBold={(bold) => updateActiveMeta({ layoutTextBold: bold })}
          onChangeTextItalic={(italic) => updateActiveMeta({ layoutTextItalic: italic })}
          onChangeBorderWidth={(mm) => updateActiveMeta({ borderWidthMm: mm })}
          onApplyToAll={() => canEditStyle && applyLayoutToAll()}
          // Now doubles as "collapse the panel back" — on mobile the flag
          // is unused (its own bottom sheet parks off-screen once
          // selectedPhotoId goes back to null, see PrintUnitSidebar's own
          // hasSelection), so this still just closes it there as before.
          onClose={() => {
            setSelectedPhotoId(null);
            setIsSidebarCollapsed(true);
          }}
          onPeekHeightChange={setSheetPeekHeight}
        />

      {/* Mobile: bare standalone Add-photos button before scroll, the full
          two-button pill once scrolled (desktop: pill only, purely
          chromeHidden-gated, same as before this whole FAB area existed on
          mobile at all) — AnimatePresence mode="wait" plays a small fade+
          scale between the two mobile states instead of an abrupt swap,
          same transition timing .fabStack itself already used for its own
          show/hide. */}
      {isMobile ? (
        <div className={styles.fabColumnMobile}>
          <AnimatePresence>
            {chromeHidden && (
              <motion.button
                key="fab-scroll-top-solo"
                type="button"
                className={classNames(styles.fabBtn, styles.fabBtnMobile, styles.fabBtn_scrollTop)}
                onClick={scrollToTop}
                aria-label={t("common:scroll_to_top", "Back to top")}
                style={{ backgroundColor: "#ffffff" }}
                initial={{ opacity: 0, scale: 0.85, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85, y: 10 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
              >
                <ArrowUp size={20} />
              </motion.button>
            )}
          </AnimatePresence>
          {/* Reorder mode: no second FAB here at all now — just Back to
              top above, same "tight, no room for a fourth control" call
              already made for the desktop reorder header (Close/title/
              Apply only, see that header's own comment). Add photos
              doesn't belong here either while dragging to reorder, so
              this slot is simply empty for the duration of reorder mode. */}
          {!isReorderMode && (
            <button
              type="button"
              className={classNames(styles.fabBtn, styles.fabBtn_addPhoto, styles.fabBtnMobile)}
              onClick={() => setShowPhotoSelection(true)}
              aria-label={t("print:step_selection.add_photos", "Add photos")}
            >
              <Plus size={20} strokeWidth={2.5} />
            </button>
          )}
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {chromeHidden && (
            <motion.div
              key="fab-stack-desktop"
              className={classNames(styles.fabStack, styles.fabStack_visible)}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <button
                type="button"
                className={styles.fabBtn}
                onClick={scrollToTop}
                aria-label={t("common:scroll_to_top", "Back to top")}
              >
                <ArrowUp size={20} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* Full replacement for .body's own canvas while reorder mode is
          active — same absolute-inset0-over-a-position:relative-ancestor
          recipe as the Comments & Likes view just below: sits on top of
          PrintUnitSidebar's docked rail via z-index (.reorderView: 220,
          above .desktopPanel's 200) instead of the rail sliding away or
          the grid reflowing to reclaim its width, so the rail is simply
          never visible while reordering, whatever state it was in. */}
      {isReorderMode && eligible.length > 0 && (
        <div className={styles.reorderView}>
          <DndContext sensors={reorderSensors} collisionDetection={closestCenter} onDragEnd={handleReorderDragEnd}>
            <SortableContext items={eligible.map((p) => p.id)} strategy={rectSortingStrategy}>
              <div className={styles.reorderGrid}>
                {eligible.map((photo) => (
                  <PrintReorderCard
                    key={photo.id}
                    photoId={photo.id}
                    photoUrl={shareToken ? guestPhotoUrlsById[photo.id] : undefined}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      )}

      {/* Full replacement for .body's own canvas while open — same
          absolute-inset0-over-a-position:relative-ancestor recipe as
          BookCommentsView.tsx's own .view (which replaces PrintBookView's
          canvas the same way), not a centered/backdropped modal — the
          header above (with its own Comments toggle button, which doubles
          as this panel's close affordance) stays visible and clickable. */}
      {showComments && canOpenCommentsDialog && activeOrderId && (
        shareToken ? (
          <SharedPrintCommentsPanel
            token={shareToken}
            orderId={activeOrderId}
            targets={commentTargets}
            widthMm={widthMm}
            heightMm={heightMm}
            isSquare={isSquare}
            onClose={() => setShowComments(false)}
          />
        ) : (
          <PrintCommentsPanel
            orderId={activeOrderId}
            targets={commentTargets}
            widthMm={widthMm}
            heightMm={heightMm}
            isSquare={isSquare}
            initialPhotoId={activityJumpTarget?.photoId}
            initialView={activityJumpTarget?.view}
            onClose={() => {
              setShowComments(false);
              setActivityJumpTarget(null);
            }}
          />
        )
      )}
      </div>

      {/* "add_photos" tier's own per-card like/comment dialogs — same trio
          SharedPrintPage.tsx's read-only "preview" tier view uses
          (PhotoCommentsPanel/PhotoLikersPanel/GuestNameModal), opened from
          each PrintItemCard's own PhotoFeedbackBadges instead of a header
          button (see isAddPhotosGuest's own doc above). */}
      {isAddPhotosGuest && openCommentsPhotoId && (
        <PhotoCommentsPanel
          comments={openPhotoComments as PhotoFeedbackComment[] | undefined}
          isLoading={photoCommentsLoading}
          canReply
          isSubmitting={createGuestPhotoComment.isPending}
          onSubmit={(authorName, content) =>
            createGuestPhotoComment.mutate({ token: shareToken!, photoId: openCommentsPhotoId, authorName, content, guestId })
          }
          onGuestNameSaved={setGuestName}
          currentGuestId={guestId}
          onClose={() => setOpenCommentsPhotoId(null)}
        />
      )}

      {isAddPhotosGuest && openLikersPhotoId && (
        <PhotoLikersPanel
          likers={openPhotoLikers as PhotoLiker[] | undefined}
          isLoading={photoLikersLoading}
          currentGuestId={guestId}
          onClose={() => setOpenLikersPhotoId(null)}
        />
      )}

      {isAddPhotosGuest && pendingFavoritePhotoId && (
        <GuestNameModal
          canEdit
          canComment
          onSubmit={(name) => {
            saveGuestName(name);
            setGuestName(name);
            toggleGuestFavorite.mutate({ token: shareToken!, photoId: pendingFavoritePhotoId, guestId, guestName: name });
            setPendingFavoritePhotoId(null);
          }}
          onClose={() => setPendingFavoritePhotoId(null)}
        />
      )}

      {/* Guest mode reuses the exact same modal as the book editor's own
          shareToken flow (Upload/My photos-connect/My Albums-connect/
          Google Photos) — a guest can upload their own photos, not just
          pick from a pro-curated pool, via the token-scoped
          orders.sharedGetUploadUrl/sharedConfirmUpload endpoints
          (shareKind="order" branches PhotoSelectionModal onto those
          instead of books' own identically-shaped pair). */}
      <AnimatePresence>
        {showPhotoSelection && (
          <PhotoSelectionModal
            initialSelectedIds={curatedPhotoIds ?? []}
            onConfirm={handlePhotoSelectionConfirm}
            onSkip={handlePhotoSelectionSkip}
            onRemove={handlePhotoSelectionRemove}
            albumId={shareToken ? undefined : albumId}
            shareToken={shareToken}
            shareKind="order"
          />
        )}
      </AnimatePresence>

      {/* Owner only, regardless of tier — a format/finish change edits
          *this* order in place now (applyFormatChange above), which even
          an edit-tier guest has no business doing; it's the owner's own
          product choice, not something to leave open to a share link. */}
      {!shareToken && (
        <PrintUnitProductEditDialog
          isOpen={isProductEditOpen}
          currentProductId={productId ?? ""}
          currentFinish={currentPaperFinish}
          isSaving={isChangingFormat}
          onClose={() => setProductEditOpen(false)}
          onValidate={async ({ productId: newProductId, paperFinish: newFinish }) => {
            const formatChanged = newProductId !== productId;
            const finishChanged = newFinish !== currentPaperFinish;
            if (!formatChanged && !finishChanged) {
              setProductEditOpen(false);
              return;
            }
            if (!formatChanged) {
              // Finish only — no ratio change, nothing on the photos
              // themselves is affected, so this never needs the
              // confirm-losing-crops prompt below.
              setIsChangingFormat(true);
              try {
                await setPaperFinish.mutateAsync({ orderId: activeOrderId!, paperFinish: newFinish });
                utils.printInfo.get.invalidate({ orderId: activeOrderId! });
                setProductEditOpen(false);
              } finally {
                setIsChangingFormat(false);
              }
              return;
            }
            // Format changed — every placed photo's own crop was computed
            // against the *old* ratio and won't make sense at the new one.
            // Nothing placed yet means nothing to lose, so that case skips
            // straight to applying it; otherwise this closes the edit
            // dialog and hands off to the confirm-losing-crops prompt
            // below instead of resetting crops silently.
            if (eligible.length === 0) {
              await applyFormatChange(newProductId, newFinish);
            } else {
              setProductEditOpen(false);
              setPendingFormatChange({ productId: newProductId, paperFinish: newFinish });
            }
          }}
        />
      )}

      <PrintUnitFormatChangeConfirmDialog
        isOpen={!!pendingFormatChange}
        isPending={isChangingFormat}
        onConfirm={() => {
          if (pendingFormatChange) applyFormatChange(pendingFormatChange.productId, pendingFormatChange.paperFinish);
        }}
        onClose={() => setPendingFormatChange(null)}
      />

      {/* AnimatePresence so QuantityForAllDialog's own mobile exit
          animation (slide-down + fade) actually gets to play instead of
          being cut off by an immediate unmount the moment
          showQuantityForAll flips false — same wrapping showMobileSortSheet
          below already gets for the same reason. Harmless on desktop,
          where the dialog doesn't use motion at all. */}
      <AnimatePresence>
        {showQuantityForAll && (
          <QuantityForAllDialog
            onApply={applyQuantityToAll}
            onCancel={() => setShowQuantityForAll(false)}
          />
        )}
      </AnimatePresence>

      {activeCropId && cropPhoto?.width && cropPhoto?.height && (
        <PrintUnitCropDialog
          // Forces a fresh mount per photo — Cropper's own crop/zoom state
          // is local to this component, and would otherwise carry over
          // from whichever photo the dialog was just showing.
          key={activeCropId}
          photoId={activeCropId}
          // The border/mat-adjusted window ratio, not the plain product
          // ratio — see computeCropWindowRatio's own doc comment for why
          // this has to match PrintItemCard/PrintFrameVisual/the server's
          // render exactly, or a saved crop frames a visibly different
          // region here than it does everywhere else it's drawn.
          printRatio={computeCropWindowRatio(
            getItemMeta(activeCropId).layoutType,
            widthMm,
            heightMm,
            isSquare,
            cropPhoto.width,
            cropPhoto.height,
            getItemMeta(activeCropId).borderWidthMm,
          )}
          naturalWidth={cropPhoto.width}
          naturalHeight={cropPhoto.height}
          minPixels={minPixels}
          initialCropInfo={getItemMeta(activeCropId).cropInfo}
          onPrev={cropPrevId ? () => goToCropPhoto(cropPrevId, -1) : null}
          onNext={cropNextId ? () => goToCropPhoto(cropNextId, 1) : null}
          direction={cropDirection}
          // Closes crop rather than stacking filter on top of it (used to
          // leave both mounted, filter opening on top) — react-easy-crop's
          // Cropper got stuck unresponsive once revealed again after the
          // filter dialog unmounted on top of it. Closing filter now lands
          // straight back on the main grid instead of back on crop.
          onOpenFilter={() => {
            setActiveFilterId(activeCropId);
            closeCrop();
          }}
          // Confirmed via the modal (see confirmDeletePhoto) before actually
          // removing — staying in the crop flow on whichever neighbour is
          // still there happens there too, not here.
          onDelete={() => requestRemoveItem(activeCropId, true)}
          onSave={(cropInfo) => {
            updateItemMeta(activeCropId, { cropInfo });
            closeCrop();
          }}
          onCancel={closeCrop}
          photoUrl={shareToken ? guestPhotoUrlsById[activeCropId] : undefined}
        />
      )}

      {activeFilterId && filterPhoto && (
        <PrintUnitFilterDialog
          // Forces a fresh mount per photo — this dialog's own selected-
          // preset/custom-slider state is local, and would otherwise carry
          // over from whichever photo it was just showing (same reasoning
          // as PrintUnitCropDialog's own key={activeCropId} above).
          key={activeFilterId}
          photoId={activeFilterId}
          currentFilter={getItemMeta(activeFilterId).filter}
          cropInfo={getItemMeta(activeFilterId).cropInfo}
          cardRatio={filterCardRatio}
          naturalWidth={filterPhoto.width}
          naturalHeight={filterPhoto.height}
          onPrev={filterPrevId ? () => goToFilterPhoto(filterPrevId, -1) : null}
          onNext={filterNextId ? () => goToFilterPhoto(filterNextId, 1) : null}
          direction={filterDirection}
          onSave={(filter) => {
            updateItemMeta(activeFilterId, { filter });
            setActiveFilterId(null);
            setFilterDirection(0);
          }}
          onCancel={() => {
            setActiveFilterId(null);
            setFilterDirection(0);
          }}
          photoUrl={shareToken ? guestPhotoUrlsById[activeFilterId] : undefined}
        />
      )}

      {/* Grid's own trash icon keeps the app's usual centred
          ConfirmDeleteModal — only the crop dialog (below) gets the
          native-gallery-style dark bottom sheet instead. */}
      {pendingDeletePhotoId && !pendingDeleteFromCrop && (
        <ConfirmDeleteModal
          title={t("print:editor.delete_photo_title", "Remove this photo?")}
          description={t(
            "print:editor.delete_photo_desc",
            "This removes the print from your order. This can't be undone.",
          )}
          confirmLabel={t("common:delete", "Delete")}
          onConfirm={confirmDeletePhoto}
          onClose={closeDeleteConfirm}
        />
      )}

      {/* Native gallery-app style (dark bottom-anchored card, title +
          left-aligned body + divider + split Cancel/Delete row) — only for
          the crop dialog's own delete button, so it reads right on top of
          that full-screen dark editor rather than the plain light grid. */}
      <AnimatePresence>
        {pendingDeletePhotoId && pendingDeleteFromCrop && (
          <motion.div
            key="delete-confirm-backdrop"
            className={styles.deleteConfirmBackdrop}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeDeleteConfirm();
            }}
          >
            <motion.div
              className={styles.deleteConfirmCard}
              role="alertdialog"
              aria-modal="true"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
            >
              <h2 className={styles.deleteConfirmTitle}>
                {t("print:editor.delete_photo_title", "Delete this photo?")}
              </h2>
              <p className={styles.deleteConfirmBody}>
                {t(
                  "print:editor.delete_photo_desc",
                  "This print will be removed from your order. This can't be undone.",
                )}
              </p>
              <div className={styles.deleteConfirmDivider} />
              <div className={styles.deleteConfirmActions}>
                <button type="button" className={styles.deleteConfirmCancel} onClick={closeDeleteConfirm}>
                  {t("common:cancel", "Cancel")}
                </button>
                <span className={styles.deleteConfirmActionsDivider} aria-hidden />
                <button type="button" className={styles.deleteConfirmDelete} onClick={confirmDeletePhoto}>
                  {t("common:delete", "Delete")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Guest-only — replaces the owner's navigate-to-Delivery step, which
          a share session must never reach (payment/shipping, authenticated
          only). Auto-dismisses (see the savedConfirmation effect above). */}
      <AnimatePresence>
        {savedConfirmation && (
          <motion.div
            key="saved-toast"
            className={styles.savedToast}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.2 }}
          >
            {t("print:editor.saved_toast", "Changes saved")}
          </motion.div>
        )}
      </AnimatePresence>

      {showShareModal && activeOrderId && (
        <ShareOrderModal orderId={activeOrderId} onClose={() => setShowShareModal(false)} />
      )}

      {showActivity && !shareToken && activeOrderId && (
        <ProjectActivityModal
          orderId={activeOrderId}
          productType="PHOTO_PRINT"
          onClose={() => setShowActivity(false)}
          onOpenPrint={handleOpenPrintFromActivity}
          desktopLayout="panel"
        />
      )}

      {/* Mobile-only "More options" sheet — same drag-to-dismiss bottom
          sheet recipe as the book editor's own BookEditorToolbar.tsx
          (handle/header/divider/row-list), copied rather than shared since
          there's no generic ActionSheet primitive in this codebase yet.
          Add photos is always available here (this editor never even
          mounts for a "preview"-tier guest — see SharedPrintPage.tsx's own
          isLocked branch — so there's nothing further to gate); Share/
          Comments stay owner-only, same as their desktop header buttons. */}
      <AnimatePresence>
        {showMobileOptions && (
          <>
            <motion.div
              key="mobile-options-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className={styles.optionsSheetOverlay}
              onClick={() => setShowMobileOptions(false)}
              aria-hidden
            />
            <motion.div
              key="mobile-options-sheet"
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) setShowMobileOptions(false);
              }}
              className={styles.optionsSheet}
              role="dialog"
              aria-modal="true"
            >
              <div className={styles.optionsSheetHandle} />
              <div className={styles.optionsSheetHeader}>
                <span className={styles.optionsSheetTitle}>{t("print:editor.more_options", "More options")}</span>
                <button
                  type="button"
                  className={styles.optionsSheetClose}
                  onClick={() => setShowMobileOptions(false)}
                  aria-label={t("common:close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>
              <div className={styles.optionsSheetDivider} />

              <button
                type="button"
                className={styles.optionsSheetItem}
                onClick={() => {
                  setShowMobileOptions(false);
                  setShowPhotoSelection(true);
                }}
              >
                <ImagePlus size={19} strokeWidth={2} />
                {t("print:step_selection.add_photos", "Add photos")}
              </button>

              {canManagePhotos && eligible.length > 1 && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowMobileOptions(false);
                    enterReorderMode();
                  }}
                >
                  <ArrowUpDown size={19} strokeWidth={2} />
                  {t("print:editor.reorder.title", "Reorder prints")}
                </button>
              )}

              {/* Opens its own sub-sheet (showMobileSortSheet below) with the
                  newest/oldest choice — a plain row here like every other
                  option in this list, not a header icon next to Close. */}
              {eligible.length > 1 && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowMobileOptions(false);
                    setShowMobileSortSheet(true);
                  }}
                >
                  <SortTriggerIcon size={19} strokeWidth={2} />
                  {t("print:editor.reorder.sort_by_date", "Sort by date")}
                </button>
              )}

              {/* Recto-Verso only — same page-level pairViewMode toggle as
                  the desktop header's own button next to Sort by date
                  (see PrintUnitEditorPage's own pairViewMode/
                  setPairViewMode) — mobile has no room for its own header
                  icon, so it lives here instead, same as every other
                  header-only action on this sheet. */}
              {isRectoVerso && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowMobileOptions(false);
                    setPairViewMode((m) => (m === "single" ? "pair" : "single"));
                  }}
                >
                  {pairViewMode === "single" ? <Columns2 size={19} strokeWidth={2} /> : <RectangleVertical size={19} strokeWidth={2} />}
                  {pairViewMode === "single"
                    ? t("print:editor.view_pair", "Show recto and verso together")
                    : t("print:editor.view_single", "Show recto and verso one at a time")}
                </button>
              )}

              {canEditStyle && eligible.length > 1 && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowMobileOptions(false);
                    setShowQuantityForAll(true);
                  }}
                >
                  <Hash size={19} strokeWidth={2} />
                  {t("print:editor.quantity_all_menu", "Set quantity for all")}
                </button>
              )}

              {canOpenCommentsDialog && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowMobileOptions(false);
                    setActivityJumpTarget(null);
                    setShowComments(true);
                  }}
                >
                  <MessageCircleHeart size={19} strokeWidth={2} />
                  {t("print:editor.open_comments", "Comments & Likes")}
                  {!!feedbackBadgeCount && (
                    <span className={styles.optionsSheetItemBadge}>
                      {feedbackBadgeCount > 99 ? "99+" : feedbackBadgeCount}
                    </span>
                  )}
                </button>
              )}
              {!shareToken && activeOrderId && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowMobileOptions(false);
                    setShowActivity(true);
                  }}
                >
                  <History size={19} strokeWidth={2} />
                  {t("print:editor.open_activity", "Activity")}
                  {!!activityCount && (
                    <span className={styles.optionsSheetItemBadge}>
                      {activityCount > 99 ? "99+" : activityCount}
                    </span>
                  )}
                </button>
              )}
              {!shareToken && activeOrderId && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowMobileOptions(false);
                    setShowShareModal(true);
                  }}
                >
                  <Share2 size={19} strokeWidth={2} />
                  {t("print:order_share.open_modal", "Share draft")}
                </button>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Second-level sheet, opened from the Options sheet's own header
          Sort icon (not a row inside that sheet) — same overlay/sheet/
          handle/header/divider/row-list recipe as the Options sheet above,
          just its own two rows (newest/oldest) instead of a longer action
          list. */}
      <AnimatePresence>
        {showMobileSortSheet && (
          <>
            <motion.div
              key="mobile-sort-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className={styles.optionsSheetOverlay}
              onClick={() => setShowMobileSortSheet(false)}
              aria-hidden
            />
            <motion.div
              key="mobile-sort-sheet"
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) setShowMobileSortSheet(false);
              }}
              className={styles.optionsSheet}
              role="dialog"
              aria-modal="true"
            >
              <div className={styles.optionsSheetHandle} />
              <div className={styles.optionsSheetHeader}>
                <span className={styles.optionsSheetTitle}>
                  {t("print:editor.reorder.sort_by_date", "Sort by date")}
                </span>
                <button
                  type="button"
                  className={styles.optionsSheetClose}
                  onClick={() => setShowMobileSortSheet(false)}
                  aria-label={t("common:close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>
              <div className={styles.optionsSheetDivider} />

              <button
                type="button"
                className={styles.optionsSheetItem}
                onClick={() => {
                  setShowMobileSortSheet(false);
                  sortReorderByDate("newest");
                }}
              >
                <CalendarArrowDown size={19} strokeWidth={2} />
                {t("print:editor.reorder.sort_newest", "Plus récent d'abord")}
              </button>
              <button
                type="button"
                className={styles.optionsSheetItem}
                onClick={() => {
                  setShowMobileSortSheet(false);
                  sortReorderByDate("oldest");
                }}
              >
                <CalendarArrowUp size={19} strokeWidth={2} />
                {t("print:editor.reorder.sort_oldest", "Plus ancien d'abord")}
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

// ─── Print item card ────────────────────────────────────────────────────────

type PrintItemCardProps = {
  index: number;
  photo: Photo;
  itemMeta: EditorItemMeta;
  aspectRatio: number;
  isSquare: boolean;
  /** Real physical size (mm) of the *declared* format, portrait
   * convention (usePrintUnitProduct) — needed alongside aspectRatio (their
   * own ratio alone) to compute a border/mat's real outward-bleed
   * proportion: a border is a fixed mm width, and what fraction of the
   * *photo's own* mm size that works out to depends on the format's
   * actual scale (10x15 vs 20x30), not just its shape. */
  widthMm: number;
  heightMm: number;
  /** Minimum (short, long) side in pixels for a sharp print at this
   * product's own dimensions — see PrintUnitCropDialog's own identical
   * prop. Reused here to warn when a saved manual crop (itemMeta.
   * cropInfo) zoomed in far enough that the cropped region itself no
   * longer meets that floor, even though the whole photo did. */
  minPixels: { short: number; long: number };
  isRectoVerso: boolean;
  /** Recto-Verso only — "single" shows one side at a time (flip button
   * in the qty pill switches between them), "pair" shows both side by
   * side. A page-level setting now (its own header toggle), not per-card
   * — see PrintUnitEditorPage's own pairViewMode/setPairViewMode. */
  pairViewMode: "single" | "pair";
  isSelected: boolean;
  onSelect: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  /** Typed directly into .qtyValue's own input — separate from
   * onIncrement/onDecrement's own delta-based changeQuantity, since a typed
   * value is absolute, not relative. */
  onSetQuantity: (quantity: number) => void;
  onRemove: () => void;
  onEditCaption: () => void;
  onOpenCrop: () => void;
  onOpenFilter: () => void;
  onOpenLayout: () => void;
  /** Guest add_photos tier only — hides every per-print style control
   * (crop/filter/layout/quantity), leaving just the remove affordance.
   * Always true for the owner and for a guest edit-tier session. */
  canEditStyle: boolean;
  /** Guest mode's pre-resolved signed URL (parent's own guestPhotoUrlsById,
   * sourced from orders.getSharedSignedUrl) — replaces this card's own
   * protectedProcedure photos.getSignedUrl query, which a guest session
   * could never call. */
  photoUrl?: string;
  /** "add_photos" tier only (isAddPhotosGuest) — see its own doc comment
   * for why that tier gets these per-card badges instead of the header's
   * Comments & Likes dialog "edit" tier/the owner get. Undefined (not just
   * false) for every other session, so this card never even computes the
   * badge markup for them. */
  feedback?: {
    isFavorited: boolean;
    onToggleFavorite: () => void;
    favoriteCount: number;
    onOpenLikers: () => void;
    commentCount: number;
    onOpenComments: () => void;
    isCommentedByMe: boolean;
    canComment: boolean;
  };
  /** Brief pulse after jumping here from the ineligibleBanner's own
   * "Print N" link (see highlightPhoto's own doc comment) — cleared by
   * its own timeout, not a sticky selection state. */
  isHighlighted?: boolean;
};

// PrintItemEditorPageEditable re-renders on essentially every interaction
// (typing in the sidebar, dragging a slider, scrolling) and passes each
// card a fresh `() => fn(photo.id)` closure per callback prop every time —
// React.memo's default shallow-props comparison would never skip a
// re-render because of that alone, so this comparator deliberately ignores
// the callback props (they're functionally identical across renders for a
// given photo/index — same underlying handler, same captured id) and only
// compares the data that actually determines what the card renders.
// `itemMeta`/`photo`/`minPixels` are all referentially stable for an
// untouched card across an unrelated re-render (updateItemMeta's shallow
// {...meta, [photoId]: ...} spread reuses every other entry's reference
// unchanged; sourcePhotosById's photo values come straight from React
// Query's own stable cache; minPixels is its own useMemo).
const printItemCardPropsEqual = (prev: PrintItemCardProps, next: PrintItemCardProps) =>
  prev.photo === next.photo &&
  prev.itemMeta === next.itemMeta &&
  prev.aspectRatio === next.aspectRatio &&
  prev.isSquare === next.isSquare &&
  prev.widthMm === next.widthMm &&
  prev.heightMm === next.heightMm &&
  prev.minPixels === next.minPixels &&
  prev.isRectoVerso === next.isRectoVerso &&
  prev.pairViewMode === next.pairViewMode &&
  prev.isSelected === next.isSelected &&
  prev.index === next.index &&
  prev.canEditStyle === next.canEditStyle &&
  prev.photoUrl === next.photoUrl &&
  // feedback itself is a fresh object every render (built inline in the
  // .map() call site) — same "ignore callbacks, compare the data" idea as
  // the rest of this comparator, just one level deeper.
  prev.feedback?.isFavorited === next.feedback?.isFavorited &&
  prev.feedback?.favoriteCount === next.feedback?.favoriteCount &&
  prev.feedback?.commentCount === next.feedback?.commentCount &&
  prev.feedback?.isCommentedByMe === next.feedback?.isCommentedByMe &&
  prev.feedback?.canComment === next.feedback?.canComment &&
  prev.isHighlighted === next.isHighlighted;

const PrintItemCard = memo(({
  index,
  photo,
  itemMeta,
  aspectRatio,
  isSquare,
  widthMm,
  heightMm,
  minPixels,
  isRectoVerso,
  pairViewMode,
  isSelected,
  onSelect,
  onIncrement,
  onDecrement,
  onSetQuantity,
  onRemove,
  onEditCaption,
  onOpenCrop,
  onOpenFilter,
  onOpenLayout,
  canEditStyle,
  photoUrl,
  feedback,
  isHighlighted,
}: PrintItemCardProps) => {
  const { t } = useTranslation(["print"]);
  const { data: fetchedUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId: photo.id, size: "medium" },
    { enabled: !photoUrl },
  );
  const url = photoUrl ? { url: photoUrl } : fetchedUrl;

  // Borderless .qtyValue input (below) — null while not actively being
  // typed into, showing itemMeta.quantity (the committed prop) instead; a
  // string while mid-edit, so backspacing to retype doesn't get clamped
  // back to a number before the user's done. Left blank/invalid on blur
  // just reverts to the committed quantity rather than force-setting
  // anything — unlike the bulk-quantity dialog's own input, this card
  // already has a known-good committed value to fall back to.
  const [quantityDraft, setQuantityDraft] = useState<string | null>(null);

  // Recto-Verso only — which side of the pair is currently shown while
  // pairViewMode (now a page-level prop, its own header toggle) is
  // "single" — see the isRectoVerso branch further down. Local, view-
  // only state, same as quantityDraft above: has no effect on the saved
  // item itself (both sides' own data, the recto's layout and the
  // verso's captionText, already save independently regardless of which
  // is currently in view), so this doesn't round-trip through itemMeta/
  // the server, and resets whenever this card remounts (e.g. a reorder).
  const [showVerso, setShowVerso] = useState(false);

  // The *real* selected format's own ratio (10x15, 11x15, 15x20, ...),
  // not a generic stylised shape — a border's own dimensions only mean
  // anything relative to the actual print size, and every format reads
  // differently (11x15 isn't the same shape as 10x15). aspectRatio is
  // already portrait convention (usePrintUnitProduct), so a landscape
  // photo — which prints rotated 90° — needs it inverted; same formula
  // PrintPreviewOverlay's own cardRatio prop already uses. A square
  // product collapses both to 1 (see PrintUnit.utils.ts's calcDefaultCrop
  // for why no separate branch is needed for that).
  const isPhotoLandscape = (photo.width ?? 0) > (photo.height ?? 0);
  const photoRatio = isSquare ? 1 : isPhotoLandscape ? 1 / aspectRatio : aspectRatio;
  // Same orientation swap as photoRatio above, just carried as real mm
  // (matches apps/server/src/render/printGeometry.ts's own
  // resolveOrientedPhotoMm — kept in sync by convention, same as every
  // other client/server duplicate pair in this codebase) — needed because
  // a border/mat is a *fixed mm width*, and what fraction of the photo's
  // own size that works out to depends on the format's actual scale
  // (10x15 vs 20x30), not just its shape.
  const orientedWidthMm = isSquare ? widthMm : isPhotoLandscape ? heightMm : widthMm;
  const orientedHeightMm = isSquare ? heightMm : isPhotoLandscape ? widthMm : heightMm;

  const isPolaroid = itemMeta.layoutType === "polaroid" || itemMeta.layoutType === "polaroid_border";
  const hasBorder =
    itemMeta.layoutType === "photo_border" ||
    itemMeta.layoutType === "photo_color_border" ||
    itemMeta.layoutType === "photo_half_color_border";

  // cardRatio is always just photoRatio — the declared format
  // (widthMm×heightMm) is the *total*, outer dimension for every layout,
  // border/mat included. A border/mat is real paper eaten *inward* from
  // that fixed footprint (a 10x15 print — bordered or not — is always
  // 100x150mm total; a thicker border leaves less of that fixed footprint
  // for the photo itself, not a bigger sheet of paper). photoRatio already
  // *is* that fixed shape, so no separate "outer" ratio is ever needed.
  const cardRatio = photoRatio;

  // borderPercent/polaroidPadSidePercent: the border/mat's own real-mm
  // width, expressed as a CSS padding percentage of the *fixed-format*
  // box. Deliberately just ONE percentage per layout (not separate X/Y
  // values), because CSS padding always resolves against the *width* of
  // its own box on every side — including top/bottom, unlike `inset`/
  // `top`/`bottom`, which use height — and combined with a *locked*
  // aspect-ratio matching the format's own true mm proportions, that
  // single width-relative % still lands on the exact right *physical*
  // padding on every side (provable: since the outer box's own
  // width_px/orientedWidthMm and height_px/orientedHeightMm scale factors
  // are forced equal by the locked aspect ratio, a width-relative padding
  // percentage produces the *same* real px inset whether it's resolving
  // against top/bottom or left/right). This replaces the old
  // borderPx = borderWidthMm * 1.6 heuristic (and polaroidPadSide's own
  // "1mm ≈ 1%" shortcut), neither of which had a real tie to the format's
  // actual mm size — a 5mm border used to read as a *much* thicker
  // fraction of a small 10x10 print than the same 5mm border on a 20x30.
  let borderPercent = 0;
  let polaroidPadSidePercent = 0;
  // The photo window's own ratio once a border/mat eats inward into the
  // fixed format — no longer simply photoRatio (that's only the *outer*
  // card's shape now): subtracting a fixed mm border from a fixed mm
  // format leaves a *differently*-shaped remainder, which
  // computeRotatedCropTransform below needs to know to crop correctly
  // within that smaller window.
  let cropWindowRatio = photoRatio;
  if (hasBorder) {
    const padMm = Math.max(2, itemMeta.borderWidthMm);
    borderPercent = (padMm / orientedWidthMm) * 100;
    cropWindowRatio = (orientedWidthMm - 2 * padMm) / (orientedHeightMm - 2 * padMm);
  } else if (isPolaroid) {
    // Left/right/top only — the bottom margin is always POLAROID_PAD_BOTTOM
    // regardless (that's where the caption lives). polaroidCaptionRow's
    // own height:22% below is untouched by this: a percentage of the
    // mat's own *fixed* height already correctly reserves that band
    // without any extra math here — only the photo *window* shrinks
    // further still, by the side/top mat width on top of that.
    const padSideMm = itemMeta.layoutType === "polaroid_border" ? Math.max(2, itemMeta.borderWidthMm) : 0;
    polaroidPadSidePercent = (padSideMm / orientedWidthMm) * 100;
    cropWindowRatio =
      (orientedWidthMm - 2 * padSideMm) / ((1 - POLAROID_PAD_BOTTOM / 100) * orientedHeightMm - padSideMm);
  }
  const polaroidInnerRatio = cropWindowRatio;
  // Same rich font/size/bold/italic/colour fields — and the same
  // TextCardContent-style cqw sizing (relative to .polaroidCaptionRow's own
  // container-type: inline-size, not .textCard's) — a real text card's own
  // Texte tab now edits, since the two share that one tab/UI.
  const polaroidFontMeta = isPolaroid
    ? COVER_FONTS.find((f) => f.id === (itemMeta.layoutTextFont ?? "poppins"))
    : undefined;
  const polaroidTextStyle: React.CSSProperties = {
    fontFamily: polaroidFontMeta?.css,
    fontSize: `${5.2 * resolveTextSizeScale(itemMeta.layoutTextSize)}cqw`,
    fontWeight: itemMeta.layoutTextBold ? 700 : undefined,
    fontStyle: itemMeta.layoutTextItalic ? "italic" : undefined,
    color: itemMeta.layoutColor ?? undefined,
  };

  // Two ways a print can end up under this format's own minimum
  // resolution: the original photo already was (every curated photo now
  // prints regardless — see PrintUnitEditorPage's own eligible/ineligible
  // — so this is the only place left that catches it), or a manual crop
  // (PrintUnitCropDialog) zoomed into a region small enough on its own
  // even though the whole photo didn't start that way. No cropInfo means
  // the automatic centre-crop, which never zooms in past the original
  // resolution, so it's the whole photo's own size that matters then.
  // Same dual short/long check as isPhotoPrintable itself either way,
  // just against whichever rectangle (cropped or whole) is the relevant
  // one here.
  const isQualityDegraded = (() => {
    if (!photo.width || !photo.height) return false;
    const cropInfo = itemMeta.cropInfo;
    const widthPx = cropInfo ? photo.width * (cropInfo.width / 100) : photo.width;
    const heightPx = cropInfo ? photo.height * (cropInfo.height / 100) : photo.height;
    const shortPx = Math.min(widthPx, heightPx);
    const longPx = Math.max(widthPx, heightPx);
    return shortPx < minPixels.short || longPx < minPixels.long;
  })();

  // Every print here reads at the same on-screen AREA regardless of
  // orientation — width = base * sqrt(ratio) with aspect-ratio deriving
  // height keeps width * height constant (= base²) across portrait and
  // landscape alike. --cell-base itself (.grid in the stylesheet) grows a
  // tier at a time as fewer columns fit — 4 columns at their smallest,
  // then 3/2/1 progressively bigger — rather than staying one fixed size
  // regardless of how many fit per row. cardRatio already *is* the full
  // outward-bled shape (border/mat folded in above), so — unlike the old
  // borderPx-reservation dance this replaces — no separate "extra pixels
  // for the ring" bookkeeping is needed anywhere below: the card's own
  // aspect-ratio is simply the real, true-to-print shape already, and
  // .frameWrapper/.photoFrame end up the exact same size (no more
  // .frameWrapper carve-out for a ring that no longer exists).
  const baseWidthExpr = `calc(var(--cell-base) * ${Math.sqrt(cardRatio)})`;
  const cellWidthStyle: React.CSSProperties = { width: baseWidthExpr };

  const borderRingBackground =
    itemMeta.layoutType === "photo_border"
      ? "#fff"
      : itemMeta.layoutType === "photo_color_border"
        ? (itemMeta.layoutBorderColor ?? "#e879a0")
        : `linear-gradient(to bottom, #fff 50%, ${itemMeta.layoutBorderColor ?? "#e879a0"} 50%)`;
  // .photoFrame itself now paints the border (background, painted across
  // its full box before padding insets the photo below) instead of a
  // separate negative-inset ring sibling — see cellWidthStyle's own
  // comment for why that ring (and the extra layout bookkeeping it
  // needed) is gone.
  const frameStyle: React.CSSProperties = {
    aspectRatio: cardRatio,
    ...(hasBorder ? { background: borderRingBackground } : {}),
  };

  // add_photos guests get no per-print style controls at all — quantity,
  // crop, filter, and layout every stay locked server-side too (see
  // OrdersService.applyAddPhotosLock). The remove affordance still
  // survives, folded into the feedback badges row's own onDelete slot
  // instead of this pill — no separate row needed underneath the card
  // just for one button.
  const quantityControl = !canEditStyle ? null : (
    // A little extra top margin, on top of .printCell's own 8px gap,
    // whenever a stack layer's peeking below the frame (quantity > 1 —
    // see stackLayers/stackInset further down, itemMeta.quantity - 1
    // capped at 2 — same condition, just checked directly here since
    // stackLayers itself isn't computed until after this point in the
    // component). That peek can extend a good bit past frameWrapper's own
    // bottom edge (borderPx+4, plus up to a 10px translate), crowding
    // right up against — sometimes past — this control's own top edge
    // otherwise.
    <div className={styles.qtyRow} style={itemMeta.quantity > 1 ? { marginTop: 10 } : undefined}>
      <button
        type="button"
        className={classNames(styles.qtyBtn, itemMeta.quantity <= 1 && styles.qtyBtn_destructive)}
        onClick={itemMeta.quantity <= 1 ? onRemove : onDecrement}
        aria-label={itemMeta.quantity <= 1 ? t("print:editor.remove", "Remove") : t("print:editor.decrease", "Decrease")}
      >
        {itemMeta.quantity <= 1 ? <Trash2 size={14} /> : <Minus size={14} />}
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        className={styles.qtyValue}
        value={quantityDraft ?? String(itemMeta.quantity)}
        onChange={(e) => setQuantityDraft(e.target.value.replace(/\D/g, ""))}
        onFocus={(e) => e.target.select()}
        onBlur={() => {
          if (quantityDraft !== null) {
            const parsed = parseInt(quantityDraft, 10);
            if (!Number.isNaN(parsed)) onSetQuantity(parsed);
          }
          setQuantityDraft(null);
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        aria-label={t("print:editor.quantity", "Quantity")}
      />
      <button
        type="button"
        className={styles.qtyBtn}
        onClick={onIncrement}
        disabled={itemMeta.quantity >= MAX_QUANTITY}
        aria-label={t("print:editor.increase", "Increase")}
      >
        <Plus size={14} />
      </button>
      {/* Mobile-only (hidden on desktop via .qtyActions' own media query) —
          the hover overlay below is unreachable there (no hover), so Crop/
          Filter/Layout need a tappable home of their own instead of only
          being reachable by tapping the photo itself (Crop) or, for text
          cards, onSelect. Crop/Filter still exclude text cards (no photo
          to crop/filter there), but Layout stays for every layout type,
          text included — tapping the card already opens straight into its
          own Texte tab (onSelect), not Mises en page, so this is still the
          only tappable shortcut straight to the layout grid for a text
          card without leaving Texte to get there. */}
      <div className={styles.qtyActions}>
        {itemMeta.layoutType !== "text" && (
          <>
            <button
              type="button"
              className={styles.qtyActionBtn}
              onClick={onOpenCrop}
              aria-label={t("print:editor.crop", "Crop")}
            >
              <Crop size={14} />
            </button>
            <button
              type="button"
              className={styles.qtyActionBtn}
              onClick={onOpenFilter}
              aria-label={t("print:editor.filter", "Filter")}
            >
              <FilterCirclesIcon size={14} />
            </button>
          </>
        )}
        <button
          type="button"
          className={styles.qtyActionBtn}
          onClick={onOpenLayout}
          aria-label={t("print:editor.layout", "Layout")}
        >
          <LayoutTemplate size={14} />
        </button>
      </div>
      {/* Recto-Verso, "single" mode only — pairViewMode itself is now a
          page-level setting (its own header toggle, next to Sort by
          date), not per-card any more; this flip button just switches
          *which* side this particular card is showing while that mode is
          active. After .qtyActions (not before it, like it used to sit)
          — on mobile that puts it rightmost, past Crop/Filter/Layout;
          .qtyActions is display:none on desktop, so this ordering has no
          visible effect there, still landing right after the +/- pill. */}
      {isRectoVerso && pairViewMode === "single" && (
        <div className={styles.qtyFlipGroup}>
          <button
            type="button"
            className={styles.qtyActionBtn}
            onClick={() => setShowVerso((v) => !v)}
            aria-label={
              showVerso
                ? t("print:editor.recto", "Recto {{n}}", { n: index + 1 })
                : t("print:editor.verso", "Verso {{n}}", { n: index + 1 })
            }
          >
            {/* Skewed, not a plain flat rotate — reads more like a card
                turning over in perspective (matching the flip animation
                it triggers) than a generic "refresh" spin. */}
            <RotateCcw size={14} style={{ transform: "skewY(-14deg)" }} />
          </button>
        </div>
      )}
    </div>
  );

  // No container-level stopPropagation — that used to swallow every click
  // anywhere in the hovered overlay's full inset:0 area (not just its 3
  // buttons), so once a real mouse actually hovered the card first (unlike
  // a synthetic/automated click, which doesn't dispatch a preceding
  // mouseenter — that's why this didn't reproduce in an automated test),
  // clicking the photo itself stopped reaching .photoFrame's own onClick
  // underneath, while the buttons — direct targets — still worked. Each
  // button now stops its own propagation individually instead, so a plain
  // click on the photo (not one of the 3 buttons) still reaches onSelect.
  const hoverOverlay = !canEditStyle ? null : (
    <div className={styles.hoverOverlay}>
      <button
        type="button"
        className={styles.hoverBtn}
        onClick={(e) => {
          e.stopPropagation();
          onOpenCrop();
        }}
        title={t("print:editor.crop", "Crop")}
      >
        <Crop size={15} />
      </button>
      <button
        type="button"
        className={styles.hoverBtn}
        onClick={(e) => {
          e.stopPropagation();
          onOpenFilter();
        }}
        title={t("print:editor.filter", "Filter")}
      >
        <FilterCirclesIcon size={15} />
      </button>
      <button
        type="button"
        className={styles.hoverBtn}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        title={t("print:editor.layout", "Layout")}
      >
        <LayoutTemplate size={15} />
      </button>
    </div>
  );

  const photoContent =
    itemMeta.layoutType === "text" ? (
      <TextCardContent
        text={itemMeta.layoutText}
        color={itemMeta.layoutColor}
        font={itemMeta.layoutTextFont}
        size={itemMeta.layoutTextSize}
        bold={itemMeta.layoutTextBold}
        italic={itemMeta.layoutTextItalic}
      />
    ) : url?.url ? (
      // itemMeta.filter is a raw CSS filter string (e.g. "sepia(0.2)
      // brightness(1.15) ...") as saved by PrintUnitFilterDialog, same
      // convention as the book editor's own photo.filter — applied
      // directly via inline style rather than a preset CSS-module class,
      // since a custom slider adjustment has no matching preset class.
      itemMeta.cropInfo && itemMeta.cropInfo.width > 0 && itemMeta.cropInfo.height > 0 && photo.width && photo.height ? (
        // Manual crop (PrintUnitCropDialog) — replays react-easy-crop's own
        // transform formula (translate/rotate/scale/flip on the full
        // natural-size photo) rather than a plain background-image
        // sized/positioned from the saved rectangle alone: that used to
        // ignore `rotation` entirely (only handled by the crop dialog's own
        // live Cropper), so a rotated crop rendered here showed the wrong,
        // squashed-looking region. See computeRotatedCropTransform's own
        // doc comment for why.
        (() => {
          const t = computeRotatedCropTransform(itemMeta.cropInfo!, photo.width!, photo.height!, polaroidInnerRatio);
          return (
            <img
              src={url.url}
              alt=""
              draggable={false}
              style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                width: `${t.widthPercent}%`,
                height: `${t.heightPercent}%`,
                maxWidth: "none",
                transform: [
                  "translate(-50%, -50%)",
                  `translate(${t.shiftXPercent}%, ${t.shiftYPercent}%)`,
                  `rotate(${t.rotation}deg)`,
                  `scale(${t.zoom})`,
                  itemMeta.cropInfo!.flipped ? "scaleX(-1)" : "",
                ]
                  .filter(Boolean)
                  .join(" "),
                ...(itemMeta.filter ? { filter: itemMeta.filter } : {}),
              }}
            />
          );
        })()
      ) : (
        <img
          src={url.url}
          alt=""
          className={styles.photoImg}
          style={itemMeta.filter ? { filter: itemMeta.filter } : undefined}
        />
      )
    ) : (
      <div className={styles.photoPlaceholder} />
    );

  // Quantity > 1 otherwise has no visual effect on the card itself — just
  // a number changing in the stepper below it — which reads as "nothing
  // happened" even though it did. 1 or 2 extra sheets peeking out behind
  // the frame (capped regardless of the actual count — a real stack of 8
  // doesn't need 8 layers to read as "several") makes each increment
  // visibly land.
  const stackLayers = Math.min(itemMeta.quantity - 1, 2);
  // .frameWrapper and .photoFrame are now the exact same size (no more
  // separate border ring bleeding past frameWrapper's own edge — see
  // cellWidthStyle's own comment), so a plain inset:0 already lands on
  // the card's true outer edge in every case, border or not.
  // width/height:"auto" inline is still required alongside the inset —
  // .stackLayer's own base CSS class sets width:100%, which otherwise
  // wins over inset-implied sizing on a position:absolute box.
  const stackInset = "0";

  const rectoFrame = (
    // .photoFrame itself clips its content (overflow:hidden, so the image/
    // border background never bleeds past its own edges) — the corner
    // brackets (and the stack layers below) sit just *outside* that edge
    // instead of inside it, so they need their own unclipped wrapper to
    // be positioned against.
    <div className={classNames(styles.frameWrapper, isHighlighted && styles.frameWrapper_highlighted)}>
      {stackLayers >= 2 && (
        <div
          className={classNames(styles.stackLayer, styles.stackLayer_2)}
          style={{ inset: stackInset, width: "auto", height: "auto", transform: "translate(10px, 10px)" }}
        />
      )}
      {stackLayers >= 1 && (
        <div
          className={classNames(styles.stackLayer, styles.stackLayer_1)}
          style={{ inset: stackInset, width: "auto", height: "auto", transform: "translate(5px, 5px)" }}
        />
      )}
      <div
        className={styles.photoFrame}
        style={frameStyle}
        // Text cards open the zoomed text-edit overlay (a side effect of
        // selection — see PrintPreviewOverlay's own render condition), so
        // a plain select is all they need. Everything else opens straight
        // into the crop dialog, same "click a card, it opens alone and
        // big" gesture, just landing on cropping instead of text entry.
        // !canEditStyle still falls through to onSelect when feedback is
        // present (add_photos guest) — there onSelect was repurposed by
        // the call site to open the read-only photo previewer instead of
        // the (unreachable, since they can't edit) crop dialog.
        onClick={
          canEditStyle
            ? itemMeta.layoutType === "text" ? onSelect : onOpenCrop
            : feedback
              ? onSelect
              : undefined
        }
      >
        {isPolaroid ? (
          // Bottom row always shows a caption, on both variants — the
          // white mat's own side/top padding (polaroidPadSidePercent) is
          // what actually varies between "polaroid_border" and plain
          // "polaroid", not this row. The padding sits on
          // .polaroidPhotoArea, one level down from .polaroidMat itself
          // (not here directly) — .polaroidCaptionRow's own height:22% is
          // a percentage of its *containing block*, and if that padding
          // sat on the shared flex parent instead, growing the border
          // (polaroidPadSidePercent) would shrink that containing block's
          // own content-box height, silently shrinking the caption row's
          // rendered height along with it even though "22%" never
          // changed — confirmed live, that's exactly what made a thicker
          // border look like it was stealing room from the caption.
          // Scoping the padding to a sibling instead keeps .polaroidMat's
          // own content-box height fixed at the full card height,
          // regardless of border width.
          <div className={styles.polaroidMat}>
            <div
              className={styles.polaroidPhotoArea}
              style={{ padding: `${polaroidPadSidePercent}% ${polaroidPadSidePercent}% 0` }}
            >
              <div className={styles.polaroidWindow}>
                {photoContent}
                {/* Scoped to just the photo itself, not the white mat/
                    caption around it (unlike the non-polaroid branch
                    below, where .photoFrame's own edge already *is* the
                    photo's edge, so covering the whole frame was already
                    correct there). .polaroidWindow:hover (not
                    .photoFrame:hover) is what actually triggers this —
                    see its own CSS rule. */}
                {itemMeta.layoutType !== "text" && hoverOverlay}
              </div>
            </div>
            <div className={styles.polaroidCaptionRow} style={{ height: `${POLAROID_PAD_BOTTOM}%` }}>
              {/* Same "tap the text, land on the sidebar's own Texte tab"
                  pattern as a real text card's own onSelect — and as the
                  recto-verso pair's own verso side (onEditCaption below),
                  which shares this same rich editor too, just against
                  itemMeta.captionText instead of layoutText — see
                  PrintUnitEditorPage's own selectPhoto/TEXT_TAB_LAYOUT_TYPES. */}
              <button
                type="button"
                className={styles.polaroidCaption}
                style={polaroidTextStyle}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect();
                }}
              >
                {itemMeta.layoutText || t("print:editor.add_text_placeholder", "Ajouter un texte")}
              </button>
            </div>
          </div>
        ) : hasBorder ? (
          // Same padding-based inset as the polaroid mat above (see
          // borderPercent's own comment on the geometry block for why a
          // single width-relative percentage lands correctly on every
          // side) — .photoFrame itself already paints the border colour
          // via frameStyle.background; this just insets the photo inside
          // it. Two levels (not one) for the same reason polaroid needs
          // .polaroidPhotoArea + .polaroidWindow separately: percentage
          // padding on the *positioned* ancestor of an absolutely-
          // positioned child resolves against the padding box (ignoring
          // the padding as an inset), so the padding has to live on a
          // plain block wrapper *outside* the position:relative/
          // overflow:hidden window the photo's own <img> is absolutely
          // positioned against.
          <div style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: `${borderPercent}%` }}>
            <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden" }}>
              {photoContent}
            </div>
          </div>
        ) : (
          photoContent
        )}
        {isQualityDegraded && (
          <span className={styles.qualityWarningBadge} title={t("print:editor.quality_degraded_warning", "Qualité d'impression dégradée")}>
            <TriangleAlert size={13} />
          </span>
        )}
        {/* Polaroid already rendered its own copy inside .polaroidWindow
            above, scoped to just the photo — not here too, or the whole
            .photoFrame (mat + caption included) would trigger it. */}
        {!isPolaroid && itemMeta.layoutType !== "text" && hoverOverlay}
      </div>
      {isSelected && (
        <>
          <span className={classNames(styles.corner, styles.corner_tl)} />
          <span className={classNames(styles.corner, styles.corner_tr)} />
          <span className={classNames(styles.corner, styles.corner_bl)} />
          <span className={classNames(styles.corner, styles.corner_br)} />
        </>
      )}
      {feedback && (
        // Delete joins the like/comment row here (PhotoFeedbackBadges' own
        // onDelete slot) instead of removeOverlayBtn's separate top-right
        // spot — one bottom-right row of icons, same dark backdrop
        // (badgesBackdrop) on every bare one, matching "preview" tier's own
        // look exactly (see isAddPhotosGuest's own doc).
        <PhotoFeedbackBadges
          layout="overlay"
          className={styles.badgesBackdrop}
          isFavorited={feedback.isFavorited}
          onToggleFavorite={feedback.onToggleFavorite}
          favoriteCount={feedback.favoriteCount}
          onOpenLikers={feedback.onOpenLikers}
          commentCount={feedback.commentCount}
          onOpenComments={feedback.onOpenComments}
          isCommentedByMe={feedback.isCommentedByMe}
          canComment={feedback.canComment}
          onDelete={onRemove}
        />
      )}
    </div>
  );

  // Same look/edit path as a real text card (TextCardContent) — no
  // separate versoFrame/versoTextBox chrome of its own any more.
  // .photoFrame here purely as the click target (border-radius: 0,
  // matching every other card's flat edge — see its own comment);
  // TextCardContent's own box (border/padding) provides all the actual
  // visual chrome. Click lands on the sidebar's Texte tab against
  // itemMeta.captionText, not a modal — see onEditCaption's own call
  // site. Shared between both pairViewMode branches below. Same
  // .frameWrapper/.stackLayer treatment as rectoFrame above — a
  // quantity > 1 stack peeks behind the verso card exactly like it does
  // behind the recto one, not just whichever side happens to be recto.
  const versoContent = (
    <div className={classNames(styles.frameWrapper, isHighlighted && styles.frameWrapper_highlighted)}>
      {stackLayers >= 2 && (
        <div
          className={classNames(styles.stackLayer, styles.stackLayer_2)}
          style={{ inset: stackInset, width: "auto", height: "auto", transform: "translate(10px, 10px)" }}
        />
      )}
      {stackLayers >= 1 && (
        <div
          className={classNames(styles.stackLayer, styles.stackLayer_1)}
          style={{ inset: stackInset, width: "auto", height: "auto", transform: "translate(5px, 5px)" }}
        />
      )}
      <div className={styles.photoFrame} style={{ aspectRatio: cardRatio }} onClick={canEditStyle ? onEditCaption : undefined}>
        <TextCardContent
          text={itemMeta.captionText}
          color={itemMeta.layoutColor}
          font={itemMeta.layoutTextFont}
          size={itemMeta.layoutTextSize}
          bold={itemMeta.layoutTextBold}
          italic={itemMeta.layoutTextItalic}
        />
      </div>
    </div>
  );

  if (isRectoVerso) {
    if (pairViewMode === "pair") {
      // Both sides side by side — width is two card-widths (see .grid's
      // --cell-base comment) plus the gap between them, so the pair
      // covers the same area a same-format single print would; recto/
      // verso split that budget evenly since they share one cardRatio.
      const pairWidthStyle: React.CSSProperties = {
        width: `calc(2 * var(--cell-base) * ${Math.sqrt(cardRatio)} + 10px)`,
      };
      return (
        <div className={classNames(styles.rectoVersoPair, styles.rectoVersoPair_pair)} style={pairWidthStyle} data-photo-id={photo.id}>
          {/* .rectoVersoCells's own flex-basis:100% (see the CSS) is what
              forces quantityControl's own qtyRow below onto its own line
              — without it, flex-wrap only wraps qtyRow once the row
              genuinely has no room left, and flex:1's default shrink lets
              both cells squeeze down to fit alongside it instead (visibly
              narrower than the real cardRatio-driven width, confirmed
              live: 290px rendered vs the intended ~350px each). */}
          <div className={styles.rectoVersoCells}>
            <div className={styles.printCell}>
              <div className={styles.cellLabel}>{t("print:editor.recto", "Recto {{n}}", { n: index + 1 })}</div>
              {rectoFrame}
            </div>
            <div className={styles.printCell}>
              <div className={styles.cellLabel}>{t("print:editor.verso", "Verso {{n}}", { n: index + 1 })}</div>
              {versoContent}
            </div>
          </div>
          {quantityControl}
        </div>
      );
    }
    // "single" — one side at a time (see showVerso above), same single-
    // card cellWidthStyle every other format's own printCell already
    // uses. The mode toggle/flip button that drive pairViewMode/showVerso
    // live in quantityControl's own qtyRow below, not here.
    //
    // A real 3D flip, not a swap/crossfade — both faces stay mounted
    // (.flipFace, absolutely positioned on top of each other) and
    // .flipInner rotates the whole pair around its own Y axis; each
    // face's own backface-visibility:hidden (see the CSS) is what keeps
    // whichever one is currently facing away from actually being seen
    // (or clickable — the inline pointerEvents below belt-and-suspenders
    // that for browsers that still hit-test a hidden backface). .flipCard
    // supplies the perspective its child's 3D transform needs to read as
    // a rotation in depth instead of just squashing flat.
    return (
      <div className={styles.rectoVersoPair} style={cellWidthStyle} data-photo-id={photo.id}>
        {/* .rectoVersoCells's own flex-basis:100% (see the CSS, same as
            the "pair" branch above) forces quantityControl's own qtyRow
            below onto its own line instead of squeezing into the same
            row — a single printCell has flex:1's default shrink too,
            same underlying issue as the two-cell "pair" case. */}
        <div className={styles.rectoVersoCells}>
          <div className={styles.printCell}>
            <div className={styles.cellLabel}>
              {showVerso
                ? t("print:editor.verso", "Verso {{n}}", { n: index + 1 })
                : t("print:editor.recto", "Recto {{n}}", { n: index + 1 })}
            </div>
            <div className={styles.flipCard} style={{ aspectRatio: cardRatio }}>
              <motion.div
                className={styles.flipInner}
                animate={{ rotateY: showVerso ? 180 : 0 }}
                transition={{ duration: 0.4, ease: "easeInOut" }}
              >
                <div className={styles.flipFace} style={{ pointerEvents: showVerso ? "none" : "auto" }}>
                  {rectoFrame}
                </div>
                <div
                  className={classNames(styles.flipFace, styles.flipFace_back)}
                  style={{ pointerEvents: showVerso ? "auto" : "none" }}
                >
                  {versoContent}
                </div>
              </motion.div>
            </div>
          </div>
        </div>
        {quantityControl}
      </div>
    );
  }

  return (
    <div className={styles.printCell} style={cellWidthStyle} data-photo-id={photo.id}>
      <div className={styles.cellLabel}>{t("print:editor.print", "Print {{n}}", { n: index + 1 })}</div>
      {rectoFrame}
      {quantityControl}
    </div>
  );
}, printItemCardPropsEqual);

// ─── Inline reorder-mode card ──────────────────────────────────────────────
//
// A deliberately dumb square thumbnail — not PrintItemCard reused, see the
// reorder grid's own call-site comment for why. Plain shallow-prop memo is
// enough here (unlike printItemCardPropsEqual above): both props are plain
// strings, no per-render callback closures to ignore.

const PrintReorderCard = memo(({ photoId, photoUrl }: { photoId: string; photoUrl?: string }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photoId });
  // Own signed-url fallback query — same "guest mode passes one down,
  // owner path fetches it directly" convention as PrintItemCard's own url
  // handling above; guest mode's photos.getSignedUrl would 401.
  const { data: fetchedUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId, size: "medium" },
    { enabled: !photoUrl },
  );
  const url = photoUrl ?? fetchedUrl?.url;

  return (
    <div
      ref={setNodeRef}
      className={classNames(styles.reorderCard, isDragging && styles.reorderCard_dragging)}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
    >
      {url ? (
        <img src={url} alt="" className={styles.reorderCardImg} draggable={false} />
      ) : (
        <div className={styles.reorderCardPlaceholder} aria-hidden="true" />
      )}
      <span className={styles.reorderGripBadge} aria-hidden="true">
        <GripVertical size={14} />
      </span>
    </div>
  );
});
PrintReorderCard.displayName = "PrintReorderCard";

// ─── Text-only card (layoutType "text") ──────────────────────────────────────

export const TextCardContent = ({
  text,
  color,
  font,
  size,
  bold,
  italic,
  onAddTextClick,
  hidePlaceholder,
}: {
  text: string | null;
  color: string | null;
  font: string | null;
  /** Either a TEXT_SIZES preset id or a custom scale factor stored as a
   * numeric string — see EditorItemMeta's own doc comment. */
  size: string | null;
  bold: boolean;
  italic: boolean;
  /** Only passed at the zoomed PrintPreviewOverlay call site — jumps to
   * the sidebar's Texte tab and focuses its textarea, so tapping the
   * enlarged empty-state hint is a real shortcut into editing instead of
   * a dead label. The grid card's own (small, thumbnail-sized) call site
   * leaves this unset: clicking there already selects the card via its
   * own onSelect, which already lands on the Texte tab (see selectPhoto)
   * — no separate affordance needed at that size. */
  onAddTextClick?: () => void;
  /** True while the sidebar's own textarea has focus — its placeholder is
   * the same "Ajouter un texte" string, so showing this dashed hint box
   * *too* while actively editing just duplicated it on screen at once.
   * Only ever passed alongside onAddTextClick (the zoomed overlay is the
   * only place a focus can even happen from). */
  hidePlaceholder?: boolean;
}) => {
  const fontMeta = COVER_FONTS.find((f) => f.id === (font ?? "poppins"));
  // resolveTextSizeScale (not a plain TEXT_SIZES.find) — size can be either
  // a preset id *or* a custom scale stored as a numeric string (the
  // sidebar's own custom-size slider), and this is the one place both
  // need to resolve to an actual render scale, matching the sidebar's own
  // resolveTextSizeScale(layoutTextSize) call exactly.
  const textScale = resolveTextSizeScale(size);
  // cqw (container query width units, see .textCard's own
  // container-type: inline-size), not px — a fixed px size only ever
  // looked right at one specific card size; this keeps the same
  // physical print reading at the same proportional text size whether
  // it's a small grid thumbnail or the big zoomed edit-mode view. ~5.2cqw
  // matches the previous 13px at the grid card's own ~250px width.
  const textStyle: React.CSSProperties = {
    fontFamily: fontMeta?.css,
    fontSize: `${5.2 * textScale}cqw`,
    fontWeight: bold ? 700 : undefined,
    fontStyle: italic ? "italic" : undefined,
    // The sidebar's own Couleur sub-tab (Texte tab) — the text's own font
    // colour, not the card's background (which stays plain white below).
    // undefined when unset, not a hardcoded fallback: .textCardContent's
    // own CSS already has a sensible default (var(--gb-ink-900)).
    color: color ?? undefined,
  };
  const { t } = useTranslation(["print"]);
  return (
    <div className={styles.textCard} style={{ background: "#fff" }}>
      {text ? (
        <p className={styles.textCardContent} style={textStyle}>
          {text}
        </p>
      ) : hidePlaceholder ? (
        // Blank — the sidebar's own textarea already shows this exact
        // "Ajouter un texte" hint as its placeholder while focused (see
        // this component's own hidePlaceholder prop doc), so the dashed
        // box below would otherwise just repeat it a second time on
        // screen for as long as the field stays empty and focused.
        null
      ) : (
        // Dashed placeholder box, not an icon/label — matches the
        // reference exactly (photoFrame text.png): a navy card border
        // (see .textCard) plus a dashed inset box with a centred serif
        // "Ajouter un texte" hint, gone once real text is entered.
        // A real <button> only when onAddTextClick is passed (the zoomed
        // overlay) — see this component's own prop doc for why the grid
        // card's own call site stays a plain div.
        onAddTextClick ? (
          <button
            type="button"
            className={classNames(styles.textCardEmptyBox, styles.textCardEmptyBox_clickable)}
            onClick={onAddTextClick}
          >
            <span className={styles.textCardPlaceholder} style={textStyle}>
              {t("print:editor.add_text_placeholder", "Ajouter un texte")}
            </span>
          </button>
        ) : (
          <div className={styles.textCardEmptyBox}>
            <span className={styles.textCardPlaceholder} style={textStyle}>
              {t("print:editor.add_text_placeholder", "Ajouter un texte")}
            </span>
          </div>
        )
      )}
    </div>
  );
};

// ─── Print preview zoom overlay ──────────────────────────────────────────────

// Shown any time a print is selected and needs a live look bigger than the
// grid's own thumbnail — a text card (any breakpoint, since the grid's own
// wireframe bars don't show the real thing) or, on mobile, *any* layout
// type (since there the sidebar becomes a bottom sheet covering the grid
// entirely, so this is the only way left to see a layout/colour change
// land — see PrintUnitEditorPage's own render condition). Scoped to the
// grid's own area — below the page header, right of the sidebar on
// desktop — not a full-screen takeover: the header stays reachable, and on
// desktop so does the sidebar itself. Cream background, a plain close (X)
// button — no separate Save, every change here already saves live the
// same way the sidebar's own controls do, so there's nothing to commit
// beyond just closing this view. `children` is the actual print content
// (TextCardContent for a text layout, PrintFrameVisual for everything
// else) — this component only owns the shared shell (sizing/fitting,
// title bar, close button), not what's drawn inside the fitted frame.
type PrintPreviewOverlayProps = {
  title: string;
  cardRatio: number;
  onClose: () => void;
  children: React.ReactNode;
  /** Mobile only — PrintUnitSidebar's own bottom sheet already has its own
   * close/back button (the designCarouselRow's own designCarouselClose/
   * designCarouselBack, matching the book editor's own combined mobile
   * edit flow) once the header/product bar are hidden behind it, so this
   * component's own title bar would just be a second, redundant dismiss
   * floating over the live preview. Desktop keeps it — there the sidebar
   * docks beside the grid instead of taking it over, so this is still the
   * only way to leave the zoomed preview. */
  hideBar?: boolean;
  /** Mobile only — px reserved at the bottom of this overlay for
   * PrintUnitSidebar's own bottom sheet (its current peek height, fed up
   * via onPeekHeightChange — see PrintUnitEditorPage's own sheetPeekHeight).
   * .textZoomOverlay is otherwise unaware the sheet exists at all (both are
   * just absolutely-positioned, full-height siblings of .body) — without
   * this, .textZoomBody's own ResizeObserver measures the *entire* body
   * height as "available", centering the photo frame within all of it and
   * leaving a dead gap of bare background between the frame's own bottom
   * and the sheet's real (shorter) visible top edge, instead of the frame
   * genuinely growing to fill the space actually left above the sheet —
   * matching the book editor's own previewScroll, which never extends
   * behind its own panelWrap in the first place. */
  bottomReserve?: number;
  /** Mobile only — same clamped, null-at-either-end convention as
   * PrintUnitCropDialog's own onPrev/onNext. Whenever either is non-null,
   * this renders a windowed 3-panel carousel (prevChildren/children/
   * nextChildren side by side) that drags as one strip — real, continuous
   * finger-tracking between actual neighbouring photos, not a slide
   * animation played *after* the fact — and only commits (calling
   * onPrev/onNext) once the drag is released past a distance/velocity
   * threshold; otherwise it snaps back to the current photo. Desktop
   * never gets the carousel treatment at all — both are only ever passed
   * non-null on mobile in practice (see PrintUnitEditorPage's own call
   * site), so it just renders `children` alone there, same as always. */
  onPrev?: (() => void) | null;
  onNext?: (() => void) | null;
  /** The neighbouring panels for the carousel above — same shape as
   * `children` (TextCardContent/PrintFrameVisual), just read-only (no
   * onAddTextClick/onCaptionClick — see PrintUnitEditorPage's own
   * renderPreviewContent). null at either end of the grid, same as
   * onPrev/onNext being null there. Ignored entirely when neither
   * onPrev nor onNext is passed. */
  prevChildren?: React.ReactNode;
  nextChildren?: React.ReactNode;
  /** Each neighbour's own orientation-aware ratio (PrintUnitEditorPage's
   * own photoCardRatio) — a landscape neighbour needs its *own* fitted
   * box, not `cardRatio` (the currently-selected photo's own), or it
   * renders squeezed into whichever shape is currently centred until the
   * swipe actually commits. Only meaningful (and only read) alongside
   * prevChildren/nextChildren. */
  prevCardRatio?: number;
  nextCardRatio?: number;
  /** Forces the carousel to fully remount (a fresh PhotoCarouselStrip,
   * drag position reset to 0) once a commit actually lands — see
   * PhotoCarouselStrip's own comment for why this, rather than manually
   * resetting the drag position, is what keeps the hand-off from the old
   * "which card is centred" to the new one seamless. */
  photoKey?: string | null;
  /** Forwarded straight through to PhotoCarouselStrip (see its own
   * forwardRef) — lets PrintUnitEditorPage's own standalone photoNavRow
   * pill (outside this component entirely) trigger the same slide-then-
   * commit animation a swipe does, instead of just calling selectPhoto
   * directly with no transition. Only meaningful alongside onPrev/onNext
   * — ignored on the plain (non-carousel) branch. */
  carouselRef?: React.Ref<PhotoCarouselHandle>;
};

const PrintPreviewOverlay = ({
  title,
  cardRatio,
  onClose,
  children,
  hideBar,
  bottomReserve,
  onPrev,
  onNext,
  prevChildren,
  nextChildren,
  prevCardRatio,
  nextCardRatio,
  photoKey,
  carouselRef,
}: PrintPreviewOverlayProps) => {
  const { t } = useTranslation(["common"]);

  // Measures the actual available box (JS, not CSS vw/vh/% guessing —
  // both of those broke down in different ways: vw/vh don't know about
  // the app bar's own height above this, and % inside a custom property
  // resolves separately per var() use site, silently skewing the ratio
  // between the width and height calcs). Fits the largest cardRatio
  // rectangle inside it directly, so portrait's own taller shape is
  // bounded by the real available height instead of overflowing past it.
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const [bodySize, setBodySize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!bodyEl) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setBodySize({ width: rect.width, height: rect.height });
    });
    observer.observe(bodyEl);
    return () => observer.disconnect();
  }, [bodyEl]);

  const MARGIN = 32;
  const availW = Math.max(0, bodySize.width - MARGIN);
  const availH = Math.max(0, bodySize.height - MARGIN);
  // Largest `ratio`-shaped rectangle that fits inside availW/availH —
  // shared by the current photo and, now, each of the carousel's own
  // neighbours (each with their own ratio, so a landscape/portrait
  // neighbour gets its own correctly-shaped box instead of squeezed into
  // whichever shape the currently-centred photo happens to be).
  const fitFrame = (ratio: number): React.CSSProperties => {
    let width = availW;
    let height = width / ratio;
    if (height > availH) {
      height = availH;
      width = height * ratio;
    }
    return width > 0 ? { width, height } : { visibility: "hidden" };
  };
  const frameStyle = fitFrame(cardRatio);
  const prevFrameStyle = fitFrame(prevCardRatio ?? cardRatio);
  const nextFrameStyle = fitFrame(nextCardRatio ?? cardRatio);

  const hasCarousel = !!(onPrev || onNext);

  return (
    <div className={styles.textZoomOverlay}>
      {!hideBar && (
        <div className={styles.textZoomBar}>
          <button
            type="button"
            className={styles.textZoomClose}
            onClick={onClose}
            aria-label={t("common:close", "Close")}
          >
            <X size={18} />
          </button>
          <span className={styles.textZoomTitle}>{title}</span>
        </div>
      )}

      {/* bottomReserve applied as this element's own padding-bottom, not
          .textZoomOverlay's `bottom` inset (an earlier version of this) —
          ResizeObserver's contentRect excludes padding, so bodySize.height
          already comes out that much smaller on its own, centering the
          frame within the space actually left above the sheet — while
          .textZoomOverlay itself (the cream background) stays a full,
          opaque, position:absolute; inset:0 layer the whole time, exactly
          like the sheet itself. Shrinking the *overlay's own box* to
          bottomReserve instead used to leave a real gap between wherever
          its now-higher edge sat and the sheet's own *animated* position
          (a Framer Motion spring, taking a few hundred ms to actually
          reach its target collapsedY, while bottomReserve itself snaps to
          its new value instantly, no transition of its own) — for exactly
          that window, whatever sits *behind* this overlay (the plain
          print grid, one layer further back) showed through the mismatch
          instead of this component's own cream background. Padding a
          child instead of resizing the container itself means that
          background never moves or resizes at all — nothing left for the
          sheet's own animation to ever race against. */}
      <div
        className={styles.textZoomBody}
        ref={setBodyEl}
        style={bottomReserve ? { paddingBottom: bottomReserve } : undefined}
      >
        {hasCarousel ? (
          <PhotoCarouselStrip
            key={photoKey}
            ref={carouselRef}
            // The *swipe lane* is .textZoomBody's own full measured size
            // (bodySize, before MARGIN is subtracted for the fitted photo
            // box) — not frameWidth, which can be noticeably narrower than
            // the available area for a photo whose own orientation
            // doesn't match it (a portrait print in a wide slot, etc.).
            // Confirmed live: dragging only registered when the finger
            // actually started on the narrow photo itself, not the empty
            // margin around it, which read as "scrolling inside the small
            // card" rather than across the whole preview area. frameStyle
            // (the photo's own fitted box) still renders centred *within*
            // that full-width lane — see PhotoCarouselStrip's own JSX.
            viewportWidth={bodySize.width}
            viewportHeight={bodySize.height}
            frameStyle={frameStyle}
            prevFrameStyle={prevFrameStyle}
            nextFrameStyle={nextFrameStyle}
            label={hideBar ? title : null}
            prevContent={prevChildren}
            currentContent={children}
            nextContent={nextChildren}
            onCommitPrev={onPrev ?? null}
            onCommitNext={onNext ?? null}
          />
        ) : (
          <div className={styles.textZoomFrame} style={frameStyle}>
            {/* Which print is being edited — same .cellLabel recipe/position
                as the grid's own "Print N" caption sitting above each card.
                Only when the bar's hidden (mobile — see hideBar's own call
                site): the bar's own .textZoomTitle already shows this same
                title when it's visible, so this isn't needed there too. */}
            {hideBar && (
              <span className={classNames(styles.cellLabel, styles.textZoomFrameLabel)}>{title}</span>
            )}
            {children}
          </div>
        )}
      </div>
    </div>
  );
};

// Same fixed px/velocity threshold as PrintUnitCropDialog's own onDragEnd
// (and PrintPreviewOverlay's earlier single-frame swipe) — not a
// frameWidth-relative one, so the feel stays consistent across every
// swipeable photo view in this app regardless of how big the frame is.
const CAROUSEL_COMMIT_TRANSITION = { type: "tween", ease: "easeOut", duration: 0.25 } as const;

// Windowed carousel — only prev/current/next are ever mounted (not every
// eligible photo), kept side by side in one flex strip that drags as a
// single unit. Real, continuous finger-tracking between actual
// neighbouring content is the whole point: PrintPreviewOverlay's earlier
// versions (a single frame, keyed and re-mounted per photo, animated via
// AnimatePresence) could only ever *play a slide animation after* a
// commit — the frame being dragged was never actually showing the
// neighbouring photo underneath your finger, just rubber-banding in
// place. Bounded cost regardless of how many photos exist in total (see
// PrintUnitEditorPage's own prevPhotoUrl/nextPhotoUrl queries, prefetched
// so these two extra panels aren't waiting on a fresh network fetch the
// moment they're dragged into view) — a real carousel of *every* photo
// would instead scale with the whole grid.
// Imperative handle (see PhotoCarouselStrip's own forwardRef) — lets
// PrintUnitEditorPage's own standalone photoNavRow pill (a sibling of
// PrintPreviewOverlay entirely, not nested inside it — see that
// element's own comment) trigger the *exact* same slide-then-commit
// animation a swipe does, instead of just jumping straight to
// selectPhoto with no transition at all.
export type PhotoCarouselHandle = {
  triggerPrev: () => void;
  triggerNext: () => void;
};

export const PhotoCarouselStrip = forwardRef<PhotoCarouselHandle, {
  // .textZoomBody's own full measured size — the *swipeable* lane, wider
  // than the photo itself whenever its own orientation doesn't match the
  // available space (frameStyle's width/height, always <= this). See
  // PrintPreviewOverlay's own call site comment for why this needed to
  // change from frameWidth.
  viewportWidth: number;
  viewportHeight: number;
  frameStyle: React.CSSProperties;
  // Each neighbour's own fitted box — a landscape/portrait photo needs
  // its *own* correctly-shaped frame, not whichever shape the currently-
  // centred photo happens to be (see PrintPreviewOverlay's own
  // fitFrame/photoCardRatio).
  prevFrameStyle: React.CSSProperties;
  nextFrameStyle: React.CSSProperties;
  label: string | null;
  prevContent: React.ReactNode;
  currentContent: React.ReactNode;
  nextContent: React.ReactNode;
  onCommitPrev: (() => void) | null;
  onCommitNext: (() => void) | null;
}>(({
  viewportWidth,
  viewportHeight,
  frameStyle,
  prevFrameStyle,
  nextFrameStyle,
  label,
  prevContent,
  currentContent,
  nextContent,
  onCommitPrev,
  onCommitNext,
}, ref) => {
  // A plain MotionValue (not React state) — driving the strip's own x
  // this way means dragging it never triggers a React re-render on every
  // pointermove, and animate() below can tween it back to 0 (snap-back)
  // or fully to ±viewportWidth (commit) without fighting whatever `x` a
  // render might otherwise recompute. This component remounts fresh
  // (key={photoKey} at PrintPreviewOverlay's own call site) once a commit
  // actually lands — see that prop's own doc comment — so `x` starting
  // back at 0 here on every mount is exactly the reset a commit needs,
  // with no manual bookkeeping.
  const x = useMotionValue(0);

  // Slides the rest of the way to fully reveal the neighbouring photo
  // *before* actually committing (selectPhoto, at PrintUnitEditorPage's
  // own onPrev/onNext) — by the time that fires and this component
  // remounts fresh at x:0, the outgoing strip is already sitting at the
  // exact same visual position the incoming one's own resting state will
  // show, so the swap itself is invisible. Shared by both a real drag
  // release (handleDragEnd below) and photoNavRow's own tap buttons
  // (triggerPrev/triggerNext, exposed via useImperativeHandle) — same
  // animation either way.
  const triggerNext = () => {
    if (onCommitNext) animate(x, -viewportWidth, CAROUSEL_COMMIT_TRANSITION).then(() => onCommitNext());
  };
  const triggerPrev = () => {
    if (onCommitPrev) animate(x, viewportWidth, CAROUSEL_COMMIT_TRANSITION).then(() => onCommitPrev());
  };
  useImperativeHandle(ref, () => ({ triggerPrev, triggerNext }));

  const handleDragEnd = (_: unknown, info: { offset: { x: number }; velocity: { x: number } }) => {
    if (info.offset.x < -80 || info.velocity.x < -500) triggerNext();
    else if (info.offset.x > 80 || info.velocity.x > 500) triggerPrev();
    else animate(x, 0, CAROUSEL_COMMIT_TRANSITION);
  };

  // Same photo-sized box every plain (non-carousel) render uses — just
  // centred *within* its own full-viewportWidth lane below instead of
  // being the draggable/hit-testable element itself.
  const photoBox = (content: React.ReactNode, style: React.CSSProperties, showLabel: boolean) => (
    <div className={styles.textZoomFrame} style={style}>
      {showLabel && label && (
        <span className={classNames(styles.cellLabel, styles.textZoomFrameLabel)}>{label}</span>
      )}
      {content}
    </div>
  );

  return (
    <div className={styles.textZoomCarouselViewport} style={{ width: viewportWidth, height: viewportHeight }}>
      <motion.div
        className={styles.textZoomCarouselStrip}
        // touchAction: "none" — Framer Motion's own default for drag="x"
        // is "pan-y" (let native vertical scroll pass through, capture
        // only horizontal), but a swipe that isn't perfectly horizontal
        // could still hand off to whatever scrollable ancestor sits
        // behind .textZoomOverlay (the print grid's own .scrollArea) —
        // confirmed live, that's exactly what was scrolling the whole
        // page/overlay instead of just this strip. "none" claims the
        // entire gesture for the drag, so nothing behind it ever sees a
        // native scroll from this swipe at all.
        style={{ x, width: viewportWidth * 3, marginLeft: -viewportWidth, touchAction: "none" }}
        drag="x"
        // 0 on whichever side has no neighbour to commit to — dragElastic
        // still lets it peek a little past that edge (native "can't go
        // further" rubber-band), it just can never actually reach that
        // panel's own centre.
        dragConstraints={{ left: onCommitNext ? -viewportWidth : 0, right: onCommitPrev ? viewportWidth : 0 }}
        dragElastic={0.2}
        onDragEnd={handleDragEnd}
      >
        {/* Each panel spans the *whole* swipeable lane (viewportWidth),
            with the actual photo box (frameStyle-sized, possibly much
            narrower) centred inside it — so a finger anywhere in the
            surrounding empty margin still starts/continues the drag,
            not just a touch landing precisely on the photo's own pixels. */}
        <div className={styles.textZoomCarouselPanel} style={{ width: viewportWidth }}>
          {photoBox(prevContent, prevFrameStyle, false)}
        </div>
        <div className={styles.textZoomCarouselPanel} style={{ width: viewportWidth }}>
          {photoBox(currentContent, frameStyle, true)}
        </div>
        <div className={styles.textZoomCarouselPanel} style={{ width: viewportWidth }}>
          {photoBox(nextContent, nextFrameStyle, false)}
        </div>
      </motion.div>
    </div>
  );
});
PhotoCarouselStrip.displayName = "PhotoCarouselStrip";

// A read-only render of a print's actual visual content (its photo — crop
// and filter applied — plus the border ring its layout type calls for, if
// any) with none of the grid-only decorations (hover overlay, quality
// badge, quantity stack peek, selection corners) — used by
// PrintPreviewOverlay's own non-text render path. Deliberately a second,
// standalone copy of PrintItemCard's own photoContent/border-geometry
// logic rather than a shared extraction: PrintItemCard's version is
// tangled up with cardRatio/frameStyle (aspect-ratio driven, sized by the
// grid's own --cell-base) where this one instead just fills whatever
// fixed-px box PrintPreviewOverlay's own ResizeObserver already computed —
// forcing one shared component to serve both sizing strategies would cost
// more than the ~30 lines of duplication it'd save.
export const PrintFrameVisual = ({
  itemMeta,
  photoUrl,
  naturalWidth,
  naturalHeight,
  cardRatio,
  widthMm,
  heightMm,
  isSquare,
  onCaptionClick,
}: {
  itemMeta: EditorItemMeta;
  photoUrl: string | null | undefined;
  /** Polaroid only (see the isPolaroid branch below) — same "jump to the
   * sidebar's own Texte tab and focus its textarea" shortcut as
   * TextCardContent's own onAddTextClick, since this is the only
   * clickable copy of the caption reachable on mobile: PrintItemCard's
   * own grid card is covered by the bottom sheet there, and this
   * component (PrintPreviewOverlay's own non-text render path) is the
   * only thing still visible in its place. Undefined leaves it a plain,
   * unclickable span — this component's only other call site (there
   * isn't one yet) wouldn't have anywhere useful to send a click anyway. */
  onCaptionClick?: () => void;
  /** For computeRotatedCropTransform below — undefined only if the photo's
   * own dimensions haven't loaded yet, in which case a rotated crop falls
   * back to the plain (uncropped-looking) <img>. */
  naturalWidth: number | null | undefined;
  naturalHeight: number | null | undefined;
  cardRatio: number;
  /** Same real-mm format size as PrintItemCard's own widthMm/heightMm —
   * needed so the border/mat here eats inward by the exact same
   * mm-accurate percentage as the grid card, instead of this component's
   * old flat borderPx/1mm≈1% heuristics (which not only ignored the
   * format's real size but also bled the border *outward* past cardRatio's
   * own fixed box via a negative inset — the opposite of every other
   * preview surface). */
  widthMm: number;
  heightMm: number;
  isSquare: boolean;
}) => {
  const { t } = useTranslation(["print"]);
  const hasBorder =
    itemMeta.layoutType === "photo_border" ||
    itemMeta.layoutType === "photo_color_border" ||
    itemMeta.layoutType === "photo_half_color_border";
  const isPolaroid = itemMeta.layoutType === "polaroid" || itemMeta.layoutType === "polaroid_border";

  // Same orientation-aware mm swap as PrintItemCard's own
  // orientedWidthMm/orientedHeightMm — see its comment.
  const isPhotoLandscape = (naturalWidth ?? 0) > (naturalHeight ?? 0);
  const orientedWidthMm = isSquare ? widthMm : isPhotoLandscape ? heightMm : widthMm;
  const orientedHeightMm = isSquare ? heightMm : isPhotoLandscape ? widthMm : heightMm;

  // Border/mat eats inward from the fixed cardRatio box exactly like
  // PrintItemCard's own borderPercent/polaroidPadSidePercent — see that
  // component's geometry-block comment for the full derivation. Painted
  // via padding on a wrapper below instead of the old negative-inset
  // .borderRing, which bled outward past the card's own fixed footprint.
  let borderPercent = 0;
  let polaroidPadSidePercent = 0;
  let cropWindowRatio = cardRatio;
  if (hasBorder) {
    const padMm = Math.max(2, itemMeta.borderWidthMm);
    borderPercent = (padMm / orientedWidthMm) * 100;
    cropWindowRatio = (orientedWidthMm - 2 * padMm) / (orientedHeightMm - 2 * padMm);
  } else if (isPolaroid) {
    const padSideMm = itemMeta.layoutType === "polaroid_border" ? Math.max(2, itemMeta.borderWidthMm) : 0;
    polaroidPadSidePercent = (padSideMm / orientedWidthMm) * 100;
    cropWindowRatio =
      (orientedWidthMm - 2 * padSideMm) / ((1 - POLAROID_PAD_BOTTOM / 100) * orientedHeightMm - padSideMm);
  }
  const borderFillStyle: React.CSSProperties | undefined = hasBorder
    ? {
        background:
          itemMeta.layoutType === "photo_border"
            ? "#fff"
            : itemMeta.layoutType === "photo_color_border"
              ? (itemMeta.layoutBorderColor ?? "#e879a0")
              : `linear-gradient(to bottom, #fff 50%, ${itemMeta.layoutBorderColor ?? "#e879a0"} 50%)`,
      }
    : undefined;

  // Same polaroid mat/caption structure as PrintItemCard's own — see its
  // comment for why photoContent's crop needs this window's own ratio,
  // not the outer cardRatio prop directly. Caption is plain, read-only
  // text here (not a tap-to-edit button like the grid's own) — this view
  // is reached from mobile's zoomed overlay, a secondary path; the grid
  // card itself already has full tap-to-edit support.
  const polaroidInnerRatio = cropWindowRatio;
  // Same rich font/size/bold/italic/colour fields as PrintItemCard's own
  // polaroidTextStyle — see its comment.
  const polaroidFontMeta = isPolaroid
    ? COVER_FONTS.find((f) => f.id === (itemMeta.layoutTextFont ?? "poppins"))
    : undefined;
  const polaroidTextStyle: React.CSSProperties = {
    fontFamily: polaroidFontMeta?.css,
    fontSize: `${5.2 * resolveTextSizeScale(itemMeta.layoutTextSize)}cqw`,
    fontWeight: itemMeta.layoutTextBold ? 700 : undefined,
    fontStyle: itemMeta.layoutTextItalic ? "italic" : undefined,
    color: itemMeta.layoutColor ?? undefined,
  };

  const photoContent = photoUrl ? (
    itemMeta.cropInfo && itemMeta.cropInfo.width > 0 && itemMeta.cropInfo.height > 0 && naturalWidth && naturalHeight ? (
      // Same computeRotatedCropTransform recipe as PrintItemCard's own
      // photoContent — see its doc comment for why this replays react-
      // easy-crop's own transform formula instead of a plain background-
      // image (which silently ignored `rotation`, showing the wrong,
      // squashed-looking region for a rotated crop).
      (() => {
        const t = computeRotatedCropTransform(itemMeta.cropInfo!, naturalWidth, naturalHeight, polaroidInnerRatio);
        return (
          <img
            src={photoUrl}
            alt=""
            draggable={false}
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              width: `${t.widthPercent}%`,
              height: `${t.heightPercent}%`,
              maxWidth: "none",
              transform: [
                "translate(-50%, -50%)",
                `translate(${t.shiftXPercent}%, ${t.shiftYPercent}%)`,
                `rotate(${t.rotation}deg)`,
                `scale(${t.zoom})`,
                itemMeta.cropInfo!.flipped ? "scaleX(-1)" : "",
              ]
                .filter(Boolean)
                .join(" "),
              ...(itemMeta.filter ? { filter: itemMeta.filter } : {}),
            }}
          />
        );
      })()
    ) : (
      <img
        src={photoUrl}
        alt=""
        className={styles.photoImg}
        style={itemMeta.filter ? { filter: itemMeta.filter } : undefined}
      />
    )
  ) : (
    <div className={styles.photoPlaceholder} />
  );

  return (
    <div className={styles.frameWrapper} style={{ width: "100%", height: "100%" }}>
      {/* Colour goes on .photoFrame itself, not this wrapper — .photoFrame
          sits on top with its own opaque CSS background
          (var(--gb-cream)) and fully covers frameWrapper underneath, so a
          background painted here would just be invisible, hidden behind
          that default cream fill (confirmed live: exactly what made a
          bordered print's mobile zoom preview always show a plain cream
          ring regardless of the colour actually picked). Same fix as
          PrintItemCard's own frameStyle, which paints hasBorder's colour
          on .photoFrame for the same reason. */}
      <div
        className={styles.photoFrame}
        style={{ width: "100%", height: "100%", ...(hasBorder ? borderFillStyle : {}) }}
      >
        {isPolaroid ? (
          // See PrintItemCard's own comment on this same structure — the
          // padding has to sit on .polaroidPhotoArea, not .polaroidMat
          // itself, or .polaroidCaptionRow's height:22% shrinks along
          // with the border instead of staying fixed to the full card
          // height.
          <div className={styles.polaroidMat}>
            <div
              className={styles.polaroidPhotoArea}
              style={{ padding: `${polaroidPadSidePercent}% ${polaroidPadSidePercent}% 0` }}
            >
              <div className={styles.polaroidWindow}>{photoContent}</div>
            </div>
            <div className={styles.polaroidCaptionRow} style={{ height: `${POLAROID_PAD_BOTTOM}%` }}>
              {onCaptionClick ? (
                <button
                  type="button"
                  className={styles.polaroidCaption}
                  style={polaroidTextStyle}
                  onClick={onCaptionClick}
                >
                  {itemMeta.layoutText || t("print:editor.add_text_placeholder", "Ajouter un texte")}
                </button>
              ) : (
                // Read-only render (SharedPrintPage, PrintCommentsView) — no
                // "Ajouter un texte" placeholder here, unlike the editable
                // button branch above: a guest/commenter can't click this to
                // add text, so hinting at an action they can't take just
                // reads as a stray label. An empty caption stays blank.
                <span className={styles.polaroidCaption} style={polaroidTextStyle}>
                  {itemMeta.layoutText}
                </span>
              )}
            </div>
          </div>
        ) : hasBorder ? (
          <div style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: `${borderPercent}%` }}>
            <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden" }}>
              {photoContent}
            </div>
          </div>
        ) : (
          photoContent
        )}
      </div>
    </div>
  );
};

// ─── Bulk quantity dialog ─────────────────────────────────────────────────

type QuantityForAllDialogProps = {
  onApply: (quantity: number) => void;
  onCancel: () => void;
};

// Desktop: .captionOverlay/.captionDialog/.captionTitle/.captionActions'
// own small-modal chrome (reused classes despite the "caption" naming —
// generic small-modal chrome, not caption-specific; the recto-verso
// caption dialog these were originally built for is gone now, folded
// into the sidebar's own Texte tab instead, but this dialog still uses
// the same shell). Mobile: a bottom sheet instead, reusing
// the Options sheet's own .optionsSheet* chrome (also generic despite the
// name — same overlay/handle/header/divider recipe, just this dialog's own
// body instead of an action list) rather than a centered modal, matching
// every other mobile interaction on this page. Either way the stepper
// itself is styled like PrintItemCard's own .qtyRow/.qtyBtn/.qtyValue just
// sized up for a standalone dialog instead of a card corner pill.
const QuantityForAllDialog = ({ onApply, onCancel }: QuantityForAllDialogProps) => {
  const { t } = useTranslation(["common", "print"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const [quantity, setQuantity] = useState(1);

  const stepper = (
    <div className={styles.bulkQtyRow}>
      <button
        type="button"
        className={styles.bulkQtyBtn}
        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
        disabled={quantity <= 1}
        aria-label={t("print:editor.decrease", "Decrease")}
      >
        <Minus size={16} strokeWidth={2.5} />
      </button>
      {/* Borderless input (not a plain span) — lets a large quantity be
          typed directly instead of only reachable one click at a time.
          Digits only, typed via a permissive regex rather than
          type="number" (drops the native spinner arrows/scroll-to-
          change quirks, which would just duplicate .bulkQtyBtn's own
          +/-). Momentarily blank while the field is empty mid-edit
          (backspacing to retype) — clamped back to at least 1 on blur,
          and again in applyQuantityToAll regardless if Apply is hit
          first. */}
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        className={styles.bulkQtyValue}
        value={quantity === 0 ? "" : quantity}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          setQuantity(digits === "" ? 0 : Math.min(MAX_QUANTITY, parseInt(digits, 10)));
        }}
        onBlur={() => setQuantity((q) => Math.max(1, q))}
        aria-label={t("print:editor.quantity", "Quantity")}
      />
      <button
        type="button"
        className={styles.bulkQtyBtn}
        onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))}
        disabled={quantity >= MAX_QUANTITY}
        aria-label={t("print:editor.increase", "Increase")}
      >
        <Plus size={16} strokeWidth={2.5} />
      </button>
    </div>
  );

  const actions = (
    <div className={styles.captionActions}>
      <button type="button" className={styles.captionCancelBtn} onClick={onCancel}>
        {t("common:cancel", "Cancel")}
      </button>
      <button type="button" className={styles.captionSaveBtn} onClick={() => onApply(quantity)}>
        <CheckCheck size={16} strokeWidth={2.5} />
        {t("print:editor.apply_to_all", "Apply to all")}
      </button>
    </div>
  );

  if (isMobile) {
    // Same overlay-fade + sheet-slide-up recipe (spring transition, drag="y"
    // to dismiss) as the "Sort by date" sub-sheet (showMobileSortSheet)
    // above — this used to be two plain divs with no animation at all,
    // which is why it visibly popped in/out instead of sliding like every
    // other mobile sheet on this page. Needs AnimatePresence wrapping its
    // own call site too (see {showQuantityForAll && ...} below) for the
    // exit animation to actually get to play instead of being cut off by
    // an immediate unmount.
    return (
      <>
        <motion.div
          key="mobile-quantity-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeInOut" }}
          className={styles.optionsSheetOverlay}
          onClick={onCancel}
          aria-hidden
        />
        <motion.div
          key="mobile-quantity-sheet"
          initial={{ y: "100%", opacity: 0.95 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "100%", opacity: 0.95 }}
          transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
          drag="y"
          dragConstraints={{ top: 0 }}
          dragElastic={{ top: 0, bottom: 0.5 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 60 || info.velocity.y > 200) onCancel();
          }}
          className={styles.optionsSheet}
          role="dialog"
          aria-modal="true"
        >
          <div className={styles.optionsSheetHandle} />
          <div className={styles.optionsSheetHeader}>
            <span className={styles.optionsSheetTitle}>
              {t("print:editor.quantity_all_title", "Set quantity for all prints")}
            </span>
            <button
              type="button"
              className={styles.optionsSheetClose}
              onClick={onCancel}
              aria-label={t("common:close", "Close")}
            >
              <X size={18} />
            </button>
          </div>
          <div className={styles.optionsSheetDivider} />
          <p className={styles.bulkQtyHint}>
            {t(
              "print:editor.quantity_all_hint",
              "Replaces every print's own quantity with this one.",
            )}
          </p>
          {stepper}
          {actions}
        </motion.div>
      </>
    );
  }

  return (
    <div className={styles.captionOverlay} onClick={onCancel}>
      <div className={styles.captionDialog} onClick={(e) => e.stopPropagation()}>
        <h2 className={styles.captionTitle}>
          {t("print:editor.quantity_all_title", "Set quantity for all prints")}
        </h2>
        <p className={styles.bulkQtyHint}>
          {t(
            "print:editor.quantity_all_hint",
            "Replaces every print's own quantity with this one.",
          )}
        </p>
        {stepper}
        {actions}
      </div>
    </div>
  );
};

