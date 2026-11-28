// Ways for the maintainer scripts to reach a real e-reader.
//   adbShell()  goes through the adb program, so it can share the device with other adb users.
//   usbShell()  talks over USB directly, exactly as the browser does. adb must not be running.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Shell } from "../src/core/types.ts";

export async function usbShell(): Promise<Shell & { serial: string }> {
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

export async function adbShell(): Promise<Shell & { serial: string }> {
  const run = promisify(execFile);
  const serial = (await run("adb", ["get-serialno"])).stdout.trim();
  return {
    kind: "usb",
    serial,
    run: async (command) => (await run("adb", ["shell", command], { maxBuffer: 32 * 1024 * 1024 })).stdout,
    push: async (remotePath, data, onProgress) => {
      const dir = mkdtempSync(join(tmpdir(), "cleanslate-"));
      const local = join(dir, "file");
      writeFileSync(local, new Uint8Array(await data.arrayBuffer()));
      try {
        await run("adb", ["push", local, remotePath]);
        onProgress?.(1);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    pull: async (remotePath) => {
      const dir = mkdtempSync(join(tmpdir(), "cleanslate-"));
      const local = join(dir, "file");
      try {
        await run("adb", ["pull", remotePath, local]);
        return new Uint8Array(readFileSync(local));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    close: async () => {},
  };
}

export const pickShell = () => (process.argv.includes("--usb") ? usbShell() : adbShell());
