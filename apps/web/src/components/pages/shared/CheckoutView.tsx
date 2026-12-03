import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft, Phone, MapPin, Home, Store, User,
  Banknote, CreditCard, Coins, CheckCheck, ChevronDown, ShieldCheck,
  Minus, Plus,
} from "lucide-react";
import { classNames } from "@hubside/ui";
import { Loader } from "@/components/atoms";
import styles from "@/styles/checkout.module.css";
import { WILAYAS } from "./wilayas";

// ─── Form state type (UI-centric, flat) ──────────────────────────────────────

export type CheckoutFormValues = {
  fullname: string;
  phone: string;
  wilaya: string;
  commune: string;
  address: string;
};

const EMPTY: CheckoutFormValues = {
  fullname: "", phone: "", wilaya: "", commune: "", address: "",
};

// ─── Summary row type ─────────────────────────────────────────────────────────

export type SummaryRow = {
  label: string;
  value: string;
  isTotal?: boolean;
  /** Optional lighter caption rendered under the label (e.g. a price breakdown). */
  sublabel?: string;
};

// ─── Props ───────────────────────────────────────────────────────────────────

type Props = {
  stepCount: number;
  currentStep: number;
  backUrl: string;

  /** Rendered full-width right below the header (e.g. a low-resolution photo warning). */
  noticeBanner?: React.ReactNode;

  itemThumbUrl?: string;
  /** Rendered inside the thumb box instead of a plain background image (e.g. the actual book cover layout). Takes precedence over itemThumbUrl. */
  itemThumbContent?: React.ReactNode;
  itemTitle: string;
  itemMeta: string;
  /** Optional extra control rendered under the item meta line (e.g. a paper finish toggle). */
  itemExtra?: React.ReactNode;

  /** When provided alongside `onQuantityChange`, shows a quantity stepper next to the item. */
  quantity?: number;
  onQuantityChange?: (quantity: number) => void;
  quantityMax?: number;

  summaryRows: SummaryRow[];
  summaryRowsDA?: SummaryRow[];
  actionBarLabel: string;
  actionBarValue: string;
  actionBarLabelDA?: string;
  actionBarValueDA?: string;

  creditsBalance?: number;

  initialValues?: Partial<CheckoutFormValues>;

  onConfirm: (values: CheckoutFormValues, paymentMode: "credits" | "cod" | "card") => Promise<void>;
};

// ─── Main component ───────────────────────────────────────────────────────────

