import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, Link } from "react-router-dom";
import { Lock, Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SectionLoader, Illustrations } from "@/components/atoms";
import { EmptyPage, PhotoCommentsPanel, PhotoLikersPanel, GuestNameModal } from "@/components/molecules";
import type { PhotoFeedbackComment, PhotoLiker } from "@/components/molecules";
import { PhotoFeedbackBadges } from "@/components/pages/shared/PhotoFeedbackBadges";
import { trpc } from "@/locales/lib/trpc";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";
import { getSharedPassword, saveSharedPassword } from "@/locales/lib/sharePassword";
import { PRINT_WIDTH_MM, PRINT_HEIGHT_MM } from "@/components/pages/PrintUnit/PrintUnit.const";
import { type EditorItemMeta } from "@/components/pages/PrintUnit/hooks/useSessionStorage";
import {
  PrintFrameVisual,
  TextCardContent,
  PrintUnitEditorPageEditable,
} from "@/components/pages/PrintUnit/Editor/PrintUnitEditorPage";
import gridStyles from "@/components/pages/PrintUnit/Editor/PrintUnitEditorPage.module.css";

import styles from "./SharedPrintPage.module.css";

// orders.service.ts's own getSharedPrint item shape — same fields
// PrintUnitLockedView's printInfo.get exposes, narrowed to what this card
// actually reads.
type SharedPrintItem = {
  id: string;
  photoId: string;
  url: string | null;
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
  favoriteCount: number;
  commentCount: number;
};

