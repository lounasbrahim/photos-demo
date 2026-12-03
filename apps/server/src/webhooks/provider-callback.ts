import { Hono } from "hono";
import type { ProviderRegistry } from "../providers/registry";
import { OrdersRepo } from "../repositories/orders.repo";

const STATUS_MAP: Record<string, string> = {
  processing: "PROCESSING",
  printing: "PRINTING",
  shipped: "SHIPPED",
  delivered: "DELIVERED",
  error: "FAILED",
};

export function createWebhookHandler(registry: ProviderRegistry) {
  const app = new Hono();
  const ordersRepo = new OrdersRepo();

  app.post("/:providerId", async (c) => {
    const providerId = c.req.param("providerId");

    let provider;
    try {
      provider = registry.get(providerId);
    } catch {
      return c.json({ error: "Unknown provider" }, 404);
    }

    const body = await c.req.json();
    const headers = Object.fromEntries(c.req.raw.headers.entries());

    // Verify webhook authenticity
    if (!provider.verifyWebhook(headers, body)) {
      return c.json({ error: "Invalid webhook signature" }, 401);
    }

    // Parse status update
    const update = provider.parseWebhook(headers, body);

    // Find our order
    const fulfillment = await ordersRepo.findFulfillmentByProviderOrderId(
      providerId,
      update.providerOrderId,
    );

    if (!fulfillment) {
      return c.json({ error: "Order not found" }, 404);
    }

    // Update order status
    const newStatus = STATUS_MAP[update.status] ?? "PROCESSING";
    await ordersRepo.updateStatus(fulfillment.orderId, newStatus);
    await ordersRepo.updateFulfillment(fulfillment.orderId, {
      providerStatus: update.status,
      lastWebhookAt: new Date(),
    });

    return c.json({ ok: true });
  });

  return app;
}
