import admin from "firebase-admin";
import type { LeaderboardEntry, LiveSessionProjection } from "@zekalab/shared";
import { env } from "../config/env.js";

/**
 * Hybrid CQRS-Lite Firebase Admin Projection Layer.
 * - When FIREBASE_SERVICE_ACCOUNT_JSON or FIRESTORE_EMULATOR_HOST is configured,
 *   writes verified projections to real Cloud Firestore via Admin SDK.
 * - Otherwise operates an in-memory projection mirror so local zero-config demos
 *   and CI tests run seamlessly without external credentials.
 */
class FirebaseProjectionService {
  private firestore: admin.firestore.Firestore | null = null;
  private localLeaderboards = new Map<string, Map<string, LeaderboardEntry>>();
  private localSessions = new Map<string, LiveSessionProjection>();
  public readonly mode: "firebase-admin" | "local-projection";

  constructor() {
    const canInitLive =
      Boolean(env.FIREBASE_SERVICE_ACCOUNT_JSON) || Boolean(env.FIRESTORE_EMULATOR_HOST);

    if (canInitLive) {
      if (!admin.apps.length) {
        if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
          const cred = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
          admin.initializeApp({
            credential: admin.credential.cert(cred),
            projectId: env.FIREBASE_PROJECT_ID,
          });
        } else {
          admin.initializeApp({ projectId: env.FIREBASE_PROJECT_ID });
        }
      }
      this.firestore = admin.firestore();
      this.mode = "firebase-admin";
    } else {
      this.mode = "local-projection";
    }
  }

  async verifyIdToken(token: string): Promise<{ uid: string; email?: string; name?: string } | null> {
    if (!this.firestore) return null;
    try {
      const decoded = await admin.auth().verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email, name: decoded.name };
    } catch {
      return null;
    }
  }

  async upsertLeaderboardEntry(period: string, entry: LeaderboardEntry): Promise<void> {
    if (this.firestore) {
      await this.firestore
        .collection("leaderboards")
        .doc(period)
        .collection("entries")
        .doc(entry.uid)
        .set(entry, { merge: true });
    }
    if (!this.localLeaderboards.has(period)) {
      this.localLeaderboards.set(period, new Map());
    }
    this.localLeaderboards.get(period)!.set(entry.uid, entry);
  }

  async getLeaderboard(period = "all_time", limit = 20): Promise<LeaderboardEntry[]> {
    if (this.firestore) {
      const snap = await this.firestore
        .collection("leaderboards")
        .doc(period)
        .collection("entries")
        .orderBy("elo", "desc")
        .limit(limit)
        .get();
      return snap.docs.map((d, idx) => ({ ...(d.data() as LeaderboardEntry), rank: idx + 1 }));
    }
    const entries = Array.from(this.localLeaderboards.get(period)?.values() ?? []);
    entries.sort((a, b) => b.elo - a.elo);
    return entries.slice(0, limit).map((e, idx) => ({ ...e, rank: idx + 1 }));
  }

  async upsertLiveSession(projection: LiveSessionProjection): Promise<void> {
    if (this.firestore) {
      await this.firestore
        .collection("live_sessions")
        .doc(projection.sessionId)
        .set(projection, { merge: true });
    }
    this.localSessions.set(projection.sessionId, projection);
  }

  async updatePublicStats(stats: { publishedQuestions: number; updatedAt: string }): Promise<void> {
    if (this.firestore) {
      await this.firestore.collection("public_stats").doc("summary").set(stats, { merge: true });
    }
  }
}

export const firebaseProjection = new FirebaseProjectionService();
