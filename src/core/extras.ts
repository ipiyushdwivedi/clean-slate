import type { AppRow, Classified, DeviceSnapshot, Shell } from "./types.ts";

const MARK = "@@cleanslate:";
const SAFE_ID = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$|^android$/;

/* ------------------------------------------------------------------ */
/* Battery and storage                                                 */
/* ------------------------------------------------------------------ */

export interface Health {
  /** 0–100, or null when the e-reader didn't say. */
  battery: number | null;
  charging: boolean;
  /** Space left for books and apps, in MB. */
  freeMb: number | null;
  totalMb: number | null;
}

export const HEALTH_COMMAND = `echo ${MARK}battery; dumpsys battery 2>/dev/null; echo ${MARK}storage; df -k /sdcard 2>/dev/null`;

export function parseHealth(output: string): Health {
  const battery = output.split(MARK + "storage")[0];
  const storage = output.split(MARK + "storage")[1] ?? "";
  const level = battery.match(/^\s*level:\s*(\d+)/m);
  const scale = battery.match(/^\s*scale:\s*(\d+)/m);
  // status 2 is "charging", 5 is "full"; a plugged-in cable with either counts as charging.
  const status = Number(battery.match(/^\s*status:\s*(\d+)/m)?.[1] ?? 0);
  const powered = /^\s*(AC|USB|Wireless) powered:\s*true/im.test(battery);
  const pct = level ? Math.round((Number(level[1]) / Number(scale?.[1] ?? 100)) * 100) : null;
  // df -k: "Filesystem 1K-blocks Used Available Use% Mounted on", then one line of numbers.
  const row = storage.split("\n").map((l) => l.trim().split(/\s+/)).find((cols) => cols.length >= 4 && /^\d+$/.test(cols[1]));
  return {
    battery: pct !== null && pct >= 0 && pct <= 100 ? pct : null,
    charging: powered && (status === 2 || status === 5),
    freeMb: row ? Math.floor(Number(row[3]) / 1024) : null,
    totalMb: row ? Math.floor(Number(row[1]) / 1024) : null,
  };
}

export async function readHealth(shell: Shell): Promise<Health> {
  try {
    return parseHealth(await shell.run(HEALTH_COMMAND));
  } catch {
    return { battery: null, charging: false, freeMb: null, totalMb: null };
  }
}

