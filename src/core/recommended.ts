import type { DeviceSnapshot, RecommendedApp } from "./types.ts";

const FDROID = "F-Droid";
const GITHUB = "GitHub";
/** One download that runs on every processor. */
const anyProcessor = (what: string) => ({ "*": what });
const FDROID_BUTTON = "the Download APK link under the newest version. One file works on every processor.";

/**
 * Apps that work well on e-ink screens. All are free and open source.
 * Starting list adapted from RodrickRK/boox-debloat (MIT).
 *
 * `pick` says which file to choose on the linked page. Each entry was checked against the
 * real files on 2026-11-28 with `node scripts/check-downloads.ts`; re-run it when updating.
 * Apps whose F-Droid page defaults to a single-processor build link to GitHub instead,
 * where the file names say which processor they are for.
 */
export const RECOMMENDED: RecommendedApp[] = [
  {
    category: "Reading", name: "KOReader", ids: ["org.koreader.launcher", "org.koreader.launcher.fdroid"],
    why: "A fast, full-featured reader made for e-ink. Opens EPUB, PDF, DjVu, comics and more.",
    source: GITHUB, url: "https://github.com/koreader/koreader/releases/latest",
    pick: { "armeabi-v7a": "koreader-android-arm-…apk (not arm64)", "arm64-v8a": "koreader-android-arm64-…apk", x86: "koreader-android-x86-…apk", x86_64: "koreader-android-x86_64-…apk" },
  },
  {
    category: "Reading", name: "Librera Reader", ids: ["com.foobnix.pro.pdf.reader", "com.foobnix.pdf.reader"],
    why: "A simple reader with a library view and an e-ink mode.",
    source: FDROID, url: "https://f-droid.org/packages/com.foobnix.pro.pdf.reader/",
    pick: anyProcessor(FDROID_BUTTON + " It is large, about 120 MB."),
  },
  {
    category: "Reading", name: "EinkBro", ids: ["info.plateaukao.einkbro", "info.plateaukao.einkbro.g"],
    why: "A web browser built for e-ink: page-by-page scrolling, no animations, and a reader mode.",
    source: FDROID, url: "https://f-droid.org/packages/info.plateaukao.einkbro/",
    pick: anyProcessor(FDROID_BUTTON),
  },
  {
    category: "Reading", name: "Kiwix", ids: ["org.kiwix.kiwixmobile", "org.kiwix.kiwixmobile.standalone"],
    why: "Wikipedia and other reference sites, stored on the e-reader and readable offline.",
    source: GITHUB, url: "https://github.com/kiwix/kiwix-android/releases/latest",
    pick: { "armeabi-v7a": "app-armeabi-v7a-standalone.apk", "arm64-v8a": "app-arm64-v8a-standalone.apk", x86: "app-x86-standalone.apk", x86_64: "app-x86_64-standalone.apk" },
  },
  {
    category: "Reading", name: "AnkiDroid", ids: ["com.ichi2.anki"],
    why: "Flashcards with spaced repetition. Syncs with Anki on a computer.",
    source: GITHUB, url: "https://github.com/ankidroid/Anki-Android/releases/latest",
    pick: { "armeabi-v7a": "variant-abi-AnkiDroid-…-armeabi-v7a.apk", "arm64-v8a": "AnkiDroid-…-arm64-v8a.apk", x86: "variant-abi-AnkiDroid-…-x86.apk", x86_64: "variant-abi-AnkiDroid-…-x86_64.apk" },
  },
  {
    category: "Getting more apps", name: "F-Droid", ids: ["org.fdroid.fdroid"],
    why: "A store for free, open-source apps that also keeps them updated. Install this first and you can get most of this list from the e-reader itself, and it picks the right processor for you.",
    source: "f-droid.org", url: "https://f-droid.org/",
    pick: anyProcessor("the Download F-Droid button. One file works on every processor."),
  },
  {
    category: "Getting more apps", name: "Aurora Store", ids: ["com.aurora.store"],
    why: "Installs Play Store apps without Google Play. Useful if you remove Google services.",
    source: FDROID, url: "https://f-droid.org/packages/com.aurora.store/",
    pick: anyProcessor(FDROID_BUTTON),
  },
  {
    category: "Getting more apps", name: "Obtainium", ids: ["dev.imranr.obtainium.fdroid", "dev.imranr.obtainium"],
    why: "Updates apps straight from their GitHub release pages.",
    source: GITHUB, url: "https://github.com/ImranR98/Obtainium/releases/latest",
    pick: { "armeabi-v7a": "app-armeabi-v7a-release.apk", "arm64-v8a": "app-arm64-v8a-release.apk", x86_64: "app-x86_64-release.apk" },
  },
  {
    category: "Tools", name: "Material Files", ids: ["me.zhanghai.android.files"],
    why: "A clean file manager with no ads.",
    source: FDROID, url: "https://f-droid.org/packages/me.zhanghai.android.files/",
    pick: anyProcessor(FDROID_BUTTON),
  },
  {
    category: "Tools", name: "LocalSend", ids: ["org.localsend.localsend_app"],
    why: "Sends books and files between the e-reader and your phone or computer over Wi-Fi.",
    source: GITHUB, url: "https://github.com/localsend/localsend/releases/latest",
    pick: { "armeabi-v7a": "LocalSend-…-android-arm32v7.apk", "arm64-v8a": "LocalSend-…-android-arm64v8.apk", x86_64: "LocalSend-…-android-x64.apk" },
  },
  {
    category: "Tools", name: "Syncthing-Fork", ids: ["com.github.catfriend1.syncthingfork", "com.github.catfriend1.syncthingandroid"],
    why: "Keeps a books folder in sync with your computer over Wi-Fi.",
    source: FDROID, url: "https://f-droid.org/packages/com.github.catfriend1.syncthingfork/",
    pick: anyProcessor(FDROID_BUTTON),
  },
  {
    category: "Tools", name: "Key Mapper", ids: ["io.github.sds100.keymapper"],
    why: "Gives the volume and Back buttons new jobs, such as turning pages.",
    source: FDROID, url: "https://f-droid.org/packages/io.github.sds100.keymapper/",
    pick: anyProcessor(FDROID_BUTTON),
  },
];

export interface RecommendedRow extends RecommendedApp {
  installed: boolean;
}

export function recommendedFor(snapshot: Pick<DeviceSnapshot, "packages">): RecommendedRow[] {
  const installed = new Set(snapshot.packages.filter((p) => p.installed).map((p) => p.id));
  return RECOMMENDED.map((app) => ({ ...app, installed: app.ids.some((id) => installed.has(id)) }));
}

/**
 * Which file to pick for this processor: the hint text, or `null` when the app
 * publishes nothing for it.
 */
export function fileHint(app: RecommendedApp, abis: string[]): string | null {
  if (!app.pick) return "";
  if (app.pick["*"]) return app.pick["*"];
  const match = abis.find((abi) => app.pick![abi]);
  return match ? app.pick[match] : null;
}
