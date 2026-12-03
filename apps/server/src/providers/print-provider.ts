// ─── Types ──────────────────────────────────────────────────────────────────

export interface PrintProviderOrder {
  orderId: string;
  userId: string;
  product: {
    id: string;
    name: string;
    providerSku: string;
    /** Paper stock preference for BOOK orders — undefined for non-book products. */
    paperFinish?: "matte" | "glossy";
  };
  shipTo: {
    firstname: string;
    lastname: string;
    email: string;
    phone: string;
    addressLine1: string;
    addressLine2?: string;
    postalCode: string;
    city: string;
    country: string;
  };
  assets: PrintProviderAsset[];
}

export interface PrintProviderAsset {
  type: "photo" | "pdf";
  filename: string;
  url: string;
  contentType: string;
  /** Copy count for a "photo" asset (printInfoItems.quantity) — how many
   * physical prints of this asset to produce. Undefined for "pdf" assets
   * (a book has exactly one PDF regardless of order.quantity). */
  quantity?: number;
}

export interface PrintProviderResult {
  providerOrderId: string;
  status: string;
  rawResponse?: unknown;
}

export interface PrintProviderStatusUpdate {
  providerOrderId: string;
  status: "processing" | "printing" | "shipped" | "delivered" | "error";
  trackingNumber?: string;
  trackingUrl?: string;
  errorMessage?: string;
  rawPayload?: unknown;
}

// ─── Interface ──────────────────────────────────────────────────────────────

export interface PrintProvider {
  id: string;
  name: string;
  submitOrder(order: PrintProviderOrder): Promise<PrintProviderResult>;
  getOrderStatus(providerOrderId: string): Promise<PrintProviderStatusUpdate>;
  parseWebhook(
    headers: Record<string, string>,
    body: unknown,
  ): PrintProviderStatusUpdate;
  verifyWebhook(headers: Record<string, string>, body: unknown): boolean;
}
