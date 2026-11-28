// Exercises the extra features on a real e-reader and puts everything back as it found it.
//
//   node scripts/live-features.ts [--usb] [screenshot.png]
//
// It changes two settings and restores them, sends one small test book and deletes it,
// takes a screenshot, hides then restores one harmless test app (com.android.cts.ctsshim),
// reads the clock, and backs up KOReader then restores that same backup (files end up unchanged).
import { writeFileSync } from "node:fs";
import { classify } from "../src/core/classify.ts";
import { applyAll, readDevice } from "../src/core/engine.ts";
import {
  BOOKS_FOLDER, clockProblem, deleteBook, describeDrift, describeSleep, formatSize, listBooks, makeSavedList, matchSavedList,
  parseSavedList, readClock, readHealth, readTweaks, sendBook, setAnimations, setSleep, takeScreenshot,
} from "../src/core/extras.ts";
import { makeBackup, openBackup, readBackupPlan, restoreBackup } from "../src/core/koreader.ts";
import { pickShell } from "./shells.ts";

const shell = await pickShell();
const shotPath = process.argv.slice(2).find((a) => a.endsWith(".png"));
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "  ok  " : "  FAIL"}  ${what}`);
  if (!ok) failures++;
};
const time = async <T>(what: string, work: () => Promise<T>) => {
  const started = Date.now();
  const result = await work();
  console.log(`        (${what}: ${Date.now() - started} ms)`);
  return result;
};

console.log("Battery and storage");
const health = await time("read", () => readHealth(shell));
console.log(`        battery ${health.battery}%${health.charging ? ", charging" : ""}; ${formatSize(health.freeMb ?? 0)} free of ${formatSize(health.totalMb ?? 0)}`);
check(health.battery !== null && health.freeMb !== null && health.totalMb !== null, "all figures read");

console.log("E-ink settings");
const before = await time("read", () => readTweaks(shell));
console.log(`        animations ${before.animationsOff ? "off" : "on"}, sleep after ${describeSleep(before.sleepMs)}`);
try {
  await setAnimations(shell, !before.animationsOff);
  await setSleep(shell, before.sleepMs === 300_000 ? 600_000 : 300_000);
  const changed = await readTweaks(shell);
  check(changed.animationsOff === !before.animationsOff, `animations switched ${changed.animationsOff ? "off" : "on"}`);
  check(changed.sleepMs === (before.sleepMs === 300_000 ? 600_000 : 300_000), `sleep set to ${describeSleep(changed.sleepMs)}`);
} finally {
  await setAnimations(shell, before.animationsOff);
  if (before.sleepMs) await setSleep(shell, before.sleepMs);
}
const after = await readTweaks(shell);
check(after.animationsOff === before.animationsOff && after.sleepMs === before.sleepMs, "both settings put back");
const raw = await shell.run("settings get global window_animation_scale");
check(before.animationsOff || raw.trim() === "null", `animation setting back to the e-reader's default (${raw.trim()})`);

console.log("Books");
const books = await time("list", () => listBooks(shell));
console.log(`        ${books.length} in ${BOOKS_FOLDER}${books.length ? ": " + books.map((b) => b.name).join(", ") : ""}`);
const testName = "Clean Slate test (it's ok).epub";
const content = new Blob(["This is a Clean Slate test file. It is deleted straight away.\n".repeat(2000)]);
const sent = await time("send", () => sendBook(shell, Object.assign(content, { name: testName }), books.map((b) => b.name), health.freeMb));
check(sent.ok, `sent "${sent.name}" (${sent.detail})`);
const listed = (await listBooks(shell)).find((b) => b.name === sent.name);
check(listed?.bytes === content.size, `listed with the right size (${listed?.bytes} of ${content.size} bytes)`);
const sum = (await shell.run(`md5sum '${BOOKS_FOLDER}/${sent.name.replace(/'/g, "'\\''")}'`)).split(" ")[0];
const expected = (await import("node:crypto")).createHash("md5").update(Buffer.from(await content.arrayBuffer())).digest("hex");
check(sum === expected, "copy is byte-for-byte identical");
const removed = await deleteBook(shell, sent.name);
check(removed.ok && !(await listBooks(shell)).some((b) => b.name === sent.name), "test book deleted again with Delete");

