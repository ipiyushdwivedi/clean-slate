// Read-only check against a real e-reader, running the same engine the web page runs.
//
//   node scripts/live-check.ts          talks through the adb program (leaves other adb users alone)
//   node scripts/live-check.ts --usb    talks over USB directly, exactly as the browser does.
//                                       adb must not be running: `adb kill-server` first.
//                                       It signs in with this computer's adb key, so a trusted e-reader shows no prompt.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { classify } from "../src/core/classify.ts";
import { readDevice } from "../src/core/engine.ts";
import type { Shell } from "../src/core/types.ts";

async function usbShell(): Promise<Shell & { serial: string }> {
  // Node has no browser USB events; the USB library only needs the class to exist.
  (globalThis as any).USBConnectionEvent ??= class extends Event {};
  const { WebUSB } = await import("usb");
  const { connectUsb } = await import("../src/transport/webusb.ts");
  const pem = readFileSync(join(homedir(), ".android", "adbkey"), "utf8");
  const der = Buffer.from(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64");
  const store = {
    generateKey() {
      throw new Error("This check never creates keys.");
    },
    *iterateKeys() {
      yield { buffer: new Uint8Array(der), name: "live-check" };
    },
  };
  return connectUsb(new WebUSB({ allowAllDevices: true }) as unknown as USB, store, () =>
    console.log("Waiting for approval on the e-reader…"),
  );
}

async function adbShell(): Promise<Shell & { serial: string }> {
  const run = promisify(execFile);
  const serial = (await run("adb", ["get-serialno"])).stdout.trim();
  return {
    kind: "usb",
    serial,
    run: async (command) => (await run("adb", ["shell", command], { maxBuffer: 32 * 1024 * 1024 })).stdout,
    push: async () => {
      throw new Error("Copying files is only available with --usb.");
    },
    close: async () => {},
  };
}

const shell = await (process.argv.includes("--usb") ? usbShell() : adbShell());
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
