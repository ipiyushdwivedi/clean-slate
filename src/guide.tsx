import { useEffect, useRef, useState } from "preact/hooks";
import { GENERIC_USB_DEBUGGING, PROFILES } from "./core/devices.ts";

type Os = "windows" | "mac" | "linux" | "chromeos" | "android";

function detectOs(): Os {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/CrOS/i.test(ua)) return "chromeos";
  if (/Windows/i.test(ua)) return "windows";
  if (/Mac/i.test(ua)) return "mac";
  return "linux";
}

const OS_NAMES: Record<Os, string> = {
  windows: "Windows", mac: "Mac", linux: "Linux", chromeos: "Chromebook", android: "Android phone",
};

/** Staged steps for switching on USB debugging, with a picker for the models we know. */
export function UsbDebuggingSteps({ profileId }: { profileId?: string }) {
  const [chosen, setChosen] = useState(profileId ?? "other");
  const profile = PROFILES.find((p) => p.id === chosen);
  const guide = profile?.usbDebugging ?? GENERIC_USB_DEBUGGING;
  let stage = 0;
  return (
    <div class="stages">
      <div class="tabs" role="group" aria-label="Your e-reader">
        {PROFILES.map((p) => (
          <button type="button" aria-pressed={chosen === p.id} onClick={() => setChosen(p.id)}>{p.name}</button>
        ))}
        <button type="button" aria-pressed={chosen === "other"} onClick={() => setChosen("other")}>Another e-reader</button>
      </div>

      {guide.unlock ? (
        <section class="stage">
          <h4><span class="stage-no">{++stage}</span>Unlock Developer options</h4>
          <p class="stage-why">
            USB debugging lives in a settings menu called Developer options, which Android hides until you unlock it.
            You only do this once. If you can already see Developer options, skip to the next part.
          </p>
          <ol>{guide.unlock.map((step) => <li>{step}</li>)}</ol>
        </section>
      ) : (
        <p class="stage-why">This model has its own USB debugging switch, so you don't need to unlock Developer options.</p>
      )}

      <section class="stage">
        <h4><span class="stage-no">{++stage}</span>Turn on USB debugging</h4>
        <ol>{guide.enable.map((step) => <li>{step}</li>)}</ol>
      </section>

      <section class="stage">
        <h4><span class="stage-no">{++stage}</span>Plug in and allow this computer</h4>
        <ol>
          <li>Connect the e-reader with a USB cable that carries data. Cables that came with a charger often carry power only.</li>
          <li>Press <b>Connect e-reader</b> on this page and choose the e-reader in the browser's list.</li>
          <li>The e-reader asks <b>Allow USB debugging?</b> Tick <b>Always allow from this computer</b> and tap <b>OK</b>.</li>
        </ol>
      </section>

      <p class="stage-note">
        {guide.basis === "general" &&
          "Menu names differ between makers. If you can't find Build number or Developer options, search the web for your model's name plus \"USB debugging\"."}
        {guide.basis === "screens" &&
          `The menus and labels were checked on a real ${profile!.name}. The seven-tap unlock is standard Android and wasn't re-run there, because that device was already unlocked.`}
        {guide.basis === "reported" &&
          `These steps come from other owners' instructions for the ${profile!.name}. We haven't followed them on one ourselves.`}
      </p>
    </div>
  );
}

