import type { ActionResult, DeviceSnapshot, PackageInfo, Shell } from "./types.ts";

const MARK = "@@cleanslate:";
const SAFE_ID = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$|^android$/;

/** Package ids go into shell commands, so nothing but a plain package id is ever accepted. */
export function assertPackageId(id: string): void {
  if (!SAFE_ID.test(id)) throw new Error(`"${id}" is not a valid app id.`);
}

const SECTIONS: Record<string, string> = {
  props: "getprop",
  all: "pm list packages -u -f",
  installed: "pm list packages",
  system: "pm list packages -s",
  disabled: "pm list packages -d",
  home: "cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME",
  icons: "cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER",
  keyboard: "settings get secure default_input_method",
  webview: "dumpsys webviewupdate",
  ram: "cat /proc/meminfo",
};

/** Memory per app is slow to collect on old e-readers, so it is asked for separately. */
export const MEMORY_COMMAND = "dumpsys meminfo 2>/dev/null";

/** One round trip that asks the e-reader for everything the app needs to know. */
export const SNAPSHOT_COMMAND = Object.entries(SECTIONS)
  .map(([key, command]) => `echo ${MARK}${key}; ${command} 2>/dev/null`)
  .join("; ");

function splitSections(output: string): Record<string, string[]> {
  const sections: Record<string, string[]> = {};
  let current: string[] | null = null;
  for (const raw of output.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (line.startsWith(MARK)) current = sections[line.slice(MARK.length).trim()] = [];
    else if (current) current.push(line);
  }
  return sections;
}

const packageLines = (lines: string[] = []) =>
  lines.filter((l) => l.startsWith("package:")).map((l) => l.slice("package:".length).trim());

/** "package:/system/app/Foo/Foo.apk=com.foo" — the path itself can contain "=". */
function parsePathAndId(entry: string): { id: string; apkPath: string } {
  const cut = entry.lastIndexOf("=");
  return cut < 0 ? { id: entry, apkPath: "" } : { id: entry.slice(cut + 1), apkPath: entry.slice(0, cut) };
}

const activityPackages = (lines: string[] = []) => [
  ...new Set(lines.map((l) => l.trim()).filter((l) => /^[\w.]+\/[\w.$]+$/.test(l)).map((l) => l.split("/")[0])),
];

export function parseMemory(lines: string[] = [], ids: string[]): Record<string, number> {
  const byPackage: Record<string, number> = {};
  const longestFirst = [...ids].sort((a, b) => b.length - a.length);
  let inProcessList = false;
  for (const line of lines) {
    if (line.startsWith("Total PSS by process")) inProcessList = true;
    else if (inProcessList && !line.trim()) break;
    else if (inProcessList) {
      const match = line.match(/^\s*([\d,]+)K: (\S+)/);
      if (!match) continue;
      const process = match[2].split(":")[0];
      // "com.google.android.gms.persistent" belongs to "com.google.android.gms".
      const owner = longestFirst.find((id) => process === id || process.startsWith(id + "."));
      if (owner) byPackage[owner] = (byPackage[owner] ?? 0) + Number(match[1].replace(/,/g, ""));
    }
  }
  return byPackage;
}

