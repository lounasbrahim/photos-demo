import { useCallback, useEffect, useRef } from "react";
import {
  SELECTED_PHOTOS_KEY,
  CURATED_PHOTOS_KEY,
  CROP_SETTINGS_KEY,
  DELIVERY_KEY,
  EDITOR_META_KEY,
} from "../PrintUnit.const";
import { printUnitKey, type PrintCropInfo } from "../PrintUnit.utils";

// ─── Selected photos ──────────────────────────────────────────────────────────
// Save/load counterparts (useSaveSelectedPhotos/useLoadSelectedPhotos) were
// removed — leftovers from the old two-step Select/Check flow, unused since
// PrintUnitEditorPage replaced it with useSaveCuratedPhotos/
// useLoadCuratedPhotos below. useClearSelectedPhotos stays: it clears the
// key on submit even though nothing writes to it anymore, since an old
// session from before this change could still have one lingering.

export const useClearSelectedPhotos = (
  orderId?: string,
  albumId?: string,
) =>
  useCallback(() => {
    if (orderId)
      sessionStorage.removeItem(printUnitKey(orderId, SELECTED_PHOTOS_KEY));
    if (albumId)
      sessionStorage.removeItem(printUnitKey(albumId, SELECTED_PHOTOS_KEY));
  }, [orderId, albumId]);

/**
 * Clears both the selection and curated pool for a given storage key
 * (typically the same `uniqueId` the page was reading/writing under —
 * including the "draft" fallback used before an order exists). Call this
 * once an order is actually submitted, so the *next* fresh print attempt
 * (which reuses that same "draft" slot, since there's no order id to key
 * it by yet) doesn't inherit the photos from the one that just finished.
 */
export const useClearPrintUnitDraft = (uniqueId?: string) =>
  useCallback(() => {
    if (!uniqueId) return;
    sessionStorage.removeItem(printUnitKey(uniqueId, SELECTED_PHOTOS_KEY));
    sessionStorage.removeItem(printUnitKey(uniqueId, CURATED_PHOTOS_KEY));
    sessionStorage.removeItem(printUnitKey(uniqueId, EDITOR_META_KEY));
  }, [uniqueId]);

// ─── Curated photo pool (from the "Choose your photos" modal) ─────────────────
// `null` means "never decided yet" (auto-opens the modal); an array (even
// empty) means the user already went through it once.

export const useSaveCuratedPhotos = (uniqueId?: string) =>
  useCallback(
    (photoIds: string[]) => {
      if (!uniqueId) return;
      sessionStorage.setItem(
        printUnitKey(uniqueId, CURATED_PHOTOS_KEY),
        JSON.stringify({ photoIds }),
      );
    },
    [uniqueId],
  );

export const useLoadCuratedPhotos = (uniqueId?: string): string[] | null => {
  if (!uniqueId) return null;
  try {
    const raw = sessionStorage.getItem(
      printUnitKey(uniqueId, CURATED_PHOTOS_KEY),
    );
    return raw ? JSON.parse(raw).photoIds : null;
  } catch {
    return null;
  }
};

// ─── Editor item metadata (quantity, Recto-Verso caption, layout, crop) ────────

export type EditorItemMeta = {
  quantity: number;
  captionText: string | null;
  layoutType:
    | "photo"
    | "photo_border"
    | "photo_color_border"
    | "photo_half_color_border"
    | "polaroid"
    | "polaroid_border"
    | "text";
  layoutText: string | null;
  /** The TEXT's own colour (a real text card, or a polaroid's caption) —
   * kept separate from layoutBorderColor below so changing one never
   * changes the other, even though both were the same single field
   * originally. */
  layoutColor: string | null;
  /** The coloured-BORDER layouts' own colour (photo_color_border/
   * photo_half_color_border) — separate from layoutColor above. */
  layoutBorderColor: string | null;
  layoutTextFont: string | null;
  /** Either a TEXT_SIZES preset id ("sm"/"md"/"lg"/"xl") or a custom scale
   * factor stored as a numeric string (e.g. "1.45") — same
   * preset-id-or-numeric-string convention as the book editor's own
   * PanelText fontSize field, resolved via bookCommons' own
   * resolveTextSizeScale either way. */
  layoutTextSize: string | null;
  layoutTextBold: boolean;
  layoutTextItalic: boolean;
  borderWidthMm: number;
  filter: string | null;
  /** Manual crop override (PrintUnitCropDialog) — null means "use the
   * automatic centre-crop", computed on the fly at submit time rather
   * than stored, since it's fully deterministic from the photo + product
   * ratio until the user actually opens the crop dialog. */
  cropInfo: PrintCropInfo | null;
};

export type EditorMeta = Record<string, EditorItemMeta>;

// Debounced (300ms) — PrintUnitEditorPage.tsx's setMeta/updateItemMeta call
// this on every single sidebar edit (each keystroke while typing a caption/
// text card, every slider drag), and this used to JSON.stringify + write
// the *entire* order's metadata to sessionStorage synchronously each time.
// This is a best-effort draft-recovery cache, not the submission source of
// truth (handleSubmit reads straight from the live `meta` state), so a
// short debounce — losing at most the last ~300ms of edits if the tab
// closes mid-burst — is a safe tradeoff for not blocking the main thread
// on every keystroke.
export const useSaveEditorMeta = (uniqueId?: string) => {
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  return useCallback(
    (meta: EditorMeta) => {
      if (!uniqueId) return;
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        sessionStorage.setItem(
          printUnitKey(uniqueId, EDITOR_META_KEY),
          JSON.stringify(meta),
        );
      }, 300);
    },
    [uniqueId],
  );
};

export const useLoadEditorMeta = (uniqueId?: string): EditorMeta | null => {
  if (!uniqueId) return null;
  try {
    const raw = sessionStorage.getItem(printUnitKey(uniqueId, EDITOR_META_KEY));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

// ─── Crop settings ────────────────────────────────────────────────────────────
// Save/load counterparts (useSaveCropInfo/useLoadCropSettings, plus their
// CropInfo/CropSettings types) were removed — leftovers from the old
// two-step Select/Check flow; manual crops are saved as part of
// EditorItemMeta.cropInfo (PrintCropInfo, above) now, not this separate
// per-photo store. useClearCropSettings stays for the same lingering-old-
// session reason as useClearSelectedPhotos above.

export const useClearCropSettings = (orderId?: string) =>
  useCallback(() => {
    if (orderId)
      sessionStorage.removeItem(printUnitKey(orderId, CROP_SETTINGS_KEY));
  }, [orderId]);

// ─── Delivery info ────────────────────────────────────────────────────────────

export type ShipToValues = {
  firstname: string;
  lastname: string;
  phone: string;
  email: string;
  addressLine1: string;
  addressLine2?: string;
  postalCode: string;
  city: string;
  country: string;
};

export const useSaveDelivery = (orderId?: string) =>
  useCallback(
    (values: ShipToValues) => {
      if (!orderId) return;
      sessionStorage.setItem(
        printUnitKey(orderId, DELIVERY_KEY),
        JSON.stringify(values),
      );
    },
    [orderId],
  );

export const useLoadDelivery = (orderId?: string): ShipToValues | null => {
  if (!orderId) return null;
  try {
    const raw = sessionStorage.getItem(printUnitKey(orderId, DELIVERY_KEY));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const useClearDelivery = (orderId?: string) =>
  useCallback(() => {
    if (orderId)
      sessionStorage.removeItem(printUnitKey(orderId, DELIVERY_KEY));
  }, [orderId]);
