import { readFile } from "node:fs/promises";
import path from "node:path";

type SnapshotEntry = {
  file?: unknown;
};

type SnapshotManifest = {
  schemaVersion?: unknown;
  entries?: unknown;
};

const SNAPSHOT_SCHEMA = "dalpha-local-visual-snapshot-v1";

// The capture script writes here by default and the dev launcher starts the server from
// the same app directory, so the path is fixed local state rather than configuration.
// Nothing outside local development reaches this module: the caller and this function
// both return before it is resolved.
const SNAPSHOT_DIRECTORY = ".visual-snapshots/current";

export async function readLocalVisualSnapshot<T>(requestPath: string): Promise<T | null> {
  if (process.env.NODE_ENV !== "development") return null;

  const snapshotDirectory = path.resolve(SNAPSHOT_DIRECTORY);
  try {
    const manifest = JSON.parse(
      await readFile(path.join(snapshotDirectory, "manifest.json"), "utf8"),
    ) as SnapshotManifest;
    if (manifest.schemaVersion !== SNAPSHOT_SCHEMA || !isRecord(manifest.entries)) return null;

    const entry = (
      manifest.entries[requestPath]
      ?? Object.entries(manifest.entries).find(([candidate]) => snapshotKey(candidate) === snapshotKey(requestPath))?.[1]
    ) as SnapshotEntry | undefined;
    const file = typeof entry?.file === "string" ? entry.file : "";
    if (!file || path.basename(file) !== file || !file.endsWith(".json")) return null;

    const payloadPath = path.resolve(snapshotDirectory, file);
    if (path.dirname(payloadPath) !== snapshotDirectory) return null;
    return JSON.parse(await readFile(payloadPath, "utf8")) as T;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function snapshotKey(value: string): string {
  try {
    const url = new URL(value, "http://snapshot.local");
    url.searchParams.sort();
    return `${url.pathname}${url.search}`;
  } catch {
    return value;
  }
}
