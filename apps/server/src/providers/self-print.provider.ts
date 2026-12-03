import type {
  PrintProvider,
  PrintProviderOrder,
  PrintProviderResult,
  PrintProviderStatusUpdate,
} from "./print-provider";

export class SelfPrintProvider implements PrintProvider {
  id = "self";
  name = "Self Print (PDF Download)";

  async submitOrder(order: PrintProviderOrder): Promise<PrintProviderResult> {
    // No external API call — PDF is already generated.
    if (order.product.paperFinish) {
      console.log(
        `[self-print] order ${order.orderId} — paper finish: ${order.product.paperFinish}`,
      );
    }
    // Just mark as completed.
    return {
      providerOrderId: `self-${order.orderId}`,
      status: "completed",
    };
  }

  async getOrderStatus(
    providerOrderId: string,
  ): Promise<PrintProviderStatusUpdate> {
    return {
      providerOrderId,
      status: "delivered", // Instantly "delivered" — user downloads PDF
    };
  }

  parseWebhook(): PrintProviderStatusUpdate {
    throw new Error("Self-print provider does not receive webhooks");
  }

  verifyWebhook(): boolean {
    return false;
  }
}