export function parseSnapshot(output: string): DeviceSnapshot {
  const s = splitSections(output);
  const props: Record<string, string> = {};
  for (const line of s.props ?? []) {
    const match = line.match(/^\[([^\]]+)\]: \[(.*)\]$/);
    if (match) props[match[1]] = match[2];
  }

  const installed = new Set(packageLines(s.installed));
  const system = new Set(packageLines(s.system));
  const disabled = new Set(packageLines(s.disabled));
  const packages: PackageInfo[] = packageLines(s.all)
    .map(parsePathAndId)
    .filter((p) => SAFE_ID.test(p.id))
    .map((p) => ({
      ...p,
      installed: installed.has(p.id),
      // A hidden system app drops out of "pm list packages -s", so fall back on where its file lives.
      system: system.has(p.id) || !p.apkPath.startsWith("/data/"),
      disabled: disabled.has(p.id),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!packages.length) throw new Error("The e-reader did not return its list of apps.");

  const ramKb = Number((s.ram ?? []).join("\n").match(/MemTotal:\s+(\d+)/)?.[1] ?? 0);
  const webview = (s.webview ?? []).join("\n").match(/Current WebView package[^:]*:\s*\(?([\w.]+)/)?.[1] ?? "";
  const keyboard = ((s.keyboard ?? [])[0] ?? "").trim().split("/")[0];

  return {
    props,
    model: props["ro.product.model"] ?? "",
    maker: props["ro.product.manufacturer"] ?? "",
    android: props["ro.build.version.release"] ?? "",
    sdk: Number(props["ro.build.version.sdk"] ?? 0),
    ramMb: Math.round(ramKb / 1024),
    packages,
    homeApps: activityPackages(s.home),
    keyboard: SAFE_ID.test(keyboard) ? keyboard : "",
    webview,
    withIcon: activityPackages(s.icons),
    memoryKb: {},
  };
}

export async function readDevice(shell: Shell): Promise<DeviceSnapshot> {
  return parseSnapshot(await shell.run(SNAPSHOT_COMMAND));
}

/** How much memory each app is using right now, in kB. Returns nothing rather than failing. */
export async function readMemory(shell: Shell, snapshot: DeviceSnapshot): Promise<Record<string, number>> {
  try {
    const out = await shell.run(MEMORY_COMMAND);
    return parseMemory(out.split("\n").map((l) => l.replace(/\r$/, "")), snapshot.packages.map((p) => p.id));
  } catch {
    return {};
  }
}

/**
 * Hides an app for the main user. The app's files stay on the e-reader,
 * which is what makes restoring possible.
 */
export async function hideApp(shell: Shell, id: string): Promise<ActionResult> {
  assertPackageId(id);
  const out = (await shell.run(`pm uninstall --user 0 ${id} 2>&1`)).trim();
  if (/^Success/m.test(out)) return { id, ok: true, detail: "Hidden" };
  if (/not installed for 0/i.test(out)) return { id, ok: true, detail: "Was already hidden" };
  return { id, ok: false, detail: explain(out) };
}

export async function restoreApp(shell: Shell, id: string): Promise<ActionResult> {
  assertPackageId(id);
  let out = (await shell.run(`cmd package install-existing --user 0 ${id} 2>&1`)).trim();
  if (!/installed for user/i.test(out)) {
    // Older Android versions only know the "pm" spelling.
    const older = (await shell.run(`pm install-existing --user 0 ${id} 2>&1`)).trim();
    if (/installed for user/i.test(older)) out = older;
  }
  if (/installed for user/i.test(out)) return { id, ok: true, detail: "Restored" };
  return { id, ok: false, detail: explain(out) };
}

function explain(output: string): string {
  if (/DELETE_FAILED_USER_RESTRICTED|not allowed|SecurityException/i.test(output)) {
    return "The e-reader refused. Its maker has locked this app.";
  }
  if (/DELETE_FAILED_DEVICE_POLICY_MANAGER/i.test(output)) return "This app is a device administrator and can't be hidden.";
  if (/doesn't exist|Unknown package|not found/i.test(output)) return "This app is not on the e-reader.";
  return output.split("\n").find((l) => l.trim())?.slice(0, 160) || "The e-reader gave no answer.";
}

export async function applyAll(
  shell: Shell,
  ids: string[],
  action: "hide" | "restore",
  onProgress?: (result: ActionResult, done: number, total: number) => void,
): Promise<ActionResult[]> {
  const results: ActionResult[] = [];
  for (const id of ids) {
    let result: ActionResult;
    try {
      result = await (action === "hide" ? hideApp(shell, id) : restoreApp(shell, id));
    } catch (e) {
      result = { id, ok: false, detail: e instanceof Error ? e.message : String(e) };
    }
    results.push(result);
    onProgress?.(result, results.length, ids.length);
  }
  return results;
}

const MAX_APK_BYTES = 400 * 1024 * 1024;

/** Names the processor type an app file must be built for, in the words download pages use. */
const ABI_NAMES: Record<string, string> = {
  "arm64-v8a": "64-bit ARM",
  "armeabi-v7a": "32-bit ARM",
  armeabi: "32-bit ARM (old)",
  x86_64: "64-bit Intel",
  x86: "32-bit Intel",
};

export interface AbiInfo {
  /** The processor type this e-reader prefers, e.g. "armeabi-v7a". */
  abi: string;
  /** Plain name, e.g. "32-bit ARM". */
  plain: string;
  label: string;
  /** Every processor type this e-reader can run, best first. */
  all: string[];
}

export function describeAbi(snapshot: Pick<DeviceSnapshot, "props">): AbiInfo {
  const all = (snapshot.props["ro.product.cpu.abilist"] ?? snapshot.props["ro.product.cpu.abi"] ?? "")
    .split(",").map((a) => a.trim()).filter(Boolean);
  const abi = all[0] ?? "";
  const plain = ABI_NAMES[abi] ?? abi;
  return { abi, plain, label: ABI_NAMES[abi] ? `${plain} (${abi})` : abi, all };
}

const describeAbis = (abis: string[]) => abis.map((a) => (ABI_NAMES[a] ? `${ABI_NAMES[a]} (${a})` : a)).join(", ");

/**
 * Looks inside an app file for the processor types it is built for.
 * An .apk is a zip; processor-specific code lives in "lib/<type>/".
 * Returns [] for apps that run on any processor, or null if the file can't be read as an app.
 */
export async function readApkAbis(file: Blob): Promise<string[] | null> {
  try {
    const tailSize = Math.min(file.size, 65557);
    const tail = new DataView(await file.slice(file.size - tailSize).arrayBuffer());
    let end = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) {
      if (tail.getUint32(i, true) === 0x06054b50) {
        end = i;
        break;
      }
    }
    if (end < 0) return null;
    const size = tail.getUint32(end + 12, true);
    const offset = tail.getUint32(end + 16, true);
    if (offset + size > file.size) return null;
    const dir = new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
    const view = new DataView(dir.buffer);
    const decoder = new TextDecoder();
    const abis = new Set<string>();
    let sawManifest = false;
    for (let at = 0; at + 46 <= dir.length && view.getUint32(at, true) === 0x02014b50; ) {
      const nameLength = view.getUint16(at + 28, true);
      const name = decoder.decode(dir.subarray(at + 46, at + 46 + nameLength));
      if (name === "AndroidManifest.xml") sawManifest = true;
      const lib = name.match(/^lib\/([^/]+)\/[^/]+\.so$/);
      if (lib) abis.add(lib[1]);
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return sawManifest ? [...abis] : null;
  } catch {
    return null;
  }
}

function explainInstall(output: string): string {
  const code = output.match(/INSTALL_[A-Z_]+/)?.[0] ?? "";
  if (/OLDER_SDK/.test(code)) return "This app needs a newer Android version than this e-reader has. Look for an older release of the app.";
  if (/NO_MATCHING_ABIS/.test(code)) return "This file is built for a different processor. Download the version that matches this e-reader, or one marked \"universal\".";
  if (/PARSE_FAILED|INVALID_APK/.test(code)) return "This isn't a complete app file. Download it again, and make sure it ends in .apk (bundles like .xapk and .apks aren't supported).";
  if (/INSUFFICIENT_STORAGE/.test(code)) return "The e-reader doesn't have enough free space.";
  if (/UPDATE_INCOMPATIBLE|signatures do not match/i.test(output)) return "A different build of this app is already installed. Remove it on the e-reader first, then try again.";
  if (/VERSION_DOWNGRADE/.test(code)) return "A newer version of this app is already installed.";
  if (/USER_RESTRICTED|VERIFICATION_FAILURE|installation blocked/i.test(output)) return "The e-reader blocked the install. Look for \"Install via USB\" in its Developer options and turn it on.";
  return output.split("\n").find((l) => /Failure|Error|Exception/i.test(l))?.trim().slice(0, 200) || "The e-reader gave no answer.";
}

/**
 * Copies an app file to the e-reader and installs it. The copy is removed afterwards either way.
 * `onProgress` runs from 0 to 1 while the file is copied; installing starts once it reaches 1.
 */
export async function installApk(
  shell: Shell,
  file: Blob & { name?: string },
  onProgress?: (fraction: number) => void,
  /** Processor types the e-reader can run. When given, a mismatched file is refused before it is copied. */
  deviceAbis: string[] = [],
): Promise<ActionResult> {
  const name = file.name ?? "app.apk";
  if (!/\.apk$/i.test(name)) {
    return { id: name, ok: false, detail: "Choose a file ending in .apk. Bundles like .xapk and .apks aren't supported." };
  }
  if (file.size === 0) return { id: name, ok: false, detail: "This file is empty. Download it again." };
  if (file.size > MAX_APK_BYTES) return { id: name, ok: false, detail: "This file is too large to be an e-reader app." };

  const built = await readApkAbis(file);
  if (built?.length && deviceAbis.length && !built.some((abi) => deviceAbis.includes(abi))) {
    return {
      id: name,
      ok: false,
      detail:
        `This file is built for ${describeAbis(built)}. This e-reader needs ${describeAbis([deviceAbis[0]])}. ` +
        `Go back to the download page and pick the file with "${deviceAbis[0]}" or "universal" in its name.`,
    };
  }

  const remote = `/data/local/tmp/cleanslate-${Date.now()}.apk`;
  try {
    await shell.push(remote, file, onProgress);
    onProgress?.(1);
    const out = (await shell.run(`pm install -r ${remote} 2>&1`)).trim();
    if (/^Success/m.test(out)) return { id: name, ok: true, detail: "Installed" };
    return { id: name, ok: false, detail: explainInstall(out) };
  } catch (e) {
    return { id: name, ok: false, detail: e instanceof Error ? e.message : String(e) };
  } finally {
    await shell.run(`rm -f ${remote}`).catch(() => undefined);
  }
}
