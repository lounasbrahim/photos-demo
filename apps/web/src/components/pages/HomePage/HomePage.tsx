import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Mail, Lock, User, Eye, EyeOff, Check, Gift, Briefcase, Building2 } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { signIn, signUp } from "@/locales/lib/auth-client";
import { getAuthErrorMessage, getThrownErrorMessage } from "@/locales/lib/authErrors";
import { API_BASE_URL } from "@/locales/lib/apiBaseUrl";
import { trpc } from "@/locales/lib/trpc";
import { queryClient } from "@/locales/lib/query-client";
import {
  captureBookIntentFromSearch,
  resolvePostLoginPath,
} from "@/locales/lib/bookCommons/bookIntent";
import hikayaLogo from "@/assets/hikaya-logo.png";
import heroPhotobook from "@/assets/hero-photobook.png";
import algeriaFlag from "@/assets/algeria-flag.png";

import styles from "./HomePage.module.css";

type Props = {
  /** When true, signup creates a pro (photographer/studio) account. */
  proSignup?: boolean;
};

export const HomePage = ({ proSignup = false }: Props) => {
  const { t } = useTranslation("signin");
  const navigate = useNavigate();
  const upgradeToPro = trpc.pro.upgrade.useMutation();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [proName, setProName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    captureBookIntentFromSearch(new URLSearchParams(window.location.search));
  }, []);

  const postLoginPath = () => {
    if (proSignup && mode === "signup") return "/pro/projects";
    return resolvePostLoginPath(new URLSearchParams(window.location.search));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      if (mode === "signup") {
        const result = await signUp.email({
          email: normalizedEmail,
          password,
          name: name.trim(),
        });
        const signupError = getAuthErrorMessage(result, t("sign_up_failed", "Sign up failed"));
        if (signupError) {
          setError(
            result.error?.code === "INVALID_EMAIL_OR_PASSWORD"
              ? t("invalid_credentials", "Invalid email or password.")
              : signupError,
          );
          return;
        }
        if (proSignup) {
          if (!proName.trim()) {
            setError(t("studio_name_required", "Studio name is required"));
            return;
          }
          await upgradeToPro.mutateAsync({ proName: proName.trim() });
          try {
            sessionStorage.removeItem("auth_user_v1");
          } catch {
            // ignore — private browsing may block sessionStorage
          }
        }
      } else {
        const result = await signIn.email({
          email: normalizedEmail,
          password,
          rememberMe: remember,
        });
        const signInError = getAuthErrorMessage(result, t("sign_in_failed", "Sign in failed"));
        if (signInError) {
          setError(
            result.error?.code === "INVALID_EMAIL_OR_PASSWORD"
              ? t("invalid_credentials", "Invalid email or password.")
              : signInError,
          );
          return;
        }
      }
      // A hard `window.location.href` reload used to sit here — same
      // white-page cost as AuthenticationProvider's old logout (see its own
      // comment). Clearing the query cache gets the same "no stale data
      // from whoever was logged in before" guarantee without the reload.
      try {
        sessionStorage.removeItem("auth_user_v1");
      } catch {
        // ignore — private browsing may block sessionStorage
      }
      queryClient.clear();
      navigate(postLoginPath(), { replace: true });
    } catch (err) {
      // TEMPORARY diagnostic — remove once native "Failed to fetch" during
      // login is root-caused. Surfaces exactly what URL/mode this build
      // actually resolved, since that's invisible otherwise on-device.
      const diag = Capacitor.isNativePlatform()
        ? ` [native=true base="${API_BASE_URL}"]`
        : "";
      setError(getThrownErrorMessage(err) + diag);
    } finally {
      setLoading(false);
    }
  };

  const handleSocial = (provider: "google" | "facebook") => {
    void signIn.social({ provider, callbackURL: postLoginPath() });
  };

  return (
    <div className={styles.page}>
      {/* Desktop left panel */}
      <div className={styles.panel}>
        <div className={styles.panelLogo}>
          <img src={hikayaLogo} alt="Hikaya" className={styles.panelLogoImg} />
          <span>Hikaya</span>
        </div>
        <p className={styles.panelTag}>Vos photos transformées en souvenirs</p>

        <div className={styles.panelHero}>
          <div className={styles.heroScene}>
            <div className={styles.heroArtAura} />

            <div className={`${styles.polaroid} ${styles.polaroid1}`}>
              <div
                className={styles.polaroidPhoto}
                style={{ background: "linear-gradient(135deg,#F6B0A2,#FBE3A0)" }}
              />
              <span className={styles.polaroidCaption}>Marriage Amine</span>
            </div>

            <div className={`${styles.polaroid} ${styles.polaroid2}`}>
              <div
                className={styles.polaroidPhoto}
                style={{ background: "linear-gradient(135deg,#B7D3EC,#F7C9D2)" }}
              />
              <span className={styles.polaroidCaption}>Famille 😀</span>
            </div>

            <div className={`${styles.polaroid} ${styles.polaroid3}`}>
              <div
                className={styles.polaroidPhoto}
                style={{ background: "linear-gradient(150deg,#9FD8B4,#F7C9D2)" }}
              />
              <span className={styles.polaroidCaption}>Été à Oran 🌅</span>
            </div>

            <div className={styles.heroPhotoWrap}>
              <img src={heroPhotobook} alt="Livre photo ouvert" className={styles.heroPhotoImg} />
            </div>

            <div className={`${styles.float} ${styles.floatBadge}`}>
              <div className={styles.floatBadgeIc}><Gift size={18} /></div>
              <div>
                <span className={styles.floatBadgeTitle}>-20%</span>
                <span className={styles.floatBadgeSub}>1er livre</span>
              </div>
            </div>

            <div className={`${styles.float} ${styles.floatFlag}`}>
              <img src={algeriaFlag} alt="Algérie" className={styles.floatFlagImg} />
              <span className={styles.floatFlagLabel}>Livraison<br />58 wilayas</span>
            </div>
          </div>
        </div>

        <p className={styles.panelQuote}>
          Vos <mark>souvenirs</mark> méritent d'être{" "}
          <mark>imprimés</mark> et chéris
        </p>
      </div>

      {/* Form side */}
      <div className={styles.formSide}>
        <div className={styles.formInner}>
          {/* Mobile-only logo */}
          <p className={styles.mobileLogo}>
            <img src={hikayaLogo} alt="Hikaya" className={styles.panelLogoImg} />
            <span>Hikaya</span>
          </p>
          <p className={styles.mobileTagline}>Vos photos transformées en souvenirs</p>

          <h1 className={styles.formTitle}>
            {mode === "signin"
              ? t("welcome_back", "Content de vous revoir 👋")
              : proSignup
                ? t("create_pro_account", "Create your Pro account")
                : t("create_account", "Créez votre compte 👋")}
          </h1>
          <p className={styles.formSub}>
            {mode === "signin"
              ? t("sign_in_sub", "Connectez-vous pour retrouver vos albums et continuer vos créations.")
              : proSignup
                ? t(
                    "sign_up_pro_sub",
                    "For photographers and studios managing client books and print products.",
                  )
                : t("sign_up_sub", "Quelques infos et vos souvenirs prennent vie.")}
          </p>

          {proSignup && mode === "signup" && (
            <div className={styles.proBadge}>
              <Briefcase size={16} strokeWidth={2} />
              {t("pro_account_badge", "Photographer / Studio account")}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {mode === "signup" && (
              <div className={styles.field}>
                <span className={styles.fieldLabel}>{t("name", "Nom")}</span>
                <User size={18} className={styles.fieldIcon} strokeWidth={2} />
                <input
                  type="text"
                  className={styles.input}
                  placeholder={t("name_placeholder", "Votre nom complet")}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            )}

            {proSignup && mode === "signup" && (
              <div className={styles.field}>
                <span className={styles.fieldLabel}>
                  {t("studio_name", "Studio name")}
                </span>
                <Building2 size={18} className={styles.fieldIcon} strokeWidth={2} />
                <input
                  type="text"
                  className={styles.input}
                  placeholder={t("studio_name_placeholder", "e.g. 123 Photography")}
                  value={proName}
                  onChange={(e) => setProName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className={styles.field}>
              <span className={styles.fieldLabel}>{t("email", "Email")}</span>
              <Mail size={18} className={styles.fieldIcon} strokeWidth={2} />
              <input
                type="email"
                className={styles.input}
                placeholder={t("email_placeholder", "vous@exemple.com")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>{t("password", "Mot de passe")}</span>
              <Lock size={18} className={styles.fieldIcon} strokeWidth={2} />
              <input
                type={showPassword ? "text" : "password"}
                className={styles.input}
                placeholder={t("password_placeholder", "••••••••")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
              <button
                type="button"
                className={styles.passwordToggle}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              >
                {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
              </button>
            </div>

            {mode === "signin" && (
              <label className={styles.rememberRow}>
                <input
                  type="checkbox"
                  className={styles.checkboxInput}
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span className={styles.checkbox}>
                  <Check size={14} strokeWidth={3} />
                </span>
                {t("remember_me", "Se souvenir de moi")}
              </label>
            )}

            {error && <p className={styles.error}>{error}</p>}

            <button type="submit" className={styles.button} disabled={loading}>
              {loading
                ? "..."
                : mode === "signin"
                  ? t("sign_in", "Se connecter")
                  : t("sign_up", "Créer un compte")}
            </button>
          </form>

          <div className={styles.divider}>{t("or_continue_with", "OU CONTINUER AVEC")}</div>
          <div className={styles.socialRow}>
            <button
              type="button"
              className={styles.socialBtn}
              onClick={() => handleSocial("google")}
              aria-label="Google"
            >
              <span className={styles.socialG}>G</span>
            </button>
            <button
              type="button"
              className={`${styles.socialBtn} ${styles.socialBtnFacebook}`}
              onClick={() => handleSocial("facebook")}
              aria-label="Facebook"
            >
              <span className={styles.socialF}>f</span>
            </button>
          </div>

          <p className={styles.foot}>
            {mode === "signin" ? (
              <>
                {t("no_account", "Pas encore de compte ?")}{" "}
                <button onClick={() => setMode("signup")} className={styles.toggleBtn}>
                  {t("sign_up", "Créer un compte")}
                </button>
              </>
            ) : (
              <>
                {t("have_account", "Vous avez déjà un compte ?")}{" "}
                <button onClick={() => setMode("signin")} className={styles.toggleBtn}>
                  {t("sign_in", "Se connecter")}
                </button>
              </>
            )}
          </p>

          {!proSignup && mode === "signup" && (
            <p className={styles.foot}>
              {t("pro_signup_prompt", "Are you a photographer or studio?")}{" "}
              <Link to="/pro/signup" className={styles.toggleBtn}>
                {t("pro_signup_link", "Create a Pro account")}
              </Link>
            </p>
          )}

          {proSignup && mode === "signup" && (
            <p className={styles.foot}>
              {t("customer_signup_prompt", "Just printing for yourself?")}{" "}
              <Link to="/login" className={styles.toggleBtn}>
                {t("customer_signup_link", "Create a personal account")}
              </Link>
            </p>
          )}

          <p className={styles.legal}>
            En continuant, vous acceptez nos <b>Conditions</b> et notre{" "}
            <b>Politique de confidentialité</b>.
          </p>
        </div>
      </div>
    </div>
  );
};
