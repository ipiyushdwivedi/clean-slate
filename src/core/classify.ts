import { findProfile } from "./devices.ts";
import { COMMON, GOOGLE_BUNDLE } from "./knowledge.ts";
import type { AppRow, Bundle, Classified, DeviceSnapshot, Knowledge, PackageInfo } from "./types.ts";

/** "/system/app/Teacher-Tech/Teacher-Tech.apk" → "Teacher-Tech". Better than a bare package id. */
function nameFromPath(pkg: PackageInfo): string {
  const file = pkg.apkPath.split("/").pop()?.replace(/\.apk$/i, "") ?? "";
  if (file && file !== "base" && !/auto_generated/.test(file)) return file.replace(/[-_]+/g, " ");
  return pkg.id;
}

/**
 * Things this device proves it needs right now, whatever any list says:
 * its home screen, its keyboard and its web engine.
 */
function liveProtection(snapshot: DeviceSnapshot): Record<string, Knowledge> {
  const live: Record<string, Knowledge> = {};
  for (const id of snapshot.homeApps) {
    live[id] = { name: "", about: "This app answers the Home button.", verdict: "keep", note: "It is this e-reader's home screen. Without it there is nothing to return to." };
  }
  if (snapshot.keyboard) {
    live[snapshot.keyboard] = { name: "", about: "The keyboard in use right now.", verdict: "keep", note: "You could not type without it." };
  }
  if (snapshot.webview) {
    live[snapshot.webview] = { name: "", about: "The web engine in use right now.", verdict: "keep", note: "Many apps crash without it." };
  }
  return live;
}

export function classify(snapshot: DeviceSnapshot): Classified {
  const profile = findProfile(snapshot.props);
  const live = liveProtection(snapshot);
  const icons = new Set(snapshot.withIcon);
  const byId = new Map(snapshot.packages.map((p) => [p.id, p]));
  const out: Classified = { profile, remove: [], optional: [], keep: [], unknown: [], hidden: [], userApps: 0 };

  const bundles: Bundle[] = profile?.bundles ?? [GOOGLE_BUNDLE];
  const bundled = new Set<string>();
  for (const bundle of bundles) {
    // A bundle never swallows something this device needs to run.
    const members = bundle.members.filter((id) => byId.has(id) && !live[id]);
    if (!members.length) continue;
    members.forEach((id) => bundled.add(id));
    const hiddenMembers = members.filter((id) => !byId.get(id)!.installed);
    const row: AppRow = {
      id: bundle.id, name: bundle.name, about: bundle.about, verdict: bundle.verdict, note: bundle.note,
      hidden: hiddenMembers.length === members.length,
      hasIcon: members.some((id) => icons.has(id)),
      memoryKb: members.reduce((sum, id) => sum + (snapshot.memoryKb[id] ?? 0), 0),
      members, hiddenMembers,
    };
    if (hiddenMembers.length) out.hidden.push(row);
    if (!row.hidden) out[bundle.verdict].push(row);
  }

  for (const pkg of snapshot.packages) {
    if (bundled.has(pkg.id)) continue;
    if (!pkg.system) {
      out.userApps++; // Apps the owner installed are theirs to manage; we don't list them.
      continue;
    }
    const named = profile?.apps[pkg.id] ?? COMMON[pkg.id];
    // What the device proves it needs beats any list, but a list entry that already says
    // "keep" explains itself better than the generic reason.
    const known = live[pkg.id] && named?.verdict !== "keep" ? live[pkg.id] : (named ?? live[pkg.id]);
    const row: AppRow = {
      id: pkg.id,
      name: named?.name || nameFromPath(pkg),
      about: known?.about ?? "We don't have notes on this app.",
      verdict: known?.verdict ?? "unknown",
      note: known?.note,
      hidden: !pkg.installed,
      hasIcon: icons.has(pkg.id),
      memoryKb: snapshot.memoryKb[pkg.id] ?? 0,
    };
    if (row.hidden) out.hidden.push(row);
    else out[row.verdict].push(row);
  }

  const byName = (a: AppRow, b: AppRow) => a.name.localeCompare(b.name);
  // Lead with what the owner can see, then what costs the most memory.
  const byImpact = (a: AppRow, b: AppRow) =>
    Number(b.hasIcon) - Number(a.hasIcon) || b.memoryKb - a.memoryKb || byName(a, b);
  out.remove.sort(byImpact);
  out.optional.sort(byImpact);
  out.keep.sort(byName);
  out.unknown.sort(byName);
  out.hidden.sort(byName);
  return out;
}

/** Turns chosen rows into the package ids to act on, never including anything protected. */
export function packagesFor(rows: AppRow[], action: "hide" | "restore"): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    if (action === "hide" && row.verdict === "keep") continue;
    const members = row.members ?? [row.id];
    const hidden = new Set(row.members ? row.hiddenMembers : row.hidden ? [row.id] : []);
    for (const id of members) if (action === "hide" ? !hidden.has(id) : hidden.has(id)) ids.add(id);
  }
  return [...ids];
}
