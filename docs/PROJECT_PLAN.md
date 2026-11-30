# Offline Windows Shortcut File Converter – Project Plan (Electron + React)

*Electron + React plan: architecture, code snippets, and full feature list for a background Windows app that converts files, extracts audio, and trims video using global shortcuts, entirely offline.*

## 1. Stack: React + Electron

Electron runs the background logic (tray, hotkeys, file selection, job queue) and React renders every popup window; all media work runs in child processes that the main process spawns.

| Layer | Choice | Why |
| --- | --- | --- |
| App shell | Electron | Chromium plus Node in one app, so you can bundle FFmpeg and any native binary |
| Build tool | electron-vite | One config for main, preload and renderer, with hot reload for React |
| UI | React + Tailwind CSS | Fast to build small popups (format picker, trim, progress, settings) |
| UI state | Zustand | Tiny store for popup and job state |
| Language | TypeScript (optional) | Shares IPC channel types between main and renderer; plain JS also works |
| Job queue | p-queue | Limits how many FFmpeg processes run at once |
| Storage | better-sqlite3 | Job history and presets, with a synchronous API that suits the main process |
| Settings | electron-store | Hotkeys and output rules in a JSON file |
| Video / audio | ffmpeg-static + ffprobe-static | Bundled binaries, no install needed |
| Images | sharp | libvips-based, very fast |
| Logging | electron-log | Writes log files you can ask users to send |
| Packaging | electron-builder + electron-updater | NSIS installer and auto-update |

React is used only for windows. Keep the tray, hotkeys, selection resolver and job runner in plain main-process modules so they work even when no window is open.

## 2. Architecture: processes, windows and how they talk

The app is a hidden main process that owns everything important, plus short-lived React popups that only show UI and ask the main process to do the work.

| Part | Runs as | Job | Talks to |
| --- | --- | --- | --- |
| Main process | Electron main (Node) | Tray, global hotkeys, single-instance lock, window manager, job queue, SQLite, settings | Preload (IPC), child processes |
| Selection helper | PowerShell or a small native exe, spawned on demand | Returns the file paths selected in Explorer | Main (via stdout) |
| Preload script | Isolated script in each window | Exposes a small `window.api` through `contextBridge` | Main (`ipcRenderer.invoke`) |
| Popup windows | React in a `BrowserWindow`: picker, trim, progress, settings | UI only, no Node access | Preload API only |
| Media workers | Child processes: ffmpeg, ffprobe, 7z, pandoc | The actual conversion | Main (stdout progress) |

The flow for one conversion:

1. The user presses the global hotkey and the main process fires.
2. Main reads the selected files first, before any window of yours takes focus.
3. Main shows the picker popup near the cursor and sends it the file list and detected types.
4. The user picks a target format or preset, and React calls `window.api.startJob(...)`.
5. Main queues the job, spawns the worker, and streams progress back with `webContents.send`.
6. On completion Main shows a toast, offers "open folder", and writes the job to SQLite.

Create the popup once at startup and keep it hidden, so the hotkey shows it instantly instead of waiting for React to load:

```js
const popup = new BrowserWindow({
  width: 420, height: 320, show: false, frame: false,
  alwaysOnTop: true, skipTaskbar: true, resizable: false,
  webPreferences: {
    preload: path.join(__dirname, '../preload/index.js'),
    contextIsolation: true, nodeIntegration: false, sandbox: true
  }
})

const ok = globalShortcut.register('Ctrl+Alt+C', async () => {
  const files = await getSelectedFiles()      // read selection BEFORE showing the popup
  if (!files.length) return
  const pt = screen.getCursorScreenPoint()
  const area = screen.getDisplayNearestPoint(pt).workArea
  popup.setPosition(Math.min(pt.x, area.x + area.width - 420),
                    Math.min(pt.y, area.y + area.height - 320))
  popup.webContents.send('files:selected', files)
  popup.show(); popup.focus()
})
if (!ok) { /* hotkey taken: show a notice and let the user rebind */ }
```

Setup details that matter in Electron:

