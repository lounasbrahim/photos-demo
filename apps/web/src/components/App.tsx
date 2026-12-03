import { Route, Navigate, Routes, useParams, useSearchParams } from "react-router-dom";
import type { ReactNode } from "react";
import { useEffect, lazy, Suspense } from "react";
import { useMedia } from "react-use";
import { Capacitor } from "@capacitor/core";
import { useAuthentication, useTheme } from "@/components/providers";
import { useFirstLaunch } from "@/components/hooks/useFirstLaunch";
import { SectionLoader } from "@/components/atoms";
import { MainLayout } from "@/components/templates/MainLayout";
import { SubpageLayout } from "@/components/templates/SubpageLayout";
import { resolvePostLoginPath } from "@/locales/lib/bookCommons/bookIntent";

// Every route below used to be a static import, which meant App.tsx's own
// module graph pulled in EVERY page's code (dashboard, shop, every pro
// screen, the whole book/print editor, etc.) into one bundle regardless of
// which single page a visitor actually opened — `vite build` already flags
// the result as a single >1.4MB chunk. Route-level `lazy()` splits each page
// back into its own chunk, fetched only once its route is actually entered.
// Each page's own barrel/file still only has a named export, hence the
// `.then(m => ({ default: m.X }))` adapters below.
const NotFoundPage = lazy(() => import("@/components/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })));
const HomePage = lazy(() => import("@/components/pages/HomePage").then((m) => ({ default: m.HomePage })));
const OnboardingPage = lazy(() => import("@/components/pages/OnboardingPage").then((m) => ({ default: m.OnboardingPage })));
const LandingPage = lazy(() => import("@/components/pages/LandingPage").then((m) => ({ default: m.LandingPage })));
const DashboardPage = lazy(() => import("@/components/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const ShopPage = lazy(() => import("@/components/pages/ShopPage").then((m) => ({ default: m.ShopPage })));
const ProductDetailPage = lazy(() => import("@/components/pages/ProductDetailPage").then((m) => ({ default: m.ProductDetailPage })));
const AlbumsPage = lazy(() => import("@/components/pages/AlbumsPage").then((m) => ({ default: m.AlbumsPage })));
const AlbumPage = lazy(() => import("@/components/pages/AlbumPage").then((m) => ({ default: m.AlbumPage })));
const AlbumCreationPage = lazy(() => import("@/components/pages/AlbumCreationPage").then((m) => ({ default: m.AlbumCreationPage })));
const AlbumEditPage = lazy(() => import("@/components/pages/AlbumEditPage").then((m) => ({ default: m.AlbumEditPage })));
const AlbumEditPhotosPage = lazy(() => import("@/components/pages/AlbumEditPhotosPage").then((m) => ({ default: m.AlbumEditPhotosPage })));
const AlbumEditCoverPage = lazy(() => import("@/components/pages/AlbumEditCoverPage").then((m) => ({ default: m.AlbumEditCoverPage })));
const AlbumSharePage = lazy(() => import("@/components/pages/AlbumSharePage").then((m) => ({ default: m.AlbumSharePage })));
const AlbumPhotoViewerPage = lazy(() => import("@/components/pages/AlbumPhotoViewerPage").then((m) => ({ default: m.AlbumPhotoViewerPage })));
const OrdersPage = lazy(() => import("@/components/pages/OrdersPage").then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => import("@/components/pages/OrderDetailPage").then((m) => ({ default: m.OrderDetailPage })));
const DraftOrdersPage = lazy(() => import("@/components/pages/DraftOrdersPage").then((m) => ({ default: m.DraftOrdersPage })));
const AccountPage = lazy(() => import("@/components/pages/AccountPage").then((m) => ({ default: m.AccountPage })));
const ProProjectsPage = lazy(() => import("@/components/pages/ProProjectsPage").then((m) => ({ default: m.ProProjectsPage })));
const ProClientsPage = lazy(() => import("@/components/pages/ProClientsPage").then((m) => ({ default: m.ProClientsPage })));
const ProClientDetailPage = lazy(() => import("@/components/pages/ProClientDetailPage").then((m) => ({ default: m.ProClientDetailPage })));
const ProActivityPage = lazy(() => import("@/components/pages/ProActivityPage").then((m) => ({ default: m.ProActivityPage })));
// ─── Unit print ───────────────────────────────────────────────────────────────
const PrintUnitProductPicker = lazy(() => import("@/components/pages/PrintUnit/ProductPicker/PrintUnitProductPicker").then((m) => ({ default: m.PrintUnitProductPicker })));
const PrintUnitEditorPage = lazy(() => import("@/components/pages/PrintUnit/Editor/PrintUnitEditorPage").then((m) => ({ default: m.PrintUnitEditorPage })));
const PrintUnitDeliveryPage = lazy(() => import("@/components/pages/PrintUnit/Delivery/PrintUnitDeliveryPage").then((m) => ({ default: m.PrintUnitDeliveryPage })));
const PrintUnitSummaryPage = lazy(() => import("@/components/pages/PrintUnit/Summary/PrintUnitSummaryPage").then((m) => ({ default: m.PrintUnitSummaryPage })));
// ─── Book print ───────────────────────────────────────────────────────────────
const PrintBookEdit = lazy(() => import("@/components/pages/PrintBook/Edit/PrintBook").then((m) => ({ default: m.PrintBookEdit })));
const PrintBookDelivery = lazy(() => import("@/components/pages/PrintBook/Delivery/PrintBookDelivery").then((m) => ({ default: m.PrintBookDelivery })));
const PrintBookSummary = lazy(() => import("@/components/pages/PrintBook/Summary/PrintBookSummary").then((m) => ({ default: m.PrintBookSummary })));
const SharedBookPage = lazy(() => import("@/components/pages/SharedBookPage/SharedBookPage").then((m) => ({ default: m.SharedBookPage })));
const SharedPrintPage = lazy(() => import("@/components/pages/SharedPrintPage/SharedPrintPage").then((m) => ({ default: m.SharedPrintPage })));
const SharedPrintPhotoViewerPage = lazy(() => import("@/components/pages/SharedPrintPhotoViewerPage/SharedPrintPhotoViewerPage").then((m) => ({ default: m.SharedPrintPhotoViewerPage })));
const SharedAlbumPage = lazy(() => import("@/components/pages/SharedAlbumPage/SharedAlbumPage").then((m) => ({ default: m.SharedAlbumPage })));
const SharedAlbumPhotoViewerPage = lazy(() => import("@/components/pages/SharedAlbumPhotoViewerPage/SharedAlbumPhotoViewerPage").then((m) => ({ default: m.SharedAlbumPhotoViewerPage })));

// Same full-page centering AuthenticationProvider's own isInitializing state
// uses — keeps the one moment a route chunk is still in flight visually
// consistent with the existing cold-start loading state. SectionLoader
// (not the plain Loader) — a full-page/route-level fallback is exactly the
// "large section" case that badge design is meant for, not a tight inline
// spot.
const RouteFallback = () => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh" }}>
    <SectionLoader immediate />
  </div>
);

const LoginRoute = () => {
  const [searchParams] = useSearchParams();
  const { isAuthenticated } = useAuthentication();

  if (isAuthenticated) {
    return <Navigate to={resolvePostLoginPath(searchParams)} replace />;
  }

  return <HomePage />;
};

const ProSignupRoute = () => {
  const { isAuthenticated, isPro } = useAuthentication();

  if (isAuthenticated) {
    return <Navigate to={isPro ? "/pro/projects" : "/home"} replace />;
  }

  return <HomePage proSignup />;
};

const ProRoute = ({ children }: { children: ReactNode }) => {
  const { isPro } = useAuthentication();

  if (!isPro) return <Navigate to="/account" replace />;
  return children;
};

const UnauthenticatedRoot = () => {
  const isMobile = useMedia("(max-width: 767px)");
  const { isFirstLaunch, markSeen } = useFirstLaunch();

  if (isMobile && isFirstLaunch) return <OnboardingPage onDone={markSeen} />;
  if (isMobile) return <HomePage />;
  return <LandingPage />;
};

/** Reads :albumId from URL params and passes correct backTo to SubpageLayout */
const AlbumSubpageLayout = () => {
  const { albumId } = useParams<{ albumId: string }>();
  return <SubpageLayout backTo={`/albums/${albumId}`} />;
};

export const App = () => {
  const { isAuthenticated } = useAuthentication();
  const { theme } = useTheme();

  // Android 15+ won't let native code colour the status bar background at
  // all any more (see global.css's own safe-area padding for that half of
  // the fix) — but the icon/text colour is still ours to set, and still
  // needs to be, since the OS default doesn't necessarily contrast against
  // whatever now shows through the transparent bar. The plugin's naming is
  // the opposite of what it sounds like: Style.Dark means "light icons, for
  // dark backgrounds" and Style.Light means "dark icons, for light
  // backgrounds" (see @capacitor/status-bar's own Style enum docs). Re-runs
  // on every theme change (not just once on mount) since the app's own
  // light/dark toggle swaps the background between warm-white and navy —
  // Style.Light (dark icons) for our light theme, Style.Dark (light icons)
  // for dark. No-op outside the native app (isNativePlatform() is false in
  // a regular browser).
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // Dynamically imported — @capacitor/core itself is already unavoidably
    // eager (trpc.ts/auth-client.ts/apiBaseUrl.ts need Capacitor.
    // isNativePlatform() synchronously at module load, before this
    // component even mounts, to pick the right API base URL), but
    // @capacitor/status-bar is a separate plugin package used nowhere else
    // — no reason to ship it to the ~99% of loads that are a regular
    // browser tab, where isNativePlatform() is always false and this whole
    // branch never runs.
    import("@capacitor/status-bar").then(({ StatusBar, Style }) => {
      StatusBar.setStyle({ style: theme === "dark" ? Style.Dark : Style.Light }).catch(() => {});
    });
  }, [theme]);

  // No `isLoading` gate here: AuthenticationProvider itself withholds
  // rendering `children` (this whole tree) until the session resolves — see
  // its `isInitializing` full-page Loader. By the time App() runs, auth
  // state is always settled, so `isAuthenticated` below is never stale.
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route
          path="/"
          element={
            isAuthenticated ? <Navigate to="/home" replace /> : <UnauthenticatedRoot />
          }
        />
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/pro/signup" element={<ProSignupRoute />} />
        <Route path="/book/shared/:token" element={<SharedBookPage />} />
        <Route path="/print/shared/:token" element={<SharedPrintPage />} />
        <Route
          path="/print/shared/:token/photos/:itemId"
          element={<SharedPrintPhotoViewerPage />}
        />
        <Route path="/album/shared/:token" element={<SharedAlbumPage />} />
        <Route
          path="/album/shared/:token/photos/:photoId"
          element={<SharedAlbumPhotoViewerPage />}
        />
        <Route
          path="*"
          element={
            isAuthenticated ? <AuthenticatedApp /> : <Navigate to="/" replace />
          }
        />
      </Routes>
    </Suspense>
  );
};

