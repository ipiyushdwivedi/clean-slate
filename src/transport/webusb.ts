import { Adb, AdbDaemonTransport } from "@yume-chan/adb";
import AdbWebCredentialStore from "@yume-chan/adb-credential-web";
import { AdbDaemonWebUsbDevice, AdbDaemonWebUsbDeviceManager } from "@yume-chan/adb-daemon-webusb";
import { ReadableStream } from "@yume-chan/stream-extra";
import type { Shell } from "../core/types.ts";

/** A connection problem, worded for the person holding the e-reader. */
export class ConnectError extends Error {
  kind: "unsupported" | "cancelled" | "busy" | "unauthorized" | "lost" | "other";
  constructor(kind: ConnectError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

export const usbSupported = () => typeof navigator !== "undefined" && "usb" in navigator;

export interface UsbShell extends Shell {
  readonly serial: string;
  /** Resolves when the cable is pulled or the e-reader goes away. */
  readonly disconnected: Promise<void>;
  reboot(): Promise<void>;
}

/**
 * Asks the browser to show its device picker, then signs in to the e-reader.
 * `onWaitingForApproval` fires if the e-reader is showing its "Allow USB debugging?" prompt.
 */
export async function connectUsb(
  usb: USB | undefined = usbSupported() ? navigator.usb : undefined,
  credentialStore: ConstructorParameters<typeof AdbWebCredentialStore>[0] | object = "Clean Slate",
  onWaitingForApproval?: () => void,
): Promise<UsbShell> {
  if (!usb) {
    throw new ConnectError("unsupported", "This browser can't talk to USB devices. Open this page in Chrome or Edge.");
  }
  const manager = new AdbDaemonWebUsbDeviceManager(usb);
  let device: AdbDaemonWebUsbDevice | undefined;
  try {
    device = await manager.requestDevice();
  } catch (e) {
    throw new ConnectError("other", `The browser could not list USB devices. ${message(e)}`);
  }
  if (!device) throw new ConnectError("cancelled", "No e-reader was chosen.");
  return openDevice(device, credentialStore, onWaitingForApproval);
}

export async function openDevice(
  device: AdbDaemonWebUsbDevice,
  credentialStore: string | object = "Clean Slate",
  onWaitingForApproval?: () => void,
): Promise<UsbShell> {
  let connection;
  try {
    connection = await device.connect();
  } catch (e) {
    if (e instanceof AdbDaemonWebUsbDevice.DeviceBusyError || /claim|busy|in use|access denied/i.test(message(e))) {
      throw new ConnectError(
        "busy",
        "Another program is already talking to the e-reader. Close Android Studio and other phone tools, " +
          "or run \"adb kill-server\" in a terminal, then try again.",
      );
    }
    throw new ConnectError("other", `Could not open the e-reader. ${message(e)}`);
  }

  // The e-reader only answers straight away for a computer it already trusts.
  // If nothing comes back quickly, it is showing its approval prompt.
  const hint = setTimeout(() => onWaitingForApproval?.(), 1500);
  let transport: AdbDaemonTransport;
  try {
    transport = await AdbDaemonTransport.authenticate({
      serial: device.serial,
      connection,
      credentialStore:
        typeof credentialStore === "string" ? new AdbWebCredentialStore(credentialStore) : (credentialStore as never),
    });
  } catch (e) {
    throw new ConnectError(
      "unauthorized",
      `The e-reader did not allow this connection. Unplug it, plug it back in, and tap Allow on its screen. ${message(e)}`,
    );
  } finally {
    clearTimeout(hint);
  }

  const adb = new Adb(transport);
  let queue: Promise<unknown> = Promise.resolve();
  return {
    kind: "usb",
    serial: device.serial,
    disconnected: adb.disconnected,
    run(command: string) {
      // One command at a time keeps output from different commands apart.
      const next = queue.then(() => adb.subprocess.noneProtocol.spawnWaitText(command));
      queue = next.catch(() => undefined);
      return next.catch((e) => {
        throw new ConnectError("lost", `Lost the connection to the e-reader. ${message(e)}`);
      });
    },
    async push(remotePath: string, data: Blob, onProgress?: (fraction: number) => void) {
      const CHUNK = 64 * 1024;
      let offset = 0;
      const work = queue.then(async () => {
        const sync = await adb.sync();
        try {
          await sync.write({
            filename: remotePath,
            permission: 0o644,
            file: new ReadableStream<Uint8Array>({
              async pull(controller) {
                if (offset >= data.size) return controller.close();
                const chunk = new Uint8Array(await data.slice(offset, offset + CHUNK).arrayBuffer());
                offset += chunk.length;
                controller.enqueue(chunk);
                onProgress?.(Math.min(offset / data.size, 0.999));
              },
            }),
          });
        } finally {
          await sync.dispose();
        }
      });
      queue = work.catch(() => undefined);
      return work.catch((e) => {
        throw new ConnectError("lost", `Copying the file to the e-reader failed. ${message(e)}`);
      });
    },
    pull(remotePath: string) {
      const work = queue.then(async () => {
        const sync = await adb.sync();
        try {
          const parts: Uint8Array[] = [];
          const reader = sync.read(remotePath).getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value);
          }
          const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
          let at = 0;
          for (const p of parts) { out.set(p, at); at += p.length; }
          return out;
        } finally {
          await sync.dispose();
        }
      });
      queue = work.catch(() => undefined);
      return work.catch((e) => {
        throw new ConnectError("lost", `Copying the file from the e-reader failed. ${message(e)}`);
      });
    },
    async reboot() {
      await adb.power.reboot().catch(() => undefined);
    },
    async close() {
      await adb.close().catch(() => undefined);
    },
  };
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
