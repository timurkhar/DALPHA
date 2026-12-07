import {
  arrayValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";
import {
  cleanPublicBrainNarrative,
  MACHINE_READ_FALLBACK,
} from "@/lib/public-brain-text";

export type JournalReadKind = "interpreted" | "watch" | "context" | "quiet" | "unavailable";

export interface JournalReadPresentation {
  actors: string[];
  boundary: string;
  change: string;
  eyebrow: string;
  interpreted: boolean;
  kind: JournalReadKind;
  statusLabel: string;
  summary: string;
  title: string;
}

export function journalTimeline(entries: JsonObject[]) {
  const groups: { kind: "entry" | "quiet" | "unavailable"; entries: JsonObject[] }[] = [];
  for (const entry of entries) {
    const read = journalReadPresentation(entry);
    const kind = read.kind === "quiet" || read.kind === "unavailable" ? read.kind : "entry";
    const previous = groups.at(-1);
    if (kind !== "entry" && previous?.kind === kind) previous.entries.push(entry);
    else groups.push({ kind, entries: [entry] });
  }
  return groups;
}

/**
 * Turn the existing public journal DTO into reader-facing copy.
 *
 * This is deliberately presentation-only. It does not promote evidence,
 * infer a canonical narrative, or call another service. When a stored Brain
 * interpretation is unavailable, the copy states exactly what the existing
 * counts, objects, actors, stages, and relationship observations establish.
 */
export function journalReadPresentation(entry: JsonObject): JournalReadPresentation {
  const interpretation = objectValue(entry.interpretation);
  const entities = arrayValue(entry.entities);
  const observations = arrayValue(entry.observations).filter((observation) => {
    const summary = cleanPublicBrainNarrative(textValue(observation.summary));
    return summary && summary !== MACHINE_READ_FALLBACK;
  });
  const handles = arrayValue(entry.handles);
  const narrative = cleanPublicBrainNarrative(
    textValue(interpretation.summary, textValue(entry.summary)),
  );
  const interpreted = Boolean(
    narrative
    && narrative !== MACHINE_READ_FALLBACK
    && !isMachineNoChangeNarrative(narrative),
  );
  const actors = unique(
    handles
      .filter((handle) => textValue(handle.role).toLowerCase() === "source")
      .map((handle) => `@${textValue(handle.handle)}`)
      .filter((handle) => handle !== "@"),
  );
  const changeFromPrior = meaningfulChange(interpretation.changeFromPrior)
    ? cleanPublicBrainNarrative(textValue(interpretation.changeFromPrior))
    : "";

  if (interpreted) {
    const title = headlineFromNarrative(narrative);
    return {
      actors,
      boundary: "",
      change: changeFromPrior,
      eyebrow: "New posts",
      interpreted: true,
      kind: "interpreted",
      statusLabel: "Interpreted",
      summary: narrative,
      title,
    };
  }

  const factualEntities = entities.filter((entity) => {
    const summary = cleanPublicBrainNarrative(textValue(entity.summary));
    return summary && summary !== MACHINE_READ_FALLBACK && !/^Machine-extracted token mention:/i.test(summary);
  });
  if (factualEntities.length) {
    return {
      actors, boundary: "", change: changeFromPrior, eyebrow: "Source observation",
      interpreted: false, kind: "context", statusLabel: "Observed",
      title: journalEntityName(factualEntities[0]) || "Source observation",
      summary: cleanPublicBrainNarrative(textValue(factualEntities[0].summary)),
    };
  }

  if (observations.length) {
    return {
      actors, boundary: "", change: changeFromPrior, eyebrow: "Source observation",
      interpreted: false, kind: "context", statusLabel: "Observed",
      title: humanizeJournalObservation(textValue(observations[0].summary)),
      summary: "",
    };
  }

  const rawSummary = textValue(interpretation.summary, textValue(entry.summary));
  const knownQuiet = /no reducer provider call was admitted|fresh semantic pass found no material|no evidence-backed canonical change/i.test(rawSummary);
  return {
    actors, boundary: "", change: "", eyebrow: "Monitoring record",
    interpreted: false, kind: knownQuiet ? "quiet" : "unavailable",
    statusLabel: knownQuiet ? "No material update" : "Read unavailable",
    summary: "",
    title: knownQuiet ? "No material update was recorded" : "No readable interpretation is available",
  };

}

export function humanizeJournalObservation(value: string) {
  return cleanPublicBrainNarrative(value)
    .replace(/\bREPLIES_TO\b/g, "replied to")
    .replace(/\bMENTIONED\b/g, "mentioned")
    .replace(/\bQUOTED\b/g, "quoted")
    .replace(/\bRETWEETED\b/g, "reposted")
    .replace(/\bPOSTED\b/g, "posted")
    .replace(/\bRECOMMENDS\b/g, "recommended")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function journalEntityName(entity: JsonObject) {
  const object = objectValue(entity.object);
  return cleanEntityName(textValue(entity.title, textValue(object.displayName)));
}

export function journalObservationLabel(value: string) {
  return /\b(REPLIES_TO|MENTIONED|QUOTED|RETWEETED)\b/i.test(value)
    ? "Relationship"
    : "Context";
}

function cleanEntityName(value: string) {
  return value
    .replace(/\s+·\s+(?:neutral|positive|negative|cautious|mixed|unknown)\s*$/i, "")
    .trim();
}

function headlineFromNarrative(value: string) {
  const sentence = value.match(/^(.{1,150}?[.!?])(?:\s|$)/)?.[1] ?? value;
  return truncate(sentence, 154);
}

function meaningfulChange(value: unknown) {
  const text = textValue(value).trim().toLowerCase();
  return Boolean(
    text
      && !text.startsWith("not compared")
      && text !== "no prior context"
      && !text.includes("narrative reducer handles")
      && !text.startsWith("no separate material transition")
      && cleanPublicBrainNarrative(text) !== MACHINE_READ_FALLBACK,
  );
}

function isMachineNoChangeNarrative(value: string) {
  return /^no evidence-backed canonical change/i.test(value);
}

function truncate(value: string, maxLength: number) {
  const clean = value.trim();
  return clean.length <= maxLength
    ? clean
    : `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function unique(values: string[]) {
  return Array.from(new Set(values));
}
