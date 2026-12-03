import { trpc } from "@/locales/lib/trpc";
import type { PrintCropInfo } from "../PrintUnit.utils";
import type { EditorItemMeta } from "./useSessionStorage";

// Mirrors printInfo.ts's own itemSchema field-for-field (kept in sync by
// convention, same as every other client/server duplicate pair in this
// codebase) — declared locally rather than imported since the web app has
// no direct @trpc/server dependency to infer router input types from (see
// ShareBookModal.tsx's own locally-declared SharePermission for the same
// reasoning).
export type PrintItemSaveInput = {
  photoId: string;
  position?: number;
  cropInfo?: PrintCropInfo | null;
  quantity?: number;
  captionText?: string | null;
  layoutType?: EditorItemMeta["layoutType"];
  layoutTextVariant?: "block" | "lines" | null;
  layoutText?: string | null;
  layoutColor?: string | null;
  layoutBorderColor?: string | null;
  layoutTextFont?: string | null;
  layoutTextSize?: string | null;
  layoutTextBold?: boolean;
  layoutTextItalic?: boolean;
  borderWidthMm?: number;
  filter?: string | null;
};

/**
 * The editor's single save point — owner mode calls the authenticated
 * printInfo.setMany (orderId + session), guest mode calls the token-based
 * orders.sharedSetPrintItems instead (add_photos/edit tier only; the server
 * independently re-validates and, for add_photos, discards any style-field
 * change on an existing print — see OrdersService.setPrintItemsByShare's own
 * doc comment). Same {mutateAsync, isPending} shape either way so
 * PrintUnitEditorPage's own handleSubmit only branches once.
 */
export function usePrintItemsSave(
  shareToken: string | undefined,
  // Guest identity, threaded through to sharedSetPrintItems so the pro's
  // own activity feed can attribute an add/remove/reorder row to a name
  // (OrdersService.setPrintItemsByShare's own logSaveActivity) — unused on
  // the owner path, which has no such feed entry to write (the pro editing
  // their own draft isn't "activity" to surface back at themselves).
  guestId?: string,
  guestName?: string | null,
) {
  const utils = trpc.useUtils();

  const ownerSave = trpc.printInfo.setMany.useMutation({
    onSuccess: (_data, variables) => utils.printInfo.get.invalidate({ orderId: variables.orderId }),
  });
  const guestSave = trpc.orders.sharedSetPrintItems.useMutation({
    onSuccess: (_data, variables) => utils.orders.getShared.invalidate({ token: variables.token }),
  });

  if (shareToken) {
    return {
      mutateAsync: (input: { orderId: string; items: PrintItemSaveInput[] }) =>
        guestSave.mutateAsync({
          token: shareToken,
          orderId: input.orderId,
          items: input.items,
          guestId,
          guestName: guestName ?? undefined,
        }),
      isPending: guestSave.isPending,
    };
  }
  return {
    mutateAsync: (input: { orderId: string; items: PrintItemSaveInput[] }) => ownerSave.mutateAsync(input),
    isPending: ownerSave.isPending,
  };
}
