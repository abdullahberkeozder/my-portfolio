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
  const isSecond = place === 2;

  const shellClasses = isFirst
    ? "order-1 md:order-2 border-amber-400/70 bg-gradient-to-b from-amber-500/[0.11] via-[var(--bg-surface)] to-[var(--bg-surface)] shadow-[0_8px_30px_rgba(217,119,6,0.14)] dark:border-amber-400/45 dark:from-amber-500/[0.14] dark:shadow-[0_8px_32px_rgba(245,158,11,0.12)] md:pt-7 md:pb-6"
    : isSecond
      ? "order-2 md:order-1 border-[var(--border-hairline)] bg-gradient-to-b from-slate-400/[0.08] via-[var(--bg-surface)] to-[var(--bg-surface)] dark:from-slate-400/[0.10] md:pt-5 md:pb-5"
      : "order-3 md:order-3 border-[var(--border-hairline)] bg-gradient-to-b from-orange-500/[0.08] via-[var(--bg-surface)] to-[var(--bg-surface)] dark:from-orange-500/[0.10] md:pt-5 md:pb-5";

  const topStripClass = isFirst
    ? "bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500"
    : isSecond
      ? "bg-gradient-to-r from-slate-300 via-slate-200 to-slate-400 dark:from-slate-500 dark:via-slate-400 dark:to-slate-600"
      : "bg-gradient-to-r from-orange-400 via-amber-500 to-orange-600";

  const ringClass = isFirst
    ? "ring-4 ring-amber-400/40"
    : isSecond
      ? "ring-2 ring-slate-300/70 dark:ring-slate-500/60"
      : "ring-2 ring-orange-400/50 dark:ring-orange-500/40";

  return (
    <div
      className={`animate-zeka-pop relative overflow-hidden rounded-2xl border px-5 py-5 text-center transition-transform duration-200 hover:-translate-y-0.5 ${shellClasses}`}
    >
      <div className={`absolute inset-x-0 top-0 h-1.5 ${topStripClass}`} />

      {/* Rank / Crown Header */}
      <div className="mb-3 flex items-center justify-center">
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${getRankBadgeStyle(place)}`}
        >
          {isFirst ? (
            <Crown className="h-3.5 w-3.5 fill-amber-400 text-amber-600 dark:text-amber-300" />
          ) : (
            <Medal className="h-3 w-3" />
          )}
          #{place}
        </span>
      </div>

      {/* Avatar */}
      <div className="relative mx-auto inline-flex">
        <div className={`rounded-full ${ringClass}`}>
          <PlayerAvatar name={entry.displayName} size="lg" online />
        </div>
      </div>

      {/* Player Name & Tier */}
      <h3 className="mt-3 truncate text-base font-bold text-[var(--text-primary)]">
        {entry.displayName}
      </h3>
      <div className="mt-1.5 flex items-center justify-center">
        <EloTierBadge elo={entry.elo} locale={locale} />
      </div>

      {/* Big Elo Rating */}
      <div className="mt-4">
        <div
          className={`tabular-nums font-extrabold tracking-tight ${
            isFirst
              ? "text-4xl text-amber-600 dark:text-amber-400"
              : "text-3xl text-[var(--text-primary)]"
          }`}
        >
          {entry.elo}
        </div>
        <div className="mt-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Elo Rating
        </div>
      </div>

      {/* Sessions & Accuracy Footer */}
      <div className="mt-4 flex items-center justify-center gap-3 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)]">
        <span className="tabular-nums font-medium">
          {entry.sessionsCompleted} {locale === "tr" ? "oturum" : "sessions"}
        </span>
        <span className="text-[var(--border-strong)]">•</span>
        <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
          {Math.round(entry.accuracyPct)}% {locale === "tr" ? "isabet" : "acc"}
        </span>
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
    <div className="mx-auto max-w-[1040px] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-400/20 to-amber-600/10 text-amber-600 shadow-xs dark:border-amber-400/30 dark:text-amber-400">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {t.leaderboardTitle}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.leaderboardSub}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
            <Users className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span className="tabular-nums">{entries.length}</span>
            <span>{locale === "tr" ? "oyuncu" : "players"}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <Radio className="h-3.5 w-3.5" />
            {isFirebaseConfigured ? "Firestore onSnapshot Live" : "PostgreSQL Live Sync"}
          </span>
        </div>
      </div>

      {/* Top-3 Podium Showcase (Chess.com style: 2nd | 1st | 3rd) */}
      {showPodium && (
        <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-3 md:items-end">
          {second && <PodiumCard entry={second} place={2} locale={locale} />}
          {first && <PodiumCard entry={first} place={1} locale={locale} />}
          {third && <PodiumCard entry={third} place={3} locale={locale} />}
        </div>
      )}

      {/* Search & Tier Filter Toolbar */}
      <div className="surface-card flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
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
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-4 sm:px-5">
                      <div className="h-6 w-8 rounded-md bg-[var(--border-hairline)]" />
                    </td>
                    <td className="px-4 py-4 sm:px-5">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-[var(--border-hairline)]" />
                        <div className="h-4 w-32 rounded bg-[var(--border-hairline)]" />
                      </div>
                    </td>
                    <td className="hidden px-4 py-4 sm:table-cell sm:px-5">
                      <div className="h-2.5 w-full rounded-full bg-[var(--border-hairline)]" />
                    </td>
                    <td className="px-4 py-4 text-right sm:px-5">
                      <div className="ml-auto h-4 w-8 rounded bg-[var(--border-hairline)]" />
                    </td>
                    <td className="px-4 py-4 text-right sm:px-5">
                      <div className="ml-auto h-7 w-16 rounded-lg bg-[var(--border-hairline)]" />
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

                      {/* Elo Badge Pill */}
                      <td className="px-4 py-3.5 text-right sm:px-5">
                        <span
                          className={`inline-flex items-center rounded-lg border px-2.5 py-1 tabular-nums text-sm font-extrabold ${tier.bg}`}
                        >
                          {entry.elo}
                        </span>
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