- Keep the app alive with no windows: do not call `app.quit()` on `window-all-closed`, and hide popups on blur instead of closing them.
- Call `app.requestSingleInstanceLock()` so a second launch just focuses the first, and `app.setLoginItemSettings({ openAtLogin: true })` for start on login.
- Security defaults: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The renderer never touches `fs` or `child_process`; it only calls the few methods you expose in preload.
- Validate every IPC argument in the main process (file paths, format names, trim times), because the renderer is untrusted input.

## 3. Project structure

Start from the electron-vite React template and split the code by process, so main-process logic never leaks into UI code:

```text
quickconvert/
├─ electron.vite.config.ts
├─ electron-builder.yml
├─ resources/
│  ├─ bin/                 # ffmpeg.exe, ffprobe.exe, 7z.exe, pandoc.exe
│  └─ icons/
├─ scripts/
│  └─ get-selection.ps1    # Explorer selection helper
├─ src/
│  ├─ main/
│  │  ├─ index.ts          # lifecycle, single instance, tray
│  │  ├─ hotkeys.ts        # register / rebind / conflict handling
│  │  ├─ selection.ts      # runs the selection helper
│  │  ├─ windows.ts        # create, position and hide popups
│  │  ├─ ipc.ts            # validated IPC handlers
│  │  ├─ jobs/
│  │  │  ├─ queue.ts       # p-queue, cancel, retry
│  │  │  ├─ ffmpeg.ts      # spawn + progress parsing
│  │  │  ├─ image.ts       # sharp
│  │  │  └─ document.ts    # pandoc, pdf-lib, 7z
│  │  ├─ db.ts             # better-sqlite3: history, presets
│  │  └─ settings.ts       # electron-store
│  ├─ preload/
│  │  └─ index.ts          # contextBridge API
│  └─ renderer/
│     ├─ index.html
│     └─ src/
│        ├─ windows/       # Picker, Trim, Progress, Settings
│        ├─ components/    # Timeline, FormatList, JobRow
│        └─ store/         # Zustand stores
└─ package.json
```

Use one renderer bundle and pick the screen from the URL hash (`#/picker`, `#/trim`, `#/progress`, `#/settings`). That keeps load time low and lets every popup share components and styles.

## 4. Finding the selected file from Electron

A global shortcut does not say which file is highlighted, so build the resolver as a chain: the Explorer COM query first, the clipboard trick as a fallback, and the context menu as a backup that always works.

### Method 1: Explorer COM query (primary)

Ask the foreground Explorer window for its selected items. Save this as `scripts/get-selection.ps1` and ship it as an extra resource (it must live outside the asar archive so PowerShell can open it):

```powershell
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type @"
using System; using System.Runtime.InteropServices;
public class FG { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); }
"@
$h = [FG]::GetForegroundWindow().ToInt64()
$shell = New-Object -ComObject Shell.Application
foreach ($w in $shell.Windows()) {
  if ($w.HWND -eq $h) { $w.Document.SelectedItems() | ForEach-Object { $_.Path } }
}
```

Call it from the main process:

```js
import { execFile } from 'node:child_process'

export function getSelectedFiles() {
  return new Promise((resolve) => {
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { windowsHide: true, timeout: 3000 },
      (err, stdout) => resolve(err ? [] : stdout.split(/\r?\n/).filter(Boolean)))
  })
}
```

- A cold PowerShell start costs a few hundred milliseconds (approximate). If that feels slow, keep one long-lived PowerShell process reading requests on stdin, or replace the script with a tiny compiled C# helper exe.
- Read the selection before you show your popup, because showing it changes the foreground window.
- The desktop is not in `Shell.Windows()`, so use Method 2 when the foreground window is the desktop.

### Method 2: clipboard fallback

Run the helper with `-STA`, save the current clipboard, send Ctrl+C with `SendKeys`, read the copied files with `Clipboard.GetFileDropList()`, then restore the old clipboard. The hotkey's own modifier keys are still held when the script starts, so wait briefly for them to be released before sending Ctrl+C.

### Method 3: context menu and multi-select

Register a right-click entry for all files under `HKCU\Software\Classes\*\shell\QuickConvert\command`, pointing to `"C:\...\QuickConvert.exe" --convert "%1"`. Writing to HKCU needs no admin rights, and you can add it from the installer or on first run.

With several files selected, Windows launches one process per file. Your single-instance lock turns those into `second-instance` events, so collect the file paths from each event's `argv` and debounce for about 300 ms before opening one picker for the whole batch.

