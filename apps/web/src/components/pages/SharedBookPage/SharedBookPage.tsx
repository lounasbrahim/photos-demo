import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { classNames } from "@hubside/ui";
import { Lock, Eye, EyeOff } from "lucide-react";
import { SectionLoader, Illustrations } from "@/components/atoms";
import { EmptyPage, GuestNameModal } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";
import { productModels } from "@/locales/lib/bookCommons";
import { getSharedPassword, saveSharedPassword } from "@/locales/lib/sharePassword";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";
import type {
  BookEditorPhotosForRenderById,
  PhotoForRender,
} from "@/locales/lib/bookCommons";

import { BookContextProvider } from "@/components/pages/PrintBook/Edit/Context";
import { BookEditorMode } from "@/components/pages/PrintBook/Edit/types";
import { PrintBookView } from "@/components/pages/PrintBook/Edit/PrintBookView";
import styles from "./SharedBookPage.module.css";

function buildPhotosById(
  libraryPhotos: Array<{
    id: string;
    filename: string | null;
    filesize: number | null;
    width: number | null;
    height: number | null;
    creationTime?: Date | string | null;
    createdAt?: Date | string | null;
  }>,
): BookEditorPhotosForRenderById {
  const photosById: BookEditorPhotosForRenderById = {};
  for (const photo of libraryPhotos) {
    const rawDate = photo.creationTime ?? photo.createdAt;
    photosById[photo.id] = {
      id: photo.id,
      filename: photo.filename,
      filesize: photo.filesize,
      width: photo.width,
      height: photo.height,
      createdAt: rawDate ? new Date(rawDate).toISOString() : null,
      metadata: {
        width: photo.width ?? 0,
        height: photo.height ?? 0,
      },
    };
  }
  return photosById;
}

