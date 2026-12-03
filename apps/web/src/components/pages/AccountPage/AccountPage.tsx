import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Trash2,
  Package,
  MapPin,
  CreditCard,
  Megaphone,
  Bell,
  Mail,
  Image,
  CircleHelp,
  MessageCircle,
  ChevronRight,
  LogOut,
  PackageOpen,
  Briefcase,
  Building2,
  Moon,
  Sun,
  Shield,
  Crown,
  Settings,
  Archive,
} from "lucide-react";
import { useAuthentication, useTheme } from "@/components/providers";
import { SectionLoader } from "@/components/atoms";
import { PageHeader } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";
import { signOut } from "@/locales/lib/auth-client";

import styles from "./AccountPage.module.css";

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export const AccountPage = () => {
  const { t } = useTranslation("account");
  const { user, isPro } = useAuthentication();
  const { theme, toggleTheme } = useTheme();
  const utils = trpc.useUtils();
  const [upgradeProName, setUpgradeProName] = useState("");
  const [studioName, setStudioName] = useState("");
  const [isEditingStudio, setIsEditingStudio] = useState(false);

  const { data: sources, isLoading } = trpc.sources.list.useQuery();
  const { data: proProfile } = trpc.pro.getProfile.useQuery(undefined, {
    enabled: isPro,
  });

  const upgradeToPro = trpc.pro.upgrade.useMutation({
    onSuccess: () => {
      window.location.reload();
    },
  });

  const updateProName = trpc.pro.updateProName.useMutation({
    onSuccess: () => {
      utils.pro.getProfile.invalidate();
      setIsEditingStudio(false);
    },
  });

  const deleteSource = trpc.sources.delete.useMutation({
    onSuccess: () => utils.sources.list.invalidate(),
  });

  const handleSignOut = async () => {
    await signOut();
    window.location.href = "/";
  };

  const handleUpgrade = () => {
    const trimmed = upgradeProName.trim();
    if (!trimmed) return;
    upgradeToPro.mutate({ proName: trimmed });
  };

  const handleSaveStudioName = () => {
    const trimmed = studioName.trim();
    if (!trimmed) return;
    updateProName.mutate({ proName: trimmed });
  };

  const startEditingStudio = () => {
    setStudioName(proProfile?.proName ?? "");
    setIsEditingStudio(true);
  };

  const accountRows = [
    { Icon: Package,    label: t("my_orders", "My orders") },
    { Icon: MapPin,     label: t("addresses", "Addresses") },
    { Icon: CreditCard, label: t("payment", "Payment methods") },
    { Icon: Megaphone,  label: t("refer", "Refer a friend") },
  ];

  const prefRows = [
    { Icon: Bell,          label: t("notifications", "Push notifications"), bg: "var(--gb-pastel-yellow)" },
    { Icon: Mail,          label: t("email_offers", "Email offers"),         bg: "var(--gb-pastel-pink)" },
    { Icon: Image,         label: t("photo_storage", "Photo storage"),       bg: "var(--gb-pastel-blue)" },
    { Icon: CircleHelp,    label: t("help", "Help & FAQ"),                   bg: "var(--gb-pastel-blue)" },
    { Icon: MessageCircle, label: t("contact", "Contact us"),                bg: "var(--gb-pastel-blue)" },
  ];

  return (
    <>
      <PageHeader
        title={t("title", "My Account")}
        subtitle={t("sub", "Manage your profile and preferences")}
      />

      <div className={styles.content}>
        {/* Left column: profile card + memory box */}
        <div className={styles.leftColumn}>
          <div className={styles.profileCard}>
            <div className={styles.avatar}>{getInitials(user?.name)}</div>
            <p className={styles.profileName}>{user?.name ?? "—"}</p>
            <p className={styles.profileEmail}>{user?.email ?? "—"}</p>
            {isPro && (
              <p className={styles.proLabel}>
                {t("pro_account", "Pro account")}
              </p>
            )}
            {isPro && !isEditingStudio && (
              <div className={styles.studioBlock}>
                <p className={styles.studioLabel}>
                  <Building2 size={14} strokeWidth={2} />
                  {t("studio_name", "Studio name")}
                </p>
                <p className={styles.studioName}>
                  {proProfile?.proName ?? t("studio_name_missing", "Not set yet")}
                </p>
                <button
                  type="button"
                  className={styles.studioEditBtn}
                  onClick={startEditingStudio}
                >
                  {proProfile?.proName
                    ? t("edit_studio_name", "Edit studio name")
                    : t("add_studio_name", "Add studio name")}
                </button>
              </div>
            )}
            {isPro && isEditingStudio && (
              <div className={styles.studioEditForm}>
                <label className={styles.studioEditLabel} htmlFor="studio-name">
                  {t("studio_name", "Studio name")}
                </label>
                <input
                  id="studio-name"
                  type="text"
                  className={styles.studioInput}
                  placeholder={t("studio_name_placeholder", "e.g. 123 Photography")}
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  maxLength={200}
                />
                <div className={styles.studioEditActions}>
                  <button
                    type="button"
                    className={styles.studioCancelBtn}
                    onClick={() => setIsEditingStudio(false)}
                    disabled={updateProName.isPending}
                  >
                    {t("cancel", "Cancel")}
                  </button>
                  <button
                    type="button"
                    className={styles.studioSaveBtn}
                    onClick={handleSaveStudioName}
                    disabled={!studioName.trim() || updateProName.isPending}
                  >
                    {updateProName.isPending ? t("saving", "Saving...") : t("save", "Save")}
                  </button>
                </div>
              </div>
            )}
          </div>

          {!isPro && (
            <div className={styles.upgradeCard}>
              <div className={styles.upgradeCardTop}>
                <div className={styles.upgradeIcon}>
                  <Briefcase size={24} strokeWidth={1.8} />
                </div>
                <div style={{ flex: 1 }}>
                  <p className={styles.upgradeTitle}>{t("upgrade_pro_title", "Upgrade to Pro")}</p>
                  <p className={styles.upgradeText}>
                    {t(
                      "upgrade_pro_text",
                      "Manage client books, unit photos, and other products for your studio.",
                    )}
                  </p>
                </div>
              </div>
              <div className={styles.wfField}>
                <span className={styles.wfFieldLbl}>{t("studio_name", "Studio name")}</span>
                <Building2 size={17} strokeWidth={2} />
                <input
                  id="upgrade-studio-name"
                  type="text"
                  placeholder={t("studio_name_placeholder", "e.g. 123 Photography")}
                  value={upgradeProName}
                  onChange={(e) => setUpgradeProName(e.target.value)}
                  maxLength={200}
                />
              </div>
              <button
                type="button"
                className={styles.upgradeBtn}
                onClick={handleUpgrade}
                disabled={!upgradeProName.trim() || upgradeToPro.isPending}
              >
                {upgradeToPro.isPending
                  ? t("upgrading", "Upgrading...")
                  : t("upgrade_pro_btn", "Go Pro")}
              </button>
            </div>
          )}

          <div className={styles.memoryBox}>
            <div style={{ flex: 1 }}>
              <p className={styles.memoryBoxTitle}>Memory Box</p>
              <p className={styles.memoryBoxText}>
                Your photos delivered free all year, ready to preserve!
              </p>
            </div>
            <div className={styles.memoryBoxIcon}>
              <PackageOpen size={28} strokeWidth={1.8} />
            </div>
          </div>
        </div>

        {/* Right column: settings + sources */}
        <div>
          <p className={styles.sectionLabel}>{t("account_section", "Account")}</p>
          <div className={styles.list}>
            {accountRows.map(({ Icon, label }) => (
              <div key={label} className={styles.row}>
                <div className={`${styles.rowIcon} ${styles.rowIcon_account}`}>
                  <Icon size={20} strokeWidth={2} />
                </div>
                <span className={styles.rowText}>{label}</span>
                <ChevronRight size={20} className={styles.rowChevron} strokeWidth={2} />
              </div>
            ))}
          </div>

          <p className={styles.sectionLabel}>{t("preferences", "Preferences")}</p>
          <div className={styles.list}>
            <div className={styles.row} style={{ cursor: "default" }}>
              <div className={styles.rowIcon} style={{ background: "var(--gb-pastel-yellow)" }}>
                <Moon size={20} strokeWidth={2} />
              </div>
              <span className={styles.rowText}>{t("dark_mode", "Dark mode")}</span>
              <button
                type="button"
                role="switch"
                aria-checked={theme === "dark"}
                aria-label={t("dark_mode", "Dark mode")}
                className={`${styles.themeToggle} ${theme === "dark" ? styles.themeToggleDark : styles.themeToggleLight}`}
                onClick={toggleTheme}
              >
                <div className={styles.themeToggleIcons}>
                  <Moon size={15} className={styles.iconMoon} strokeWidth={2.5} />
                  <Sun size={15} className={styles.iconSun} strokeWidth={2.5} />
                </div>
                <span className={styles.themeKnob} />
              </button>
            </div>
            {prefRows.map(({ Icon, label, bg }) => (
              <div key={label} className={styles.row}>
                <div className={styles.rowIcon} style={{ background: bg }}>
                  <Icon size={20} strokeWidth={2} />
                </div>
                <span className={styles.rowText}>{label}</span>
                <ChevronRight size={20} className={styles.rowChevron} strokeWidth={2} />
              </div>
            ))}
          </div>

          {/* Connected sources */}
          {isLoading ? (
            <SectionLoader />
          ) : sources && sources.length > 0 ? (
            <>
              <p className={styles.sectionLabel}>{t("sources", "Connected Sources")}</p>
              <div className={styles.list}>
                <ul className={styles.sourcesList}>
                  {sources.map((source) => (
                    <li key={source.id} className={styles.sourceItem}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p className={styles.sourceName}>
                          {source.name ?? source.providerId}
                        </p>
                        <p className={styles.sourceProvider}>{source.providerId}</p>
                      </div>
                      <button
                        className={styles.deleteBtn}
                        onClick={() => deleteSource.mutate({ id: source.id })}
                        disabled={deleteSource.isPending}
                        aria-label={t("delete_source", "Delete source")}
                      >
                        <Trash2 size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : null}

          <button className={styles.signOutBtn} onClick={handleSignOut}>
            <LogOut size={18} strokeWidth={2} />
            {t("sign_out", "Sign out")}
          </button>
        </div>
      </div>
    </>
  );
};
