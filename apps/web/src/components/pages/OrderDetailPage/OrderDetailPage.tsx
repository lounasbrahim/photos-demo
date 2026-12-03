import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Calendar, Check, Loader2, MapPin, Package } from "lucide-react";
import { Skeleton } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";
import styles from "./OrderDetailPage.module.css";

type Translate = ReturnType<typeof useTranslation>["t"];

// .deliveryCard's background is plain white — Skeleton's own default grey
// (--gb-line/--gb-line-strong) reads as too faint against it to register as
// "loading" rather than just empty space, so this pair is a shade darker.
const DELIVERY_SKELETON_STYLE = {
  background: "linear-gradient(100deg, #DADADA 30%, #C8C8C8 50%, #DADADA 70%)",
  backgroundSize: "200% 100%",
} as const;

// .idBadge's background is --gb-pastel-yellow — shimmers between that and a
// slightly deeper gold so it reads as "this badge is loading" instead of a
// mismatched grey patch.
const ID_BADGE_SKELETON_STYLE = {
  background: "linear-gradient(100deg, #E8C066 30%, var(--gb-pastel-yellow) 50%, #E8C066 70%)",
  backgroundSize: "200% 100%",
} as const;

const TRACK_STEP_KEYS = ["confirmed", "printing", "shipped", "delivered"] as const;

function getActiveStep(status: string): number {
  if (["DELIVERED"].includes(status)) return 3;
  if (["SHIPPED"].includes(status)) return 2;
  if (["PRINTING", "COPYING_FILES", "CROPPING", "GENERATING_PDF", "UPLOADING"].includes(status)) return 1;
  if (["CONFIRMED", "PROCESSING", "SUBMITTED"].includes(status)) return 0;
  return -1;
}

function getStepState(stepIndex: number, activeStep: number): "done" | "now" | "todo" {
  if (stepIndex < activeStep) return "done";
  if (stepIndex === activeStep) return "now";
  return "todo";
}

function getStepDesc(t: Translate, stepIndex: number, order: any): string {
  const history = order.statusHistory ?? [];
  if (stepIndex === 0) {
    const entry = history.find((e: any) =>
      ["CONFIRMED", "PROCESSING", "SUBMITTED"].includes(e.status)
    );
    if (entry) return new Date(entry.timestamp).toLocaleDateString();
    return new Date(order.createdAt).toLocaleDateString();
  }
  if (stepIndex === 1) return t("orders.detail_page.tracking.in_production", "In production");
  if (stepIndex === 2) {
    const entry = history.find((e: any) => e.status === "SHIPPED");
    return entry
      ? new Date(entry.timestamp).toLocaleDateString()
      : t("orders.detail_page.tracking.handed_to_carrier", "Handed to carrier");
  }
  if (stepIndex === 3) {
    const entry = history.find((e: any) => e.status === "DELIVERED");
    return entry ? new Date(entry.timestamp).toLocaleDateString() : "";
  }
  return "";
}

