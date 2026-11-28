// Read-only check against a real e-reader, running the same engine the web page runs.
//
//   node scripts/live-check.ts          talks through the adb program (leaves other adb users alone)
//   node scripts/live-check.ts --usb    talks over USB directly, exactly as the browser does.
//                                       adb must not be running: `adb kill-server` first.
//                                       It signs in with this computer's adb key, so a trusted e-reader shows no prompt.
import { classify } from "../src/core/classify.ts";
import { readDevice } from "../src/core/engine.ts";
import { pickShell } from "./shells.ts";

const shell = await pickShell();
const started = Date.now();
const snapshot = await readDevice(shell);
const result = classify(snapshot);
console.log(`${snapshot.maker} ${snapshot.model}, Android ${snapshot.android}, ${snapshot.ramMb} MB RAM, serial ${shell.serial}`);
console.log(`Read ${snapshot.packages.length} apps in ${Date.now() - started} ms. Profile: ${result.profile?.name ?? "none (general rules)"}`);
console.log(`Home: ${snapshot.homeApps.join(", ")} | keyboard: ${snapshot.keyboard} | web engine: ${snapshot.webview}`);
const mb = (kb: number) => (kb ? ` (${Math.round(kb / 1024)} MB)` : "");
for (const group of ["remove", "optional", "unknown", "hidden"] as const) {
  console.log(`\n${group.toUpperCase()} (${result[group].length})`);
  for (const row of result[group]) console.log(`  ${row.name}${mb(row.memoryKb)}${row.hasIcon ? " [icon]" : ""}${row.members ? ` = ${row.members.length} apps` : ""}  <${row.id}>`);
}
console.log(`\nKEEP (${result.keep.length}): ${result.keep.map((r) => r.name).join(", ")}`);
await shell.close();
process.exit(0);
