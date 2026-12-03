import { useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { signIn } from "@/lib/auth-client";
import { queryClient } from "@/lib/query-client";
import { useAuth } from "@/components/AuthProvider";
import styles from "./LoginPage.module.css";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });
      if (result.error) {
        setError(result.error.message ?? "Connexion impossible. Vérifiez vos identifiants.");
        return;
      }
      queryClient.clear();
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion impossible. Vérifiez que le serveur est accessible.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <form className={styles.card} onSubmit={(e) => void onSubmit(e)}>
        <div className={styles.brand}>Hikaya Admin</div>
        <div className={styles.loginIcon}><LockKeyhole size={21} /></div>
        <h1>Connexion</h1>
        <p>Accès réservé aux administrateurs de la plateforme.</p>
        <label className="field">
          Email
          <input
            className="input"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="field">
          Mot de passe
          <div className={styles.passwordWrap}>
            <input
              className="input"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </label>
        {error ? <div className="error">{error}</div> : null}
        <button className="btn btnPrimary" type="submit" disabled={loading}>
          {loading ? "Connexion…" : "Se connecter"}
        </button>
      </form>
    </div>
  );
}

export function ForbiddenPage() {
  const { logout, user } = useAuth();
  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.brand}>Hikaya Admin</div>
        <h1>Accès refusé</h1>
        <p>
          {user?.email ?? "Ce compte"} est connecté, mais ne possède pas le rôle administrateur.
        </p>
        <button className="btn" onClick={() => void logout()}>
          Se déconnecter
        </button>
      </div>
    </div>
  );
}
