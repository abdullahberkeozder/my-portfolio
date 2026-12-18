import { initializeApp, getApps } from "firebase/app";
import { collection, getFirestore, limit, onSnapshot, orderBy, query } from "firebase/firestore";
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

  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  const db = getFirestore(app);
  const q = query(
    collection(db, "leaderboards", period, "entries"),
    orderBy("elo", "desc"),
    limit(20)
  );

  return onSnapshot(q, (snap) => {
    const entries = snap.docs.map((d, idx) => ({
      ...(d.data() as LeaderboardEntry),
      rank: idx + 1,
    }));
    if (entries.length > 0) {
      onUpdate(entries);
    }
  });
}
