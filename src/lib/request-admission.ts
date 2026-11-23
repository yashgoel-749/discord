import { isIP } from "node:net";

export function trustedClientAddress(
  headers: Headers,
  { vercel, trustReverseProxy }: { vercel: boolean; trustReverseProxy: boolean },
) {
  const forwarded = vercel
    ? headers.get("x-vercel-forwarded-for")
    : trustReverseProxy
      ? headers.get("x-forwarded-for")
      : null;
  return forwarded && isIP(forwarded.trim()) ? forwarded.trim().toLowerCase() : "unidentified";
}

export const requestPolicies = {
  network: 1200,
  credentials: 30,
  loginAccount: 10,
  reads: 240,
  username: 60,
  voiceJoin: 10,
};
export type RequestPolicy = keyof typeof requestPolicies;

type Entry = { tokens: number; updatedAt: number; active: number };
type Admission =
  | { kind: "allowed"; release: () => void }
  | { kind: "limited"; retryAfter: number }
  | { kind: "busy"; retryAfter: number };

export class RequestAdmission {
  private readonly entries = new Map<string, Entry>();
  private active = 0;
  private nextCleanup = 0;

  enter(key: string, now = Date.now()): Admission {
    if (now >= this.nextCleanup) {
      for (const [id, entry] of this.entries)
        if (entry.active === 0 && now - entry.updatedAt >= 60000) this.entries.delete(id);
      this.nextCleanup = now + 10000;
    }
    if (this.active >= 32) return { kind: "busy", retryAfter: 1 };
    let entry = this.entries.get(key);
    if (!entry) {
      if (this.entries.size >= 4096) return { kind: "busy", retryAfter: 10 };
      entry = { tokens: 120, updatedAt: now, active: 0 };
      this.entries.set(key, entry);
    }
    if (entry.active >= 8) return { kind: "limited", retryAfter: 1 };
    entry.tokens = Math.min(120, entry.tokens + Math.max(0, now - entry.updatedAt) / 50);
    entry.updatedAt = now;
    if (entry.tokens < 1) return { kind: "limited", retryAfter: 1 };
    entry.tokens -= 1;
    entry.active += 1;
    this.active += 1;
    let released = false;
    return {
      kind: "allowed",
      release: () => {
        if (released) return;
        released = true;
        entry.active -= 1;
        this.active -= 1;
      },
    };
  }
}
