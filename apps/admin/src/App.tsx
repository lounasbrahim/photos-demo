import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@/components/AuthProvider";
import { AdminLayout } from "@/components/Layout";
import { ForbiddenPage, LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { UsersPage } from "@/pages/UsersPage";
import { UserDetailPage } from "@/pages/UserDetailPage";
import { OrdersPage } from "@/pages/OrdersPage";
import { OrderDetailPage } from "@/pages/OrderDetailPage";
import { ProductsPage } from "@/pages/ProductsPage";
import { ProvidersPage } from "@/pages/ProvidersPage";
import { SharesPage } from "@/pages/SharesPage";
import { AlbumDetailPage } from "@/pages/AlbumDetailPage";
import { AuditPage } from "@/pages/AuditPage";
import { SystemPage } from "@/pages/SystemPage";
import { PartialsPage } from "@/pages/PartialsPage";

export function App() {
  const { isLoading, isAuthenticated, isAdmin, adminCheckFailed } = useAuth();

  if (isLoading) {
    return (
      <div style={{ display: "grid", placeItems: "center", height: "100vh", color: "#64748b" }}>
        Loading admin…
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (!isAdmin) {
    if (adminCheckFailed) {
      return (
        <div style={{ display: "grid", placeItems: "center", height: "100vh", color: "#64748b" }}>
          Could not reach the admin API. Is the server running?
        </div>
      );
    }
    return <ForbiddenPage />;
  }

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route element={<AdminLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/users/:id" element={<UserDetailPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/orders/:id" element={<OrderDetailPage />} />
        <Route path="/partials" element={<PartialsPage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/providers" element={<ProvidersPage />} />
        <Route path="/shares" element={<SharesPage />} />
        <Route path="/albums" element={<Navigate to="/shares" replace />} />
        <Route path="/albums/:id" element={<AlbumDetailPage />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="/system" element={<SystemPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