export const CheckoutView = ({
  stepCount,
  currentStep,
  backUrl,
  noticeBanner,
  itemThumbUrl,
  itemThumbContent,
  itemTitle,
  itemMeta,
  itemExtra,
  quantity,
  onQuantityChange,
  quantityMax,
  summaryRows,
  summaryRowsDA,
  actionBarLabel,
  actionBarValue,
  actionBarLabelDA,
  actionBarValueDA,
  creditsBalance,
  initialValues,
  onConfirm,
}: Props) => {
  const { t } = useTranslation(["common"]);
  const creditsDisabled = creditsBalance !== undefined && creditsBalance <= 0;
  const [form, setForm] = useState<CheckoutFormValues>({ ...EMPTY, ...initialValues });
  const [touched, setTouched] = useState<Partial<Record<keyof CheckoutFormValues, boolean>>>({});
  const [deliveryMode, setDeliveryMode] = useState<"home" | "pickup">("home");
  const [paymentMode, setPaymentMode] = useState<"credits" | "cod" | "card">(creditsDisabled ? "cod" : "credits");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const set = (field: keyof CheckoutFormValues) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setForm((prev) => ({ ...prev, [field]: e.target.value }));
    };

  const touch = (field: keyof CheckoutFormValues) => () =>
    setTouched((prev) => ({ ...prev, [field]: true }));

  const isValid =
    form.fullname.trim().length > 0 &&
    form.phone.trim().length > 0 &&
    form.wilaya.length > 0 &&
    form.commune.trim().length > 0 &&
    form.address.trim().length > 0;

  const getError = (field: keyof CheckoutFormValues): string | null => {
    if (!touched[field]) return null;
    if (!form[field].trim()) return t("checkout.field_required", "Requis");
    return null;
  };

  const handleConfirm = async () => {
    setTouched({ fullname: true, phone: true, wilaya: true, commune: true, address: true });
    if (!isValid) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onConfirm(form, paymentMode);
    } catch (err: any) {
      setSubmitError(err?.message ?? t("checkout.generic_error", "Une erreur est survenue. Veuillez réessayer."));
      setSubmitting(false);
    }
  };

  // Toggle between credits and DA display based on payment mode
  const useDA = paymentMode !== "credits";
  const activeSummaryRows = useDA ? (summaryRowsDA ?? summaryRows) : summaryRows;
  const activeActionBarLabel = useDA ? (actionBarLabelDA ?? actionBarLabel) : actionBarLabel;
  const activeActionBarValue = useDA ? (actionBarValueDA ?? actionBarValue) : actionBarValue;

  const showQuantityStepper = quantity !== undefined && onQuantityChange;
  const quantityStepper = showQuantityStepper && (
    <div className={styles.qtyStep}>
      <button
        type="button"
        className={styles.qtyStepBtn}
        onClick={() => onQuantityChange!(Math.max(1, quantity! - 1))}
        disabled={quantity! <= 1}
        aria-label={t("checkout.decrease_quantity_aria", "Diminuer la quantité")}
      >
        <Minus size={16} />
      </button>
      <span className={styles.qtyStepValue}>{quantity}</span>
      <button
        type="button"
        className={styles.qtyStepBtn}
        onClick={() => onQuantityChange!(quantityMax !== undefined ? Math.min(quantityMax, quantity! + 1) : quantity! + 1)}
        disabled={quantityMax !== undefined && quantity! >= quantityMax}
        aria-label={t("checkout.increase_quantity_aria", "Augmenter la quantité")}
      >
        <Plus size={16} />
      </button>
    </div>
  );

  // Build address preview for desktop panel
  const addressFilled = form.fullname || form.phone || form.wilaya || form.commune || form.address;
  const addressPreview = addressFilled
    ? [form.address, form.commune, form.wilaya]
        .filter(Boolean)
        .join(", ")
    : null;

  return (
    <div className={styles.page}>
      {/* ── Header ── */}
      <header className={styles.header}>
        <Link to={backUrl} className={styles.backBtn} aria-label={t("checkout.back_aria", "Retour")}>
          <ArrowLeft size={20} />
        </Link>
        <div className={styles.headerContent}>
          <div className={styles.steps}>
            {Array.from({ length: stepCount }, (_, i) => (
              <span key={i} className={classNames(styles.stepDot, i === currentStep && styles.stepDot_active)} />
            ))}
          </div>
          <h1 className={styles.title}>{t("checkout.title", "Commande")}</h1>
        </div>
      </header>

      {noticeBanner}

      <div className={styles.scroll}>
        {/* ── Left / main column ── */}
        <div>
          {/* Item card (mobile only) */}
          <div className={styles.itemCard}>
            <div style={{ display: "flex", gap: 13 }}>
              <div
                className={styles.itemThumb}
                style={!itemThumbContent && itemThumbUrl ? { backgroundImage: `url(${itemThumbUrl})` } : undefined}
              >
                {itemThumbContent}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className={styles.itemTitle}>{itemTitle}</div>
                <div className={styles.itemMeta}>{itemMeta}</div>
                {itemExtra && <div style={{ marginTop: 10 }}>{itemExtra}</div>}
              </div>
            </div>
            {quantityStepper && (
              <div className={styles.itemQtyRow}>
                <span className={styles.itemQtyLabel}>{t("checkout.quantity", "Quantité")}</span>
                {quantityStepper}
              </div>
            )}
          </div>

          {/* ── Livraison section ── */}
          <div className={styles.secTitle}>
            <span className={styles.secTitleText}>{t("checkout.section_delivery", "Livraison")}</span>
          </div>

          {/* All form fields in a single vertical stack with 14px gap */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Row 1: Nom complet + Téléphone (desktop: 2 cols; mobile: stacked) */}
            <div className={styles.grid2}>
              <FieldInput
                label={t("checkout.field.fullname", "Nom complet")}
                required
                value={form.fullname}
                onChange={set("fullname")}
                onBlur={touch("fullname")}
                placeholder={t("checkout.field.fullname_placeholder", "Prénom Nom")}
                autoComplete="name"
                icon={<User size={18} />}
                error={getError("fullname")}
              />
              <FieldInput
                label={t("checkout.field.phone", "Téléphone")}
                required
                value={form.phone}
                onChange={set("phone")}
                onBlur={touch("phone")}
                placeholder={t("checkout.field.phone_placeholder", "0661 23 45 67")}
                type="tel"
                autoComplete="tel"
                icon={<Phone size={18} />}
                error={getError("phone")}
              />
            </div>

            {/* Row 2: Wilaya + Commune (desktop: 2 cols; mobile: stacked) */}
            <div className={styles.grid2}>
              <SelectField
                label={t("checkout.field.wilaya", "Wilaya")}
                required
                value={form.wilaya}
                onChange={set("wilaya")}
                onBlur={touch("wilaya")}
                error={getError("wilaya")}
              >
                <option value="">{t("checkout.field.wilaya_placeholder", "Sélectionner…")}</option>
                {WILAYAS.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </SelectField>

              <FieldInput
                label={t("checkout.field.commune", "Commune")}
                required
                value={form.commune}
                onChange={set("commune")}
                onBlur={touch("commune")}
                placeholder={t("checkout.field.commune_placeholder", "Jijel Centre")}
                autoComplete="address-level2"
                icon={<MapPin size={18} />}
                error={getError("commune")}
              />
            </div>

            {/* Adresse */}
            <FieldInput
              label={t("checkout.field.address", "Adresse")}
              required
              value={form.address}
              onChange={set("address")}
              onBlur={touch("address")}
              placeholder={t("checkout.field.address_placeholder", "Rue, bâtiment, cité…")}
              autoComplete="street-address"
              icon={<MapPin size={18} />}
              error={getError("address")}
            />
          </div>

          {/* ── Mode de livraison section ── */}
          <div className={styles.secTitle} style={{ marginTop: 22 }}>
            <span className={styles.secTitleText}>{t("checkout.section_delivery_mode", "Mode de livraison")}</span>
          </div>

          <div
            className={classNames(styles.optionCard, deliveryMode === "home" && styles.optionCard_on)}
            onClick={() => setDeliveryMode("home")}
            role="radio"
            aria-checked={deliveryMode === "home"}
          >
            <div className={styles.optionIcon}><Home size={20} /></div>
            <div className={styles.optionText}>
              {t("checkout.delivery_home", "À domicile")}
              <small>{t("checkout.delivery_home_sub", "3 à 6 jours · 58 wilayas")}</small>
            </div>
          </div>

          <div
            className={classNames(styles.optionCard, deliveryMode === "pickup" && styles.optionCard_on)}
            onClick={() => setDeliveryMode("pickup")}
            role="radio"
            aria-checked={deliveryMode === "pickup"}
          >
            <div className={styles.optionIcon}><Store size={20} /></div>
            <div className={styles.optionText}>
              {t("checkout.delivery_pickup", "Point de retrait (Stop Desk)")}
              <small>{t("checkout.delivery_pickup_sub", "Agence de livraison · moins cher")}</small>
            </div>
          </div>

          {/* ── Paiement section ── */}
          <div className={styles.secTitle} style={{ marginTop: 22 }}>
            <span className={styles.secTitleText}>{t("checkout.section_payment", "Paiement")}</span>
          </div>

          <div
            className={classNames(
              styles.optionCard,
              paymentMode === "credits" && styles.optionCard_on,
              creditsDisabled && styles.optionCard_disabled,
            )}
            onClick={() => !creditsDisabled && setPaymentMode("credits")}
            role="radio"
            aria-checked={paymentMode === "credits"}
            aria-disabled={creditsDisabled}
          >
            <div className={styles.optionIcon}><Coins size={20} /></div>
            <div className={styles.optionText}>
              {t("checkout.payment_credits", "Payer avec mes crédits")}
              <small>
                {creditsDisabled
                  ? t("checkout.payment_credits_insufficient", "Solde insuffisant")
                  : t("checkout.payment_credits_sub", "Utiliser vos crédits HikayaBook")}
              </small>
            </div>
            <span className={classNames(styles.radio, paymentMode === "credits" && styles.radio_on)} />
          </div>

          <div
            className={classNames(styles.optionCard, paymentMode === "cod" && styles.optionCard_on)}
            onClick={() => setPaymentMode("cod")}
            role="radio"
            aria-checked={paymentMode === "cod"}
          >
            <div className={styles.optionIcon}><Banknote size={20} /></div>
            <div className={styles.optionText}>
              {t("checkout.payment_cod", "Paiement à la livraison")}
              <small>{t("checkout.payment_cod_sub", "Payez en espèces à réception")}</small>
            </div>
            <span className={classNames(styles.radio, paymentMode === "cod" && styles.radio_on)} />
          </div>

          <div
            className={classNames(styles.optionCard, paymentMode === "card" && styles.optionCard_on)}
            onClick={() => setPaymentMode("card")}
            role="radio"
            aria-checked={paymentMode === "card"}
          >
            <div className={styles.optionIcon}><CreditCard size={20} /></div>
            <div className={styles.optionText}>
              {t("checkout.payment_card", "Carte CIB / Edahabia")}
              <small>{t("checkout.payment_card_sub", "Paiement en ligne sécurisé")}</small>
            </div>
            <span className={classNames(styles.radio, paymentMode === "card" && styles.radio_on)} />
          </div>

          {/* Summary block (mobile only) */}
          <div className={styles.summaryBlock}>
            {activeSummaryRows.map((row, i) => (
              <div
                key={i}
                className={classNames(styles.summaryRow, row.isTotal && styles.summaryRow_total)}
              >
                <span>
                  {row.label}
                  {row.sublabel && <span className={styles.summaryRowSub}>{row.sublabel}</span>}
                </span>
                <strong>{row.value}</strong>
              </div>
            ))}
          </div>

          {submitError && <div className={styles.errorBanner}>{submitError}</div>}
        </div>

        {/* ── Desktop right panel ── */}
        <div className={styles.sumPanel}>
          <div className={styles.sumPanelTitle}>{t("checkout.recap_title", "Récapitulatif")}</div>

          <div className={styles.sumItem}>
            <div style={{ display: "flex", gap: 14 }}>
              <div
                className={styles.sumThumb}
                style={!itemThumbContent && itemThumbUrl ? { backgroundImage: `url(${itemThumbUrl})` } : undefined}
              >
                {itemThumbContent}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className={styles.sumItemTitle}>{itemTitle}</div>
                <div className={styles.sumItemMeta}>{itemMeta}</div>
                {itemExtra && <div style={{ marginTop: 10 }}>{itemExtra}</div>}
              </div>
            </div>
            {quantityStepper && (
              <div className={styles.itemQtyRow}>
                <span className={styles.itemQtyLabel}>{t("checkout.quantity", "Quantité")}</span>
                {quantityStepper}
              </div>
            )}
          </div>

          {activeSummaryRows.map((row, i) => (
            <div
              key={i}
              className={classNames(styles.sumRow, row.isTotal && styles.sumRow_total)}
            >
              <span>
                {row.label}
                {row.sublabel && <span className={styles.sumRowSub}>{row.sublabel}</span>}
              </span>
              <strong>{row.value}</strong>
            </div>
          ))}

          {/* Address summary below recap */}
          <div className={styles.sumAddress}>
            <div className={styles.sumAddressTitle}>{t("checkout.delivery_address_title", "Adresse de livraison")}</div>
            {addressPreview ? (
              <div className={styles.sumAddressLine}>{addressPreview}</div>
            ) : (
              <div className={styles.sumAddressEmpty}>...</div>
            )}
          </div>

          {submitError && <div className={styles.errorBanner}>{submitError}</div>}

          <button
            className={styles.sumConfirmBtn}
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting ? <Loader /> : <><CheckCheck size={18} /> {t("checkout.confirm_order", "Confirmer la commande")}</>}
          </button>

          <div className={styles.sumNote}>
            <ShieldCheck size={14} /> {t("checkout.secure_note", "Secure and encrypted")}
          </div>
        </div>
      </div>

      {/* ── Mobile sticky action bar ── */}
      <div className={styles.actionBar}>
        <div className={styles.actionBarPrice}>
          <div className={styles.actionBarPriceLabel}>{activeActionBarLabel}</div>
          <div className={styles.actionBarPriceValue}>{activeActionBarValue}</div>
        </div>
        <button
          className={styles.confirmBtn}
          onClick={handleConfirm}
          disabled={submitting}
        >
          {submitting ? <Loader /> : <><CheckCheck size={18} /> {t("checkout.confirm", "Confirmer")}</>}
        </button>
      </div>
    </div>
  );
};

