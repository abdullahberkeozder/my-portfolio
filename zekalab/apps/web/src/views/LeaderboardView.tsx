import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Crown,
  Medal,
  Radio,
  Search,
  Trophy,
  Users,
  X,
} from "lucide-react";
import type { LeaderboardEntry, Locale, UserRole } from "@zekalab/shared";
import { api } from "../lib/api";
import { isFirebaseConfigured, subscribeLiveLeaderboard } from "../lib/firebase";
import { getEloTier } from "../lib/design";
import { UI_TEXT } from "../lib/i18n";
import { EloTierBadge, PlayerAvatar } from "../components/UiPrimitives";

type TierFilter = "ALL" | "GM" | "FM" | "CM" | "CL";

const TIER_FILTERS: Array<{ id: TierFilter; labelTr: string; labelEn: string; activeClass: string }> = [
  {
    id: "ALL",
    labelTr: "Tümü",
    labelEn: "All",
    activeClass:
      "border-[#19232D] bg-[#19232D] text-white dark:border-white dark:bg-white dark:text-[#08090A]",
  },
  {
    id: "GM",
    labelTr: "GM",
    labelEn: "GM",
    activeClass:
      "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:border-amber-400/50 dark:text-amber-300",
  },
  {
    id: "FM",
    labelTr: "FM",
    labelEn: "FM",
    activeClass:
      "border-violet-500/50 bg-violet-500/15 text-violet-800 dark:border-violet-400/50 dark:text-violet-300",
  },
  {
    id: "CM",
    labelTr: "CM",
    labelEn: "CM",
    activeClass:
      "border-blue-500/50 bg-blue-500/15 text-blue-800 dark:border-blue-400/50 dark:text-blue-300",
  },
  {
    id: "CL",
    labelTr: "CL",
    labelEn: "CL",
    activeClass:
      "border-teal-500/50 bg-teal-500/15 text-teal-800 dark:border-teal-400/50 dark:text-teal-300",
  },
];

function getAccuracyBarColor(pct: number): string {
  if (pct >= 80) return "bg-[#29CC57]";
  if (pct >= 65) return "bg-blue-500";
  return "bg-amber-500";
}

function getRankBadgeStyle(rank: number): string {
  if (rank === 1) {
    return "border-amber-400/60 bg-amber-400/20 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-300";
  }
  if (rank === 2) {
    return "border-slate-300 bg-slate-200/70 text-slate-700 dark:border-slate-600 dark:bg-slate-700/60 dark:text-slate-200";
  }
  if (rank === 3) {
    return "border-orange-300 bg-orange-100 text-orange-800 dark:border-orange-500/40 dark:bg-orange-500/20 dark:text-orange-300";
  }
  return "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]";
}

const PodiumCard: React.FC<{
  entry: LeaderboardEntry;
  place: 1 | 2 | 3;
  locale: Locale;
}> = ({ entry, place, locale }) => {
  const isFirst = place === 1;

  return (
    <div
      className={`surface-card relative px-5 py-6 text-center ${
        isFirst
          ? "order-1 border-amber-500/40 md:order-2 md:py-7"
          : place === 2
            ? "order-2 md:order-1"
            : "order-3"
      }`}
    >
      <div className="mb-3 flex items-center justify-center gap-1 text-xs font-medium text-[var(--text-muted)]">
        {isFirst && <Crown className="h-3.5 w-3.5 text-amber-500" />}
        <span className="tabular-nums">#{place}</span>
      </div>

      <div className="mx-auto inline-flex">
        <PlayerAvatar name={entry.displayName} size="lg" />
      </div>

      <h3 className="mt-3 truncate text-sm font-semibold text-[var(--text-primary)]">
        {entry.displayName}
      </h3>
      <div className="mt-2 tabular-nums text-3xl font-bold tracking-tight text-[var(--text-primary)]">
        {entry.elo}
      </div>
      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
        {entry.sessionsCompleted} {locale === "tr" ? "oturum" : "sessions"} ·{" "}
        {Math.round(entry.accuracyPct)}% {locale === "tr" ? "isabet" : "acc"}
      </div>
    </div>
  );
};

