import type { Shell } from "../core/types.ts";

type DemoApp = { id: string; path: string; icon?: boolean; kb?: number; user?: boolean };

/** A pretend e-reader modelled on a real 6" school-edition reader, for trying the app without a device. */
const BASE_APPS: DemoApp[] = [
  { id: "android", path: "/system/framework/framework-res.apk" },
  { id: "com.android.systemui", path: "/system/priv-app/SystemUI/SystemUI.apk", kb: 44181 },
  { id: "com.android.settings", path: "/system/app/Settings/Settings.apk", icon: true, kb: 31200 },
  { id: "com.android.providers.settings", path: "/system/priv-app/SettingsProvider/SettingsProvider.apk" },
  { id: "com.android.shell", path: "/system/priv-app/Shell/Shell.apk" },
  { id: "com.android.packageinstaller", path: "/system/priv-app/PackageInstaller/PackageInstaller.apk" },
  { id: "com.android.webview", path: "/system/app/webview/webview.apk" },
  { id: "com.android.inputmethod.latin", path: "/system/app/LatinIME/LatinIME.apk", kb: 22152 },
  { id: "com.android.bluetooth", path: "/system/app/Bluetooth/Bluetooth.apk" },
  { id: "com.android.providers.media", path: "/system/priv-app/MediaProvider/MediaProvider.apk", kb: 7432 },
  { id: "com.android.providers.downloads", path: "/system/priv-app/DownloadProvider/DownloadProvider.apk" },
  { id: "com.android.documentsui", path: "/system/priv-app/DocumentsUI/DocumentsUI.apk" },
  { id: "com.android.externalstorage", path: "/system/priv-app/ExternalStorageProvider/ExternalStorageProvider.apk" },
  { id: "com.android.captiveportallogin", path: "/system/app/CaptivePortalLogin/CaptivePortalLogin.apk" },
  { id: "com.android.keychain", path: "/system/app/KeyChain/KeyChain.apk", kb: 3577 },
  { id: "com.boyue.app.byreader", path: "/system/app/Boyue-Launcher/Boyue-Launcher.apk", icon: true, kb: 88810 },
  { id: "com.boyue.filemanager", path: "/system/app/BoyueFileManager/BoyueFileManager.apk", icon: true },
  { id: "com.bia.tt", path: "/system/app/Teacher-Tech/Teacher-Tech.apk", icon: true, kb: 18400 },
  { id: "org.koboc.collect.android", path: "/system/app/KoBoCollect/KoBoCollect.apk", icon: true },
  { id: "com.DeviceTest", path: "/system/app/ByDeviceTest/ByDeviceTest.apk", icon: true },
  { id: "com.cghs.stresstest", path: "/system/priv-app/StressTest/StressTest.apk", kb: 3754 },
  { id: "com.android.bips", path: "/system/app/BuiltInPrintService/BuiltInPrintService.apk" },
  { id: "com.android.cts.ctsshim", path: "/system/app/CtsShimPrebuilt/CtsShimPrebuilt.apk" },
  { id: "com.android.bluetoothmidiservice", path: "/system/app/BluetoothMidiService/BluetoothMidiService.apk" },
  { id: "com.android.musicfx", path: "/system/priv-app/MusicFX/MusicFX.apk" },
  { id: "com.android.wallpaperpicker", path: "/system/app/WallpaperPicker/WallpaperPicker.apk" },
  { id: "com.android.managedprovisioning", path: "/system/priv-app/ManagedProvisioning/ManagedProvisioning.apk" },
  { id: "com.android.browser", path: "/system/app/Browser/Browser.apk", icon: true },
  { id: "com.android.music", path: "/system/app/Music/Music.apk", icon: true },
  { id: "com.android.gallery3d", path: "/system/app/Gallery2/Gallery2.apk", icon: true },
  { id: "com.google.android.tts", path: "/system/app/GoogleTTS/GoogleTTS.apk" },
  { id: "com.android.vending", path: "/system/priv-app/Phonesky/Phonesky.apk", icon: true, kb: 36511 },
  { id: "com.google.android.gms", path: "/system/priv-app/GmsCore/GmsCore.apk", kb: 106171 },
  { id: "com.google.android.gsf", path: "/system/priv-app/GoogleServicesFramework/GoogleServicesFramework.apk", kb: 11983 },
  { id: "com.google.android.partnersetup", path: "/system/priv-app/GooglePartnerSetup/GooglePartnerSetup.apk", kb: 4887 },
  { id: "com.vendor.mystery.helper", path: "/system/app/VendorHelper/VendorHelper.apk" },
  { id: "org.koreader.launcher", path: "/data/app/org.koreader.launcher-1/base.apk", icon: true, user: true },
];