export const SharedPrintPage = () => {
  const { token } = useParams<{ token: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation(["print"]);
  const utils = trpc.useUtils();

  // Anonymous per-browser id — same recipe as SharedAlbumPage.tsx, sent
  // with every favorite/comment call so "did I favorite this" is a real
  // per-guest toggle instead of a one-way counter.
  const [guestId] = useState(() => getOrCreateGuestId());
  // photoId, not printInfoItemId — the comment thread itself is keyed by
  // photoId now (see orders.service.ts's own getSharedPhotoComments doc
  // comment), so this shows the same thread the pro's own editor does.
  const [openCommentsPhotoId, setOpenCommentsPhotoId] = useState<string | null>(null);
  const [openLikersItemId, setOpenLikersItemId] = useState<string | null>(null);
  const [guestName, setGuestName] = useState<string | null>(() => getSavedGuestName());
  const [pendingFavoriteItemId, setPendingFavoriteItemId] = useState<string | null>(null);
  // Only sent once the guest has actually typed something and submitted the
  // password gate below — see the error-branch's own comment for how a
  // UNAUTHORIZED response routes here instead of the generic
  // expired/unavailable screen. Seeded from sessionStorage so a reload (or
  // arriving here after already unlocking it earlier this tab session)
  // doesn't ask again.
  const [enteredPassword, setEnteredPassword] = useState(() => (token ? getSharedPassword(token) ?? "" : ""));
  const [passwordAttempted, setPasswordAttempted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const sharedPrintInput = { token: token ?? "", guestId, password: enteredPassword || undefined };
  const { data, isLoading, error } = trpc.orders.getShared.useQuery(sharedPrintInput, {
    enabled: !!token,
    retry: false,
    // Lets a guest editing session (add_photos/edit tier) notice the pro —
    // or another guest — changed the draft while this tab was open, same
    // polling SharedBookPage's own hasRemoteUpdate uses. Harmless overhead
    // for the read-only preview/locked case too, which just never surfaces
    // the banner below (no editor mounted there to need it).
    // Only once there's actually something to keep fresh — while the
    // password gate is still up (no successful data yet), this same
    // interval would silently re-fire the "no password" request every 15s
    // in the background, flipping isLoading back to true and remounting
    // the gate's own uncontrolled <input> out from under the guest mid-typing
    // (or right as they submit) if they take longer than that to type it.
    refetchInterval: (query) => (query.state.data ? 15000 : false),
  });

  // Confirmed correct the moment this resolves without error — remembered
  // for SharedPrintPhotoViewerPage's own independent getShared call (a
  // separate route, not nested under this one, so there's no props/context
  // path to pass it through directly instead) and for a reload of this
  // same page.
  useEffect(() => {
    if (!data || !token) return;
    if (enteredPassword) saveSharedPassword(token, enteredPassword);

    const returnTo = (location.state as { shareReturnTo?: unknown } | null)?.shareReturnTo;
    if (typeof returnTo === "string" && returnTo.startsWith(`/print/shared/${token}/photos/`)) {
      navigate(returnTo, { replace: true, state: null });
    }
  }, [data, token, enteredPassword, location.state, navigate]);

  // Proactively asks a first-time guest for their name the moment the page
  // actually has something to show them (not while still on the loading
  // spinner or the password gate) — same GuestNameModal a like used to be
  // the only thing that ever triggered (see pendingFavoriteItemId's own
  // render below, still there for a returning guest who somehow cleared
  // their saved name mid-session). Never re-shows once guestName is set
  // (saved locally, see guestName.ts) — a plain useEffect keyed on `data`
  // rather than a mount-only one, since data itself only exists once,
  // right after the password gate (if any) is cleared.
  const [showGuestNameModal, setShowGuestNameModal] = useState(false);
  useEffect(() => {
    if (data && !guestName) setShowGuestNameModal(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Compares each poll's printInfoUpdatedAt against whatever this session
  // last knew about — a mismatch means the draft changed server-side since.
  // Unlike SharedBookPage's own hasRemoteUpdate, there's no
  // suppressNextRemoteUpdateRef here: the save itself happens inside the
  // child PrintUnitEditorPageEditable, not this component, so there's no
  // clean hook to flag "that update was mine" — a guest's own Save can
  // briefly flash this banner once. Harmless (it's a soft "heads up",
  // nothing forces a reload), not worth threading a callback down through
  // the editor just to suppress a self-triggered false positive.
  const hydratedUpdatedAtRef = useRef<string | null>(null);
  const [hasRemoteUpdate, setHasRemoteUpdate] = useState(false);
  useEffect(() => {
    if (!data?.printInfoUpdatedAt) return;
    const updatedAt = String(data.printInfoUpdatedAt);
    if (hydratedUpdatedAtRef.current === null) {
      hydratedUpdatedAtRef.current = updatedAt;
      return;
    }
    if (updatedAt !== hydratedUpdatedAtRef.current) {
      setHasRemoteUpdate(true);
      hydratedUpdatedAtRef.current = updatedAt;
    }
  }, [data?.printInfoUpdatedAt]);

  // Patches the cached favoritedItemIds/favoriteCount directly from the
  // mutation's own result instead of invalidating+refetching the whole
  // order (that would re-resolve every photo's signed URL again just to
  // flip one heart) — same recipe as SharedAlbumPage's own toggleFavorite.
  const toggleFavorite = trpc.orders.sharedToggleFavorite.useMutation({
    onSuccess: (result, variables) => {
      utils.orders.getShared.setData(sharedPrintInput, (old) => {
        if (!old) return old;
        const favoritedItemIds = result.favorited
          ? [...old.favoritedItemIds, variables.printInfoItemId]
          : old.favoritedItemIds.filter((id) => id !== variables.printInfoItemId);
        const items = old.items.map((it) =>
          it.id === variables.printInfoItemId
            ? { ...it, favoriteCount: it.favoriteCount + (result.favorited ? 1 : -1) }
            : it,
        );
        return { ...old, favoritedItemIds, items };
      });
    },
  });

  // Un-favoriting never needs a name (no-op on attribution), and a
  // returning guest already has one saved — the prompt only ever
  // interrupts an actual *first* like.
  const handleToggleFavorite = (itemId: string) => {
    if (!guestName && !favoritedItemIds.has(itemId)) {
      setPendingFavoriteItemId(itemId);
      return;
    }
    toggleFavorite.mutate({ token: token!, printInfoItemId: itemId, guestId, guestName: guestName ?? undefined });
  };

  const { data: openItemComments, isLoading: itemCommentsLoading } = trpc.orders.sharedGetPhotoComments.useQuery(
    { token: token ?? "", photoId: openCommentsPhotoId ?? "" },
    { enabled: !!token && !!openCommentsPhotoId },
  );

  const { data: openItemLikers, isLoading: itemLikersLoading } = trpc.orders.sharedGetPhotoLikers.useQuery(
    { token: token ?? "", printInfoItemId: openLikersItemId ?? "" },
    { enabled: !!token && !!openLikersItemId },
  );

  const createPhotoComment = trpc.orders.sharedCreatePhotoComment.useMutation({
    onSuccess: (_, variables) => {
      utils.orders.sharedGetPhotoComments.invalidate({ token: variables.token, photoId: variables.photoId });
      utils.orders.getShared.setData(sharedPrintInput, (old) => {
        if (!old) return old;
        return {
          ...old,
          items: old.items.map((it) =>
            it.photoId === variables.photoId ? { ...it, commentCount: it.commentCount + 1 } : it,
          ),
          // Same "own comment" tint as isFavorited — see PhotoFeedbackBadges'
          // own isCommentedByMe.
          commentedPhotoIds: old.commentedPhotoIds.includes(variables.photoId)
            ? old.commentedPhotoIds
            : [...old.commentedPhotoIds, variables.photoId],
        };
      });
    },
  });

  if (isLoading) return <SectionLoader expanded />;

  if (error || !data) {
    // OrdersService.getSharedPrint throws UNAUTHORIZED (not NOT_FOUND/
    // FORBIDDEN like the expired/permission cases below) when the share has
    // a password set and none was sent yet, or the one sent was wrong — see
    // Shared sibling endpoints enforce the same password through their
    // common procedure. This entry query renders the gate rather than
    // folded into the generic "unavailable" message below, since this one
    // is actually recoverable by the guest without contacting the owner.
    if (error?.data?.code === "UNAUTHORIZED") {
      return (
        <div className={styles.errorRoot}>
          <form
            className={styles.passwordGate}
            onSubmit={(e) => {
              e.preventDefault();
              setPasswordAttempted(true);
              setEnteredPassword(new FormData(e.currentTarget).get("password") as string);
            }}
          >
            <h1 className={styles.passwordGateTitle}>{t("print_share.password_title", "This link is protected")}</h1>
            <p className={styles.passwordGateHint}>
              {t("print_share.password_hint", "Enter the password to view this print order.")}
            </p>
            {/* Same floating-label field recipe as the login form
                (HomePage.module.css's own .field/.fieldLabel/.fieldIcon/
                .input/.passwordToggle). */}
            <div className={styles.passwordField}>
              <span className={styles.passwordFieldLabel}>{t("print_share.password_label", "Password")}</span>
              <Lock size={18} className={styles.passwordFieldIcon} strokeWidth={2} />
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                autoFocus
                className={styles.passwordFieldInput}
                placeholder={t("print_share.password_placeholder", "••••••••")}
              />
              <button
                type="button"
                className={styles.passwordFieldToggle}
                onClick={() => setShowPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showPassword ? t("print_share.hide_password", "Hide password") : t("print_share.show_password", "Show password")}
              >
                {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
              </button>
            </div>
            {passwordAttempted && enteredPassword && (
              <p className={styles.passwordGateError}>{t("print_share.password_incorrect", "Incorrect password, try again.")}</p>
            )}
            <button type="submit" className={styles.passwordGateSubmit}>
              {t("print_share.password_submit", "Continue")}
            </button>
          </form>
        </div>
      );
    }
    const isExpired = error?.message?.toLowerCase().includes("expired");
    return (
      <div className={styles.errorRoot}>
        <EmptyPage
          title={
            isExpired
              ? t("print_share.expired_title", "Link expired")
              : t("print_share.unavailable_title", "Link unavailable")
          }
          illustration={Illustrations.AlbumEmpty}
        >
          <p className={styles.errorMessage}>
            {isExpired
              ? t(
                  "print_share.expired_message",
                  "This preview link has expired. Ask the owner to send a new one.",
                )
              : t(
                  "print_share.unavailable_message",
                  "This preview link is invalid or has been revoked.",
                )}
          </p>
        </EmptyPage>
      </div>
    );
  }

  const title =
    data.order.title ??
    data.order.product?.name ??
    t("print_share.default_title", "Print preview");

  // Same extraction usePrintUnitProduct itself does (widthMm/heightMm/
  // aspectRatio/isSquare) — that hook needs an authenticated orders.getById
  // + products.getById round trip, which a public share-token page can't
  // make, so this reads the same catalog straight off the order's own
  // product (already included wholesale in getSharedPrint's response).
  const catalog = data.order.product?.specs?.catalog;
  const widthMm = catalog?.widthMm ?? PRINT_WIDTH_MM;
  const heightMm = catalog?.heightMm ?? PRINT_HEIGHT_MM;
  const aspectRatio = widthMm / heightMm;
  const isSquare = widthMm === heightMm;
  const favoritedItemIds = new Set(data.favoritedItemIds);
  const commentedPhotoIds = new Set(data.commentedPhotoIds);
  const canComment = data.canComment;
  // Same formula as SharedBookPage's own flow.isLocked — once the order's
  // no longer a draft, or the link itself is only ever "preview", the
  // read-only gallery below is the only thing this route ever shows;
  // add_photos/edit reuse the exact same owner-authenticated editor
  // component the pro uses, just parametrized with shareToken/
  // sharePermission (see PrintUnitEditorPageEditable's own doc comment).
  const isLocked = (!!data.order.status && data.order.status !== "CREATING") || data.permission === "preview";

  if (!isLocked) {
    return (
      <>
        {/* Fixed, on top of the editor's own chrome — PrintUnitEditorPageEditable
            has no hasRemoteUpdate prop of its own (unlike PrintBookView), so this
            sits as a sibling overlay instead of threading the state all the way
            through that already-large component. */}
        {hasRemoteUpdate && (
          <div className={styles.remoteUpdateBanner} role="status">
            {t(
              "print_share.remote_update_banner",
              "This draft was updated elsewhere — refresh to see the latest version.",
            )}
            <button type="button" onClick={() => setHasRemoteUpdate(false)}>
              {t("common:dismiss", "Dismiss")}
            </button>
          </div>
        )}
        <PrintUnitEditorPageEditable
          shareToken={token!}
          sharePermission={data.permission as "add_photos" | "edit"}
          password={enteredPassword || undefined}
        />
        {showGuestNameModal && (
          <GuestNameModal
            canEdit
            canComment={data.canComment}
            onSubmit={(name) => {
              saveGuestName(name);
              setGuestName(name);
              setShowGuestNameModal(false);
            }}
            onClose={() => setShowGuestNameModal(false)}
          />
        )}
      </>
    );
  }

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>
          {t(
            "print_share.preview_subtitle",
            "Read-only preview",
          )}
        </p>
      </header>

      {/* Same rendering PrintUnitLockedView uses for a submitted project's
          own read-only view (PrintFrameVisual/TextCardContent, the same
          --cell-base grid) — this used to show every print as a plain
          uncropped square (ignoring layoutType/border/mat/caption/filter
          entirely), unlike that other read-only surface. */}
      <main className={gridStyles.grid}>
        {(data.items as SharedPrintItem[]).map((item, index) => (
          <SharedPrintCard
            key={item.id}
            token={token!}
            item={item}
            index={index}
            widthMm={widthMm}
            heightMm={heightMm}
            isSquare={isSquare}
            aspectRatio={aspectRatio}
            isFavorited={favoritedItemIds.has(item.id)}
            onToggleFavorite={() => handleToggleFavorite(item.id)}
            onOpenLikers={() => setOpenLikersItemId(item.id)}
            onOpenComments={() => setOpenCommentsPhotoId(item.photoId)}
            isCommentedByMe={commentedPhotoIds.has(item.photoId)}
            canComment={canComment}
          />
        ))}
      </main>

      {openCommentsPhotoId && (
        <PhotoCommentsPanel
          comments={openItemComments as PhotoFeedbackComment[] | undefined}
          isLoading={itemCommentsLoading}
          canReply
          isSubmitting={createPhotoComment.isPending}
          onSubmit={(authorName, content) =>
            createPhotoComment.mutate({ token: token!, photoId: openCommentsPhotoId, authorName, content, guestId })
          }
          onGuestNameSaved={setGuestName}
          currentGuestId={guestId}
          onClose={() => setOpenCommentsPhotoId(null)}
        />
      )}

      {openLikersItemId && (
        <PhotoLikersPanel
          likers={openItemLikers as PhotoLiker[] | undefined}
          isLoading={itemLikersLoading}
          currentGuestId={guestId}
          onClose={() => setOpenLikersItemId(null)}
        />
      )}

      {/* pendingFavoriteItemId wins when both are pending (a like tap right
          as the auto-show modal was about to appear) — its own onSubmit
          also fires the held favorite, which the plain auto-show one below
          doesn't need to. */}
      {pendingFavoriteItemId ? (
        <GuestNameModal
          canComment={canComment}
          onSubmit={(name) => {
            saveGuestName(name);
            setGuestName(name);
            toggleFavorite.mutate({ token: token!, printInfoItemId: pendingFavoriteItemId, guestId, guestName: name });
            setPendingFavoriteItemId(null);
            setShowGuestNameModal(false);
          }}
          onClose={() => setPendingFavoriteItemId(null)}
        />
      ) : (
        showGuestNameModal && (
          <GuestNameModal
            canComment={canComment}
            onSubmit={(name) => {
              saveGuestName(name);
              setGuestName(name);
              setShowGuestNameModal(false);
            }}
            onClose={() => setShowGuestNameModal(false)}
          />
        )
      )}
    </div>
  );
};

const SharedPrintCard = ({
  token,
  item,
  index,
  widthMm,
  heightMm,
  isSquare,
  aspectRatio,
  isFavorited,
  onToggleFavorite,
  onOpenLikers,
  onOpenComments,
  isCommentedByMe,
  canComment,
}: {
  token: string;
  item: SharedPrintItem;
  index: number;
  widthMm: number;
  heightMm: number;
  isSquare: boolean;
  aspectRatio: number;
  isFavorited: boolean;
  onToggleFavorite: () => void;
  onOpenLikers: () => void;
  onOpenComments: () => void;
  isCommentedByMe: boolean;
  canComment: boolean;
}) => {
  const { t } = useTranslation("print");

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
      <div className={styles.cardTile}>
        <Link
          to={`/print/shared/${token}/photos/${item.id}`}
          className={styles.cardLink}
          aria-label={t("editor.print", "Print {{n}}", { n: index + 1 })}
        >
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
            <div className={styles.frameSizer} style={{ aspectRatio: cardRatio }}>
              <PrintFrameVisual
                itemMeta={itemMeta}
                photoUrl={item.url}
                naturalWidth={item.photo.width}
                naturalHeight={item.photo.height}
                cardRatio={cardRatio}
                widthMm={widthMm}
                heightMm={heightMm}
                isSquare={isSquare}
              />
            </div>
          )}
        </Link>
        <PhotoFeedbackBadges
          layout="overlay"
          className={styles.badgesBackdrop}
          isFavorited={isFavorited}
          onToggleFavorite={onToggleFavorite}
          favoriteCount={item.favoriteCount}
          onOpenLikers={onOpenLikers}
          commentCount={item.commentCount}
          onOpenComments={onOpenComments}
          isCommentedByMe={isCommentedByMe}
          canComment={canComment}
        />
      </div>
    </div>
  );
};