export const LeaderboardView: React.FC<{ role: UserRole; locale: Locale }> = ({ role, locale }) => {
  const t = UI_TEXT[locale];
  const [liveEntries, setLiveEntries] = useState<LeaderboardEntry[] | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<TierFilter>("ALL");

  const { data, isLoading } = useQuery({
    queryKey: ["leaderboard", role],
    queryFn: () => api.getLeaderboard(role),
    refetchInterval: isFirebaseConfigured ? false : 10_000,
  });

  useEffect(() => {
    return subscribeLiveLeaderboard("all_time", (entries) => setLiveEntries(entries));
  }, []);

  const entries = useMemo(() => liveEntries ?? data?.entries ?? [], [liveEntries, data?.entries]);

  const tierCounts = useMemo(() => {
    const counts: Record<TierFilter, number> = {
      ALL: entries.length,
      GM: 0,
      FM: 0,
      CM: 0,
      CL: 0,
    };
    for (const entry of entries) {
      const code = getEloTier(entry.elo).shortCode as Exclude<TierFilter, "ALL">;
      if (code in counts) counts[code] += 1;
    }
    return counts;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (tierFilter !== "ALL" && getEloTier(entry.elo).shortCode !== tierFilter) {
        return false;
      }
      if (q && !entry.displayName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [entries, searchQuery, tierFilter]);

  const showPodium = tierFilter === "ALL" && !searchQuery.trim() && entries.length > 0;
  const podiumEntries = showPodium ? entries.slice(0, 3) : [];
  const first = podiumEntries[0];
  const second = podiumEntries[1];
  const third = podiumEntries[2];

  const hasActiveFilters = tierFilter !== "ALL" || searchQuery.trim().length > 0;

  return (
    <div className="mx-auto max-w-[1000px] space-y-7">
      {/* Calm Header (no AI-slop icon box or extra player pill) */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t.leaderboardTitle}
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">{t.leaderboardSub}</p>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
          <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
          {isFirebaseConfigured ? "Firestore Live" : "PostgreSQL Live Sync"}
        </span>
      </header>

      {/* Top-3 Podium Showcase (Chess.com style: 2nd | 1st | 3rd) */}
      {showPodium && (
        <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-3 md:items-end">
          {second && <PodiumCard entry={second} place={2} locale={locale} />}
          {first && <PodiumCard entry={first} place={1} locale={locale} />}
          {third && <PodiumCard entry={third} place={3} locale={locale} />}
        </div>
      )}

      {/* Calm Search & Tier Filter Bar (directly on canvas) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={locale === "tr" ? "Oyuncu ara..." : "Search players..."}
            aria-label={locale === "tr" ? "Oyuncu ara" : "Search players"}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] py-2 pl-9 pr-8 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 dark:focus:border-[#29CC57] dark:focus:ring-[#29CC57]/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label={locale === "tr" ? "Aramayı temizle" : "Clear search"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-[var(--text-muted)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={locale === "tr" ? "Lig filtresi" : "Tier filter"}>
          {TIER_FILTERS.map((chip) => {
            const active = tierFilter === chip.id;
            const count = tierCounts[chip.id];
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTierFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold transition ${
                  active
                    ? chip.activeClass
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{locale === "tr" ? chip.labelTr : chip.labelEn}</span>
                <span
                  className={`tabular-nums rounded px-1 py-0.5 text-[10px] leading-none ${
                    active
                      ? "bg-black/10 dark:bg-white/15"
                      : "bg-[var(--bg-surface-elevated)] text-[var(--text-muted)]"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Standings Table */}
      <div className="surface-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th className="w-16 px-4 py-3.5 sm:px-5">#</th>
                <th className="px-4 py-3.5 sm:px-5">{locale === "tr" ? "Yarışmacı" : "Player"}</th>
                <th className="hidden w-48 px-4 py-3.5 sm:table-cell sm:px-5">
                  {locale === "tr" ? "Doğruluk" : "Accuracy"}
                </th>
                <th className="w-28 px-4 py-3.5 text-right sm:px-5">
                  {locale === "tr" ? "Oturum" : "Sessions"}
                </th>
                <th className="w-32 px-4 py-3.5 text-right sm:px-5">Elo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {isLoading && entries.length === 0 ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-4 sm:px-5">
                      <div className="skeleton-shimmer h-6 w-8 rounded-md" />
                    </td>
                    <td className="px-4 py-4 sm:px-5">
                      <div className="flex items-center gap-3">
                        <div className="skeleton-shimmer h-8 w-8 rounded-full" />
                        <div className="skeleton-shimmer h-4 w-32 rounded" />
                      </div>
                    </td>
                    <td className="hidden px-4 py-4 sm:table-cell sm:px-5">
                      <div className="skeleton-shimmer h-2.5 w-full rounded-full" />
                    </td>
                    <td className="px-4 py-4 text-right sm:px-5">
                      <div className="skeleton-shimmer ml-auto h-4 w-8 rounded" />
                    </td>
                    <td className="px-4 py-4 text-right sm:px-5">
                      <div className="skeleton-shimmer ml-auto h-7 w-16 rounded-lg" />
                    </td>
                  </tr>
                ))
              ) : filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center">
                    <p className="text-sm font-medium text-[var(--text-secondary)]">
                      {hasActiveFilters
                        ? locale === "tr"
                          ? "Filtreye uygun yarışmacı bulunamadı."
                          : "No players match the current filter."
                        : locale === "tr"
                          ? "Henüz sıralama verisi bulunmuyor."
                          : "No leaderboard entries yet."}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setTierFilter("ALL");
                        }}
                        className="btn-tactile btn-surface mt-3 px-3.5 py-1.5 text-xs"
                      >
                        {locale === "tr" ? "Filtreleri Temizle" : "Reset Filters"}
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => {
                  const tier = getEloTier(entry.elo);
                  const accuracy = Math.max(0, Math.min(100, Math.round(entry.accuracyPct)));
                  const isTop3 = entry.rank <= 3;

                  return (
                    <tr
                      key={entry.uid}
                      className={`group transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03] ${
                        entry.rank === 1 ? "bg-amber-500/[0.04] dark:bg-amber-500/[0.05]" : ""
                      }`}
                    >
                      {/* Rank Column */}
                      <td className="px-4 py-3.5 sm:px-5">
                        <span
                          className={`inline-flex h-7 min-w-[2rem] items-center justify-center gap-1 rounded-lg border px-1.5 tabular-nums text-xs font-bold ${getRankBadgeStyle(entry.rank)}`}
                        >
                          {entry.rank === 1 && <Crown className="h-3 w-3 fill-amber-400" />}
                          {entry.rank}
                        </span>
                      </td>

                      {/* Player Avatar + Name + Tier */}
                      <td className="px-4 py-3.5 sm:px-5">
                        <div className="flex items-center gap-3">
                          <PlayerAvatar name={entry.displayName} size="sm" online={isTop3} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-semibold text-[var(--text-primary)]">
                                {entry.displayName}
                              </span>
                              <EloTierBadge elo={entry.elo} locale={locale} compact />
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Accuracy Progress Bar */}
                      <td className="hidden px-4 py-3.5 sm:table-cell sm:px-5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.09]">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${getAccuracyBarColor(accuracy)}`}
                              style={{ width: `${accuracy}%` }}
                            />
                          </div>
                          <span className="tabular-nums w-9 text-right text-xs font-semibold text-[var(--text-secondary)]">
                            {accuracy}%
                          </span>
                        </div>
                      </td>

                      {/* Sessions Count */}
                      <td className="tabular-nums px-4 py-3.5 text-right font-medium text-[var(--text-secondary)] sm:px-5">
                        {entry.sessionsCompleted}
                      </td>

                      {/* Calm Tabular Elo */}
                      <td className="tabular-nums px-4 py-3.5 text-right text-sm font-bold text-[var(--text-primary)] sm:px-5">
                        {entry.elo}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
