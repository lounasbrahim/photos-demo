import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useSession, signOut } from "@/lib/auth-client";
import { trpc } from "@/lib/trpc";
import { queryClient } from "@/lib/query-client";

type AuthUser = { id: string; email: string; name: string | null };

type AuthState = {
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  adminCheckFailed: boolean;
  user: AuthUser | null;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  isLoading: true,
  isAuthenticated: false,
  isAdmin: false,
  adminCheckFailed: false,
  user: null,
  logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending } = useSession();
  const me = trpc.admin.me.useQuery(undefined, {
    enabled: !!session?.user && !isPending,
    retry: false,
  });

  const value = useMemo<AuthState>(
    () => ({
      isLoading: isPending || (!!session?.user && me.isLoading),
      isAuthenticated: !!session?.user,
      isAdmin: !!me.data,
      adminCheckFailed: !!session?.user && me.isError && me.error.data?.code !== "FORBIDDEN",
      user: session?.user
        ? {
            id: session.user.id,
            email: session.user.email,
            name: session.user.name ?? null,
          }
        : null,
      logout: async () => {
        await signOut();
        queryClient.clear();
        window.location.href = "/login";
      },
    }),
    [isPending, session, me.isLoading, me.data, me.isError, me.error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