const PROPS: Record<string, string> = {
  "ro.product.model": "X6",
  "ro.product.manufacturer": "EBOOK",
  "ro.build.version.release": "8.1.0",
  "ro.build.version.sdk": "27",
  "ro.board.platform": "rk3326",
  "ro.product.cpu.abilist": "armeabi-v7a,armeabi",
  "ro.build.display.id": "Demo-Read-V3.1.0",
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the demo shows for "Screenshot": a drawing of a library page. */
const DEMO_SCREEN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1072 1448" width="1072" height="1448">
<rect width="1072" height="1448" fill="#f4f4f1"/><rect x="0" y="0" width="1072" height="96" fill="#e4e4df"/>
<text x="56" y="62" font-family="serif" font-size="40" fill="#222">Library</text>
${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${56 + (i % 3) * 330}" y="${150 + Math.floor(i / 3) * 520}" width="290" height="420" fill="#d6d6d0" stroke="#999"/><rect x="${56 + (i % 3) * 330}" y="${590 + Math.floor(i / 3) * 520}" width="${180 + (i * 37) % 100}" height="22" fill="#bbb"/>`).join("")}
<text x="56" y="1400" font-family="sans-serif" font-size="28" fill="#666">Demo e-reader</text></svg>`;

/** The demo's own sleep and power-off pictures, like a maker's logo screens. */
const demoPicture = (dark: boolean, line: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1072 1448" width="1072" height="1448">
<rect width="1072" height="1448" fill="${dark ? "#1d1d1b" : "#f4f4f1"}"/><rect width="1072" height="110" fill="#f4f4f1"/>
<text x="56" y="70" font-family="sans-serif" font-size="30" fill="#222">${line}</text>
<text x="536" y="760" text-anchor="middle" font-family="serif" font-size="96" fill="${dark ? "#f4f4f1" : "#222"}">Demo Reader</text></svg>`;

export function demoShell(delayMs = 350): Shell & { hidden: Set<string> } {
  const APPS = [...BASE_APPS];
  const hidden = new Set<string>();
  const settings: Record<string, string> = { screen_off_timeout: "1800000", enable_standby_random: "1", fullscreen_flush: "20" };
  let a2Mode = 2;
  // When each sleep-screen file was last written, as Boyue's /data/misc files would show.
  const screenStamps = [0, 0, 0];
  const books = new Map<string, number>([["The Odyssey.epub", 812_344], ["Field notes.pdf", 2_406_101], ["Comics/The Moon Tide 01.cbz", 18_204_330]]);
  const enc = new TextEncoder();
  // KOReader's own files and one book's highlights, as on a real e-reader.
  const files = new Map<string, Uint8Array>([
    ["/sdcard/koreader/settings.reader.lua", enc.encode('return {\n    ["night_mode"] = false,\n    ["copt_font_size"] = 22,\n}\n')],
    ["/sdcard/koreader/history.lua", enc.encode('return {\n    [1] = { ["file"] = "/sdcard/Books/The Odyssey.epub", ["time"] = 1795800000 },\n}\n')],
    ["/sdcard/koreader/settings/statistics.sqlite3", new Uint8Array(4096)],
    ["/sdcard/koreader/cache/cr3cache/cr3cache.inx", new Uint8Array(57)],
    ["/sdcard/koreader/help/quickstart-en.html", enc.encode("<html></html>")],
    ["/sdcard/Books/The Odyssey.sdr/metadata.epub.lua", enc.encode('return {\n    ["annotations"] = { [1] = { ["text"] = "Sing to me of the man, Muse" } },\n    ["percent_finished"] = 0.31,\n}\n')],
    ["/system/vendor/media/standby.jpg", enc.encode(demoPicture(false, "Sleeping. Press the power button to wake."))],
    ["/system/vendor/media/poweroff.jpg", enc.encode(demoPicture(true, "Switched off. Hold the power button to start."))],
    ["/system/vendor/media/nopower.jpg", enc.encode(demoPicture(true, "Battery empty. Please charge."))],
  ]);
  // Like the real X6 this demo is based on: four years behind, set to Shanghai time.
  const clockBehindMs = 137_739_000_000;
  const present = () => APPS.filter((a) => !hidden.has(a.id));
  const list = (apps: DemoApp[], withPath = false) =>
    apps.map((a) => `package:${withPath ? a.path + "=" : ""}${a.id}`).join("\n");
  const activities = (apps: DemoApp[]) => apps.map((a) => `  ${a.id}/.MainActivity`).join("\n");

  const answers: Record<string, () => string> = {
    getprop: () => Object.entries(PROPS).map(([k, v]) => `[${k}]: [${v}]`).join("\n"),
    "pm list packages -u -f": () => list(APPS, true),
    "pm list packages -s": () => list(present().filter((a) => !a.user)),
    "pm list packages -d": () => "",
    "pm list packages": () => list(present()),
    "-c android.intent.category.HOME": () => activities(present().filter((a) => a.id === "com.boyue.app.byreader")),
    "-c android.intent.category.LAUNCHER": () => activities(present().filter((a) => a.icon)),
    "settings get secure default_input_method": () => "com.android.inputmethod.latin/.LatinIME",
    "dumpsys webviewupdate": () => "  Current WebView package (name, version): (com.android.webview, 61.0.3163.98)",
    "cat /proc/meminfo": () => "MemTotal:         962976 kB",
  };

  return {
    kind: "demo",
    hidden,
    async run(command: string) {
      await wait(delayMs);
      const hide = command.match(/^pm uninstall --user 0 (\S+)/);
      if (hide) {
        if (!APPS.some((a) => a.id === hide[1])) return `Failure [not installed for 0]`;
        if (hide[1] === "com.vendor.mystery.helper") return "Failure [DELETE_FAILED_USER_RESTRICTED]";
        hidden.add(hide[1]);
        return "Success";
      }
      if (command.startsWith("pm install -r ")) {
        await wait(delayMs * 3);
        const app = APPS.find((a) => a.id === "info.plateaukao.einkbro");
        if (!app) APPS.push({ id: "info.plateaukao.einkbro", path: "/data/app/info.plateaukao.einkbro-1/base.apk", icon: true, user: true });
        return "Success";
      }
      const removeBook = command.match(/^rm -f '\/sdcard\/Books\/(.+)'$/);
      if (removeBook) {
        books.delete(removeBook[1].replace(/'\\''/g, "'"));
        return "";
      }
      if (command.startsWith("rm -f ") || (command.startsWith("mkdir -p ") && !command.includes("find "))) return "";
      if (command.startsWith("date +%s%z")) return `${Math.floor((Date.now() - clockBehindMs) / 1000)}+0800\nAsia/Shanghai\n1`;
      if (/^(input |am start |am force-stop )/.test(command)) return "";
      if (command.startsWith("find /sdcard/koreader/")) {
        return [...files].map(([path, data]) => `${data.length}|${path}`).join("\n");
      }
      if (command.includes("@@cleanslate:battery")) {
        return "@@cleanslate:battery\n  AC powered: false\n  USB powered: true\n  status: 2\n  level: 78\n  scale: 100\n@@cleanslate:storage\n" +
          "Filesystem     1K-blocks    Used Available Use% Mounted on\n/data/media     11976684 1056956  10919728   9% /storage/emulated";
      }
      if (command.startsWith("settings get global window_animation_scale")) {
        const k = ["window_animation_scale", "transition_animation_scale", "animator_duration_scale", "screen_off_timeout"];
        return k.map((key) => settings[key] ?? "null").join("\n");
      }
      if (/^settings (put|delete) /.test(command)) {
        for (const part of command.split("; ")) {
          const m = part.match(/^settings (put|delete) (?:global|system) (\w+)(?: (\S+))?/);
          if (m) m[1] === "put" ? (settings[m[2]] = m[3]) : delete settings[m[2]];
        }
        return "";
      }
      if (command.includes("find /sdcard/Books/ -maxdepth 4 -type f")) {
        return [...books].map(([name, bytes]) => `${bytes}|/sdcard/Books/${name}`).join("\n");
      }
      if (command.includes("@@cleanslate:receiver")) {
        const pictures = [...files.keys()].filter((p) => p.startsWith("/sdcard/Wallpaper/")).map((p) => p.slice("/sdcard/Wallpaper/".length));
        return [
          "@@cleanslate:receiver", "com.android.settings/.boyue.BoyueReceiver",
          "@@cleanslate:sleep", settings.path_standby ?? "null",
          "@@cleanslate:off", settings.path_power_off ?? "null",
          "@@cleanslate:shuffle", settings.enable_standby_random ?? "null",
          "@@cleanslate:folder", ...pictures,
          "@@cleanslate:size", "Physical size: 1072x1448",
        ].join("\n");
      }
      if (command.startsWith("date +%s; stat ")) return [Math.floor(Date.now() / 1000), ...screenStamps].join("\n");
      // Boyue's refresh controls: A2 on for everything, like the X6 this demo is based on.
      if (command.includes("@@cleanslate:brand")) {
        return ["@@cleanslate:brand", "boyue-likebook", "@@cleanslate:current", String(a2Mode), "@@cleanslate:global", String(a2Mode),
          "@@cleanslate:pages", settings.fullscreen_flush ?? "null"].join("\n");
      }
      if (command.startsWith("cmd statusbar expand-settings")) {
        a2Mode = a2Mode === 2 ? -1 : 2;
        return "pressed";
      }
      const wallpaper = command.match(/SET_WALLPAPER --ei flagBitmap (\d) --es filePath '(.+)'/);
      if (wallpaper) {
        const flag = Number(wallpaper[1]);
        const path = wallpaper[2].replace(/'\\''/g, "'");
        if (!files.has(path.replace(/^\/mnt\/sdcard\//, "/sdcard/"))) return "";
        screenStamps[flag] = Math.floor(Date.now() / 1000);
        if (flag === 0) settings.path_standby = path;
        if (flag === 1) settings.path_power_off = path;
        return "";
      }
      if (command.startsWith("am broadcast")) return "";
      if (command.startsWith("screencap -p ")) return command.match(/screencap -p (\S+)/)![1];
      const restore = command.match(/^(?:cmd package|pm) install-existing --user 0 (\S+)/);
      if (restore) {
        if (!APPS.some((a) => a.id === restore[1])) return `Error: package ${restore[1]} doesn't exist`;
        hidden.delete(restore[1]);
        return `Package ${restore[1]} installed for user: 0`;
      }
      if (command.startsWith("dumpsys meminfo")) {
        await wait(delayMs * 3);
        const lines = present().filter((a) => a.kb).map((a) => `    ${a.kb!.toLocaleString("en-US")}K: ${a.id} (pid 1234)`);
        return ["Total PSS by process:", ...lines, "", "Total PSS by OOM adjustment:"].join("\n");
      }
      // The snapshot command: answer each "echo marker; command" part in turn.
      return command
        .split("; ")
        .map((part) => {
          if (part.startsWith("echo ")) return part.slice(5);
          const key = Object.keys(answers).find((k) => part.includes(k) && (k !== "pm list packages" || /pm list packages 2>/.test(part)));
          return key ? answers[key]() : "";
        })
        .join("\n");
    },
    async push(remotePath: string, data: Blob, onProgress?: (fraction: number) => void) {
      for (const step of [0.25, 0.5, 0.75, 0.999]) {
        await wait(delayMs / 4);
        onProgress?.(step);
      }
      const name = remotePath.slice("/sdcard/Books/".length);
      if (remotePath.startsWith("/sdcard/Books/") && !name.includes("/")) books.set(name, data.size);
      else if (remotePath.startsWith("/sdcard/")) files.set(remotePath, new Uint8Array(await data.arrayBuffer()));
    },
    async pull(remotePath: string) {
      await wait(delayMs / 2);
      const file = files.get(remotePath);
      if (file) return file;
      return enc.encode(DEMO_SCREEN);
    },
    async close() {},
  };
}