export const SharedBookPage = () => {
  const { token } = useParams<{ token: string }>();
  const { t } = useTranslation(["print", "common"]);
  // Only sent once the guest has actually typed something and submitted the
  // password gate below — see the error-branch's own comment for how a
  // UNAUTHORIZED response routes here instead of the generic
  // expired/unavailable screen. Seeded from sessionStorage so a reload (or
  // arriving here after already unlocking it earlier this tab session)
  // doesn't ask again.
  const [enteredPassword, setEnteredPassword] = useState(() => (token ? getSharedPassword(token) ?? "" : ""));
  const [passwordAttempted, setPasswordAttempted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Same input shape as useBookEditorApi.ts's own useBookRecordQuery/
  // useBookOrderStatus (also fetching this exact query, from inside
  // PrintBookView further down this same tree) — including guestId here
  // too is what lets React Query's own structural cache-key comparison
  // recognize all three call sites as the same query and share one
  // request, instead of firing three separate ones. See BooksService.
  // getSharedBook's own doc comment for what it's actually used for
  // (logging this guest's "opened the link" activity row, once).
  const [guestId] = useState(() => getOrCreateGuestId());

  const { data, isLoading, error } = trpc.books.getShared.useQuery(
    { token: token!, guestId, password: enteredPassword || undefined },
    {
      enabled: !!token,
      retry: false,
      // Mirrors the owner's own polling in PrintBook.tsx — lets a guest
      // notice the pro (or another guest) changed the book while this
      // session is open, symmetric to the owner's "updated elsewhere"
      // notice. Only flags it (see hasRemoteUpdate below); never
      // auto-merged into local edit state, which risks clobbering an
      // in-progress local edit/upload.
      // Only once there's actually something to keep fresh — while the
      // password gate is still up (no successful data yet), this same
      // interval would silently re-fire the "no password" request every 15s
      // in the background, flipping isLoading back to true and remounting
      // the gate's own uncontrolled <input> out from under the guest
      // mid-typing (or right as they submit) if they take longer than that
      // to type it.
      refetchInterval: (query) => (query.state.data ? 15000 : false),
    },
  );

  // Confirmed correct the moment this resolves without error — remembered
  // for useBookEditorApi.ts's own independent getShared calls' fallback and
  // for a reload of this same page. BookContextProvider's own sharePassword
  // prop below already threads it through directly for this session; this
  // is the persisted copy for cases props/context can't reach.
  useEffect(() => {
    if (data && token && enteredPassword) saveSharedPassword(token, enteredPassword);
  }, [data, token, enteredPassword]);

  // Owns the live guest-name buffer for this whole session (see
  // BookContextType's own guestName doc comment for why it lives here
  // instead of SharedBookCommentsPanel's own local state) — seeded from
  // whatever's already saved, so a returning guest never sees either the
  // modal below or BookCommentsView's own inline prompt again.
  const [guestName, setGuestName] = useState<string | null>(() => getSavedGuestName());
  const handleGuestNameChange = (name: string) => setGuestName(name);

  // Proactively asks a first-time guest for their name the moment the page
  // actually has something to show them (not while still on the loading
  // spinner or the password gate) — same GuestNameModal a comment/like used
  // to be the only thing that ever triggered on the print/album share pages
  // (see SharedPrintPage.tsx/SharedAlbumPage.tsx's own identical effect).
  // Never re-shows once guestName is set.
  const [showGuestNameModal, setShowGuestNameModal] = useState(false);
  useEffect(() => {
    if (data && !guestName) setShowGuestNameModal(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Compares each poll's `updatedAt` against whatever this session last
  // knew about — a mismatch means the book changed server-side since. But
  // this guest's own Save also bumps updatedAt and immediately refetches
  // (see useOptimisticMutations' invalidate) — without suppressedRef,
  // clicking Save would instantly flag itself as "updated elsewhere".
  // BookContextProvider's onLocalMutation fires synchronously right
  // before that invalidate, for exactly this.
  const hydratedUpdatedAtRef = useRef<string | null>(null);
  const suppressNextRemoteUpdateRef = useRef(false);
  const [hasRemoteUpdate, setHasRemoteUpdate] = useState(false);
  useEffect(() => {
    if (!data?.book.updatedAt) return;
    const updatedAt = String(data.book.updatedAt);
    if (hydratedUpdatedAtRef.current === null) {
      hydratedUpdatedAtRef.current = updatedAt;
      return;
    }
    if (updatedAt !== hydratedUpdatedAtRef.current) {
      if (suppressNextRemoteUpdateRef.current) {
        suppressNextRemoteUpdateRef.current = false;
      } else {
        setHasRemoteUpdate(true);
      }
      hydratedUpdatedAtRef.current = updatedAt;
    }
  }, [data?.book.updatedAt]);

  // Collapses the title/subtitle header once the book canvas scrolls away
  // from the top, freeing up space — comes back only once scrolled all the
  // way back up, not on every upward scroll. This page fills the viewport
  // and PrintBookView scrolls *internally* (see its onScrollTopChange doc),
  // so this can't just listen on the window.
  const [isAtTop, setIsAtTop] = useState(true);
  // Comments is a full-screen overlay (see BookCommentsView), but only
  // over PrintBookView's own .layout — this outer title header sits above
  // that, so it stays put and eats space unless told separately. Mobile
  // only: desktop's aside-docked Comments panel leaves plenty of room
  // either way.
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const isMobile = useMedia("(max-width: 900px)");

  const flow = useMemo(() => {
    if (!data) return null;

    const productId = data.book.product?.id ?? "hardcover-21x21";
    const bookModel =
      productModels[productId] ?? productModels["hardcover-21x21"];

    const book = bookModel.fromServer({
      pages: data.book.pages.map((p) => ({
        ...p,
        photos: (p.photos ?? []) as any,
        texts: p.texts ?? [],
        colors: p.colors ?? [],
        backgrounds: p.backgrounds ?? [],
      })),
    });

    // The photos placed in the book, plus whatever the owner curated via
    // "Choose your photos" for it (server already unions these — see
    // BooksService.getSharedBook) — never the owner's whole library. A
    // share link is scoped to this one book/client; browsing the studio's
    // full photo pool from there would leak every other client's photos
    // across that boundary.
    const photosById = buildPhotosById(data.photos);

    return {
      bookModel,
      book,
      photosById,
      orderId: data.book.orderId,
      bookId: data.book.id,
      isLocked:
        (!!data.orderStatus && data.orderStatus !== "CREATING") ||
        data.permission === "preview",
      curatedPhotoIds: data.book.curatedPhotoIds ?? null,
      permission: data.permission as "preview" | "add_photos" | "edit",
      canComment: data.canComment,
    };
  }, [data]);

  if (isLoading) return <SectionLoader expanded />;

  if (error || !flow || !token) {
    // BooksService.getSharedBook throws UNAUTHORIZED (not NOT_FOUND/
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
            <h1 className={styles.passwordGateTitle}>{t("book_share.password_title", "This link is protected")}</h1>
            <p className={styles.passwordGateHint}>
              {t("book_share.password_hint", "Enter the password to view this book draft.")}
            </p>
            {/* Same floating-label field recipe as the login form
                (HomePage.module.css's own .field/.fieldLabel/.fieldIcon/
                .input/.passwordToggle). */}
            <div className={styles.passwordField}>
              <span className={styles.passwordFieldLabel}>{t("book_share.password_label", "Password")}</span>
              <Lock size={18} className={styles.passwordFieldIcon} strokeWidth={2} />
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                autoFocus
                className={styles.passwordFieldInput}
                placeholder={t("book_share.password_placeholder", "••••••••")}
              />
              <button
                type="button"
                className={styles.passwordFieldToggle}
                onClick={() => setShowPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showPassword ? t("book_share.hide_password", "Hide password") : t("book_share.show_password", "Show password")}
              >
                {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
              </button>
            </div>
            {passwordAttempted && enteredPassword && (
              <p className={styles.passwordGateError}>{t("book_share.password_incorrect", "Incorrect password, try again.")}</p>
            )}
            <button type="submit" className={styles.passwordGateSubmit}>
              {t("book_share.password_submit", "Continue")}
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
              ? t("book_share.expired_title", "Link expired")
              : t("book_share.unavailable_title", "Link unavailable")
          }
          illustration={Illustrations.AlbumEmpty}
        >
          <p className={styles.errorMessage}>
            {isExpired
              ? t(
                  "book_share.expired_message",
                  "This preview link has expired. Ask the owner to send a new one.",
                )
              : t(
                  "book_share.unavailable_message",
                  "This preview link is invalid or has been revoked.",
                )}
          </p>
        </EmptyPage>
      </div>
    );
  }

  return (
    <BookContextProvider
      bookModel={flow.bookModel}
      initialBook={flow.book}
      photosById={flow.photosById}
      albumId={undefined}
      orderId={flow.orderId}
      bookId={flow.bookId}
      shareToken={token}
      sharePermission={flow.permission}
      shareCanComment={flow.canComment}
      sharePassword={enteredPassword || undefined}
      initialBookMode={flow.isLocked ? BookEditorMode.PREVIEW : undefined}
      initialCuratedPhotoIds={flow.curatedPhotoIds}
      onLocalMutation={() => { suppressNextRemoteUpdateRef.current = true; }}
      guestName={guestName}
      onGuestNameChange={handleGuestNameChange}
    >
      <div className={styles.root}>
        <header
          className={classNames(
            styles.header,
            (!isAtTop || (isMobile && isCommentsOpen)) && styles.header_hidden,
          )}
        >
          <h1 className={styles.title}>
            {flow.isLocked
              ? t("book_share.preview_title", "Photobook preview")
              : t("book_share.editor_title", "Review this book draft")}
          </h1>
          <p className={styles.subtitle}>
            {flow.isLocked
              ? t(
                  "book_share.locked_sub",
                  "It can still be shared and viewed, but no further changes can be made.",
                )
              : flow.permission === "add_photos"
                ? t(
                    "book_share.editor_subtitle_add_photos",
                    "Add, remove, and place photos, and reword text — changes are saved to the photographer's draft. Page layout, order, fonts, colours, and paper finish stay locked.",
                  )
                : t(
                    "book_share.editor_subtitle",
                    "Edit photos, crops, and layouts — changes are saved to the photographer's draft.",
                  )}
          </p>
        </header>
        <div className={styles.editor}>
          <PrintBookView
            hasRemoteUpdate={hasRemoteUpdate}
            onDismissRemoteUpdate={() => setHasRemoteUpdate(false)}
            onScrollTopChange={setIsAtTop}
            onCommentsOpenChange={setIsCommentsOpen}
            hideHeader={flow.isLocked}
          />
        </div>
      </div>
      {showGuestNameModal && (
        <GuestNameModal
          canEdit={!flow.isLocked}
          canComment={flow.canComment}
          onSubmit={(name) => {
            saveGuestName(name);
            setGuestName(name);
            setShowGuestNameModal(false);
          }}
          onClose={() => setShowGuestNameModal(false)}
        />
      )}
    </BookContextProvider>
  );
};
