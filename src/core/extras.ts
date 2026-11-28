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
  /** Where it is inside the Books folder, e.g. "Comics/Saga 01.cbz". */
  name: string;
  bytes: number;
  /** The file's own name, and the folder it's in ("" for the Books folder itself). */
  file: string;
  folder: string;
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

// Files only: KOReader keeps a "<book>.sdr" folder of notes beside each book.
/** Books may sit in folders (the Boox C69 keeps them in Books/AI, Books/Comics…), so look three folders deep. */
export const LIST_BOOKS_COMMAND = `mkdir -p ${BOOKS_FOLDER} 2>/dev/null; find ${BOOKS_FOLDER}/ -maxdepth 4 -type f -exec stat -c '%s|%n' {} + 2>/dev/null; true`;

/** A path inside the Books folder that is safe to act on: no climbing out, no hidden parts, no KOReader notes folders. */
export function isBookPath(path: string): boolean {
  const parts = path.split("/");
  return parts.length <= 4 && parts.every((p) => p && p !== "." && p !== ".." && !p.startsWith(".") && !/[\u0000-\u001f]/.test(p)) &&
    !parts.slice(0, -1).some((p) => p.endsWith(".sdr"));
}

export function parseBooks(output: string): Book[] {
  const books: Book[] = [];
  for (const line of output.split("\n")) {
    const m = line.replace(/\r$/, "").match(/^(\d+)\|(.+)$/);
    if (!m || !m[2].startsWith(BOOKS_FOLDER + "/")) continue;
    const name = m[2].slice(BOOKS_FOLDER.length + 1).replace(/^\/+/, "");
    if (!isBookPath(name)) continue;
    const parts = name.split("/");
    books.push({ name, bytes: Number(m[1]), file: parts[parts.length - 1], folder: parts.slice(0, -1).join("/") });
  }
  return books.sort((a, b) => a.folder.localeCompare(b.folder) || a.file.localeCompare(b.file));
}

export async function listBooks(shell: Shell): Promise<Book[]> {
  return parseBooks(await shell.run(LIST_BOOKS_COMMAND));
}

/** file:// address for the media scanner. Everything but plain letters is %-encoded, so it is safe inside quotes. */
export const fileUri = (path: string) =>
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

/** Puts any text inside single quotes for the e-reader's shell. */
export const shellQuote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;

