import { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import type { FC, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { parseAccountStatus, parseUserRole, type AccountStatus, type UserRole } from "@photos/shared";
import { useSession, signOut } from "@/locales/lib/auth-client";
import { queryClient } from "@/locales/lib/query-client";
import { SectionLoader } from "@/components/atoms";

type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
};

type Props = {
  children: ReactNode;
};

type AuthenticationContextType = {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: AuthUser | null;
  isPro: boolean;
  isSuspended: boolean;
  /** True once the real /api/auth/get-session round-trip has actually
   * returned at least once this page load — independent of the
   * sessionStorage optimistic-render cache below. `isPro`/`user` can be
   * populated from that cache (a *previous* account in this tab) before
   * this flips true, so anything that branches its rendered UI on role
   * (not just on "is someone logged in") should wait for this rather than
   * trusting `isPro` immediately — otherwise switching from a non-pro to a
   * pro account (or back) in the same tab briefly renders the wrong
   * role's screen before snapping to the right one. */
  isSessionConfirmed: boolean;
  logout: () => Promise<void>;
};

const AuthenticationContext = createContext<AuthenticationContextType>({
  isAuthenticated: false,
  isLoading: true,
  user: null,
  isPro: false,
  isSuspended: false,
  isSessionConfirmed: false,
  logout: async () => {},
});

// ─── SessionStorage cache ────────────────────────────────────────────────────
//
// `useSession()` from better-auth makes an HTTP round-trip to
// /api/auth/get-session on every mount.  While that request is in flight,
// `isPending` is true and the old code rendered `null` — a blank screen that
// blocked every tRPC query from starting.
//
// We store the last known user in sessionStorage so that on reload we can
// render the correct auth state instantly (synchronously, before any network
// request completes).  The real session is validated in the background; if it
// turns out to be invalid the cache is cleared and the user is redirected.
//
// sessionStorage is intentionally chosen over localStorage so the cache is
// scoped to the current browser tab/session and is automatically cleared when
// the tab closes.

const SESSION_STORAGE_KEY = "auth_user_v1";

function accountStatusFromUnknown(user: unknown): AccountStatus {
  if (user && typeof user === "object" && "accountStatus" in user) {
    return parseAccountStatus((user as { accountStatus?: string | null }).accountStatus);
  }
  return "active";
}

function toAuthUser(
  user: {
    id: string;
    email: string;
    name: string | null;
    role?: string | null;
    accountStatus?: string | null;
  },
): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: parseUserRole(user.role),
    accountStatus: accountStatusFromUnknown(user),
  };
}

function readCachedUser(): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: AuthUser | null) {
  try {
    if (user) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // sessionStorage may be unavailable in private-browsing mode — ignore
  }
}

// ─── Provider ────────────────────────────────────────────────────────────────

export const AuthenticationProvider: FC<Props> = ({ children }) => {
  const { data: session, isPending } = useSession();
  const navigate = useNavigate();

  // Read synchronously on first render — this is the key optimisation.
  // `useState` initialiser runs once before painting, so by the time the
  // browser paints the first frame the cached user is already available.
  const [cachedUser] = useState<AuthUser | null>(readCachedUser);

  // Keep the cache in sync with the real session once it resolves
  useEffect(() => {
    if (isPending) return;
    const user = session?.user ? toAuthUser(session.user) : null;
    writeCachedUser(user?.accountStatus === "banned" ? null : user);
  }, [isPending, session]);

  // While the real session is still loading, use the cached value so the app
  // renders immediately.  Once the real session resolves, switch to it.
  const resolvedUser: AuthUser | null = isPending
    ? cachedUser
    : (session?.user ? toAuthUser(session.user) : null);
  const user =
    resolvedUser?.accountStatus === "banned" ? null : resolvedUser;

  // Only show the full-page spinner on a genuine cold start:
  // no cache AND network request still in flight.
  const isInitializing = isPending && cachedUser === null;

  const logout = useCallback(async () => {
    writeCachedUser(null);
    await signOut();
    // A hard `window.location.href` reload used to sit here — it forced a
    // clean slate (no stale React Query data from the outgoing account) but
    // paid for it with a full white-page reload every time (worse still in
    // Vite dev mode's unbundled module loading). Clearing the query cache
    // explicitly gets the same guarantee without the reload.
    queryClient.clear();
    navigate("/", { replace: true });
  }, [navigate]);

  useEffect(() => {
    if (isPending) return;
    if (session?.user && accountStatusFromUnknown(session.user) === "banned") {
      void logout();
    }
  }, [isPending, session, logout]);

  const contextValue = useMemo<AuthenticationContextType>(
    () => ({
      isAuthenticated: !!user,
      isLoading: isInitializing,
      user,
      isPro: user?.role === "pro",
      isSuspended: user?.accountStatus === "suspended",
      isSessionConfirmed: !isPending,
      logout,
    }),
    [user, isInitializing, isPending, logout],
  );

  return (
    <AuthenticationContext.Provider value={contextValue}>
      {isInitializing ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "100vh",
          }}
        >
          <SectionLoader immediate />
        </div>
      ) : (
        children
      )}
    </AuthenticationContext.Provider>
  );
};

export const useAuthentication = () => useContext(AuthenticationContext);