### Method 4: drag and drop

Let users drop files on the tray popup or a small floating widget. In the preload script, use `webUtils.getPathForFile(file)` to get the real path, since recent Electron versions no longer expose `File.path` to the renderer.

## 5. Conversion engine: bundling the tools in Electron

Ship every tool inside the installer and run it from the main process as a child process, so a long conversion never freezes a window and nothing is downloaded at runtime.

| Type | Tool | Notes |
| --- | --- | --- |
| Video, audio | ffmpeg + ffprobe | Child process; read live progress from `-progress pipe:1` |
| Images | sharp | Native module; covers PNG, JPG, WebP, AVIF, TIFF |
| PDF | pdf-lib or MuPDF | Merge, split, compress, PDF to images |
| Text documents | Pandoc | DOCX, MD, HTML, TXT conversions |
| Office to PDF | LibreOffice (headless) | About 300 MB, so make it an optional add-on |
| Archives | 7-Zip CLI | zip, 7z, tar |

Put the binaries in `resources/bin` and resolve them differently in development and in the packaged app:

```js
const bin = (name) => app.isPackaged
  ? path.join(process.resourcesPath, 'bin', name)      // extraResources
  : path.join(__dirname, '../../resources/bin', name)
```

Run FFmpeg with an argument array (never a shell string, so paths with spaces and unicode are safe) and turn its progress output into percentages. `out_time_ms` is reported in microseconds, and the total duration comes from one `ffprobe` call before the job starts:

```js
function runFfmpeg(args, durationMs, onProgress) {
  const p = spawn(bin('ffmpeg.exe'),
    ['-hide_banner', '-nostats', '-y', '-progress', 'pipe:1', ...args],
    { windowsHide: true })
  p.stdout.on('data', (chunk) => {
    const m = [...chunk.toString().matchAll(/out_time_ms=(\d+)/g)].pop()
    if (m) onProgress(Math.min(100, (Number(m[1]) / 1000 / durationMs) * 100))
  })
  const done = new Promise((resolve, reject) =>
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error('ffmpeg exit ' + code)))))
  return { done, cancel: () => p.stdin.write('q') }   // 'q' lets FFmpeg close the file cleanly
}
```

Starting recipes for the main jobs (replace `S` with the start time and `D` with the duration in seconds):

| Task | FFmpeg arguments |
| --- | --- |
| Convert to MP4 | `-i in -c:v libx264 -crf 23 -preset medium -c:a aac out.mp4` |
| Extract MP3 | `-i in -vn -c:a libmp3lame -q:a 2 out.mp3` |
| Fast trim (lossless) | `-ss S -i in -t D -c copy out` |
| Precise trim | `-ss S -i in -t D -c:v libx264 -c:a aac out` |
| Video to GIF | `-i in -vf "fps=12,scale=480:-1:flags=lanczos" out.gif` |
| Compress to a size | Target video bitrate = size in bits divided by duration, minus audio bitrate; run two-pass x264 |

Hardware encoding: at startup, test `h264_nvenc`, `h264_qsv` and `h264_amf` with a one-second dummy encode, remember which one works, and fall back to `libx264`. Check that your FFmpeg build includes those encoders (`ffmpeg -encoders`); full Windows builds such as the gyan.dev or BtbN ones usually do.

## 6. Trim popup: React UI, preview and export

The trim window is a React screen that previews the video in a `<video>` tag, lets the user drag in and out handles, and sends only a start time, an end time and a mode to the main process.

The small API the renderer gets from the preload script (nothing else is exposed):

```ts
// preload/index.ts
contextBridge.exposeInMainWorld('api', {
  onFiles:    (cb) => ipcRenderer.on('files:selected', (_e, files) => cb(files)),
  startJob:   (job)  => ipcRenderer.invoke('job:start', job),
  trim:       (opts) => ipcRenderer.invoke('job:trim', opts),   // { id, start, end, mode }
  cancel:     (id)   => ipcRenderer.invoke('job:cancel', id),
  onProgress: (cb)   => ipcRenderer.on('job:progress', (_e, p) => cb(p))
})
```