function OsSetup() {
  const [os, setOs] = useState<Os>(detectOs);
  return (
    <div>
      <div class="tabs" role="group" aria-label="What you are using">
        {(Object.keys(OS_NAMES) as Os[]).map((key) => (
          <button type="button" aria-pressed={os === key} onClick={() => setOs(key)}>{OS_NAMES[key]}</button>
        ))}
      </div>
      {os === "mac" && <p>Nothing to install. Use Chrome, Edge, Brave or Opera. Safari and Firefox can't talk to USB devices.</p>}
      {os === "chromeos" && <p>Nothing to install. Chrome on a Chromebook works as it is.</p>}
      {os === "android" && (
        <p>
          Use Chrome on the phone and a cable or adapter that plugs the e-reader into the phone (often sold as
          "USB-C to USB-C" or "OTG"). When Android asks which app should handle the device, choose Chrome.
        </p>
      )}
      {os === "windows" && (
        <>
          <p>Use Chrome or Edge. Most e-readers work as soon as they're plugged in.</p>
          <p>
            If the e-reader doesn't show up in the picker, Windows is missing its driver. Install Google's
            "Google USB Driver" (search for that name on developer.android.com), then in Device Manager right-click
            the e-reader, choose <b>Update driver</b>, and point it at the folder you downloaded.
          </p>
        </>
      )}
      {os === "linux" && (
        <>
          <p>Use Chrome, Chromium, Edge or Brave. Linux needs one-time permission to let a browser open the e-reader:</p>
          <ul>
            <li>Debian, Ubuntu, Mint: <code>sudo apt install android-sdk-platform-tools-common</code></li>
            <li>Fedora: <code>sudo dnf install android-tools</code></li>
            <li>Arch, Manjaro: <code>sudo pacman -S android-udev</code></li>
          </ul>
          <p>Then unplug the e-reader and plug it back in. Browsers installed as Snap or Flatpak may also need USB access switched on in their permissions.</p>
          <p>
            If you use the <code>adb</code> program, it holds on to the e-reader. Run <code>adb kill-server</code> before
            connecting here.
          </p>
        </>
      )}
    </div>
  );
}

export function Guide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} class="guide" onClose={onClose} aria-labelledby="guide-title">
      <div class="body">
        <div class="guide-top">
          <h2 id="guide-title">How to use Clean Slate</h2>
          <button type="button" class="btn quiet small" onClick={onClose}>Close</button>
        </div>
        <div class="guide-body">
          <ul class="toc" aria-label="In this guide">
            <li><a href="#g-what">What it does</a></li>
            <li><a href="#g-need">What you need</a></li>
            <li><a href="#g-debug">Turn on USB debugging and connect</a></li>
            <li><a href="#g-choose">Choose and remove</a></li>
            <li><a href="#g-restore">Bring an app back</a></li>
            <li><a href="#g-add">Add apps</a></li>
            <li><a href="#g-more">Books, backups, settings and control</a></li>
            <li><a href="#g-fix">If something goes wrong</a></li>
            <li><a href="#g-faq">Common questions</a></li>
          </ul>

          <h3 id="g-what">What it does</h3>
          <p>
            E-readers ship with apps most people never use: factory test tools, school software, phone features for a
            SIM card the device doesn't have. Some run in the background and use memory. Clean Slate hides them.
          </p>
          <p>
            Hidden means switched off for you, not erased. The app's files stay on the e-reader, so every app can be
            brought back from this page. Apps the e-reader needs to start, show its home screen or type are locked and
            can't be selected.
          </p>

          <h3 id="g-need">What you need</h3>
          <ul>
            <li>Your e-reader, charged above 20%.</li>
            <li>A USB cable that carries data.</li>
            <li>A computer or Android phone with a supported browser.</li>
          </ul>
          <OsSetup />

          <h3 id="g-debug">Turn on USB debugging and connect</h3>
          <p>
            USB debugging is the switch that lets another device manage the e-reader's apps. It is off by default.
            The steps for your model are on the start page, under <b>Before you connect, turn on USB debugging</b>.
          </p>
          <p>Once connected, the page reads the list of apps. On older e-readers this takes up to 20 seconds.</p>

          <h3 id="g-choose">Choose and remove</h3>
          <p>
            The apps are sorted into groups, and each group says what it is for. Only <b>Recommended to remove</b> starts
            ticked. Press <b>Remove</b>, check the summary, and confirm. Then restart the e-reader so freed memory is
            released.
          </p>

          <h3 id="g-restore">Bring an app back</h3>
          <p>
            Connect again. Anything hidden is listed under <b>Hidden now</b> with a <b>Restore</b> button. The list comes
            from the e-reader itself, so it works from any computer, even if the app was hidden with a different tool.
          </p>
          <p>A restored app comes back as new. Its own settings and saved data from before are not kept.</p>

          <h3 id="g-add">Add apps</h3>
          <p>
            The <b>Add apps</b> tab lists apps that suit e-ink screens and installs app files for you.
          </p>
          <ol>
            <li>Press <b>Get it</b> next to an app. Its own download page opens in a new tab.</li>
            <li>
              Download the <code>.apk</code> file to this computer. If the page offers several, the tab tells you which
              one matches your e-reader's processor.
            </li>
            <li>Back on this page, press <b>Choose an .apk file</b> and pick the download, or drop it on the box.</li>
          </ol>
          <p>
            Installing <b>F-Droid</b> first is the easy route: it is an app store that runs on the e-reader, so you can
            get the rest from there without a cable.
          </p>

          <h3 id="g-more">Books, backups, settings and control</h3>
          <ul>
            <li>
              <b>Books</b> copies book files into the e-reader's Books folder. Choose several at once or drop them on
              the box. If a book with the same name is already there, it stays and the new copy gets a number.
              <b>Delete</b> next to a book removes it from the e-reader.
            </li>
            <li>
              <b>KOReader backup</b>, on the same tab, saves KOReader's settings, reading history and every book's
              highlights and notes as one zip file. <b>Restore a backup</b> puts them back, for example after a factory
              reset. The file can hold logins KOReader saved, so keep it private.
            </li>
            <li>
              <b>Control</b> shows the e-reader's screen. Click the picture to tap, drag to swipe, and use Back and Home.
              You can also type on this keyboard and send the text to the e-reader, which is quicker than an e-ink
              keyboard for Wi-Fi passwords. Only plain keyboard characters can be sent this way.
            </li>
            <li>
              <b>Settings</b> switches off Android's animations, which e-ink screens show as flicker and smears, and
              sets how long the screen stays on without a touch. It explains the screen's refresh modes (full, partial,
              Regal and A2) with a page you can try them on. On Boyue e-readers it also switches A2, clears ghosting, and sets the pictures shown while
              asleep, when switched off and when the battery is empty, from any picture on your computer.
            </li>
            <li><b>Screenshot</b>, next to your e-reader's name, shows what its screen shows right now and lets you save it.</li>
            <li>
              <b>Save this cleanup as a file</b>, under the app list, keeps a list of everything hidden. After a factory
              reset or firmware update, or on a second e-reader of the same kind, press <b>Load a saved cleanup</b> to tick
              the same apps again. Apps kept for safety are never ticked from a list.
            </li>
          </ul>

          <p>
            If the e-reader's clock is wrong, a warning appears under its name. A wrong date stops secure websites from
            opening, so fix it with <b>Open Date &amp; time on the e-reader</b>. Clean Slate can't change the clock
            itself: Android only lets the e-reader's own settings do that.
          </p>

          <h3 id="g-fix">If something goes wrong</h3>
          <dl class="fix">
            <dt>The e-reader isn't in the browser's list</dt>
            <dd>
              Try another cable first; this is the cause most of the time. Check that USB debugging is still on, since
              some e-readers switch it off after a restart. Plug straight into the computer rather than a hub. On
              Windows and Linux, see the set-up notes above.
            </dd>
            <dt>"Another program is already talking to the e-reader"</dt>
            <dd>
              Close Android Studio, phone-management tools and other tabs with this page open. If you use{" "}
              <code>adb</code>, run <code>adb kill-server</code>. Then press Connect again.
            </dd>
            <dt>The "Allow USB debugging?" prompt never appears</dt>
            <dd>
              Wake the e-reader and unlock it. Unplug the cable and plug it back in. If it still doesn't appear, open
              Developer options on the e-reader, tap <b>Revoke USB debugging authorizations</b>, and connect again.
            </dd>
            <dt>The connection drops halfway</dt>
            <dd>
              Nothing is left half-done: each app is hidden in one step. Reconnect and the page shows what was hidden
              and what wasn't, so you can carry on.
            </dd>
            <dt>An app says "The e-reader refused"</dt>
            <dd>The maker has locked that app. It can't be hidden without unlocking the device, which this tool never does.</dd>
            <dt>An app file won't install</dt>
            <dd>
              The page says why. The usual causes are a file for the wrong processor, an app that needs a newer Android
              than the e-reader has (look for an older release), or a bundle such as <code>.xapk</code>, which isn't
              supported.
            </dd>
            <dt>Something stopped working after removing apps</dt>
            <dd>Connect, find the likely app under <b>Hidden now</b>, restore it and restart. If unsure, press <b>Restore all</b>.</dd>
            <dt>The e-reader won't get past its start-up screen</dt>
            <dd>
              This should not happen with the locked list in place. If it does, a factory reset from the e-reader's
              recovery menu brings every hidden app back. It also erases your books and settings, so try reconnecting
              and restoring first.
            </dd>
          </dl>

          <h3 id="g-faq">Common questions</h3>
          <dl class="fix">
            <dt>Does this page send anything to a server?</dt>
            <dd>No. It runs entirely in your browser and talks only to the e-reader over the cable. It has no account, no tracking and no server.</dd>
            <dt>Will hidden apps come back by themselves?</dt>
            <dd>A factory reset brings all of them back. A firmware update may bring some back. If you saved your cleanup as a file, load it to tick the same apps again.</dd>
            <dt>Does it free storage space?</dt>
            <dd>Very little. The gain is memory and battery, plus a tidier app list. The apps' files stay in the system area, which you couldn't use anyway.</dd>
            <dt>Does it void my warranty or root the e-reader?</dt>
            <dd>It doesn't root, unlock or modify system files. It uses the same per-user switch Android itself provides. Warranty terms vary by maker.</dd>
            <dt>My e-reader isn't on the list of known models</dt>
            <dd>
              It still works. Clean Slate uses general rules, protects whatever home screen and keyboard your e-reader is
              using, and marks everything it doesn't know as "not recognised" so nothing is removed by guesswork.
            </dd>
            <dt>Should I switch USB debugging off afterwards?</dt>
            <dd>Yes, if you don't need it. It's a small risk to leave on if you plug the e-reader into computers you don't trust.</dd>
          </dl>
        </div>
      </div>
    </dialog>
  );
}
