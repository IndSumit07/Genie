# Genie

A little magic for your files. A local Windows conversion studio built with Electron, React, TypeScript, and Motion.

![Genie studio](docs/screenshots/genie-studio.png)

Built executables are in `release/`: use `Genie-0.1.2-x64-Setup.exe` for a per-user installation or `Genie-0.1.2-x64-Portable.exe` without installation. These development builds are unsigned. `release/SHA256SUMS.txt` contains the current version's checksums.

## Run locally

Requires Windows 10/11 x64 and Node.js 22.12+ (Node 24 recommended). Install dependencies while online; conversion does not need a connection.

```powershell
npm install
npm run prepare:resources
npm run dev
```

If your npm version blocks dependency install scripts, the explicit postinstall downloads Electron and FFmpeg. You can run it manually with `npm run postinstall`. Native image, canvas, and database modules use packaged binaries; the included SQLite version uses Node-API.

```powershell
npm test                 # Recipe/validation tests plus real FFmpeg golden conversions
npm run test:e2e         # Real Electron UI and conversion integration tests
npm run package:dir      # Unpacked Windows app in release/win-unpacked
npm run package          # NSIS installer and portable executable
```

Run `npm run prepare:resources` before packaging. It stages FFmpeg, FFprobe, 7-Zip, local icons, and dependency notices. No runtime CDN, cloud conversion, or online font service is used.

## Use

1. Choose or drop files in the studio, or select files in Explorer and press **Ctrl+Alt+C**.
2. Pick a format, a preset, or a tool. **Enter** starts a conversion; **1–9** runs a preset.
3. Follow Activity, or hide Genie and let the tray process finish. Originals are preserved; colliding output names get a numeric suffix.

The global shortcut, theme, output destination, notifications, startup integration, and context menu are configurable. Windows 11 puts classic context-menu entries under **Show more options**. Clipboard fallback is optional because rich clipboard content may not round-trip perfectly.

The **Warm charcoal** and **Soft ivory** themes use subtle grain and muted clay/sage accents, with **Space Grotesk** body text and **Sora** headings. Both fonts are bundled for offline use. Choose either theme or follow Windows in Settings → Preferences. The compact picker has an **Open in studio** button; **Trim first** opens the full editor with your current file. Native file pickers keep the popup open, and reopening a file starts a fresh picker view.

The queue's **Pause** button pauses waiting jobs. Running jobs finish safely. Cancel stops a running FFmpeg process, then removes the partial output. Failed jobs include retry and copy-details controls.

In Trim, use **Space** to play, **I/O** to set boundaries, **Left/Right** to step a frame, **Shift+Left/Right** to step a second, and **Enter** to export. Fast copy cuts may start at an earlier keyframe; precise mode re-encodes. Unsupported preview containers/codecs get an H.264 proxy. Exports use the original source.

## Capabilities

- Video: MP4, MKV, WebM, MOV, AVI, GIF; audio extraction; fast/precise trim; merge; crop/rotate; resize/FPS/mute; two-pass target-size compression; frame extraction; subtitle extraction/burn-in.
- Audio: MP3, WAV, M4A, AAC, FLAC, OGG; trim/merge; bitrate; loudness normalization; speed; title/artist/album and cover art.
- Images: PNG, JPEG, WebP, AVIF, TIFF; resize/quality; metadata stripping; crop/rotate; text watermark; images to PDF.
- PDF: merge; extract selected pages; object-stream optimization; pages to PNG/JPG; text extraction to TXT/Markdown/HTML. Scanned PDFs need OCR, which is not bundled. Optimization does not guarantee a smaller PDF.
- Scanned PDFs: choose **Magic tools → Read scanned pages** to recognize text with the installed Windows OCR language. Pages are processed in order.
- Spreadsheets: open XLS, XLSX, ODS or CSV and export XLSX, ODS, CSV or PDF using LibreOffice. CSV keeps values from the first worksheet.
- Presentations: open PPT, PPTX or ODP and export PPTX, ODP or PDF with LibreOffice.
- Documents: built-in Markdown/HTML/TXT conversion and PDF rendering. DOCX/EPUB and advanced formats use optional Pandoc. Office-to-PDF can use optional LibreOffice. PDF-to-DOCX is text extraction plus Pandoc; it does not reconstruct page layout.
- Files: ZIP/7Z/TAR creation; safe extraction with path/link screening; batch rename into new copies.
- System: tray, global/preset hotkeys, sandboxed IPC, batch queue, durable SQLite history, presets, watch folders, onboarding, diagnostics, optional updates, per-user installer, portable mode, local CLI, and trusted executable plugins.
- Optional local AI: Whisper.cpp transcription/subtitles, Real-ESRGAN upscaling, rembg background removal. Supply the executable and required model pack in Settings → Local engines.

