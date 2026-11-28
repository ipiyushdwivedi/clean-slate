import type { DeviceSnapshot, RecommendedApp } from "./types.ts";

const FDROID = "F-Droid";
const GITHUB = "GitHub";
/** One download that runs on every processor. */
const anyProcessor = (what: string) => ({ "*": what });
const FDROID_BUTTON = "Download APK, under the newest version. Fits any e-reader.";
/** For apps F-Droid builds only for ARM processors, which nearly every e-reader has. */
const FDROID_ARM = { "armeabi-v7a": "Download APK, under the newest version.", "arm64-v8a": "Download APK, under the newest version." };

/**
 * Apps that work well on e-ink screens. All are free and open source.
 * Starting list adapted from RodrickRK/boox-debloat (MIT).
 *
 * `pick` says which file to choose on the linked page. Each entry was checked against the
 * real files on 2026-11-28 (games and inkOS on 2026-11-29) with `node scripts/check-downloads.ts`; re-run it when updating.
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
    pick: anyProcessor(FDROID_BUTTON + " About 120 MB."),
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
    category: "Games and puzzles", name: "Lexica", ids: ["com.serwylo.lexica"],
    why: "Find as many words as you can in a grid of letters before time runs out. Plain letter tiles, nothing moves.",
    source: FDROID, url: "https://f-droid.org/packages/com.serwylo.lexica/",
    pick: anyProcessor(FDROID_BUTTON),
  },
  {
    category: "Games and puzzles", name: "CrossWords", ids: ["org.eehouse.android.xw4"],
    why: "A Scrabble-like word game against the computer, or with a friend on the same e-reader. No network needed.",
    source: FDROID, url: "https://f-droid.org/packages/org.eehouse.android.xw4/",
    pick: FDROID_ARM,
  },
  {
    category: "Games and puzzles", name: "Quiet Grid", ids: ["com.quietgrid.app"],
    why: "Sudoku, nonograms, Minesweeper, word search and more, fully offline and calm to look at.",
    source: FDROID, url: "https://f-droid.org/packages/com.quietgrid.app/",
    pick: anyProcessor(FDROID_BUTTON),
  },
  {
    category: "Games and puzzles", name: "Simon Tatham's Puzzles", ids: ["name.boyle.chris.sgtpuzzles"],
    why: "About 40 classic logic puzzles drawn in simple lines. Choose a light theme in its settings for e-ink.",
    source: FDROID, url: "https://f-droid.org/packages/name.boyle.chris.sgtpuzzles/",
    pick: anyProcessor(FDROID_BUTTON),
  },
  {
    category: "Games and puzzles", name: "Square Chess", ids: ["com.dataespresso.squarechess"],
    why: "Chess against the computer, with puzzles and a chess clock. Turn on its e-ink mode for a black-and-white board.",
    source: FDROID, url: "https://f-droid.org/packages/com.dataespresso.squarechess/",
    pick: FDROID_ARM,
  },
  {
    category: "Home screen", name: "inkOS", ids: ["app.inkos"],
    why: "A text-based home screen made for e-ink: pages instead of scrolling, no animations, and a refresh after you leave an app. Choose it under Settings, Default apps, Home app.",
    source: GITHUB, url: "https://github.com/gezimos/inkOS/releases/latest",
    pick: anyProcessor("app.inkos_v…-Signed.apk. Fits any e-reader."),
  },
  {
    category: "Getting more apps", name: "F-Droid", ids: ["org.fdroid.fdroid"],
    why: "A store for free, open-source apps that also keeps them updated. Install this first and you can get most of this list from the e-reader itself, and it picks the right processor for you.",
    source: "f-droid.org", url: "https://f-droid.org/",
    pick: anyProcessor("the Download F-Droid button. Fits any e-reader."),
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
