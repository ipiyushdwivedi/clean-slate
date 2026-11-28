// Checks the screen-refresh controls on a real Boyue e-reader and leaves them as it found them.
// It turns A2 the other way and back with Boyue's own switch, does a full refresh, and changes then restores
// how often Boyue's reader does a full refresh.
//
//   node scripts/live-refresh.ts [--usb]
import { ensureAwake, isAwake } from "../src/core/extras.ts";
import { EINK_MODES, fullRefresh, readRefresh, setA2, setPagesPerFull } from "../src/core/refresh.ts";
import { pickShell } from "./shells.ts";

const shell = await pickShell();
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "  ok  " : "  FAIL"}  ${what}`);
  if (!ok) failures++;
};

const start = await readRefresh(shell);
console.log(`        A2 ${start.a2 ? "on" : "off"}; in use now: ${EINK_MODES[start.current] ?? start.current}; Boyue's reader: full refresh every ${start.pagesPerFull} pages`);
check(start.boyue, "this is a Boyue e-reader with the refresh controls");
if (!start.boyue) process.exit(1);
if (!(await isAwake(shell))) await ensureAwake(shell);
await shell.run("svc power stayon usb");

console.log("A2");
const flipped = await setA2(shell, !start.a2);
check(flipped.ok, flipped.text);
const back = await setA2(shell, start.a2);
check(back.ok, back.text);
const after = await readRefresh(shell);
check(after.a2 === start.a2, `A2 is ${after.a2 ? "on" : "off"} again, as before`);
const again = await setA2(shell, start.a2);
check(again.ok && /already/.test(again.text), "asking for the state it's already in changes nothing");

console.log("Full refresh");
await shell.run("logcat -c");
await fullRefresh(shell);
await new Promise((r) => setTimeout(r, 1500));
const log = await shell.run("logcat -d | grep -E 'einkMode: 1' | tail -1");
check(log.includes("einkMode: 1"), "the screen did a full refresh (mode 1 in the e-reader's log)");

console.log("Pages between full refreshes");
const pages = start.pagesPerFull ?? 20;
await setPagesPerFull(shell, pages === 5 ? 10 : 5);
check((await readRefresh(shell)).pagesPerFull === (pages === 5 ? 10 : 5), "changed");
if (start.pagesPerFull === null) await shell.run("settings delete system fullscreen_flush");
else await setPagesPerFull(shell, pages);
check((await readRefresh(shell)).pagesPerFull === start.pagesPerFull, `put back to ${start.pagesPerFull}`);

await shell.run("svc power stayon false; input keyevent 3");
console.log(failures ? `\n${failures} check(s) failed.` : "\nThe refresh controls work on this e-reader.");
await shell.close();
process.exit(failures ? 1 : 0);