/** Deletes one book from the Books folder and tells the library it's gone. */
export async function deleteBook(shell: Shell, name: string): Promise<SendResult> {
  const notHere = { file: name, name, ok: false, detail: "That isn't a book in the Books folder." };
  if (!name || !isBookPath(name)) return notHere;
  const path = `${BOOKS_FOLDER}/${name}`;
  try {
    // Only delete something the listing actually shows, so a stale or made-up name never reads as "Deleted".
    if (!(await listBooks(shell)).some((b) => b.name === name)) return notHere;
    await shell.run(`rm -f ${shellQuote(path)}`);
    await shell.run(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d '${fileUri(path)}' >/dev/null 2>&1`);
    const gone = !(await listBooks(shell)).some((b) => b.name === name);
    return { file: name, name, ok: gone, detail: gone ? "Deleted" : "The e-reader didn't delete it." };
  } catch (e) {
    return { file: name, name, ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/* ------------------------------------------------------------------ */
/* Clock                                                               */
/* ------------------------------------------------------------------ */

export interface Clock {
  /** What the e-reader thinks the time is, as a normal timestamp. */
  deviceMs: number;
  /** How far the e-reader is off from this computer. Positive means it's ahead. */
  driftMs: number;
  /** The e-reader's offset from UTC, in minutes. */
  offsetMin: number;
  zone: string;
  automatic: boolean;
}

export const CLOCK_COMMAND = "date +%s%z; getprop persist.sys.timezone; settings get global auto_time";

export function parseClock(output: string, nowMs: number): Clock | null {
  const lines = output.split("\n").map((l) => l.trim());
  const m = lines[0]?.match(/^(\d+)([+-])(\d\d)(\d\d)$/);
  if (!m) return null;
  const deviceMs = Number(m[1]) * 1000;
  return {
    deviceMs,
    driftMs: deviceMs - nowMs,
    offsetMin: (m[2] === "-" ? -1 : 1) * (Number(m[3]) * 60 + Number(m[4])),
    zone: lines[1] ?? "",
    automatic: lines[2] === "1",
  };
}

export async function readClock(shell: Shell): Promise<Clock | null> {
  try {
    const before = Date.now();
    const out = await shell.run(CLOCK_COMMAND);
    return parseClock(out, (before + Date.now()) / 2);
  } catch {
    return null;
  }
}

export interface ClockProblem {
  /** More than five minutes out. */
  wrongTime: boolean;
  /** Set to a different time zone from this computer. */
  wrongZone: boolean;
  /** The e-reader's idea of the date and time, written as it would show it. */
  shows: string;
}

/** `computerOffsetMin` is this computer's offset from UTC in minutes (east is positive). */
export function clockProblem(clock: Clock | null, computerOffsetMin: number): ClockProblem | null {
  if (!clock) return null;
  const wrongTime = Math.abs(clock.driftMs) > 5 * 60_000;
  const wrongZone = clock.offsetMin !== computerOffsetMin;
  if (!wrongTime && !wrongZone) return null;
  const shows = new Date(clock.deviceMs + clock.offsetMin * 60_000).toLocaleString("en-GB", {
    timeZone: "UTC", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  return { wrongTime, wrongZone, shows };
}

/** "4 years", "3 days", "2 hours" — how far off, in the biggest unit that fits. */
export function describeDrift(ms: number): string {
  const abs = Math.abs(ms);
  const units: [number, string][] = [[365.25 * 86400_000, "year"], [30.44 * 86400_000, "month"], [86400_000, "day"], [3600_000, "hour"], [60_000, "minute"]];
  for (const [size, word] of units) {
    const n = Math.floor(abs / size);
    if (n >= 1) return `${n} ${word}${n === 1 ? "" : "s"}`;
  }
  return "less than a minute";
}

export async function openDateSettings(shell: Shell): Promise<void> {
  await shell.run("am start -a android.settings.DATE_SETTINGS >/dev/null 2>&1");
}

/* ------------------------------------------------------------------ */
/* Typing and remote control                                           */
/* ------------------------------------------------------------------ */

/** Android's typing command only knows plain keyboard characters. */
export function untypeable(text: string): string[] {
  return [...new Set([...text].filter((c) => c !== "\n" && (c < " " || c > "~")))];
}

/**
 * Turns text into typing commands. Lines become separate pieces with Enter between them;
 * spaces are written "%s", which is how Android's typing command expects them.
 */
export function typeCommands(text: string, pressEnter = false): string[] {
  const bad = untypeable(text);
  if (bad.length) throw new Error(`The e-reader can't be sent ${bad.slice(0, 5).map((c) => `"${c}"`).join(", ")} this way. Type ${bad.length === 1 ? "it" : "them"} on the e-reader itself.`);
  const commands: string[] = [];
  text.split("\n").forEach((line, i) => {
    if (i > 0) commands.push("input keyevent 66");
    for (let at = 0; at < line.length; at += 80) {
      commands.push(`input text ${shellQuote(line.slice(at, at + 80).replace(/ /g, "%s"))}`);
    }
  });
  if (pressEnter) commands.push("input keyevent 66");
  return commands;
}

/** Keyboards that take typed letters as they are. Others, such as Onyx's Kime, compose words and reorder spaces. */
export const isPlainKeyboard = (id: string) => /latin/i.test(id);

/**
 * Which keyboard to borrow while typing: none if the current one is plain, otherwise the first plain keyboard
 * the e-reader has enabled. Takes the output of
 * "settings get secure default_input_method; echo @@; ime list -s".
 */
export function pickTypingKeyboard(output: string): { current: string; borrow: string | null } {
  const [head, list = ""] = output.replace(/\r/g, "").split("@@");
  const current = head.trim();
  // Only a well-formed keyboard id is ever put back into a command.
  if (!/^[\w.]+\/[\w.$]+$/.test(current) || isPlainKeyboard(current)) return { current, borrow: null };
  const borrow = list.split("\n").map((l) => l.trim()).find((id) => /^[\w.]+\/[\w.$]+$/.test(id) && isPlainKeyboard(id)) ?? null;
  return { current, borrow };
}

/**
 * Types text into whatever box is selected on the e-reader. If its keyboard composes words (and would scramble
 * the text), a plain keyboard is used just for the typing and the e-reader's own is put back straight after.
 */
export async function typeText(shell: Shell, text: string, pressEnter = false): Promise<void> {
  const { current, borrow } = pickTypingKeyboard(await shell.run("settings get secure default_input_method; echo @@; ime list -s"));
  if (borrow) {
    await shell.run(`ime set ${borrow} >/dev/null 2>&1`);
    await new Promise((r) => setTimeout(r, 700));
  }
  try {
    for (const command of typeCommands(text, pressEnter)) await shell.run(command);
  } finally {
    if (borrow) {
      await new Promise((r) => setTimeout(r, 500));
      await shell.run(`ime set ${current} >/dev/null 2>&1`);
    }
  }
}

export const KEYS = { back: 4, home: 3, enter: 66, delete: 67, wake: 224, menu: 82 } as const;

export async function pressKey(shell: Shell, key: keyof typeof KEYS): Promise<void> {
  await shell.run(`input keyevent ${KEYS[key]}`);
}

const point = (n: number) => {
  if (!Number.isFinite(n) || n < 0 || n > 20000) throw new Error("That point is off the screen.");
  return Math.round(n);
};

export async function tap(shell: Shell, x: number, y: number): Promise<void> {
  await shell.run(`input tap ${point(x)} ${point(y)}`);
}

export async function swipe(shell: Shell, x1: number, y1: number, x2: number, y2: number, ms = 300): Promise<void> {
  await shell.run(`input swipe ${point(x1)} ${point(y1)} ${point(x2)} ${point(y2)} ${Math.min(Math.max(Math.round(ms), 50), 3000)}`);
}

/** Whether the screen is on. An asleep e-reader ignores taps and its screenshots come out black. */
export async function isAwake(shell: Shell): Promise<boolean> {
  const out = await shell.run("dumpsys power | grep -m1 mWakefulness=");
  return !/Asleep|Dozing/i.test(out);
}

/** Wakes the screen if it's asleep. Returns true if it had to. */
export async function ensureAwake(shell: Shell): Promise<boolean> {
  if (await isAwake(shell)) return false;
  await pressKey(shell, "wake");
  await new Promise((resolve) => setTimeout(resolve, 800));
  return true;
}