console.log("Screenshot");
const shot = await time("capture and copy", () => takeScreenshot(shell));
const bytes = new Uint8Array(await shot.arrayBuffer());
const view = new DataView(bytes.buffer);
const width = bytes.length > 24 ? view.getUint32(16) : 0;
const height = bytes.length > 24 ? view.getUint32(20) : 0;
check(shot.type === "image/png" && width > 0, `PNG ${width}×${height}, ${Math.round(bytes.length / 1024)} kB`);
if (shotPath) writeFileSync(shotPath, bytes);
const leftovers = await shell.run("ls /data/local/tmp/ 2>/dev/null | grep cleanslate-screen || true");
check(!leftovers.trim(), "no temporary file left behind");

console.log("Saved cleanup list");
const TEST_APP = "com.android.cts.ctsshim";
const start = classify(await readDevice(shell));
const wasHidden = start.hidden.some((r) => (r.hiddenMembers ?? [r.id]).includes(TEST_APP));
if (!wasHidden) await applyAll(shell, [TEST_APP], "hide");
const hiddenLists = classify(await readDevice(shell));
const file = JSON.stringify(makeSavedList(await readDevice(shell), hiddenLists));
const saved = parseSavedList(file);
check(saved.hidden.includes(TEST_APP), `saved list holds ${saved.hidden.length} hidden app(s), including the test app`);
const sameDevice = matchSavedList(saved, hiddenLists);
check(sameDevice.rows.length === 0 && sameDevice.alreadyHidden === saved.hidden.length, "on the same e-reader, everything reads as already hidden");
await applyAll(shell, [TEST_APP], "restore");
const restoredLists = classify(await readDevice(shell));
const reload = matchSavedList(saved, restoredLists);
check(reload.rows.includes(TEST_APP), "after restoring, loading the list ticks the test app again");
if (wasHidden) await applyAll(shell, [TEST_APP], "hide");
const end = classify(await readDevice(shell));
check(
  JSON.stringify(end.hidden.map((r) => r.id)) === JSON.stringify(start.hidden.map((r) => r.id)),
  "hidden apps are exactly as they were at the start",
);

console.log("Clock");
const clock = await readClock(shell);
const problem = clockProblem(clock, -new Date().getTimezoneOffset());
console.log(`        e-reader ${problem?.shows ?? "matches"} (${clock?.zone}, automatic ${clock?.automatic ? "on" : "off"}); off by ${describeDrift(clock?.driftMs ?? 0)}`);
check(clock !== null, "clock read");
check(problem !== null === (Math.abs(clock!.driftMs) > 300_000 || clock!.offsetMin !== -new Date().getTimezoneOffset()), "warning matches the real difference");

console.log("KOReader backup");
const plan = await time("find files", () => readBackupPlan(shell));
console.log(`        ${plan.files.length} files, ${Math.round(plan.bytes / 1024)} kB${plan.skipped ? `, ${plan.skipped} too big` : ""}`);
check(plan.found && plan.files.some((f) => f.path === "koreader/settings.reader.lua"), "found KOReader's settings");
check(!plan.files.some((f) => /\/(cache|help|ota)\//.test(f.path) || f.path.endsWith(".old")), "caches, help and old copies left out");
const sums = async () => {
  const out = await shell.run(plan.files.map((f) => `md5sum '/sdcard/${f.path.replace(/'/g, "'\\''")}'`).join("; "));
  return out.split("\n").filter(Boolean).map((l) => l.split(/\s+/)[0]).join(",");
};
const sumsBefore = await sums();
const zip = await time("copy into a zip", () => makeBackup(shell, plan, "live check"));
const opened = await openBackup(zip);
check(opened.entries.length === plan.files.length, `zip holds all ${opened.entries.length} files (${Math.round(zip.size / 1024)} kB)`);
const crypto = await import("node:crypto");
const zipSums = opened.entries.map((e) => crypto.createHash("md5").update(e.data).digest("hex")).join(",");
check(zipSums === sumsBefore, "every file in the zip matches the e-reader byte for byte");
const koreaderIds = (await readDevice(shell)).packages.filter((p) => p.installed && p.id.startsWith("org.koreader.")).map((p) => p.id);
const restoredResult = await time("restore the same backup", () => restoreBackup(shell, opened, koreaderIds));
check(restoredResult.failed.length === 0 && restoredResult.restored === plan.files.length, `restored ${restoredResult.restored} files`);
check((await sums()) === sumsBefore, "after restoring, KOReader's files are exactly as before");

console.log(failures ? `\n${failures} check(s) failed.` : "\nEverything passed, and the e-reader is back as it was.");
await shell.close();
process.exit(failures ? 1 : 0);