const AuthenticatedApp = () => {
  return (
    <Routes>
      {/* ── Main layout (with NavBar) ────────────────────────────────────── */}
      <Route path="/" element={<MainLayout />}>
        <Route path="home" element={<DashboardPage />} />
        <Route path="shop" element={<ShopPage />} />
        <Route path="shop/:categoryId" element={<ProductDetailPage />} />
        <Route path="albums" element={<AlbumsPage />} />
        <Route path="albums/:albumId" element={<AlbumPage />} />
        <Route path="albums/:albumId/edit/photos" element={<AlbumEditPhotosPage />} />
        <Route path="albums/:albumId/edit/cover" element={<AlbumEditCoverPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="drafts" element={<DraftOrdersPage />} />
        <Route path="orders/:orderId" element={<OrderDetailPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="pro" element={<Navigate to="/pro/projects" replace />} />
        <Route
          path="pro/projects"
          element={
            <ProRoute>
              <ProProjectsPage />
            </ProRoute>
          }
        />
        <Route path="pro/books" element={<Navigate to="/pro/projects" replace />} />
        <Route
          path="pro/clients"
          element={
            <ProRoute>
              <ProClientsPage />
            </ProRoute>
          }
        />
        <Route
          path="pro/clients/:clientId"
          element={
            <ProRoute>
              <ProClientDetailPage />
            </ProRoute>
          }
        />
        <Route
          path="pro/activity"
          element={
            <ProRoute>
              <ProActivityPage />
            </ProRoute>
          }
        />

      </Route>

      {/* ── Album subpages ────────────────────────────────────────────────── */}
      <Route path="/albums/:albumId" element={<AlbumSubpageLayout />}>
        <Route path="edit" element={<AlbumEditPage />} />
        <Route path="share" element={<AlbumSharePage />} />
      </Route>

      {/* ── Album creation ────────────────────────────────────────────────── */}
      <Route path="/" element={<SubpageLayout backTo="/albums" />}>
        <Route path="new" element={<AlbumCreationPage />} />
      </Route>

      {/* ── Fullscreen photo viewer ───────────────────────────────────────── */}
      <Route
        path="/albums/:albumId/photos/:photoId"
        element={<AlbumPhotoViewerPage />}
      />

      {/* ── Unit print flow (standalone, no NavBar — same reasoning as the
          book flow below: the editor has its own full-bleed layout and
          sidebar, so the app's own nav chrome would just fight it) ────── */}
      <Route path="/print/unit" element={<PrintUnitProductPicker />} />
      {/* Editor replaces the old two-step Select photos / Check & Crop
          flow — both the fresh-entry path (no orderId yet) and an old
          bookmarked "check" link land on the same unified page now. */}
      <Route path="/print/unit/select" element={<PrintUnitEditorPage />} />
      <Route path="/print/:orderId/unit/select" element={<PrintUnitEditorPage />} />
      <Route path="/print/:orderId/unit/check" element={<PrintUnitEditorPage />} />
      <Route path="/print/:orderId/unit/delivery" element={<PrintUnitDeliveryPage />} />
      <Route path="/print/:orderId/unit/summary" element={<PrintUnitSummaryPage />} />

      {/* ── Book print flow ───────────────────────────────────────────────── */}
      {/* Step 0: create/load book (no orderId) */}
      <Route path="/print/book" element={<PrintBookEdit />} />
      {/* Step 1: book editor */}
      <Route path="/print/:orderId/book/edit" element={<PrintBookEdit />} />
      {/* Step 2: delivery */}
      <Route path="/print/:orderId/book/delivery" element={<PrintBookDelivery />} />
      {/* Step 3: summary */}
      <Route path="/print/:orderId/book/summary" element={<PrintBookSummary />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
};
