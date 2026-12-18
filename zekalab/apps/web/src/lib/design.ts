import type { CognitiveCategory, Locale } from "@zekalab/shared";

export interface EloTier {
  labelTr: string;
  labelEn: string;
  shortCode: string;
  color: string;
  bg: string;
}

export function getEloTier(elo: number): EloTier {
  if (elo >= 1520) {
    return {
      labelTr: "Büyükusta",
      labelEn: "Grandmaster",
      shortCode: "GM",
      color: "#D97706",
      bg: "bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300",
    };
  }
  if (elo >= 1440) {
    return {
      labelTr: "Usta",
      labelEn: "Master",
      shortCode: "FM",
      color: "#7C3AED",
      bg: "bg-violet-500/15 text-violet-700 border-violet-500/30 dark:text-violet-300",
    };
  }
  if (elo >= 1340) {
    return {
      labelTr: "Aday Usta",
      labelEn: "Candidate",
      shortCode: "CM",
      color: "#1D4ED8",
      bg: "bg-blue-500/15 text-blue-700 border-blue-500/30 dark:text-blue-300",
    };
  }
  return {
    labelTr: "Yarışmacı",
    labelEn: "Challenger",
    shortCode: "CL",
    color: "#0D9488",
    bg: "bg-teal-500/15 text-teal-700 border-teal-500/30 dark:text-teal-300",
  };
}

export function getInitials(name: string): string {
  return name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function getCategoryColor(cat: CognitiveCategory): string {
  switch (cat) {
    case "logic":
      return "#2563EB";
    case "numeric":
      return "#0D9488";
    case "verbal":
      return "#D97706";
    case "spatial":
      return "#E11D48";
  }
}

export const AVATAR_GRADIENTS = [
  "from-blue-600 to-indigo-600",
  "from-emerald-500 to-teal-600",
  "from-amber-500 to-orange-600",
  "from-rose-500 to-pink-600",
  "from-violet-600 to-purple-600",
  "from-cyan-500 to-blue-600",
];

export function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

export function getLocaleLabel(locale: Locale, tr: string, en: string): string {
  return locale === "tr" ? tr : en;
}
