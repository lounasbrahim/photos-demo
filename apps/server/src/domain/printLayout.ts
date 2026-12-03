import { TRPCError } from "@trpc/server";

/**
 * "Texte"/polaroid layouts only make sense on these three formats — mirrors
 * apps/web/src/components/pages/PrintUnit/Editor/PrintUnitEditorPage.tsx's
 * own allowText/allowPolaroid product-id allowlist (client-only today, not
 * previously enforced server-side). Kept in sync by convention, same as
 * every other client/server duplicate pair in this codebase.
 */
const TEXT_POLAROID_PRODUCT_IDS = new Set([
  "photo-print-10x10",
  "photo-print-10x15",
  "photo-print-11x15",
]);

const TEXT_OR_POLAROID_LAYOUT_TYPES = new Set(["text", "polaroid", "polaroid_border"]);

/** Throws a TRPCError if `layoutType` isn't allowed on `productId`. */
export function assertLayoutAllowed(productId: string, layoutType: string): void {
  if (!TEXT_OR_POLAROID_LAYOUT_TYPES.has(layoutType)) return;
  if (TEXT_POLAROID_PRODUCT_IDS.has(productId)) return;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: `layoutType "${layoutType}" is not allowed on product "${productId}"`,
  });
}
