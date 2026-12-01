# Verification record

This file is updated after local build and integration checks. Tests distinguish the bundled core from separately installed optional engines. Clean Windows VM, public update hosting, signing, and optional AI models require separate release verification.

## Automated suites

- `npm test`: format recipes, input validation, trim boundaries, size calculations, and actual bundled FFmpeg conversion across supported video/audio formats using a Unicode input.
- `npm run test:e2e`: real Electron windows, renderer isolation, image conversion and output collisions, sample video, audio extraction, trim thumbnails/export, target-size compression, PDF/document/archive operations, queued cancellation, diagnostics, and theme persistence.

## Results

### 0.2.0 offline conversion release

- The packaged app read a two-page image-only PDF in page order using Windows OCR and produced an Opus audio stream from the video sample.
- Tested the optional Calc and Impress adapters with LibreOffice 26.8.3 x64. A CSV workbook round-tripped through XLSX to CSV and exported to ODS and PDF. A slide deck round-tripped through PPTX to ODP and exported to PDF.
- Chrome played both captioned films and found Office formats in the searchable directory. All nine website tests passed, including the mobile layout, sample PDF and download checksums.
- The final portable executable converted Markdown to PDF. The Setup archive passed integrity testing. The local install/uninstall smoke test stopped at its existing-installation check.

### 0.1.1 theme and popup update

- Production TypeScript/Vite build: passed.
- Unit/golden suite: all 23 tests passed.
- Source desktop integration: all 10 conversion flows passed. The final typography update also passed all eight UI/lifecycle regressions; font-family selection and locally loaded font faces were checked in the actual renderer.
- Final packaged application: all 18 conversion and UI tests passed (1.7 minutes), including Space Grotesk/Sora loading, both themes, all popup lifecycle checks, and real conversions.
- Updated installer smoke: passed in an isolated workspace directory. The installed app converted Markdown to PDF; uninstall removed the application and retained the output.
- Updated portable smoke: passed. The final portable executable converted Markdown to PDF and created its preferences beside the executable. SHA-256 checksums were regenerated for both 0.1.1 executables.
- Popup coverage: cold context launch, renderer readiness, transparent corners, display-edge placement at host DPI, native-dialog blur protection (mocked file chooser with real native-window blur), cancellation, successful file selection, same-file reopening after completion, stale close acknowledgement rejection, repeated close/Escape, studio handoff, transient and intentional focus loss, and full-editor trim handoff.
- Keyboard coverage: completion stays open while its controls have keyboard focus, and Enter on the progress screen does not submit another conversion.
- Theme coverage: charcoal and ivory on both windows, reduced motion, and smallest neutral text token contrast above 4.5:1 against card surfaces. Screenshots visually checked and saved under `docs/screenshots/` as `genie-charcoal.png`, `genie-ivory.png`, `genie-popup-dark.png`, and `genie-popup-light.png`.

### 0.1.0 baseline verification

Local verification date: 30 November 2026. Host: Windows build 26300, x64. Node.js 24.18.0; Electron 45.5.0. These are local results, not a claim that the clean-machine matrix has been completed.

- TypeScript production build: passed.
- Unit/golden suite: 23 tests passed. Includes real conversions across 12 audio/video output formats, Unicode filenames, precise trim duration, fast audio packet-copy behavior, size-budget calculations, validation, and bounded/open/suffix media byte ranges.
- Desktop integration suite: all 10 flows passed, covering renderer isolation; real image conversion; collision-safe names; original preservation; sample generation; audio extraction; trim thumbnails, playback and seeking; two-pass target-size compression; PDF export/rendering/page selection/text extraction; Markdown-to-PDF; ZIP creation/extraction; batch rename; pause/cancel; theme settings; diagnostics; image crop/rotate/watermark; video crop/rotate; cover art/metadata; subtitle burn-in; media/PDF merging; context-event popup; watch folders; running-process cancellation cleanup; and a 100-file batch.
- Final packaged `Genie.exe`: all 10 flows passed again (47.3 seconds), including actual playback, seeking, and HTTP-style 206 partial-content responses through the local capability-token media protocol.
- Final installer smoke: passed. Installed into an isolated workspace directory, converted Markdown to PDF through the installed CLI, uninstalled, confirmed the executable was removed, and confirmed the converted PDF survived. The smoke was repeated successfully on the final rebuild.
- Final portable executable smoke: passed. Ran the self-extracting portable executable from a fresh folder, converted Markdown to PDF, and confirmed `GenieData/settings.json` was created beside the executable.
- Runtime npm dependency audit: zero reported advisories at the time of this run. This does not audit the bundled standalone binaries or optional external packs.
- Visual inspection: dark studio, tool library, light settings, trim timeline, and compact completion popup. Screenshots are in `docs/screenshots/`.

## Explicitly not verified here

- Optional Pandoc, Whisper/model, Real-ESRGAN/model, and rembg/model versions. Their executable adapters and setup UI are implemented; packs are not bundled or downloaded by Genie.
- Public update hosting, update installation, publisher signing, and public release distribution. No publisher account or signing identity was supplied.
- Actual Explorer keyboard selection across all Windows layouts, desktop clipboard fidelity across all applications, interactive installer checkbox behavior, login startup after reboot, or real-world notifications on every Windows configuration.
- Clean Windows 10/11 VMs, older low-memory hardware, HDR/10-bit color fidelity, multi-hour/multi-gigabyte media, network drives, OneDrive placeholders, sleep/resume, antivirus behavior, and multiple displays at different scaling factors.

The installer smoke is automated on the local host; it is not a substitute for clean-VM acceptance testing. CI includes the same suite, packaged-app checks, and installer smoke script for a clean Windows runner.

## Local distributables

- `release/Genie-0.1.1-x64-Setup.exe` — 194,281,185 bytes; unsigned per-user NSIS installer.
- `release/Genie-0.1.1-x64-Portable.exe` — 174,415,908 bytes; unsigned portable executable.
- `release/SHA256SUMS.txt` and `release/release-info.json` contain the generated hashes and artifact metadata.
