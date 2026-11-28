// The pictures an e-reader shows while it sleeps, when it is switched off, and when its battery runs out.
// E-ink keeps the last picture on screen without power, so these are what the e-reader looks like most of the time.
//
// Boyue e-readers keep them in /data/misc, which only the system may write. Boyue's own Settings app
// listens for "com.boyue.action.SET_WALLPAPER" and copies a picture there for us, the same thing its
// picker does when you tap a picture in the Wallpaper folder.
import { fileUri, shellQuote } from "./extras.ts";
import type { Shell } from "./types.ts";

export const SCREENS_FOLDER = "/sdcard/Wallpaper";
const ACTION = "com.boyue.action.SET_WALLPAPER";
const RECEIVER = "com.android.settings/.boyue.BoyueReceiver";

export type ScreenKey = "sleep" | "off" | "empty";

export const SCREENS: { key: ScreenKey; flag: number; label: string; file: string; original: string; setting?: string }[] = [
  { key: "sleep", flag: 0, label: "Asleep", file: "/data/misc/standby.jpg", original: "/system/vendor/media/standby.jpg", setting: "path_standby" },
  { key: "off", flag: 1, label: "Switched off", file: "/data/misc/poweroff.jpg", original: "/system/vendor/media/poweroff.jpg", setting: "path_power_off" },
  { key: "empty", flag: 2, label: "Battery empty", file: "/data/misc/nopower.jpg", original: "/system/vendor/media/nopower.jpg" },
];

export interface ScreensState {
  /** Whether this e-reader has Boyue's picture receiver. */
  supported: boolean;
  /** The picture each screen was last set from, readable by us; null when it is the e-reader's original. */
  sleepPath: string | null;
  offPath: string | null;
  /** Boyue picks a random picture from the Wallpaper folder each time the screen turns on. */
  shuffle: boolean;
  /** Pictures in the Wallpaper folder. */
  pictures: string[];
  width: number;
  height: number;
}

export const SCREENS_COMMAND = [
  "echo @@cleanslate:receiver",
  `cmd package query-receivers --brief -a ${ACTION} 2>/dev/null`,
  "echo @@cleanslate:sleep",
  "settings get system path_standby",
  "echo @@cleanslate:off",
  "settings get system path_power_off",
  "echo @@cleanslate:shuffle",
  "settings get system enable_standby_random",
  "echo @@cleanslate:folder",
  `ls ${SCREENS_FOLDER}/ 2>/dev/null`,
  "echo @@cleanslate:size",
  "wm size",
].join("; ");

const isPicture = (name: string) => /\.(jpe?g|png|bmp)$/i.test(name);

/** Boyue records paths as /mnt/sdcard/…; an empty or vendor path means the original picture. */
function customPath(value: string): string | null {
  const v = value.trim();
  if (!v || v === "null" || v.startsWith("/system/")) return null;
  return v;
}

export function parseScreens(output: string): ScreensState {
  const sections: Record<string, string> = {};
  let current = "";
  for (const line of output.replace(/\r/g, "").split("\n")) {
    const marker = line.match(/^@@cleanslate:(\w+)$/);
    if (marker) current = marker[1];
    else if (current) sections[current] = (sections[current] ?? "") + line + "\n";
  }
  // "Override size" wins over "Physical size" when someone has changed it.
  const sizes = [...(sections.size ?? "").matchAll(/(\d+)x(\d+)/g)];
  const size = sizes[sizes.length - 1];
  return {
    supported: (sections.receiver ?? "").includes(RECEIVER),
    sleepPath: customPath(sections.sleep ?? ""),
    offPath: customPath(sections.off ?? ""),
    shuffle: (sections.shuffle ?? "").trim() === "1",
    pictures: (sections.folder ?? "").split("\n").map((s) => s.trim()).filter(isPicture).sort((a, b) => a.localeCompare(b)),
    width: size ? Number(size[1]) : 0,
    height: size ? Number(size[2]) : 0,
  };
}

export async function readScreens(shell: Shell): Promise<ScreensState> {
  return parseScreens(await shell.run(SCREENS_COMMAND));
}

