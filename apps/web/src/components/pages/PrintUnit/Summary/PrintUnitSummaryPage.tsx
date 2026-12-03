import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Loader2, Package, Truck, MapPin, Home } from "lucide-react";
import { classNames } from "@hubside/ui";
import { SectionLoader } from "@/components/atoms";
import { useAuthentication } from "@/components/providers";
import { trpc } from "@/locales/lib/trpc";
import { getPrintFlowBackUrl } from "@/locales/lib/printFlowBack";
import { TOTAL_DURATION } from "../PrintUnit.const";
import styles from "./PrintUnitSummaryPage.module.css";

const TRACK_STEP_KEYS = ["confirmed", "printing", "shipped", "delivered"] as const;

export const PrintUnitSummaryPage = () => {
  const { t } = useTranslation(["print"]);
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthentication();

  const albumId = new URLSearchParams(window.location.search).get("albumId") ?? undefined;

  const TRACK_STEPS = [
    { key: TRACK_STEP_KEYS[0], label: t("print:unit_summary.track.confirmed", "Confirmed"), desc: t("print:unit_summary.track.today", "Today") },
    { key: TRACK_STEP_KEYS[1], label: t("print:unit_summary.track.printing", "Printing"), desc: t("print:unit_summary.track.in_production", "In production") },
    { key: TRACK_STEP_KEYS[2], label: t("print:unit_summary.track.shipped", "Shipped"), desc: t("print:unit_summary.track.coming_soon", "Coming soon") },
    { key: TRACK_STEP_KEYS[3], label: t("print:unit_summary.track.delivered", "Delivered"), desc: "" },
  ] as const;

  // Prefer fast data passed from delivery page via navigation state
  const navState = location.state as { isSent?: boolean; photoCount?: number; deliveryInfo?: any } | null;

  const { data: printInfo } = trpc.printInfo.get.useQuery(
    { orderId: orderId! },
    { enabled: !!orderId && !navState?.photoCount },
  );
  const { data: order } = trpc.orders.getById.useQuery(
    { id: orderId! },
    { enabled: !!orderId && !navState?.deliveryInfo },
  );

  const photoCount  = navState?.photoCount  ?? printInfo?.items?.length ?? 0;
  const deliveryInfo = navState?.deliveryInfo ?? (order?.shipTo as any) ?? null;

  const estimatedDelivery = (() => {
    const d = new Date();
    d.setDate(d.getDate() + TOTAL_DURATION);
    return d.toLocaleDateString(undefined, { month: "long", day: "numeric" });
  })();

  const firstName = user?.name?.split(" ")[0] ?? "";
  const deliveryCity = deliveryInfo
    ? `${deliveryInfo.city}${deliveryInfo.country ? ` · ${deliveryInfo.country}` : ""}`
    : undefined;
  const backUrl = getPrintFlowBackUrl({
    clientId: order?.clientId,
    albumId,
    fallback: "/albums",
  });

  // Show spinner only if data isn't available from nav state yet
  if (!navState?.isSent && !order) {
    return (
      <div className={styles.page}>
        <div className={styles.cfSending}>
          <SectionLoader expanded />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.cfPage}>
      <div className={styles.cfScroll}>
        <div className={styles.cfInner}>
          <div className={styles.cfCheck}>
            <Check size={52} strokeWidth={2.8} />
          </div>

          <h1 className={styles.cfTitle}>
            {firstName
              ? t("print:unit_summary.thanks_name", "Merci, {{name}} !", { name: firstName })
              : t("print:unit_summary.thanks_generic", "Commande confirmée !")}
          </h1>
          <p className={styles.cfSub}>
            {t("print:unit_summary.in_production", "Vos {{count}} photo{{suffix}} sont en production.", {
              count: photoCount,
              suffix: photoCount !== 1 ? "s" : "",
            })}
            {deliveryInfo && <> {t("print:unit_summary.cod_note", "Paiement à la livraison.")}</>}
          </p>

          <div className={styles.cfOrderBadge}>
            <Package size={15} />
            {t("print:unit_summary.order_id", "Commande #{{id}}", { id: orderId?.slice(0, 8).toUpperCase() })}
          </div>

          <div className={styles.cfCard}>
            <div className={styles.cfEta}>
              <div className={styles.cfEtaIcon}><Truck size={22} /></div>
              <div>
                <div className={styles.cfEtaTitle}>
                  {t("print:unit_summary.estimated_delivery", "Livraison estimée : {{date}}", { date: estimatedDelivery })}
                </div>
                {deliveryInfo && (
                  <div className={styles.cfEtaSub}>
                    {t("print:unit_summary.delivery_sub", "À domicile · {{city}} · paiement à la livraison", { city: deliveryCity })}
                  </div>
                )}
              </div>
            </div>

            {/* Mobile: vertical steps */}
            <div className={styles.cfSteps}>
              {TRACK_STEPS.map((step, i) => {
                const state = i === 0 ? "done" : i === 1 ? "now" : "todo";
                const isLast = i === TRACK_STEPS.length - 1;
                return (
                  <div className={styles.cfStep} key={step.key}>
                    <div className={styles.cfStepRail}>
                      <div className={classNames(styles.cfStepDot, {
                        [styles.cfStepDot_done]: state === "done",
                        [styles.cfStepDot_now]:  state === "now",
                      })}>
                        {state === "done" && <Check size={14} strokeWidth={3} />}
                        {state === "now"  && <Loader2 size={13} strokeWidth={2.6} />}
                      </div>
                      {!isLast && (
                        <div className={classNames(styles.cfStepLine, {
                          [styles.cfStepLine_done]: state === "done",
                        })} />
                      )}
                    </div>
                    <div className={styles.cfStepText}>
                      <div className={classNames(styles.cfStepTitle, {
                        [styles.cfStepTitle_todo]: state === "todo",
                      })}>
                        {step.label}
                      </div>
                      {state !== "todo" && step.desc && (
                        <div className={styles.cfStepDesc}>{step.desc}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop: horizontal track */}
            <div className={styles.cfTrack}>
              {TRACK_STEPS.map((step, i) => {
                const state = i === 0 ? "done" : i === 1 ? "now" : "todo";
                return (
                  <div className={styles.cfTrackCol} key={step.key}>
                    {i > 0 && (
                      <span className={classNames(styles.cfTrackBar, {
                        [styles.cfTrackBar_done]: state !== "todo",
                      })} />
                    )}
                    <div className={classNames(styles.cfTrackDot, {
                      [styles.cfTrackDot_done]: state === "done",
                      [styles.cfTrackDot_now]:  state === "now",
                    })}>
                      {state === "done" && <Check size={16} strokeWidth={2.5} />}
                      {state === "now"  && <Loader2 size={16} strokeWidth={2.5} />}
                      {state === "todo" && <Package size={16} strokeWidth={2} />}
                    </div>
                    <div className={classNames(styles.cfTrackLabel, {
                      [styles.cfTrackLabel_todo]: state === "todo",
                    })}>
                      {step.label}
                    </div>
                    {state !== "todo" && step.desc && (
                      <div className={styles.cfTrackDesc}>{step.desc}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className={styles.cfBtns}>
            <button className={styles.cfBtnPrimary} onClick={() => navigate("/orders")}>
              <MapPin size={17} /> {t("print:unit_summary.view_orders", "Voir mes commandes")}
            </button>
            <Link
              to={backUrl}
              className={styles.cfBtnWhite}
            >
              <Home size={17} /> {t("print:unit_summary.back_to_album", "Retour à l'album")}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
