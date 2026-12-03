import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import type { BookFlowData, BookFlowResponse } from "./bookFlowData";
import { buildPrintBookUrl } from "@/locales/lib/bookCommons/bookIntent";
import { PRO_PROJECTS_PATH } from "@/locales/lib/printFlowBack";

export enum Checks {
  HAS_ENOUGH_BOOK_CREDITS,
  ORDER_CREATED,
  HAS_DELIVERY_INFO,
}

export function usePrintStepValidation<
  NARROWED extends BookFlowData,
>(
  response: BookFlowResponse,
  checks: Checks[],
  { skip = false, albumId, clientId }: { skip?: boolean; albumId?: string | null; clientId?: string | null } = {},
): { isValidating: boolean; flowData: NARROWED | null } {
  const [isValidating, setIsValidating] = useState(!skip);
  const navigate = useNavigate();
  const flowData = response.data;

  useEffect(() => {
    if (skip || !flowData) {
      setIsValidating(false);
      return;
    }

    for (const check of checks) {
      switch (check) {
        case Checks.HAS_ENOUGH_BOOK_CREDITS:
          if (!flowData.bookCredits) {
            navigate(clientId ? PRO_PROJECTS_PATH : albumId ? `/albums/${albumId}` : "/home");
            return;
          }
          break;

        case Checks.ORDER_CREATED:
          if (!flowData.orderId) {
            navigate(buildPrintBookUrl(albumId));
            return;
          }
          break;

        case Checks.HAS_DELIVERY_INFO: {
          const stored = flowData.shipTo;
          const required = ["firstname", "lastname", "email", "phone", "addressLine1", "postalCode", "city", "country"];
          const hasAll = required.every((k) => stored?.[k]);
          if (!hasAll) {
            navigate(`/print/${flowData.orderId}/book/delivery${albumId ? `?albumId=${albumId}` : ""}`);
            return;
          }
          break;
        }
      }
    }

    setIsValidating(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(flowData), albumId, clientId, skip]);

  return { isValidating, flowData: flowData as NARROWED };
}
