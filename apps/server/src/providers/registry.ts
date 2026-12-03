import type { PrintProvider } from "./print-provider";
import { SelfPrintProvider } from "./self-print.provider";

export class ProviderRegistry {
  private providers = new Map<string, PrintProvider>();

  constructor() {
    // Self-print is always available
    this.register(new SelfPrintProvider());
  }

  register(provider: PrintProvider) {
    this.providers.set(provider.id, provider);
  }

  get(providerId: string): PrintProvider {
    const provider = this.providers.get(providerId);
    if (!provider) {
      throw new Error(`Print provider "${providerId}" not found`);
    }
    return provider;
  }

  list(): PrintProvider[] {
    return Array.from(this.providers.values());
  }
}