// ─── Field helpers ────────────────────────────────────────────────────────────

type FieldInputProps = {
  label: string;
  required?: boolean;
  value: string;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
  onBlur: () => void;
  placeholder?: string;
  type?: string;
  autoComplete?: string;
  icon?: React.ReactNode;
  error?: string | null;
  style?: React.CSSProperties;
};

const FieldInput = ({
  label, required, value, onChange, onBlur,
  placeholder, type, autoComplete, icon, error, style,
}: FieldInputProps) => (
  <div className={classNames(styles.field, error && styles.field_error)} style={style}>
    <span className={styles.fieldLabel}>
      {label}{required && <span className={styles.fieldRequired}> *</span>}
    </span>
    {icon && <span className={styles.fieldIcon}>{icon}</span>}
    <input
      className={styles.fieldInput}
      type={type ?? "text"}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      placeholder={placeholder}
      autoComplete={autoComplete}
    />
    {error && <span className={styles.errorMsg}>{error}</span>}
  </div>
);

type SelectFieldProps = {
  label: string;
  required?: boolean;
  value: string;
  onChange: React.ChangeEventHandler<HTMLSelectElement>;
  onBlur: () => void;
  error?: string | null;
  children: React.ReactNode;
};

const SelectField = ({ label, required, value, onChange, onBlur, error, children }: SelectFieldProps) => (
  <div className={styles.selectWrap}>
    <span className={styles.selectLabel}>
      {label}{required && <span className={styles.fieldRequired}> *</span>}
    </span>
    <select
      className={classNames(styles.selectField, !value && styles.selectField_empty, error && styles.selectField_error)}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
    >
      {children}
    </select>
    <ChevronDown size={20} className={styles.selectChevron} />
    {error && <span className={styles.errorMsg}>{error}</span>}
  </div>
);