**Playing a local file.** Do not point `<video src>` at a `file://` path; the renderer is served from a dev server or a packaged page and will block it. Register a custom `media://` protocol that maps a one-time token to a file you already approved when the popup opened, so the renderer cannot read arbitrary paths:

```js
// before app ready
protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { stream: true, supportFetchAPI: true } }
])

app.whenReady().then(() => {
  protocol.handle('media', (req) => {
    const file = approvedFiles.get(new URL(req.url).hostname)   // token -> path
    if (!file) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString(), { headers: req.headers })
  })
})
// renderer: <video src={`media://${token}`} />   (test that seeking works on large files)
```

**Formats Chromium cannot play.** The `<video>` tag does not decode every codec (H.265/HEVC and some MKV or AVI files often fail). When ffprobe reports an unsupported codec, build a small preview proxy first (for example 480p H.264 with `-preset ultrafast`), play that in the popup, and still run the final trim on the original file.

**Timeline and controls.**

- Dual-handle timeline with a thumbnail strip: one ffprobe call for duration and frame rate, then one FFmpeg call such as `-vf "fps=1/N,scale=160:-1"` for about 12 thumbnails, written to a temp folder that you delete when the popup closes.
- Keyboard: Space to play or pause, I and O to set the in and out points, arrow keys to step one frame (Shift for one second), Enter to export, Esc to close.
- Optional loop of the selected range, and a live label showing the length of the clip.

**Export modes.**

- **Fast:** `-c copy`; instant and lossless, but the start snaps to the nearest earlier keyframe, so say so in the UI.
- **Precise:** re-encodes with the detected hardware encoder or `libx264`; slower, but frame-accurate.
- **Audio only:** trims and extracts the audio to MP3 or M4A in one step.

In the main process, validate `0 <= start < end <= duration` before building the FFmpeg arguments, write to `name_trimmed.ext` with automatic renaming on collisions, and reuse the same progress and cancel plumbing as every other job.

## 7. Making it feel like magic: animation and UX polish

The magic comes from three habits: the popup appears almost the instant the hotkey is pressed, every state change is animated briefly, and the user never has to wonder what the app is doing.

**Motion rules**

- **Speed:** aim for the popup to be visible within about 200 ms of the hotkey (a target to measure, not a promise). Use 120 to 200 ms for popups and 200 to 300 ms for panel changes.
- **Easing:** ease-out when something enters, ease-in when it leaves, springs for handles and chips. Never block clicks or keys while an animation plays.
- **Performance:** animate only `transform` and `opacity` so the GPU does the work and it stays at 60 fps. Avoid animating width, height or large blurred shadows.
- **Accessibility:** respect `prefers-reduced-motion` and the Windows "Show animations" setting by switching to instant fades.
- **Library:** use Framer Motion for React (`AnimatePresence` for enter and exit, shared `layoutId` for morphing views, springs), plus CSS transitions for small hover and press states. Use Lottie only for one or two special moments, such as the success check.

Popup entry and exit with Framer Motion:

```tsx
<AnimatePresence onExitComplete={() => window.api.popupHidden()}>
  {visible && (
    <motion.div className="card"
      initial={{ opacity: 0, scale: 0.96, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, y: 4 }}
      transition={{ type: 'spring', stiffness: 520, damping: 34 }}>
      {children}
    </motion.div>
  )}