## Optional local packs

Genie does not silently download or install AI models or Office suites. Install a trusted Windows distribution separately, then point Genie at its executable. Keep model/license files with the corresponding pack.

| Engine | Files expected | Used for |
| --- | --- | --- |
| Pandoc | `pandoc.exe` | DOCX, EPUB, Markdown, HTML and text conversions |
| LibreOffice | `program/soffice.exe` | Spreadsheet and presentation conversion, plus Office document PDF export |
| Whisper.cpp | `whisper-cli.exe` and a GGML model `.bin` | SRT subtitles and TXT transcription |
| Real-ESRGAN NCNN Vulkan | `realesrgan-ncnn-vulkan.exe` with adjacent `models/` | 2×/4× image upscaling |
| rembg | `rembg.exe`, runtime, and pre-cached ONNX model | Transparent PNG background removal |

AI commands are wired to these tools' native CLIs. The base build does not include those packs. Validate your chosen versions and models on the target computer before distribution. A separately configured external executable may have its own network behavior; pre-cache its models and use an offline environment when required.

## CLI

```powershell
& '.\Genie.exe' convert 'C:\Videos\my clip.mov' mp4
```

Uses the saved output preferences and prints a JSON result. CLI sessions run without a studio window or global shortcuts. Close the running tray instance first; a second CLI instance returns an explicit error instead of interfering with its queue. `--convert "C:\file.mov"` opens the picker instead, and is used by Explorer/Send To.

## Plugins

Import a local manifest from Settings → Plugins. The app shows the executable and argument array for approval. There is no shell interpolation. Plugins run with your Windows user permissions and must be trusted.

```json
{
  "id": "my-converter",
  "name": "My local converter",
  "description": "A converter I installed and trust.",
  "executable": "./converter.exe",
  "args": ["--input", "{input}", "--output", "{output}", "--format", "{format}"],
  "formats": ["png"],
  "kinds": ["image"]
}
```

## Storage and privacy

Installed mode stores preferences, SQLite history, samples, and logs in `%APPDATA%\Genie`. Portable mode stores them in `GenieData` next to the portable executable and skips registry integration. Files stay on disk. Media previews use random, revocable capability URLs; the renderer cannot read arbitrary filesystem paths through this protocol. Diagnostic copying excludes filenames and detailed errors unless explicitly enabled. Logs can contain local error paths and should be reviewed before sharing.

Watch folders process new arrivals only and wait for stable file writes. Use a Converted subfolder or a distinct output directory; do not watch the output destination. Uninstall never removes source or converted files. The optional uninstaller checkbox removes app preferences/history/logs.

## Architecture

`src/main/` owns file approval, settings, history, hotkeys, watchers, job execution, protocols and Windows integration. `src/preload/` exposes a narrow typed API. `src/renderer/` contains the React studio and compact popup. `src/shared/` holds types, schemas, and format/preset definitions. Child processes receive argument arrays with shell execution disabled. Media jobs write into per-job temporary directories before committing an output with no-overwrite semantics.

## Release status

This is a development/beta implementation. Consult [the verification record](docs/VERIFICATION.md) for what was actually exercised. The broad clean-machine matrix in the original plan (Windows 10/11, 4 GB RAM, high-DPI/multiple displays, huge media, HDR, network drives, antivirus, sleep/resume) still requires release QA. Optional engine packs are not claimed tested unless recorded there.

No release account, update URL, signing identity, or public download site has been provided. Update checks are opt-in and explain when no release server is configured. Set up a trusted `publish` configuration in `electron-builder.yml` before enabling distribution. Do not publish until the third-party binary licensing/source obligations have been reviewed and fulfilled; see [release checklist](docs/RELEASING.md).

Reference APIs: [Electron security](https://www.electronjs.org/docs/latest/tutorial/security), [custom protocols](https://www.electronjs.org/docs/latest/api/protocol/), [webUtils drag-and-drop](https://www.electronjs.org/docs/latest/api/web-utils), [electron-vite](https://electron-vite.org/guide/).
