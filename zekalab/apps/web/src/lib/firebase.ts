import type { LeaderboardEntry } from "@zekalab/shared";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

export function subscribeLiveLeaderboard(
  period: string,
  onUpdate: (entries: LeaderboardEntry[]) => void
): () => void {
  if (!isFirebaseConfigured) {
    return () => {};
  }

  let cancelled = false;
  let unsub: () => void = () => {};

  void Promise.all([import("firebase/app"), import("firebase/firestore")])
    .then(([appMod, fsMod]) => {
      if (cancelled) return;
      const app = appMod.getApps().length
        ? appMod.getApps()[0]
        : appMod.initializeApp(firebaseConfig);
      const db = fsMod.getFirestore(app);
      const q = fsMod.query(
        fsMod.collection(db, "leaderboards", period, "entries"),
        fsMod.orderBy("elo", "desc"),
        fsMod.limit(20)
      );

      unsub = fsMod.onSnapshot(q, (snap) => {
        const entries = snap.docs.map((d, idx) => ({
          ...(d.data() as LeaderboardEntry),
          rank: idx + 1,
        }));
        if (entries.length > 0) {
          onUpdate(entries);
        }
      });
    })
    .catch(() => {
      // Fallback gracefully to PostgreSQL REST polling if Firebase SDK fails to load
    });

  return () => {
    cancelled = true;
    unsub();
  };
}
