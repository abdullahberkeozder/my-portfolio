import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Radio, Trophy } from "lucide-react";
import type { LeaderboardEntry, Locale, UserRole } from "@zekalab/shared";
import { api } from "../lib/api";
import { isFirebaseConfigured, subscribeLiveLeaderboard } from "../lib/firebase";
import { UI_TEXT } from "../lib/i18n";

export const LeaderboardView: React.FC<{ role: UserRole; locale: Locale }> = ({ role, locale }) => {
  const t = UI_TEXT[locale];
  const [liveEntries, setLiveEntries] = useState<LeaderboardEntry[] | null>(null);

  const { data } = useQuery({
    queryKey: ["leaderboard", role],
    queryFn: () => api.getLeaderboard(role),
    refetchInterval: isFirebaseConfigured ? false : 10_000,
  });

  useEffect(() => {
    return subscribeLiveLeaderboard("all_time", (entries) => setLiveEntries(entries));
  }, []);

  const entries = liveEntries ?? data?.entries ?? [];

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <Trophy className="h-6 w-6 text-amber-500" />
            {t.leaderboardTitle}
          </h2>
          <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.leaderboardSub}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          {isFirebaseConfigured ? "Firestore onSnapshot Live" : "PostgreSQL Live Sync"}
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E8EE] bg-white shadow-sm dark:border-[#27323F] dark:bg-[#182028]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E4E8EE] bg-[#F8F9FA] text-xs uppercase text-[#5B6472] dark:border-[#27323F] dark:bg-[#0F1419] dark:text-[#9CA3AF]">
            <tr>
              <th className="px-5 py-3.5">#</th>
              <th className="px-5 py-3.5">{locale === "tr" ? "Yarışmacı" : "Player"}</th>
              <th className="px-5 py-3.5 text-right">Elo</th>
              <th className="px-5 py-3.5 text-right">{locale === "tr" ? "Oturum" : "Sessions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E8EE] dark:divide-[#27323F]">
            {entries.map((entry) => (
              <tr key={entry.uid} className="hover:bg-[#F8F9FA] dark:hover:bg-[#1F2933]">
                <td className="tabular-nums px-5 py-3.5 font-bold">
                  {entry.rank <= 3 ? ["🥇", "🥈", "🥉"][entry.rank - 1] : entry.rank}
                </td>
                <td className="px-5 py-3.5 font-medium">{entry.displayName}</td>
                <td className="tabular-nums px-5 py-3.5 text-right font-bold text-[#1D4ED8] dark:text-blue-400">
                  {entry.elo}
                </td>
                <td className="tabular-nums px-5 py-3.5 text-right text-[#5B6472] dark:text-[#9CA3AF]">
                  {entry.sessionsCompleted}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