</AnimatePresence>
```

Two Electron details make this work. Create the popup with `transparent: true` and `frame: false`, then draw the rounded corners and shadow in CSS (on Windows 11 you can also try `backgroundMaterial: 'acrylic'` for a frosted look). And when the user dismisses the popup, let React play the exit animation first, then tell the main process (`popupHidden`) to call `popup.hide()`; hiding the window immediately would cut the animation off.

**The magic moments**

| Moment | What the user sees |
| --- | --- |
| Hotkey pressed | Popup scales and fades in at the cursor, with the file's icon or video poster already in place |
| File recognized | Format chips slide in one after another (30 to 40 ms apart), showing only formats that make sense for that file |
| Format chosen | The chip presses in and the popup morphs into the progress view instead of swapping windows |
| Converting | Smooth progress bar with percentage, time left and speed (for example "2.4x faster than playback"), plus a soft shimmer |
| Finished | A check mark draws itself, with "Show in folder" and "Open" buttons; it dismisses itself after a few seconds unless the mouse is over it |
| Something fails | The card gives a gentle shake and shows a plain-language reason with "Try again" and "Copy details" |
| Trimming | Handles snap with a spring, thumbnails fade in as they load, and the selected range is highlighted while the playhead scrubs smoothly |
| Batch of files | Job rows slide in, and finished rows collapse with a layout animation so the list never jumps |
| Dragging files in | The drop zone glows and scales slightly as files hover over it |
| Working in the background | The tray icon shows a small activity badge, and a native notification appears when a job finishes while the popup is closed |

**Speed-of-thought shortcuts**

- Preselect the most likely target for each file type and remember the last choice, so the whole flow can be hotkey, then Enter.
- Number keys 1 to 9 pick presets, and Esc always closes.
- Follow the Windows light or dark theme with `nativeTheme`, and update it live.
- Offer an optional, quiet completion sound, off by default.

## 8. Feature list

### Video

- Convert between MP4, MKV, AVI, MOV, WebM, GIF
- Extract audio (MP3, WAV, AAC, FLAC, M4A)
- Trim (fast and precise), merge clips, crop, rotate
- Compress to a target size (e.g. "under 25 MB for WhatsApp/Discord")
- Resize to 1080p/720p/480p, change FPS, mute audio
- Extract frames or a thumbnail, make a GIF from a clip
- Burn in or extract subtitles

### Audio

- Convert between formats, trim, merge
- Change bitrate, normalize volume, change speed
- Edit metadata and cover art

### Image

- Convert, resize, compress, strip EXIF
- Images to PDF, PDF to images
- Background removal using a local ONNX model, so it stays offline
- Batch watermarking

### Documents and files

- DOCX/MD/HTML/TXT to PDF, and the reverse
- Merge, split, and compress PDFs
- Zip or unzip, and batch rename

### UX and system

- Customizable hotkeys with conflict detection
- Quick-action presets, e.g. "Compress for WhatsApp" or "Extract MP3" mapped to one key combo
- Batch processing for multiple selected files
- Progress toasts with cancel, pause, and "open output folder"
- Output rules: same folder, a custom folder, or a `Converted/` subfolder, plus auto-rename on collisions
- Conversion history with one-click redo
- Dark and light themes, start on login, tray quick menu
- Watch folders: auto-convert anything dropped into a chosen folder

### Differentiators

- **Smart suggestions:** the popup shows only formats relevant to the selected file type.
- **Local AI features:** Whisper.cpp for offline subtitle generation or audio transcription, and Real-ESRGAN for image upscaling.
- **Plugin system** so users can add converters.
- **CLI mode** (`yourapp convert file.mov mp4`) for power users.

## 9. Packaging and distribution with electron-builder

Build a per-user NSIS installer (no admin rights needed, which also lets you write the context-menu entries to HKCU) and unpack the native modules and binaries so they can run outside the asar archive:

```yaml
# electron-builder.yml
appId: com.yourname.quickconvert
productName: QuickConvert
asarUnpack:
  - "**/node_modules/sharp/**"
  - "**/node_modules/better-sqlite3/**"
extraResources:
  - { from: resources/bin, to: bin }
  - { from: scripts, to: scripts }
win:
  target: [nsis, portable]
  icon: resources/icons/icon.ico
nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
publish:
  provider: github
