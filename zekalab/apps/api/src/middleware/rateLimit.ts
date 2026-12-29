import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../config/env.js";

export interface RateLimitOptions {
  name: string;
  windowMs: number;
  max: number;
  keyGenerator?: (req: Request) => string;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const stores: Array<Map<string, RateLimitEntry>> = [];

export function resetRateLimitStores(): void {
  for (const store of stores) {
    store.clear();
  }
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const store = new Map<string, RateLimitEntry>();
  stores.push(store);

  const resolveKey =
    options.keyGenerator ??
    ((req: Request): string =>
      req.user?.firebaseUid ?? req.header("x-demo-role") ?? req.ip ?? "anon");

  return (req: Request, res: Response, next: NextFunction): void => {
    if (
      env.NODE_ENV === "test" &&
      req.header("x-test-enforce-ratelimit") !== "true"
    ) {
      next();
      return;
    }

    const now = Date.now();
    if (store.size > 500) {
      for (const [k, value] of store) {
        if (now >= value.resetAt) {
          store.delete(k);
        }
      }
    }

    const key = resolveKey(req);
    let entry = store.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + options.windowMs };
      store.set(key, entry);
    }

    entry.count += 1;

    res.setHeader("X-RateLimit-Limit", String(options.max));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, options.max - entry.count))
    );
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > options.max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((entry.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: "Too many requests — please retry shortly",
        code: "RATE_LIMITED",
        bucket: options.name,
        retryAfterSec,
        requestId: req.requestId,
      });
      return;
    }

    next();
  };
}
