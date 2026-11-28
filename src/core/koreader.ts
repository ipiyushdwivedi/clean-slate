// Backing up and restoring KOReader: its settings, reading history, statistics,
// and the highlights and notes it keeps for each book.
import type { Shell } from "./types.ts";
import { readZip, writeZip } from "./zip.ts";

const ROOT = "/sdcard/";
const MANIFEST = "clean-slate-koreader.json";
/** Anything bigger than this is not settings or notes; it is left out. */
const MAX_FILE = 50 * 1024 * 1024;
const MAX_TOTAL = 300 * 1024 * 1024;

/**
 * KOReader keeps its own data in /sdcard/koreader, and by default each book's highlights,
 * notes and reading position in a "<book>.sdr" folder beside the book.
 * `find` has to start at "/sdcard/" with the slash: /sdcard is a link, and find won't enter a link it starts on.
 */
export const KOREADER_LIST_COMMAND = [
  `find ${ROOT}koreader/ -type f -exec stat -c '%s|%n' {} + 2>/dev/null`,
  `find ${ROOT} -type d -name '*.sdr' 2>/dev/null | grep -v '^${ROOT}Android/' | grep -v '^${ROOT}koreader/' | while read -r d; do find "$d" -type f -exec stat -c '%s|%n' {} + 2>/dev/null; done`,
  "true",
].join("; ");

/** Parts of KOReader's folder that it rebuilds by itself or that came with the app. */
const SKIP = ["cache/", "ota/", "help/", "screenshots/", "clipboard/", "data/", "scripts/"];

/** Which files belong in a backup, by their path under /sdcard/. Also guards what a restore may write. */
export function belongsInBackup(path: string): boolean {
  if (!path || path.startsWith("/") || path.split("/").some((p) => p === ".." || p === "." || p === "")) return false;
  if (/[\u0000-\u001f]/.test(path)) return false;
  if (path.startsWith("Android/")) return false;
  // KOReader keeps the previous copy of a file as "<name>.old"; it rebuilds them, so they're left out everywhere.
  if (path.endsWith(".old")) return false;
  if (path.startsWith("koreader/")) {
    const inside = path.slice("koreader/".length);
    return !SKIP.some((s) => inside.startsWith(s));
  }
  // A book's own notes folder, e.g. "Books/Moby Dick.sdr/metadata.epub.lua".
  return path.split("/").slice(0, -1).some((part) => part.endsWith(".sdr"));
}

export interface BackupPlan {
  files: { path: string; bytes: number }[];
  bytes: number;
  /** Files left out because they were too big. */
  skipped: number;
  /** Whether KOReader's folder exists at all. */
  found: boolean;
}

export function planBackup(listing: string): BackupPlan {
  const plan: BackupPlan = { files: [], bytes: 0, skipped: 0, found: false };
  const seen = new Set<string>();
  for (const raw of listing.split("\n")) {
    const match = raw.replace(/\r$/, "").match(/^(\d+)\|(.+)$/);
    if (!match || !match[2].startsWith(ROOT)) continue;
    const path = match[2].slice(ROOT.length);
    if (path.startsWith("koreader/")) plan.found = true;
    if (seen.has(path) || !belongsInBackup(path)) continue;
    seen.add(path);
    const bytes = Number(match[1]);
    if (bytes > MAX_FILE || plan.bytes + bytes > MAX_TOTAL) {
      plan.skipped++;
      continue;
    }
    plan.files.push({ path, bytes });
    plan.bytes += bytes;
  }
  plan.files.sort((a, b) => a.path.localeCompare(b.path));
  return plan;
}

export async function readBackupPlan(shell: Shell): Promise<BackupPlan> {
  return planBackup(await shell.run(KOREADER_LIST_COMMAND));
}

/** Copies every file in the plan off the e-reader and packs them into one zip. */
export async function makeBackup(
  shell: Shell,
  plan: BackupPlan,
  model: string,
  onProgress?: (done: number, total: number) => void,
  now = new Date(),
): Promise<Blob> {
  const entries = [];
  for (const [i, file] of plan.files.entries()) {
    entries.push({ path: file.path, data: await shell.pull(ROOT + file.path) });
    onProgress?.(i + 1, plan.files.length);
  }
  const manifest = { format: "clean-slate-koreader", version: 1, model, created: now.toISOString(), files: entries.length };
  entries.unshift({ path: MANIFEST, data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
  return writeZip(entries, now);
}

export interface RestoreResult {
  restored: number;
  failed: string[];
}

export interface OpenedBackup {
  model: string;
  created: string;
  entries: { path: string; data: Uint8Array }[];
}

/** Reads a backup made by Clean Slate. Only files that a backup could contain are kept. */
export async function openBackup(file: Blob): Promise<OpenedBackup> {
  let all;
  try {
    all = await readZip(file);
  } catch {
    throw new Error("This isn't a KOReader backup. Choose a .zip file saved with \"Back up KOReader\".");
  }
  const manifest = all.find((e) => e.path === MANIFEST);
  if (!manifest) throw new Error("This zip wasn't made by Clean Slate's KOReader backup, so it isn't restored.");
  let info: { model?: unknown; created?: unknown };
  try {
    info = JSON.parse(new TextDecoder().decode(manifest.data));
  } catch {
    info = {};
  }
  return {
    model: typeof info.model === "string" ? info.model.slice(0, 80) : "",
    created: typeof info.created === "string" ? info.created : "",
    entries: all.filter((e) => e.path !== MANIFEST && belongsInBackup(e.path)),
  };
}

const quote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;

/**
 * Puts a backup's files back. KOReader is closed first, because it saves its settings when it
 * closes and would overwrite what was just restored.
 */
export async function restoreBackup(
  shell: Shell,
  backup: OpenedBackup,
  koreaderIds: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<RestoreResult> {
  for (const id of koreaderIds) {
    if (/^[\w.]+$/.test(id)) await shell.run(`am force-stop ${id}`);
  }
  const folders = [...new Set(backup.entries.map((e) => e.path.split("/").slice(0, -1).join("/")).filter(Boolean))];
  if (folders.length) await shell.run(folders.map((f) => `mkdir -p ${quote(ROOT + f)}`).join("; "));
  const result: RestoreResult = { restored: 0, failed: [] };
  for (const [i, entry] of backup.entries.entries()) {
    try {
      await shell.push(ROOT + entry.path, new Blob([entry.data as BlobPart]));
      result.restored++;
    } catch {
      result.failed.push(entry.path);
    }
    onProgress?.(i + 1, backup.entries.length);
  }
  return result;
}