```

- **Auto-update:** call `autoUpdater.checkForUpdatesAndNotify()` from `electron-updater` at startup and every few hours; GitHub Releases works as the update host.
- **Context menu and Send To:** write the registry entries on first run or from a custom NSIS include, and remove them in the uninstaller.
- **Code signing:** an unsigned installer triggers a SmartScreen warning. For a student project you can ship unsigned and explain the warning; sign it once you distribute widely.
- **Installer size:** Electron plus FFmpeg already makes the installer large (roughly 150 to 250 MB, approximate). Use a trimmed FFmpeg build and keep LibreOffice as an optional download.
- **FFmpeg licence:** a build with GPL components (for example libx264) obliges you to comply with the GPL when you distribute it. Include the licence text and a link to the source, or use an LGPL build with hardware encoders only.
- **Antivirus friendliness:** use `RegisterHotKey` (via `globalShortcut`) instead of keyboard hooks, and prefer a small signed helper exe over `powershell -ExecutionPolicy Bypass` once the app is stable, because some scanners flag that combination.

## 10. User journey: from download to uninstall, step by step

Treat every step below as part of the product, so a first-time user gets from download to a successful conversion in a couple of minutes and can remove the app later without leftovers.

### Step 1: Download

The user:

1. Opens the download page and clicks "Download for Windows".
2. Saves `QuickConvert-Setup-1.0.0.exe` (or the portable zip).
3. If Edge or Chrome says the file is not commonly downloaded, chooses Keep.

You provide:

- A simple page (GitHub Releases or a small site) with the download button, system requirements (Windows 10 or 11, 64-bit), file size, a short demo GIF, and the SHA-256 checksum of each file.
- A short "If Windows warns you" guide with screenshots (see Step 2). Signing the installer later removes most of these warnings.
- The version number in the file name, and a link to older versions so a bad release can be rolled back.

### Step 2: Install

The user:

1. Double-clicks the installer. If SmartScreen says "Windows protected your PC", clicks More info, then Run anyway.
2. Picks the options: install folder, "Add to right-click menu", "Start with Windows", "Create desktop shortcut".
3. Clicks Install, then Finish with "Launch QuickConvert" ticked.

You make sure that:

- It is a per-user install (default folder under `%LOCALAPPDATA%\Programs`), so there is no administrator prompt.
- The three options are checkboxes on a custom NSIS page (`installer.nsh`), with right-click menu and start with Windows ticked by default.
- Upgrades keep the user's settings, and the installer closes a running copy first.
- Nothing else has to be installed. FFmpeg and the other tools are bundled; the only system dependency is PowerShell, which ships with Windows 10 and 11. If a policy blocks it, fall back to the clipboard method or a compiled helper.

### Step 3: First run

Show a four-screen animated welcome that takes about a minute:

1. **Welcome:** one sentence on what the app does, with a looping demo.
2. **Choose your shortcut:** a key-capture box with the default combination, checked live with `globalShortcut.register`. If it is taken, say so and suggest another.
3. **Try it now:** open Explorer with a bundled sample clip selected (`shell.showItemInFolder`) and say "Press your shortcut". The user completes a real conversion in the first minute.
4. **Preferences:** where to save results (next to the original or in a `Converted` folder), theme, start with Windows, notifications.

Then show where the tray icon lives. Windows 11 often puts new icons in the overflow area, so say: "Click the ^ near the clock and drag the icon out to keep it visible."

Before the last screen run an animated self-check: FFmpeg starts, the selection helper returns a path, the output folder is writable, there is enough disk space, and which hardware encoder works. Any failed item gets a one-click fix or a plain explanation.

### Step 4: Everyday use

1. Select one or more files in Explorer.
2. Press the shortcut, or right-click and choose QuickConvert.
3. Pick a format or preset and press Enter.
4. Watch the progress, then click "Show in folder" or carry on working.

The tray menu offers: Open settings, Pause shortcuts (for games and presentations), History, Check for updates, and Quit.

### Step 5: Updates

- Check at startup and every few hours, and download quietly in the background.
- Never interrupt a running job: show "Update ready, it will install when your jobs finish" and apply it on the next quit or when the queue is empty.
- After an update, show a short animated "What's new" card once.
- Version the settings file and migrate it, so an update never resets hotkeys or presets.
- Keep an "Install a previous version" link on the download page.

### Step 6: When something goes wrong

Add a Settings, Diagnostics page with a live checklist (shortcut registered, FFmpeg working, selection helper working, output folder writable), a "Run self-test" button, "Copy diagnostics" (app version, Windows version, recent log lines, and no file names unless the user opts in), and "Open logs folder" (`%APPDATA%\QuickConvert\logs`).

| Problem | Likely cause | What the app does |
| --- | --- | --- |
| Shortcut does nothing | Another app owns the combination, or shortcuts are paused | Diagnostics names the cause; one click to rebind or resume |
| Popup opens but shows no file | Selection not detected (desktop, another file manager, or an app running as administrator) | Offers the right-click menu and drag and drop instead of failing silently |
| Right-click entry missing on Windows 11 | The Windows 11 menu hides classic entries under "Show more options" | Onboarding and docs explain it; the shortcut always works |
| Conversion fails | Damaged file, unsupported codec, full disk, or file open in another app | Plain-language message, suggests another format, "Copy details" |
| Video will not preview | Chromium cannot play that codec | Builds a small preview automatically and shows "Preparing preview" |
| Antivirus quarantines the app | False positive on a new, unsigned program | Docs explain how to restore and allow it; signing the installer reduces this |
| Does not start with Windows | Disabled in Task Manager's Startup apps | Settings shows the real state (`app.getLoginItemSettings()`) and explains how to re-enable |

### Step 7: Uninstall cleanly

The user:

1. Opens Windows Settings, Apps, Installed apps, finds QuickConvert and clicks Uninstall (or uses the Start menu entry).
2. Confirms; the app quits first if it is running.
3. Chooses whether to also delete settings, history and logs (unticked by default).

The uninstaller must remove:

- the program files and the Start menu and desktop shortcuts,
- the right-click registry entries under `HKCU\Software\Classes\*\shell\QuickConvert`,
- the Start with Windows entry,
- temporary previews and thumbnails,
- and, only if the user ticked the box, the `%APPDATA%\QuickConvert` folder.

Never delete the user's converted files. Implement the checkbox and the registry cleanup in a custom NSIS `customUnInstall` macro.

For the portable build, store settings next to the exe (electron-builder exposes `PORTABLE_EXECUTABLE_DIR`), skip the registry entries, offer a "Remove right-click menu" button, and tell users that deleting the folder uninstalls it.

Finally, test it: after uninstalling on a clean Windows VM, confirm that no folders, registry keys or startup entries remain.

## 11. Quality: making every feature work great

A converter that fails once loses trust, so reliability comes from a clear scope, measured performance, a real test matrix, and defensive handling of bad input.

**Ship a smaller v1 that is excellent.** Get these five working flawlessly first: video format conversion, audio extraction, video trim, image conversion, and compression presets. Add documents, PDF tools and the AI features only after those are solid; every extra feature multiplies what you have to test.

**Performance targets** (measure them on a low-end laptop and treat them as goals, not guarantees):

| Metric | Target |
| --- | --- |
| Hotkey to visible popup | About 200 ms or less |
| Selection lookup | Under 500 ms |
| App start to tray ready | A few seconds |
| Idle CPU | Close to 0% |
| Idle memory | As low as you can get; destroy the popup after a few minutes unused |
| Progress updates | At least 4 per second, UI at 60 fps |

**Test matrix**

| Area | What to test |
| --- | --- |
| File names and places | Spaces, unicode (Hindi, Chinese, emoji), very long paths, network drives, external drives, OneDrive files that are online-only, read-only files, files locked by another app |
| Media variety | Every supported container and codec, variable frame rate, phone videos with rotation metadata, 10-bit and HDR, files with no audio track, several audio tracks, embedded subtitles |
| Sizes | A tiny file, 100 MB, a multi-gigabyte 4K video, a one-hour audio file |
| Batches | 1, 10 and 100 files, cancel halfway, disk full during a job |
| Windows setups | Windows 10 and 11 on a clean VM with no developer tools, 100%, 150% and 200% display scaling, two monitors, light and dark theme, a 4 GB RAM laptop, no GPU encoder, a standard (non-admin) user, a running antivirus |
| Real life | Sleep and resume during a job, laptop on battery, a full-screen app in front, Remote Desktop, non-English keyboard layouts |

**Automated tests**

- **Unit tests (Vitest):** for every format and preset, assert the exact FFmpeg arguments your code builds.
- **Golden-file tests:** convert tiny sample files in CI, then check the result with ffprobe (expected codec, duration within a small tolerance).
- **UI flows (Playwright for Electron):** launch the app, simulate the hotkey event, pick a format, and confirm the output file exists.
- **Installer smoke test:** build the installer on a Windows CI runner, install it silently, launch it, convert a sample file, uninstall, and verify nothing is left behind.

**Defensive behavior built into the app**

- Check the file with ffprobe before offering formats, and explain clearly when an option does not apply (for example, "This video has no audio").
- Estimate the output size and check free disk space before starting.
- Never overwrite the original; write to a temporary name and rename on success.
- If a hardware encoder fails, retry automatically with the software encoder.
- Keep the laptop responsive: limit parallel jobs to about half the CPU cores (one for hardware encoders) and run FFmpeg at below-normal priority.
- Translate FFmpeg errors into plain language. For example, "No space left on device" becomes "Your disk is full", "Invalid data found" becomes "This file looks damaged", and "Permission denied" becomes "The file is open in another app".

**Beta before 1.0.** Release a pre-release build (electron-updater can follow a pre-release channel) to 5 to 10 friends or classmates on different laptops, ask them to use the "Copy diagnostics" button when something breaks, and fix the most common problems before you announce 1.0.

## 12. Electron-specific pitfalls to plan for

Most failures show up only in the packaged app, so test an installer build early and not only `npm run dev`.

- **Binaries inside the asar archive:** spawning FFmpeg or running the PowerShell script from inside `app.asar` fails. Ship them as `extraResources` or `asarUnpack` and resolve the path with `process.resourcesPath` when packaged.
- **Native module mismatch:** `sharp` and `better-sqlite3` must be built for Electron's ABI. Let electron-builder rebuild them and keep them in `asarUnpack`.
- **Reading the selection too late:** if you show your popup before asking Explorer for its selection, the foreground window is already yours. Always resolve the files first.
- **Hotkey problems:** `globalShortcut.register` returns `false` when another app owns the combination, and combinations with Ctrl+Alt can clash with AltGr on some keyboard layouts. Detect the failure, show a notice, and provide a rebind screen that unregisters the old shortcut first.
- **Popup focus and position:** call `show()` and `focus()`, hide on blur, and place the window with the `screen` API so it stays inside the work area on multi-monitor and high-DPI setups.
- **Idle memory:** a hidden pre-created window keeps its renderer alive. If idle memory matters more than instant open, destroy the popup after a few minutes unused and recreate it on the next hotkey.
- **Paths and arguments:** always pass argument arrays to `spawn` or `execFile`, never concatenated strings, to survive spaces, unicode and special characters. Very long paths (over 260 characters) need testing.
- **Big files and partial output:** stream progress instead of buffering, write to a temporary name, and rename on success so a cancelled or failed job never leaves a corrupt file behind.
- **Clean cancel:** send `q` to FFmpeg's stdin so it closes the file properly, then delete the partial output if the job was cancelled.
- **Untrusted renderer input:** validate every IPC payload in the main process (paths must be in the approved set, formats from an allowlist, times in range).
- **Crashes in the background:** a tray app can fail silently. Catch errors around the queue, handle `unhandledRejection`, and write logs with `electron-log`.
- **Locked or read-only files:** detect them up front and offer to write the output elsewhere.

## 13. Suggested roadmap

1. **Week 1:** Scaffold with electron-vite and React, then add the tray, single-instance lock, global hotkey, the Explorer selection helper, and a picker popup that shows the selected file names.
2. **Week 2:** ffprobe and FFmpeg wrapper with live progress and cancel, job queue, format list by file type, video to audio and format conversion, completion toast, and the first animations (popup entry, progress, success check).
3. **Week 3:** Trim popup with the `media://` protocol, timeline and thumbnails, fast and precise modes, preview proxy for unsupported codecs, and compression presets.
4. **Week 4:** Images with sharp, PDF and document tools, batch jobs, SQLite history, and a settings screen with hotkey rebinding.
5. **Week 5:** Context menu with multi-select batching, drag and drop, first-run onboarding and the Diagnostics page, NSIS installer with its option checkboxes and clean uninstaller, and auto-update.
6. **Week 6:** Animation and polish pass, the full test matrix on clean Windows 10 and 11 machines, the installer smoke test in CI, a beta with friends, and fixes for the most common problems.
7. **After that:** Local AI features (Whisper.cpp subtitles, background removal), the plugin system, and a CLI mode.

## 14. Resume angle

"Offline Windows utility built with Electron and React: global-hotkey tray app, Explorer integration, bundled FFmpeg pipeline with live progress, sandboxed IPC, and a per-user installer with auto-update." It stands out next to the usual web-app projects because it shows OS-level integration, process management, and shipping a real installer.
