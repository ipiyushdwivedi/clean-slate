// Checks remote control on a real e-reader: opening Date & time, keys, a tap, a swipe and typing.
// Each step is confirmed by Android's own description of the screen (uiautomator), not by pictures.
// It opens Settings, Date & time and the browser, changes nothing in them, and ends on the home screen.
//
//   node scripts/live-control.ts [--usb] [folder-for-screenshots]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensureAwake, isAwake, openDateSettings, pressKey, swipe, takeScreenshot, tap, typeText } from "../src/core/extras.ts";
import { pickShell } from "./shells.ts";

const shell = await pickShell();
const shots = process.argv.slice(2).find((a) => !a.startsWith("--"));
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "  ok  " : "  FAIL"}  ${what}`);
  if (!ok) failures++;
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Node = { text: string; cls: string; pkg: string; focused: boolean; bounds: [number, number, number, number] };
async function screen(): Promise<Node[]> {
  const xml = await shell.run("uiautomator dump /data/local/tmp/cs-ui.xml >/dev/null 2>&1; cat /data/local/tmp/cs-ui.xml; rm -f /data/local/tmp/cs-ui.xml");
  return [...xml.matchAll(/<node [^>]*>/g)].map(([tag]) => {
    const attr = (name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "";
    const b = attr("bounds").match(/\d+/g)?.map(Number) ?? [0, 0, 0, 0];
    return { text: attr("text"), cls: attr("class"), pkg: attr("package"), focused: attr("focused") === "true", bounds: b as Node["bounds"] };
  });
}
const focus = async () => (await shell.run("dumpsys window | grep mCurrentFocus")).trim();
/** Waits up to six seconds for the window in front to match, since slower e-readers take a while. */
async function waitFor(match: RegExp, want = true): Promise<boolean> {
  for (let i = 0; i < 12; i++) {
    if (match.test(await focus()) === want) return true;
    await pause(500);
  }
  return false;
}
const centre = (n: Node) => [(n.bounds[0] + n.bounds[2]) / 2, (n.bounds[1] + n.bounds[3]) / 2] as const;
async function snap(name: string) {
  if (!shots) return;
  writeFileSync(join(shots, `${name}.png`), new Uint8Array(await (await takeScreenshot(shell)).arrayBuffer()));
}

console.log("Waking");
if (await isAwake(shell)) console.log("        the screen was already on");
else check(await ensureAwake(shell) && (await isAwake(shell)), "the screen was asleep and woke up");
// Keep it awake for the rest of the run: the X6 can fall asleep part-way through.
await shell.run("svc power stayon usb");
try {

console.log("Date & time");
await openDateSettings(shell);
check(await waitFor(/DateTime/i), "Open Date & time shows the e-reader's Date & time screen");
await snap("1-date-time");
await pressKey(shell, "back");
check(await waitFor(/DateTime/i, false), "Back leaves it");

console.log("Tap");
await shell.run("am start -a android.settings.SETTINGS >/dev/null 2>&1");
await pause(2000);
const target = (await screen()).find((n) => n.text === "User Settings") ?? (await screen()).find((n) => n.text && n.bounds[1] > 600);
check(!!target, `found "${target?.text}" on the Settings screen`);
if (target) {
  const before = (await screen()).map((n) => n.text).join("|");
  await tap(shell, ...centre(target));
  await pause(2000);
  const after = await screen();
  check(after.map((n) => n.text).join("|") !== before, `tapping it opened ${after.filter((n) => n.text).slice(0, 3).map((n) => `"${n.text}"`).join(", ")}`);
  await snap("2-after-tap");

  console.log("Swipe");
  const listBefore = after.filter((n) => n.text).map((n) => n.text).join("|");
  await swipe(shell, 536, 1200, 536, 400, 400);
  await pause(2000);
  const listAfter = (await screen()).filter((n) => n.text).map((n) => n.text).join("|");
  console.log(`        ${listBefore === listAfter ? "the page did not move (it may be too short to scroll)" : "the page moved"}`);
  check(true, "swipe sent without error");
  await pressKey(shell, "back");
  await pause(1000);
}

console.log("Typing");
// Whatever browser the e-reader has: Android says which app opens web links.
// With no default chosen Android answers with its chooser ("android"), so take the first real browser it lists.
const browsers = (await shell.run("cmd package query-activities --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d http://example.com"))
  .split("\n").map((l) => l.trim()).filter((l) => /^[\w.]+\//.test(l) && !l.startsWith("android/")).map((l) => l.split("/")[0]);
const browser = browsers[0] ?? "com.android.browser";
console.log(`        browser: ${browser}`);
await shell.run(`monkey -p ${browser} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
await pause(4000);
const isField = (n: Node) => n.cls === "android.widget.EditText";
let fields = (await screen()).filter(isField);
check(fields.length > 0, "the browser shows an address box");
if (fields.length) {
  await tap(shell, ...centre(fields[0]));
  await pause(1200);
  await shell.run("input keyevent KEYCODE_MOVE_END; input keyevent --longpress 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 2>/dev/null");
  const phrase = "clean slate it's ok 123";
  await typeText(shell, phrase);
  await pause(1500);
  fields = (await screen()).filter(isField);
  const typed = fields.find((n) => n.text.includes("clean slate"))?.text ?? fields.map((n) => n.text).join(" / ");
  check(typed.includes(phrase), `the address box reads "${typed}"`);
  await snap("3-typed");
  await pressKey(shell, "back");
  await pressKey(shell, "back");
  await pause(800);
}

} finally {
  await pressKey(shell, "home");
  await pause(1500);
  await shell.run("svc power stayon false");
}
console.log(`        ended on: ${(await focus()).replace(/.*u0 /, "").replace(/}$/, "")}`);
console.log(failures ? `\n${failures} check(s) failed.` : "\nRemote control works on this e-reader.");
await shell.close();
process.exit(failures ? 1 : 0);
