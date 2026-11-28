// How an e-reader redraws its screen, and the controls Boyue e-readers offer for it.
//
// Boyue keeps the screen's refresh mode in system properties that only its status bar (SystemUI) may set:
//   sys.by.updatemode         the mode in use now (-1 = the e-reader's normal mode, 2 = A2)
//   sys.by.updatemode.global  the "Enable A2" switch in quick settings
// The shell can't set those, so switching A2 presses Boyue's own switch, the same as a finger would.
// A full refresh is Boyue's own broadcast, and the page count for its reader is an ordinary setting.
import type { Shell } from "./types.ts";

/** Android's e-ink modes on Rockchip e-readers, from android.view.View.EINK_MODE. */
export const EINK_MODES: Record<number, string> = {
  [-1]: "normal", 0: "automatic", 1: "full", 2: "A2", 3: "partial", 4: "full (dithered)", 6: "black and white",
  18: "partial (GL16)", 19: "partial (Regal)", 20: "partial (GLD16)", 21: "full (GL16)", 22: "full (Regal)", 23: "full (GLD16)",
};

export interface RefreshState {
  /** Whether this is a Boyue e-reader with the A2 switch and full-refresh broadcast. */
  boyue: boolean;
  /** A2 is on for everything (Boyue's quick settings switch). */
  a2: boolean;
  /** The mode in use right now, as Android numbers it. */
  current: number;
  /** Boyue's reader does a full refresh after this many page turns. */
  pagesPerFull: number | null;
}

export const REFRESH_COMMAND = [
  "echo @@cleanslate:brand", "getprop ro.boyue.brand",
  "echo @@cleanslate:current", "getprop sys.by.updatemode",
  "echo @@cleanslate:global", "getprop sys.by.updatemode.global",
  "echo @@cleanslate:pages", "settings get system fullscreen_flush",
].join("; ");

export function parseRefresh(output: string): RefreshState {
  const sections: Record<string, string> = {};
  let current = "";
  for (const line of output.replace(/\r/g, "").split("\n")) {
    const marker = line.match(/^@@cleanslate:(\w+)$/);
    if (marker) current = marker[1];
    else if (current) sections[current] = ((sections[current] ?? "") + line).trim();
  }
  const number = (s: string | undefined) => (s && /^-?\d+$/.test(s) ? Number(s) : null);
  const pages = number(sections.pages);
  return {
    boyue: !!sections.brand && number(sections.global) !== null,
    a2: number(sections.global) === 2,
    current: number(sections.current) ?? -1,
    pagesPerFull: pages !== null && pages > 0 ? pages : null,
  };
}

export async function readRefresh(shell: Shell): Promise<RefreshState> {
  return parseRefresh(await shell.run(REFRESH_COMMAND));
}

/** Redraws the whole screen with a full refresh: the brief black flash that clears ghosting. */
export async function fullRefresh(shell: Shell): Promise<void> {
  await shell.run("am broadcast -a com.boyue.action.FULL_REFRESH >/dev/null 2>&1");
}

/**
 * Opens quick settings, finds the A2 tile by its label ("Enable A2" or "A2 Mode"), taps its centre and closes the panel.
 * Runs on the e-reader in one go, so nothing else can change the screen in between.
 */
export const PRESS_A2_COMMAND = [
  "cmd statusbar expand-settings", "sleep 1.5",
  "uiautomator dump /data/local/tmp/cleanslate-ui.xml >/dev/null 2>&1",
  `B=$(grep -oE 'text="[^"]*A2[^"]*"[^>]*bounds="\\[[0-9]+,[0-9]+\\]\\[[0-9]+,[0-9]+\\]"' /data/local/tmp/cleanslate-ui.xml | head -1)`,
  "rm -f /data/local/tmp/cleanslate-ui.xml",
  `if [ -n "$B" ]; then set -- $(echo "$B" | grep -oE '\\[[0-9]+,[0-9]+\\]\\[[0-9]+,[0-9]+\\]' | grep -oE '[0-9]+'); input tap $(( ($1+$3)/2 )) $(( ($2+$4)/2 )); echo pressed; fi`,
  "sleep 1.5", "cmd statusbar collapse",
].join("; ");

/** Turns A2 on or off for everything, using Boyue's own switch. The screen must be awake. */
export async function setA2(shell: Shell, on: boolean): Promise<{ ok: boolean; text: string }> {
  // The switch shows the mode in use now, so press it only when that differs from what's wanted.
  let state = await readRefresh(shell);
  if (state.a2 === on && (state.current === 2) === on) return { ok: true, text: on ? "A2 is already on." : "A2 is already off." };
  for (let attempt = 0; attempt < 2; attempt++) {
    const pressed = (await shell.run(PRESS_A2_COMMAND)).includes("pressed");
    if (!pressed) return { ok: false, text: "Couldn't find the A2 switch in the e-reader's quick settings." };
    state = await readRefresh(shell);
    if (state.a2 === on && (state.current === 2) === on) {
      return { ok: true, text: on ? "A2 is on: pages change fastest, in black and white only." : "A2 is off: the e-reader is back to its normal mode, with all 16 greys." };
    }
  }
  return { ok: false, text: "The e-reader didn't switch A2. Try its quick settings: swipe down from the top." };
}

export const PAGE_CHOICES = [1, 3, 5, 10, 20, 50];

export async function setPagesPerFull(shell: Shell, pages: number): Promise<void> {
  if (!Number.isInteger(pages) || pages < 1 || pages > 1000) throw new Error("Choose a number of pages between 1 and 1000.");
  await shell.run(`settings put system fullscreen_flush ${pages}`);
}
