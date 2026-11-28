/** Anything that can run a shell command on the e-reader and return what it printed. */
export interface Shell {
  run(command: string): Promise<string>;
  /** Copies a file onto the e-reader. `onProgress` gets a number from 0 to 1. */
  push(remotePath: string, data: Blob, onProgress?: (fraction: number) => void): Promise<void>;
  /** Copies a file off the e-reader. */
  pull(remotePath: string): Promise<Uint8Array>;
  /** A short label for where this shell goes, e.g. "USB" or "Demo". */
  readonly kind: "usb" | "demo";
  close(): Promise<void>;
}

/**
 * remove   – safe to hide; ticked by default.
 * optional – works without it, but you lose something; never ticked by default.
 * keep     – the e-reader needs it; cannot be selected.
 */
export type Verdict = "remove" | "optional" | "keep";

export interface Knowledge {
  name: string;
  /** One plain sentence: what this app is. */
  about: string;
  verdict: Verdict;
  /** For "optional": what stops working. For "keep": why it stays. */
  note?: string;
}

export interface Bundle {
  id: string;
  name: string;
  about: string;
  verdict: Exclude<Verdict, "keep">;
  note?: string;
  members: string[];
}

export interface UsbDebuggingGuide {
  /**
   * Steps to reveal the hidden Developer options menu.
   * `null` means this model has its own switch and doesn't need Developer options.
   */
  unlock: string[] | null;
  /** Steps to switch USB debugging on, once any unlocking is done. */
  enable: string[];
  /**
   * How far these steps are verified:
   * "screens"  – the menus were seen on a real device, but the unlock step wasn't re-run;
   * "reported" – taken from other owners' instructions;
   * "general"  – standard Android, for models we don't know.
   */
  basis: "screens" | "reported" | "general";
}

export interface DeviceProfile {
  id: string;
  name: string;
  matches(props: Record<string, string>): boolean;
  apps: Record<string, Knowledge>;
  bundles?: Bundle[];
  /** How to switch on USB debugging on this model. */
  usbDebugging: UsbDebuggingGuide;
  credit?: string;
}

export interface PackageInfo {
  id: string;
  apkPath: string;
  /** Still installed for the main user. False means it has been hidden. */
  installed: boolean;
  system: boolean;
  disabled: boolean;
}

export interface DeviceSnapshot {
  props: Record<string, string>;
  model: string;
  maker: string;
  android: string;
  sdk: number;
  ramMb: number;
  packages: PackageInfo[];
  /** Apps answering the Home button. All of them are protected. */
  homeApps: string[];
  keyboard: string;
  webview: string;
  /** Packages with an icon on the home screen. */
  withIcon: string[];
  /** Memory in use right now per package, in kB. */
  memoryKb: Record<string, number>;
}

export interface AppRow {
  id: string;
  name: string;
  about: string;
  verdict: Verdict | "unknown";
  note?: string;
  hidden: boolean;
  hasIcon: boolean;
  memoryKb: number;
  /** Set when this row stands for several packages that go together. */
  members?: string[];
  /** Members currently hidden, when this row is a bundle. */
  hiddenMembers?: string[];
}

export interface Classified {
  profile: DeviceProfile | null;
  remove: AppRow[];
  optional: AppRow[];
  keep: AppRow[];
  unknown: AppRow[];
  /** Everything currently hidden, whatever its verdict. */
  hidden: AppRow[];
  userApps: number;
}

export interface ActionResult {
  id: string;
  ok: boolean;
  detail: string;
}

export interface RecommendedApp {
  name: string;
  /** Package ids this app is published under; any of them counts as installed. */
  ids: string[];
  why: string;
  category: "Reading" | "Games and puzzles" | "Home screen" | "Getting more apps" | "Tools";
  /** Where the download page lives, e.g. "F-Droid" or "GitHub". */
  source: string;
  url: string;
  /** Which file to pick on the download page, per processor type. The key "*" means one file fits all. */
  pick?: Record<string, string>;
}
