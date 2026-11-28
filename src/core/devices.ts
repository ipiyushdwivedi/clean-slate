import { GOOGLE_BUNDLE } from "./knowledge.ts";
import type { DeviceProfile, UsbDebuggingGuide } from "./types.ts";

const prop = (props: Record<string, string>, key: string) => (props[key] ?? "").trim();

/** Boyue-built 6" readers sold as "X6", including school editions. Checked on a real X6, firmware Read-V3.1.0. */
const boyueX6: DeviceProfile = {
  id: "boyue-x6",
  name: "X6 (Boyue)",
  matches: (p) => prop(p, "ro.product.model") === "X6" && /rk3326|rockchip/i.test(prop(p, "ro.board.platform") + prop(p, "ro.build.fingerprint")),
  apps: {
    "com.boyue.app.byreader": { name: "Reader and home screen", about: "The bookshelf, the reading app and the home screen.", verdict: "keep", note: "This is the e-reader's home screen. Without it there is nothing to return to." },
    "com.boyue.filemanager": { name: "File manager", about: "Browses the files on the e-reader.", verdict: "keep", note: "It is the only way to find and install app files on the device itself." },
    "com.bia.tt": { name: "Teacher-Tech (school app)", about: "A classroom app that comes with the school edition.", verdict: "remove" },
    "org.koboc.collect.android": { name: "KoBoCollect (survey app)", about: "Fills in field surveys and forms for the KoBo data platform.", verdict: "remove" },
    "com.DeviceTest": { name: "Factory device test", about: "Screen, button and battery tests used on the production line.", verdict: "remove" },
    "com.cghs.stresstest": { name: "Factory stress test", about: "Reboot and endurance tests used on the production line. It keeps running in the background.", verdict: "remove" },
  },
  bundles: [GOOGLE_BUNDLE],
  usbDebugging: {
    unlock: [
      "From the home screen, open Settings.",
      "Tap the round arrow to the right of the device details at the top. This opens About device.",
      "Find Build number in the list and tap it seven times in a row. A message confirms that Developer options is unlocked.",
      "Developer options now appears near the bottom of the same About device list.",
    ],
    enable: [
      "In About device, tap Developer options.",
      "Check that the switch at the top of the page, labelled On, is switched on.",
      "Scroll down a little to the Debugging heading and turn on USB debugging. Its small print reads \"Debug mode when USB is connected\". Tap OK if it asks you to confirm.",
    ],
    basis: "screens",
  },
};

/** Onyx Boox C69 M Star (Star Education edition). App list from the MIT-licensed boox-debloat project. */
const booxC69: DeviceProfile = {
  id: "boox-c69-m-star",
  name: "Onyx Boox C69 M Star",
  matches: (p) => prop(p, "ro.product.model") === "C69_M_STAR",
  credit: "App list adapted from RodrickRK/boox-debloat (MIT).",
  apps: {
    "com.onyx": { name: "Boox home screen and library", about: "The home screen and file browser.", verdict: "keep", note: "It runs the home screen and sets the sleep picture." },
    "com.onyx.android.ksync": { name: "Onyx sync", about: "Background sync used by the Boox apps.", verdict: "keep", note: "Without it, setting a sleep picture hangs or fails." },
    "com.onyx.screenmanager": { name: "Onyx screen manager", about: "Shows the sleep and power-off screens.", verdict: "keep", note: "The sleep screen depends on it." },
    "com.simplemobiletools.gallery": { name: "Boox Gallery", about: "Opens pictures for the file browser.", verdict: "keep", note: "Needed to pick pictures, including the sleep picture." },
    "com.onyx.android.onyxotaservice": { name: "Onyx updates", about: "Fetches firmware updates from Onyx.", verdict: "keep", note: "Without it the e-reader never gets firmware updates." },
    "com.onyx.kreader": { name: "NeoReader", about: "The built-in reading app.", verdict: "keep", note: "Books open in it by default." },
    "com.bia.tt": { name: "Pre-installed school app", about: "A classroom app that comes with the education edition.", verdict: "remove" },
    "com.onyx.android.production.test": { name: "Onyx production test", about: "Tests used on the production line.", verdict: "remove" },
    "com.onyx.factorytest": { name: "Onyx factory test", about: "Tests used on the production line.", verdict: "remove" },
    "com.onyx.mail": { name: "Onyx Mail", about: "A basic email app.", verdict: "remove" },
    "com.qualcomm.embms": { name: "Mobile broadcast", about: "Receives TV-style broadcasts over a mobile network.", verdict: "remove" },
    "com.qualcomm.qti.dynamicddsservice": { name: "Dual-SIM data switch", about: "Chooses which SIM card carries data.", verdict: "remove" },
    "com.qualcomm.qti.sva": { name: "Voice wake-up", about: "Listens for a spoken wake word.", verdict: "remove" },
    "com.qualcomm.qti.uimGbaApp": { name: "SIM authentication", about: "Signs in to a mobile network with a SIM card.", verdict: "remove" },
    "com.qualcomm.qti.xrvd.service": { name: "XR video service", about: "Video service for VR headsets.", verdict: "remove" },
    "vendor.qti.iwlan": { name: "Wi-Fi calling", about: "Phone calls over Wi-Fi through a mobile carrier.", verdict: "remove" },
  },
  bundles: [GOOGLE_BUNDLE],
  usbDebugging: {
    unlock: null,
    enable: [
      "On the e-reader, open Apps.",
      "Tap the menu at the top right, then App management.",
      "Turn on USB Debug Mode.",
    ],
    basis: "reported",
  },
};

export const PROFILES: DeviceProfile[] = [boyueX6, booxC69];

export const GENERIC_USB_DEBUGGING: UsbDebuggingGuide = {
  unlock: [
    "Open Settings on the e-reader.",
    "Find About. It may be called About tablet, About device or Device info, and is often at the bottom or under System.",
    "Find Build number and tap it seven times in a row. A message confirms that Developer options is unlocked. Some makers use Version number or Software version instead.",
  ],
  enable: [
    "Go back one screen and open Developer options. It is usually in Settings, under System, or in the About screen.",
    "Check that the switch at the top of the page is on.",
    "Turn on USB debugging, in the Debugging section. Tap OK if it asks you to confirm.",
  ],
  basis: "general",
};

export function findProfile(props: Record<string, string>): DeviceProfile | null {
  return PROFILES.find((profile) => profile.matches(props)) ?? null;
}
