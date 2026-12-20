const MACHINE_READ_MARKERS = [
  /no reducer provider call was admitted/i,
  /fresh semantic pass found no material/i,
  /completed this evidence window without a readable synthesis/i,
  /\[machine facts?\]/i,
  /deterministic normalized cohort/i,
  /\bnarrativereduce\b/i,
  /\bfreshfactextraction\b/i,
  /\b(?:stance|intent|narrative meaning)\b[^.]*\breserved for\b/i,
  /^\s*\d{4}-\d{2}-\d{2}T\S+\s*->\s*\d{4}-\d{2}-\d{2}T\S+\s*:/i,
];

export const MACHINE_READ_FALLBACK =
  "Evidence was retained for this window, but no public narrative interpretation was produced.";

export function cleanPublicBrainNarrative(value: string) {
  const cleaned = value
    .replace(/https?:\/\/t\.co\/\S+/gi, "")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!cleaned) return "";
  return MACHINE_READ_MARKERS.some((marker) => marker.test(cleaned))
    ? MACHINE_READ_FALLBACK
    : cleaned;
}