/** "10.4 GB" or "640 MB". */
export function formatSize(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(mb >= 10240 ? 0 : 1)} GB` : `${Math.max(mb, 0)} MB`;
}

/* ------------------------------------------------------------------ */
/* E-ink settings                                                      */
/* ------------------------------------------------------------------ */

const ANIMATIONS = ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"];

export interface Tweaks {
  /** True when all three Android animation speeds are set to off. */
  animationsOff: boolean;
  /** How long the screen stays on without a touch, in ms. null if unknown. */
  sleepMs: number | null;
}

export const SLEEP_CHOICES = [
  { ms: 60_000, label: "1 minute" },
  { ms: 2 * 60_000, label: "2 minutes" },
  { ms: 5 * 60_000, label: "5 minutes" },
  { ms: 10 * 60_000, label: "10 minutes" },
  { ms: 15 * 60_000, label: "15 minutes" },
  { ms: 30 * 60_000, label: "30 minutes" },
  { ms: 60 * 60_000, label: "1 hour" },
];

export const TWEAKS_COMMAND = [...ANIMATIONS.map((k) => `settings get global ${k}`), "settings get system screen_off_timeout"].join("; ");

export function parseTweaks(output: string): Tweaks {
  const lines = output.split("\n").map((l) => l.trim()).filter(Boolean);
  // A setting nobody has changed reads "null", which means the normal speed.
  const animationsOff = lines.slice(0, 3).length === 3 && lines.slice(0, 3).every((v) => Number(v) === 0 && v !== "null");
  const sleep = Number(lines[3]);
  return { animationsOff, sleepMs: Number.isFinite(sleep) && sleep > 0 ? sleep : null };
}

export async function readTweaks(shell: Shell): Promise<Tweaks> {
  return parseTweaks(await shell.run(TWEAKS_COMMAND));
}

/** Off sets the three speeds to 0. On removes them, which puts back the e-reader's own default. */
export async function setAnimations(shell: Shell, off: boolean): Promise<void> {
  await shell.run(ANIMATIONS.map((k) => (off ? `settings put global ${k} 0` : `settings delete global ${k}`)).join("; "));
}

export async function setSleep(shell: Shell, ms: number): Promise<void> {
  if (!Number.isInteger(ms) || ms < 15_000 || ms > 24 * 3600_000) throw new Error("That isn't a sensible sleep time.");
  await shell.run(`settings put system screen_off_timeout ${ms}`);
}

export const describeSleep = (ms: number | null) =>
  ms === null ? "unknown" : SLEEP_CHOICES.find((c) => c.ms === ms)?.label ?? (ms % 60_000 === 0 ? `${ms / 60_000} minutes` : `${Math.round(ms / 1000)} seconds`);

/* ------------------------------------------------------------------ */
/* Books                                                               */
/* ------------------------------------------------------------------ */

export const BOOKS_FOLDER = "/sdcard/Books";

export const BOOK_TYPES = ["epub", "pdf", "mobi", "azw", "azw3", "fb2", "djvu", "cbz", "cbr", "txt", "rtf", "doc", "docx", "html", "htm", "chm"];

export interface Book {
  name: string;
  bytes: number;
}

/**
 * A file name that is safe to put on the e-reader: no folders, no hidden files, no control characters,
 * and short enough for its file system. Everything else, including spaces and accents, is kept.
 */
export function safeBookName(name: string): string {
  let clean = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "_").replace(/^[.\s]+/, "").trim();
  if (!clean) clean = "book";
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 ? clean.slice(dot) : "";
  const encoder = new TextEncoder();
  let stem = dot > 0 ? clean.slice(0, dot) : clean;
  while (encoder.encode(stem + ext).length > 200) stem = stem.slice(0, -1);
  return stem + ext;
}

/** Adds " (2)", " (3)"… so an existing book is never overwritten. Names on the e-reader ignore case. */
export function uniqueName(name: string, taken: string[]): string {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

export const isBook = (name: string) => BOOK_TYPES.includes(name.split(".").pop()?.toLowerCase() ?? "");

export const LIST_BOOKS_COMMAND = `mkdir -p ${BOOKS_FOLDER} 2>/dev/null; stat -c '%s|%n' ${BOOKS_FOLDER}/* 2>/dev/null; true`;

export function parseBooks(output: string): Book[] {
  return output
    .split("\n")
    .map((l) => l.replace(/\r$/, ""))
    .map((l) => l.match(/^(\d+)\|(.+)$/))
    .filter((m): m is RegExpMatchArray => !!m && m[2].startsWith(BOOKS_FOLDER + "/"))
    .map((m) => ({ name: m[2].slice(BOOKS_FOLDER.length + 1), bytes: Number(m[1]) }))
    .filter((b) => !b.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listBooks(shell: Shell): Promise<Book[]> {
  return parseBooks(await shell.run(LIST_BOOKS_COMMAND));
}

/** file:// address for the media scanner. Everything but plain letters is %-encoded, so it is safe inside quotes. */
const fileUri = (path: string) =>
  "file://" + path.split("/").map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())).join("/");

export interface SendResult {
  /** The file name as chosen on this computer. */
  file: string;
  /** The name it has on the e-reader. */
  name: string;
  ok: boolean;
  detail: string;
}