/** Where the picture a screen currently shows can be read from, for a preview. */
export function previewPath(state: ScreensState, key: ScreenKey): string {
  const screen = SCREENS.find((s) => s.key === key)!;
  const custom = key === "sleep" ? state.sleepPath : key === "off" ? state.offPath : null;
  return custom ? custom.replace(/^\/mnt\/sdcard\//, "/sdcard/") : screen.original;
}

/**
 * Where to draw a picture of srcW×srcH on a screen of dstW×dstH.
 * "fill" covers the whole screen and crops what spills over; "fit" shows all of it with blank borders.
 */
export function fitRect(srcW: number, srcH: number, dstW: number, dstH: number, mode: "fill" | "fit") {
  const scale = mode === "fill" ? Math.max(dstW / srcW, dstH / srcH) : Math.min(dstW / srcW, dstH / srcH);
  const w = Math.round(srcW * scale);
  const h = Math.round(srcH * scale);
  return { x: Math.round((dstW - w) / 2), y: Math.round((dstH - h) / 2), w, h };
}

/** A file name for the Wallpaper folder: always .jpg, never one already there. */
export function pictureName(original: string, taken: string[]): string {
  const stem = original.replace(/\.[^.]*$/, "").replace(/[\u0000-\u001f\u007f/\\:*?"<>|']/g, "_").replace(/^[.\s]+/, "").trim().slice(0, 80) || "Picture";
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  let name = `${stem}.jpg`;
  for (let n = 2; lower.has(name.toLowerCase()); n++) name = `${stem} (${n}).jpg`;
  return name;
}

/** Seconds on the e-reader's own clock, and each screen file's last change, to confirm Boyue wrote it. */
const STAMPS_COMMAND = `date +%s; ${SCREENS.map((s) => `stat -c %Y ${s.file} 2>/dev/null || echo 0`).join("; ")}`;
async function stamps(shell: Shell): Promise<number[]> {
  return (await shell.run(STAMPS_COMMAND)).trim().split(/\s+/).map(Number);
}

async function broadcast(shell: Shell, flag: number, path: string) {
  await shell.run(`am broadcast -n ${RECEIVER} -a ${ACTION} --ei flagBitmap ${flag} --es filePath ${shellQuote(path)} >/dev/null 2>&1`);
}

/**
 * Asks Boyue to use a picture already on the e-reader for each chosen screen
 * (one path for all, or a function giving each screen its own). Returns the screens that changed.
 */
async function useFor(shell: Shell, path: string | ((key: ScreenKey) => string), keys: ScreenKey[]): Promise<ScreenKey[]> {
  const [startedAt] = await stamps(shell);
  const chosen = SCREENS.filter((s) => keys.includes(s.key));
  for (const screen of chosen) await broadcast(shell, screen.flag, typeof path === "string" ? path : path(screen.key));
  // Boyue resizes and saves the picture after the broadcast returns; give it a few seconds.
  let changed: ScreenKey[] = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    const after = await stamps(shell);
    changed = chosen.filter((s) => after[SCREENS.indexOf(s) + 1] >= startedAt).map((s) => s.key);
    if (changed.length === chosen.length) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  return changed;
}

export interface ScreensResult {
  ok: boolean;
  text: string;
}

/** "a", "a and b", "a, b and c" */
export const andList = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0] ?? "";
const listNames = (keys: ScreenKey[]) => andList(SCREENS.filter((s) => keys.includes(s.key)).map((s) => s.label.toLowerCase()));
const WHEN: Record<ScreenKey, string> = { sleep: "asleep", off: "switched off", empty: "its battery is empty" };

/**
 * Copies a prepared picture into the Wallpaper folder and uses it for the chosen screens.
 * Shuffle is turned off when the sleep picture is set, or Boyue would swap it at the next wake.
 */
export async function setScreenPicture(
  shell: Shell,
  picture: Blob,
  name: string,
  keys: ScreenKey[],
  state: ScreensState,
): Promise<ScreensResult> {
  if (!keys.length) return { ok: false, text: "Choose at least one screen to use it for." };
  const file = pictureName(name, state.pictures);
  const path = `${SCREENS_FOLDER}/${file}`;
  await shell.run(`mkdir -p ${SCREENS_FOLDER}`);
  await shell.push(path, picture);
  await shell.run(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d '${fileUri(path)}' >/dev/null 2>&1`);
  if (keys.includes("sleep") && state.shuffle) await setShuffle(shell, false);
  const changed = await useFor(shell, path, keys);
  const missed = keys.filter((k) => !changed.includes(k));
  if (missed.length) {
    return { ok: false, text: `The e-reader didn't take the picture for the ${listNames(missed)} screen. It is saved in the Wallpaper folder, so you can pick it in the e-reader's own wallpaper settings.` };
  }
  return { ok: true, text: `The e-reader now shows it when ${andList(SCREENS.filter((s) => keys.includes(s.key)).map((s) => WHEN[s.key]))}.` };
}

/** Puts the e-reader's own pictures back on the chosen screens. Shuffle goes off too, or it would pick another at the next wake. */
export async function restoreScreens(shell: Shell, keys: ScreenKey[], state: ScreensState): Promise<ScreensResult> {
  const stopShuffle = keys.includes("sleep") && state.shuffle;
  if (stopShuffle) await setShuffle(shell, false);
  const changed = await useFor(shell, (key) => SCREENS.find((s) => s.key === key)!.original, keys);
  const missed = keys.filter((k) => !changed.includes(k));
  return missed.length
    ? { ok: false, text: `The e-reader didn't put back the ${listNames(missed)} picture.` }
    : { ok: true, text: `The e-reader's original pictures are back${stopShuffle ? ", and shuffle is off" : ""}.` };
}

export async function setShuffle(shell: Shell, on: boolean): Promise<void> {
  await shell.run(`settings put system enable_standby_random ${on ? 1 : 0}`);
}
