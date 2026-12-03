import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Truck, RotateCcw, Star } from "lucide-react";
import { Skeleton, Illustrations } from "@/components/atoms";
import { EmptyPage, PageHeader } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";
import { OrderCoverThumb } from "../shared/OrderCoverThumb";

import styles from "./OrdersPage.module.css";

const TRACK_STEPS = ["Confirmed", "Printing", "Shipped", "Delivered"] as const;

const STATUS_TO_STEP: Record<string, number> = {
  CONFIRMED: 0,
  PROCESSING: 0,
  SUBMITTED: 0,
  PRINTING: 1,
  SHIPPED: 2,
  DELIVERED: 3,
};

const STATUS_LABELS: Record<string, string> = {
  CONFIRMED: "Confirmed",
  PROCESSING: "Processing",
  SUBMITTED: "Submitted",
  PRINTING: "Printing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

function TrackBar({ status }: { status: string }) {
  const step = STATUS_TO_STEP[status] ?? -1;
  return (
    <div className={styles.track}>
      <div className={styles.trackDots}>
        {TRACK_STEPS.map((_, i) => (
          <Fragment key={i}>
            <span className={`${styles.trackDot} ${i <= step ? styles.trackDot_done : ""}`} />
            {i < TRACK_STEPS.length - 1 && (
              <span className={`${styles.trackLine} ${i < step ? styles.trackLine_done : ""}`} />
            )}
          </Fragment>
        ))}
      </div>
      <div className={styles.trackLabels}>
        {TRACK_STEPS.map((label, i) => (
          <span key={label} className={`${styles.trackLabel} ${i <= step ? styles.trackLabel_done : ""}`}>
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function OrderThumb({
  order,
}: {
  order: { id: string; albumId?: string | null; product?: { type: string } | null };
}) {
  return (
    <div className={styles.orderThumb}>
      <OrderCoverThumb order={order} />
    </div>
  );
}

export const OrdersPage = () => {
  const { t } = useTranslation("orders");
  const { data: allOrders, isLoading } = trpc.orders.list.useQuery();

  const [activeFilter, setActiveFilter] = useState<string>("ALL");

  // List-shaped skeleton (a few placeholder order cards) instead of a
  // full-page block loader — header/filters are skipped entirely here
  // rather than guessed at, since both depend on the actual order statuses
  // present, which aren't known until this same query resolves.
  if (isLoading) {
    return (
      <>
        <PageHeader
          title={t("title", "My Orders")}
          showNotificationBell
          subtitle={<Skeleton height={13} width={72} />}
        />
        <div className={styles.content}>
          {Array.from({ length: 4 }, (_, i) => (
            <div className={styles.orderCard} key={i}>
              <div className={styles.orderCardContent}>
                <div className={styles.orderTop}>
                  <Skeleton className={styles.orderThumb} width={76} height={90} borderRadius="var(--gb-radius-sm)" />
                  <div className={styles.orderInfo}>
                    <Skeleton height={16} width="65%" />
                    <Skeleton height={12} width="40%" style={{ marginTop: 6 }} />
                    <Skeleton height={12} width="35%" style={{ marginTop: 4 }} />
                  </div>
                  <Skeleton height={22} width={70} borderRadius="var(--gb-radius-pill)" />
                </div>

                {/* Most orders have tracking + an estimate once loaded — a
                    card that suddenly grows once the real status arrives
                    reads as more jarring than reserving the space now. */}
                <div className={styles.track}>
                  <div className={styles.trackDots}>
                    {Array.from({ length: 4 }, (_, j) => (
                      <Fragment key={j}>
                        <Skeleton width={18} height={18} circle />
                        {j < 3 && <Skeleton height={3} style={{ flex: 1 }} />}
                      </Fragment>
                    ))}
                  </div>
                </div>
                <Skeleton height={12} width={160} style={{ marginTop: 8 }} />
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  const orders = (allOrders ?? []).filter((o) => o.status !== "CREATING");
  const presentStatuses = Array.from(new Set(orders.map((o) => o.status))).filter(Boolean);
  const filtered = activeFilter === "ALL" ? orders : orders.filter((o) => o.status === activeFilter);

  return (
    <>
      <PageHeader
        title={t("title", "My Orders")}
        showNotificationBell
        subtitle={
          orders.length > 0
            ? t("n_orders", { count: orders.length, defaultValue: "{{count}} orders" })
            : undefined
        }
      />

      {orders.length > 0 && (
        <div className={styles.filters}>
          <button
            className={`${styles.filterChip} ${activeFilter === "ALL" ? styles.filterChip_on : ""}`}
            onClick={() => setActiveFilter("ALL")}
          >
            Tous
          </button>
          {presentStatuses.map((status) => {
            const badgeClass = styles[`badge_${status.toLowerCase()}` as keyof typeof styles];
            const isActive = activeFilter === status;
            return (
              <button
                key={status}
                className={`${styles.filterChip} ${isActive ? styles.filterChip_on : ""} ${isActive && badgeClass ? badgeClass : ""}`}
                onClick={() => setActiveFilter(status)}
              >
                {STATUS_LABELS[status] ?? status}
              </button>
            );
          })}
        </div>
      )}

      <div className={styles.content}>
        {!filtered || filtered.length === 0 ? (
          <EmptyPage title={t("empty", "No orders yet")} className={styles.empty} illustration={Illustrations.OrdersEmpty} />
        ) : (
          filtered.map((order) => {
            const statusKey = (order.status ?? "").toLowerCase();
            const badgeClass = styles[`badge_${statusKey}` as keyof typeof styles];
            const showTracking = STATUS_TO_STEP[order.status] !== undefined;
            const albumTitle = order.album?.title;
            const title = albumTitle || order.product?.name || t("order", "Order");
            const productMeta = albumTitle ? order.product?.name : null;
            const orderMeta = [
              `#${order.id.slice(0, 8).toUpperCase()}`,
              new Date(order.createdAt).toLocaleDateString(),
              order.quantity > 1 ? `× ${order.quantity}` : null,
            ].filter(Boolean).join(" · ");
            const showShippedActions = order.status === "SHIPPED";
            const showDeliveredActions = order.status === "DELIVERED";
            const showFooter = showShippedActions || showDeliveredActions;

            // Estimated delivery (createdAt + 7 days)
            const estimatedDeliveryText = new Date(
              new Date(order.createdAt).getTime() + 7 * 24 * 60 * 60 * 1000,
            ).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
            const showEstimate = showTracking && !["SHIPPED", "DELIVERED"].includes(order.status);

            return (
              <Link key={order.id} to={`/orders/${order.id}`} className={styles.orderCard}>
                <div className={styles.orderCardContent}>
                  <div className={styles.orderTop}>
                    <OrderThumb order={order} />
                    <div className={styles.orderInfo}>
                      <div className={styles.orderTitle}>{title}</div>
                      {productMeta && <div className={styles.orderMeta}>{productMeta}</div>}
                      <div className={styles.orderMeta}>{orderMeta}</div>
                      {order.cost != null && order.cost > 0 && (
                        <div className={styles.orderPrice}>{order.cost} credits</div>
                      )}
                    </div>
                    <span className={`${styles.badge} ${badgeClass ?? ""}`}>
                      {STATUS_LABELS[order.status] ?? order.status}
                    </span>
                  </div>

                  {showTracking && (
                    <>
                      <TrackBar status={order.status} />
                      {showEstimate && (
                        <div className={styles.deliveryEstimate}>
                          Livraison estimée · {estimatedDeliveryText}
                        </div>
                      )}
                    </>
                  )}

                  {showFooter && (
                    <div className={styles.orderFoot}>
                      {showShippedActions && (
                        <>
                          <span className={styles.btnPrimary}>
                            <Truck size={15} /> Track
                          </span>
                          <span className={styles.btnWhite}>
                            <RotateCcw size={15} /> Reorder
                          </span>
                        </>
                      )}
                      {showDeliveredActions && (
                        <>
                          <span className={styles.btnWhite}>
                            <Star size={15} /> Rate
                          </span>
                          <span className={styles.btnWhite}>
                            <RotateCcw size={15} /> Reorder
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </Link>
            );
          })
        )}
      </div>
    </>
  );
};
