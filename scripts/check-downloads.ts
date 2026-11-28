// Maintainer tool: lists the real download files for every recommended app and the processors each is built for,
// so the "which file to pick" hints in src/core/recommended.ts can be re-checked. Run: node scripts/check-downloads.ts
// Reads only the zip directory at the end of each remote .apk (HTTP range requests), never the whole file.
async function remoteAbis(url: string): Promise<string> {
  try {
    const head = await fetch(url, { method: "HEAD", redirect: "follow" });
    const size = Number(head.headers.get("content-length"));
    if (!head.ok || !size) return `? (HTTP ${head.status})`;
    const tailLen = Math.min(size, 65557);
    const tailRes = await fetch(head.url, { headers: { range: `bytes=${size - tailLen}-${size - 1}` } });
    const tail = new DataView(await tailRes.arrayBuffer());
    let end = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) return "? (no zip end)";
    const cdSize = tail.getUint32(end + 12, true), cdOff = tail.getUint32(end + 16, true);
    const dir = new Uint8Array(await (await fetch(head.url, { headers: { range: `bytes=${cdOff}-${cdOff + cdSize - 1}` } })).arrayBuffer());
    const v = new DataView(dir.buffer); const dec = new TextDecoder(); const abis = new Set<string>();
    for (let at = 0; at + 46 <= dir.length && v.getUint32(at, true) === 0x02014b50; ) {
      const n = v.getUint16(at + 28, true); const name = dec.decode(dir.subarray(at + 46, at + 46 + n));
      const m = name.match(/^lib\/([^/]+)\/[^/]+\.so$/); if (m) abis.add(m[1]);
      at += 46 + n + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return `${[...abis].sort().join(",") || "ANY (no native code)"}  [${(size / 1048576).toFixed(1)} MB]`;
  } catch (e) { return `? (${(e as Error).message})`; }
}
const fdroid = ["com.foobnix.pro.pdf.reader", "info.plateaukao.einkbro", "com.ichi2.anki", "org.fdroid.fdroid", "com.aurora.store", "dev.imranr.obtainium.fdroid", "me.zhanghai.android.files", "org.localsend.localsend_app", "io.github.sds100.keymapper", "com.github.catfriend1.syncthingandroid", "com.github.catfriend1.syncthingfork", "org.kiwix.kiwixmobile", "org.koreader.launcher.fdroid",
  "com.serwylo.lexica", "org.eehouse.android.xw4", "com.quietgrid.app", "name.boyle.chris.sgtpuzzles", "com.dataespresso.squarechess"];
for (const id of fdroid) {
  const res = await fetch(`https://f-droid.org/api/v1/packages/${id}`);
  if (!res.ok) { console.log(`\nF-DROID ${id}: not on F-Droid (HTTP ${res.status})`); continue; }
  const info = await res.json() as any;
  console.log(`\nF-DROID ${id}  suggested=${info.suggestedVersionCode}`);
  for (const p of info.packages.slice(0, 5)) console.log(`   ${p.versionName} (${p.versionCode})${p.versionCode === info.suggestedVersionCode ? " *suggested*" : ""}: ${await remoteAbis(`https://f-droid.org/repo/${id}_${p.versionCode}.apk`)}`);
}
const gh = ["plateaukao/einkbro", "kiwix/kiwix-android", "ankidroid/Anki-Android", "ImranR98/Obtainium", "zhanghai/MaterialFiles", "localsend/localsend", "researchxxl/syncthing-android", "keymapperorg/KeyMapper", "foobnix/LibreraReader", "gezimos/inkOS"];
for (const repo of gh) {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { accept: "application/vnd.github+json" } });
  if (!res.ok) { console.log(`\nGITHUB ${repo}: HTTP ${res.status}`); continue; }
  const rel = await res.json() as any;
  console.log(`\nGITHUB ${repo}  ${rel.tag_name}`);
  for (const a of rel.assets.filter((a: any) => /\.apk$/i.test(a.name)).slice(0, 10)) console.log(`   ${a.name}: ${await remoteAbis(a.browser_download_url)}`);
  const other = rel.assets.filter((a: any) => !/\.apk$/i.test(a.name)).length; if (other) console.log(`   (+${other} non-apk files)`);
}
console.log("\nF-Droid client direct:", await remoteAbis("https://f-droid.org/F-Droid.apk"));
export {};