/** Copies one book into the Books folder and tells the e-reader's library it is there. */
export async function sendBook(
  shell: Shell,
  file: Blob & { name?: string },
  taken: string[],
  freeMb: number | null,
  onProgress?: (fraction: number) => void,
): Promise<SendResult> {
  const original = file.name ?? "book";
  if (!isBook(original)) {
    return { file: original, name: original, ok: false, detail: `Not a book file. Clean Slate sends ${BOOK_TYPES.slice(0, 8).join(", ")} and similar files.` };
  }
  if (file.size === 0) return { file: original, name: original, ok: false, detail: "This file is empty." };
  if (freeMb !== null && file.size / 1048576 > freeMb - 50) return { file: original, name: original, ok: false, detail: "The e-reader doesn't have enough free space." };
  const name = uniqueName(safeBookName(original), taken);
  const path = `${BOOKS_FOLDER}/${name}`;
  try {
    await shell.run(`mkdir -p ${BOOKS_FOLDER}`);
    await shell.push(path, file, onProgress);
    onProgress?.(1);
    await shell.run(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d '${fileUri(path)}' >/dev/null 2>&1`);
    return {
      file: original, name, ok: true,
      detail: name === original ? "Sent" : `A book with this name was already there, so it was saved as "${name}".`,
    };
  } catch (e) {
    return { file: original, name: original, ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/* ------------------------------------------------------------------ */
/* Screenshot                                                          */
/* ------------------------------------------------------------------ */

/** Takes a picture of what the e-reader shows right now. The temporary file is removed either way. */
export async function takeScreenshot(shell: Shell): Promise<Blob> {
  const remote = `/data/local/tmp/cleanslate-screen-${Date.now()}.png`;
  try {
    const out = await shell.run(`screencap -p ${remote} 2>&1; ls ${remote} 2>&1`);
    if (!out.includes(remote) || /No such file/i.test(out)) throw new Error("The e-reader couldn't take a screenshot.");
    const bytes = await shell.pull(remote);
    const png = bytes[0] === 0x89 && bytes[1] === 0x50;
    return new Blob([bytes as BlobPart], { type: png ? "image/png" : "image/svg+xml" });
  } finally {
    await shell.run(`rm -f ${remote}`).catch(() => undefined);
  }
}

/* ------------------------------------------------------------------ */
/* Saved cleanup lists                                                 */
/* ------------------------------------------------------------------ */

export interface SavedList {
  format: "clean-slate";
  version: 1;
  model: string;
  saved: string;
  hidden: string[];
}

/** Every package that is hidden right now, ready to save as a file. */
export function makeSavedList(snapshot: Pick<DeviceSnapshot, "maker" | "model">, lists: Pick<Classified, "hidden">, now = new Date()): SavedList {
  const hidden = lists.hidden.flatMap((row) => row.hiddenMembers ?? [row.id]);
  return {
    format: "clean-slate",
    version: 1,
    model: [snapshot.maker, snapshot.model].filter(Boolean).join(" "),
    saved: now.toISOString(),
    hidden: [...new Set(hidden)].sort(),
  };
}

export function parseSavedList(text: string): SavedList {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This isn't a Clean Slate list. Choose a file saved with \"Save this cleanup\".");
  }
  const d = data as Partial<SavedList>;
  if (d?.format !== "clean-slate" || !Array.isArray(d.hidden)) {
    throw new Error("This isn't a Clean Slate list. Choose a file saved with \"Save this cleanup\".");
  }
  return {
    format: "clean-slate",
    version: 1,
    model: typeof d.model === "string" ? d.model.slice(0, 80) : "",
    saved: typeof d.saved === "string" ? d.saved : "",
    hidden: d.hidden.filter((id): id is string => typeof id === "string" && SAFE_ID.test(id)),
  };
}

export interface ListMatch {
  /** Row ids to tick. */
  rows: string[];
  /** Whether any of them are "not recognised", which need the advanced switch. */
  needsAdvanced: boolean;
  /** Saved apps that are already hidden here. */
  alreadyHidden: number;
  /** Saved apps this e-reader doesn't have, or that are kept for safety here. */
  skipped: number;
}

/** Works out which rows on this e-reader a saved list asks to hide. Kept-for-safety apps are never ticked. */
export function matchSavedList(saved: SavedList, lists: Pick<Classified, "remove" | "optional" | "unknown" | "hidden">): ListMatch {
  const wanted = new Set(saved.hidden);
  const hits = (row: AppRow) => (row.members ?? [row.id]).some((id) => wanted.has(id));
  const pickable = [...lists.remove, ...lists.optional, ...lists.unknown];
  const rows = pickable.filter(hits);
  const covered = new Set(rows.flatMap((r) => r.members ?? [r.id]));
  const hiddenIds = new Set(lists.hidden.flatMap((r) => r.hiddenMembers ?? [r.id]));
  const alreadyHidden = saved.hidden.filter((id) => hiddenIds.has(id) && !covered.has(id)).length;
  return {
    rows: rows.map((r) => r.id),
    needsAdvanced: rows.some((r) => lists.unknown.includes(r)),
    alreadyHidden,
    skipped: saved.hidden.filter((id) => !covered.has(id) && !hiddenIds.has(id)).length,
  };
}
