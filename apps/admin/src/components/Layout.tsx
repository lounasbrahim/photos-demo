import { NavLink, Outlet } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  ShoppingBag,
  Package,
  Printer,
  Share2,
  Activity,
  ScrollText,
  LogOut,
  BookOpenCheck,
  Menu,
  Search,
} from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import styles from "./Layout.module.css";

const NAV = [
  { to: "/", label: "Vue d’ensemble", icon: LayoutDashboard, end: true },
  { to: "/users", label: "Utilisateurs", icon: Users },
  { to: "/orders", label: "Commandes", icon: ShoppingBag },
  { to: "/partials", label: "Partiels", icon: BookOpenCheck },
  { to: "/products", label: "Produits", icon: Package },
  { to: "/providers", label: "Prestataires", icon: Printer },
  { to: "/shares", label: "Partages", icon: Share2 },
  { to: "/audit", label: "Journal d’audit", icon: ScrollText },
  { to: "/system", label: "Système", icon: Activity },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <div className={styles.shell}>
      <aside className={`${styles.sidebar} ${open ? styles.sidebarOpen : ""}`}>
        <div className={styles.brand}>
          <span className={styles.mark}>H</span>
          <div>
            <strong>Hikaya</strong>
            <div>Admin console</div>
          </div>
        </div>
        <nav className={styles.nav}>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `${styles.link} ${isActive ? styles.active : ""}`
              }
              onClick={() => setOpen(false)}
            >
              <item.icon size={16} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className={styles.account}>
          <div>
            <strong>{user?.name || "Admin"}</strong>
            <div>{user?.email}</div>
          </div>
          <button className="btn btnGhost" onClick={() => void logout()} title="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <main className={styles.main}>
        <header className={styles.topbar}>
          <button className="btn btnGhost" onClick={() => setOpen(!open)} aria-label="Ouvrir le menu"><Menu size={19} /></button>
          <div className={styles.quickSearch}><Search size={16} /><span>Administration Hikaya</span></div>
          <div className={styles.avatar}>{(user?.name || user?.email || "A").slice(0, 1).toUpperCase()}</div>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
