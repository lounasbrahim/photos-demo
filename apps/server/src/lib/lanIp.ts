import os from "os";

/**
 * Best-effort LAN IPv4 address for this machine — same "first non-internal
 * IPv4 interface" idea as apps/mobile's build scripts (`ipconfig getifaddr
 * en0`), just via Node's own os module so the server can self-detect it at
 * runtime instead of needing it hardcoded and kept in sync by hand.
 */
export function getLanIPv4(): string | undefined {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        return entry.address;
      }
    }
  }
  return undefined;
}