export const OrderDetailPage = () => {
  const { t } = useTranslation(["orders", "common"]);
  const { orderId } = useParams<{ orderId: string }>();
  const { data: order, isLoading } = trpc.orders.getById.useQuery(
   { id: orderId! },
   { enabled: !!orderId },
  );

  const STATUS_LABELS: Record<string, string> = {
    CREATING: t("common:dashboard.status.creating", "Draft"),
    CONFIRMED: t("common:dashboard.status.confirmed", "Confirmed"),
    PROCESSING: t("common:dashboard.status.processing", "Processing"),
    SUBMITTED: t("common:dashboard.status.submitted", "Submitted"),
    PRINTING: t("common:dashboard.status.printing", "Printing"),
    SHIPPED: t("common:dashboard.status.shipped", "Shipped"),
    DELIVERED: t("common:dashboard.status.delivered", "Delivered"),
    FAILED: t("common:dashboard.status.failed", "Failed"),
    CANCELLED: t("common:dashboard.status.cancelled", "Cancelled"),
  };

  const TRACK_STEPS = TRACK_STEP_KEYS.map((key) => ({
    key,
    label: STATUS_LABELS[key.toUpperCase()] ?? key,
  }));

  const header = (
    <div className={styles.header}>
      <Link to="/orders" className={styles.backBtn} aria-label={t("orders.detail_page.back_aria", "Back to orders")}>
        <ArrowLeft size={20} />
      </Link>
      <h1 className={styles.title}>{t("orders.detail_page.title", "Order Details")}</h1>
    </div>
  );

  if (isLoading) {
    return (
      <div className={styles.container}>
        {header}
        <div className={styles.content}>
          <div className={styles.idBadge}>
            <Package size={14} />
            <Skeleton height={12} width={90} style={ID_BADGE_SKELETON_STYLE} />
          </div>

          <div className={styles.card}>
            <div className={styles.cardTop}>
              <div className={styles.cardThumb}>
                <Package size={26} strokeWidth={1.5} />
              </div>
              <div className={styles.cardInfo}>
                <Skeleton height={16} width="60%" />
                <Skeleton height={12} width="45%" style={{ marginTop: 6 }} />
              </div>
              <Skeleton height={22} width={70} borderRadius="var(--gb-radius-pill)" />
            </div>
          </div>

          {/* Tracking/delivery-address labels below (and the step labels,
              drawn from the fixed confirmed/printing/shipped/delivered set)
              are static copy, not data — only which step is reached, its
              dates, and the shipping address itself are what's still
              loading, so those are what stay skeletons. Most orders have
              both cards, so the space is reserved rather than having them
              pop in and shift the page once the order arrives. */}
          <div className={styles.trackCard}>
            <div className={styles.trackCardTitle}>{t("orders.detail_page.tracking.title", "Tracking")}</div>
            <div className={styles.steps}>
              {TRACK_STEPS.map((step, i) => (
                <div className={styles.step} key={step.key}>
                  <div className={styles.stepRail}>
                    <Skeleton width={26} height={26} circle />
                    {i < TRACK_STEPS.length - 1 && <div className={styles.stepLine} />}
                  </div>
                  <div className={styles.stepText}>
                    <div className={styles.stepTitle}>{step.label}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.deliveryCard}>
            <div className={styles.deliveryCardTitle}>
              {t("orders.detail_page.delivery_address_title", "Delivery address")}
            </div>
            <div className={styles.deliveryRow}>
              <div className={styles.deliveryIcon}>
                <MapPin size={16} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Skeleton height={13} width="50%" style={DELIVERY_SKELETON_STYLE} />
                <Skeleton height={12} width="70%" style={{ ...DELIVERY_SKELETON_STYLE, marginTop: 4 }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!order) {
    return (
      <div className={styles.container}>
        {header}
        <div style={{ padding: 24 }}>{t("orders.detail_page.not_found", "Order not found")}</div>
      </div>
    );
  }

  const statusKey = (order.status ?? "").toLowerCase();
  const badgeClass = styles[`badge_${statusKey}` as keyof typeof styles];
  const activeStep = getActiveStep(order.status);
  const showTracking = activeStep >= 0;
  const showEstimate = showTracking && !["DELIVERED", "CANCELLED", "FAILED"].includes(order.status);
  const estimatedDeliveryText = new Date(
    new Date(order.createdAt).getTime() + 7 * 24 * 60 * 60 * 1000,
  ).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className={styles.container}>
      {header}

      <div className={styles.content}>
        <div className={styles.idBadge}>
          <Package size={14} />
          {t("orders.detail_page.order_id", "Order #{{id}}", { id: order.id.slice(0, 8).toUpperCase() })}
        </div>

        {/* Product info */}
        <div className={styles.card}>
          <div className={styles.cardTop}>
            <div className={styles.cardThumb}>
              <Package size={26} strokeWidth={1.5} />
            </div>
            <div className={styles.cardInfo}>
              <div className={styles.cardName}>
                {order.product?.name ?? t("orders.detail_page.fallback_product_name", "Print order")}
              </div>
              <div className={styles.cardMeta}>
                {new Date(order.createdAt).toLocaleDateString(undefined, {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
                {order.quantity > 1 && ` · × ${order.quantity}`}
              </div>
              {order.cost != null && order.cost > 0 && (
                <div className={styles.cardPrice}>
                  {t("orders.detail_page.credits", "{{count}} credits", { count: order.cost })}
                </div>
              )}
            </div>
            <span className={`${styles.statusBadge} ${badgeClass ?? ""}`}>
              {STATUS_LABELS[order.status] ?? order.status}
            </span>
          </div>
        </div>

        {/* Vertical timeline */}
        {showTracking && (
          <div className={styles.trackCard}>
            <div className={styles.trackCardTitle}>{t("orders.detail_page.tracking.title", "Tracking")}</div>
            <div className={styles.steps}>
              {TRACK_STEPS.map((step, i) => {
                const state = getStepState(i, activeStep);
                const isLast = i === TRACK_STEPS.length - 1;
                const lineState = getStepState(i, activeStep);
                return (
                  <div className={styles.step} key={step.key}>
                    <div className={styles.stepRail}>
                      <div
                        className={`${styles.stepDot} ${
                          state === "done"
                            ? styles.stepDot_done
                            : state === "now"
                            ? styles.stepDot_now
                            : ""
                        }`}
                      >
                        {state === "done" && <Check size={14} strokeWidth={3} />}
                        {state === "now" && <Loader2 size={13} strokeWidth={2.6} />}
                      </div>
                      {!isLast && (
                        <div
                          className={`${styles.stepLine} ${
                            lineState === "done" ? styles.stepLine_done : ""
                          }`}
                        />
                      )}
                    </div>
                    <div className={styles.stepText}>
                      <div
                        className={`${styles.stepTitle} ${
                          state === "todo" ? styles.stepTitle_todo : ""
                        }`}
                      >
                        {step.label}
                      </div>
                      {state !== "todo" && (
                        <div className={styles.stepDesc}>
                          {getStepDesc(t, i, order)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {showEstimate && (
              <div className={styles.estimateRow}>
                <Calendar size={14} />
                <span>{t("orders.detail_page.tracking.estimated_delivery", "Livraison estimée")}</span>
                <strong>{estimatedDeliveryText}</strong>
              </div>
            )}
          </div>
        )}

        {/* Delivery address */}
        {order.shipTo && (
          <div className={styles.deliveryCard}>
            <div className={styles.deliveryCardTitle}>
              {t("orders.detail_page.delivery_address_title", "Delivery address")}
            </div>
            <div className={styles.deliveryRow}>
              <div className={styles.deliveryIcon}>
                <MapPin size={16} />
              </div>
              <div>
                <div className={styles.deliveryName}>
                  {order.shipTo.firstname} {order.shipTo.lastname}
                </div>
                <div className={styles.deliveryAddress}>
                  {order.shipTo.addressLine1}
                  {order.shipTo.addressLine2 && (
                    <>, {order.shipTo.addressLine2}</>
                  )}
                  <br />
                  {order.shipTo.postalCode} {order.shipTo.city}
                  <br />
                  {order.shipTo.country}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
