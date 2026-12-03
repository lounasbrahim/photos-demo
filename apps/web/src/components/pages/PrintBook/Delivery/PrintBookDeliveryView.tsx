import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CircleAlert } from "lucide-react";
import { CheckoutView, type CheckoutFormValues } from "../../shared/CheckoutView";
import { EXTRA_PAGE_PRICE_DA } from "@/locales/lib/bookCommons";
import styles from "@/styles/checkout.module.css";

const QUANTITY_MAX = 10;

type Props = {
  orderId: string;
  albumId?: string;
  shipTo: Record<string, string> | null;
  submit: (formValues: CheckoutFormValues, paymentMode: "credits" | "cod" | "card", quantity: number) => Promise<void>;
  backUrl: string;
  itemThumbContent?: React.ReactNode;
  totalPages: number;
  formatLabel: string;
  priceDA: number;
  bindingLabel: string;
  finishLabel: string;
  basePages: number;
  extraPages: number;
  extraPagesCostDA: number;
  lowResPageLabels?: string[];
  /** Rendered inside the item card/summary panel — duplicated (mobile + desktop), keep it stateless. */
  finishToggle?: React.ReactNode;
  /** Rendered once, outside the item block — use for anything with its own state (e.g. a modal). */
  finishDialog?: React.ReactNode;
  creditsBalance?: number;
  initialValues?: Partial<CheckoutFormValues>;
};

export const PrintBookDeliveryView = ({
  backUrl,
  itemThumbContent,
  totalPages,
  formatLabel,
  priceDA,
  bindingLabel,
  finishLabel,
  basePages,
  extraPages,
  extraPagesCostDA,
  lowResPageLabels = [],
  finishToggle,
  finishDialog,
  creditsBalance,
  initialValues,
  submit,
}: Props) => {
  const { t } = useTranslation(["print"]);
  const [quantity, setQuantity] = useState(1);
  const [lowResBannerDismissed, setLowResBannerDismissed] = useState(false);
  const bookLabel = totalPages > 0 ? `${totalPages} pages · ${formatLabel}` : formatLabel;
  const totalCredits = totalPages * quantity;
  const totalDA = (priceDA + extraPagesCostDA) * quantity;
  const showLowResBanner = lowResPageLabels.length > 0 && !lowResBannerDismissed;

  return (
    <>
      {finishDialog}
      <CheckoutView
        noticeBanner={
          showLowResBanner ? (
            <div className={styles.warningBanner} role="alert">
              <CircleAlert size={16} className={styles.warningBannerIcon} />
              <span className={styles.warningBannerText}>
                  {t("print:book_delivery.low_res_title", "Certaines photos risquent d'être floues à l'impression")}
                {" : "}
                <Link to={backUrl} className={styles.warningBannerLink}>
                    {t("print:book_delivery.low_res_link", "Revenir et modifier")}
                </Link>
              </span>
              <button
                className={styles.warningBannerClose}
                onClick={() => setLowResBannerDismissed(true)}
                aria-label={t("print:book_delivery.close_aria", "Fermer")}
              >
                &times;
              </button>
            </div>
          ) : undefined
        }
        stepCount={4}
        currentStep={2}
        backUrl={backUrl}
        itemThumbContent={itemThumbContent}
        itemTitle={t("print:book_delivery.item_title", "Livre photo")}
        itemMeta={bookLabel}
        itemExtra={finishToggle}
        quantity={quantity}
        onQuantityChange={setQuantity}
        quantityMax={QUANTITY_MAX}
        summaryRows={[
          { label: t("print:book_delivery.summary.format", "Format"), value: formatLabel },
          { label: t("print:book_delivery.summary.binding", "Couverture"), value: bindingLabel },
          { label: t("print:book_delivery.summary.finish", "Finition"), value: finishLabel },
          { label: t("print:book_delivery.summary.pages_base", "Pages (base {{base}})", { base: basePages }), value: String(totalPages) },
          ...(extraPages > 0
            ? [{ label: t("print:book_delivery.summary.extra_pages", "Pages supplémentaires"), value: `+${extraPages}` }]
            : []),
          { label: t("print:book_delivery.summary.quantity", "Quantité"), value: String(quantity) },
          { label: t("print:book_delivery.summary.credits", "Crédits"), value: String(totalCredits), isTotal: true },
        ]}
        summaryRowsDA={[
          { label: t("print:book_delivery.summary.format", "Format"), value: formatLabel },
          { label: t("print:book_delivery.summary.binding", "Couverture"), value: bindingLabel },
          { label: t("print:book_delivery.summary.finish", "Finition"), value: finishLabel },
          { label: t("print:book_delivery.summary.pages_base", "Pages (base {{base}})", { base: basePages }), value: String(totalPages) },
          ...(extraPages > 0
            ? [{
                label: t("print:book_delivery.summary.extra_pages", "Pages supplémentaires"),
                sublabel: `+${extraPages} × ${EXTRA_PAGE_PRICE_DA} DA`,
                value: `${extraPagesCostDA} DA`,
              }]
            : []),
          { label: t("print:book_delivery.summary.quantity", "Quantité"), value: String(quantity) },
          { label: t("print:book_delivery.summary.total", "Total"), value: `${totalDA} DA`, isTotal: true },
        ]}
        actionBarLabel={t("print:book_delivery.summary.credits", "Crédits")}
        actionBarValue={String(totalCredits)}
        actionBarLabelDA={t("print:book_delivery.summary.total", "Total")}
        actionBarValueDA={`${totalDA} DA`}
        creditsBalance={creditsBalance}
        initialValues={initialValues}
        onConfirm={(values, paymentMode) => submit(values, paymentMode, quantity)}
      />
    </>
  );
};
