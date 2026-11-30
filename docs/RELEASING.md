# Releasing Genie

## Build artifacts

For website distribution with a Windows certificate-store signing identity, install the publicly trusted publisher certificate and its provider on the Windows build machine. Set `GENIE_SIGNING_THUMBPRINT` to its thumbprint, choose a new release version, and run `npm run package:signed`. The command checks the certificate, builds both editions, and verifies the publisher and timestamp on the installed app binary and both downloadable executables before updating checksums. Upload these exact verified files to the download host, update both website download URLs and its beta signing notice to match the release, and redeploy. A new signed download can still trigger a reputation warning. [Microsoft SmartScreen guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)

1. Install locked dependencies (`npm ci`), stage resources, run the checks, and build on Windows x64.
2. Inspect the unpacked app with no development environment variables. Test a conversion with spaces/Unicode paths, tray lifecycle, selection helper, notifications, and theme changes.
3. Build the installer and portable executable. Generate SHA-256 checksums with `Get-FileHash` and include version, Windows version/architecture requirements, size, and known limitations in the release notes.
4. Test installer option checkboxes, upgrade with retained preferences, start-on-login behavior, context menu, Send To, and uninstall on clean Windows 10/11 VMs.
5. Add signing credentials through CI secrets when available. Current local builds are unsigned. Establish publisher identity and signing before public distribution.

## Update hosting

The project intentionally does not invent a GitHub owner or release server. Configure the actual publisher with electron-builder's `publish` configuration. Publish its generated `latest.yml` and installer assets together. Verify download/install on a clean VM. Update installation occurs on application quit; active jobs must finish or be explicitly cancelled before exit.

## Dependency notices and source

The preparation script copies available notices from dependency packages to `resources/licenses`. The `ffmpeg-static` package ships a binary with its own build configuration and licensing; its npm wrapper license is not a substitute for the binary's license. Before redistributing a particular build, archive the complete corresponding source, build scripts/configuration, notices, and any required offers alongside that release, or select an appropriate separately audited build. Inspect `ffmpeg -version` and `ffmpeg -buildconf`. The default recipes use libx264. Preserve Electron/Chromium, 7-Zip, sharp/libvips, PDF, and optional model/tool notices as applicable.

No public publishing step is performed by the local build scripts. This document records release work, not a claim that licensing or distribution checks have been completed.

## Clean-machine acceptance matrix

- Windows 10/11, standard user, 100/150/200% scaling, dual monitor, non-English keyboard/AltGr.
- Hotkey registration conflicts; Explorer foreground capture; desktop clipboard fallback and clipboard preservation; multi-select context batching; right-click removal.
- Tiny and large/long media; variable frame rate; HEVC/MKV proxy playback; silent video; multiple audio/subtitle tracks; HDR color expectations; corrupt inputs.
- Concurrent jobs; cancel active/queued jobs; full disk; collision names; locked/read-only/network/cloud placeholders; restart interrupted jobs; sleep/resume.
- Optional AI and document engines with actual versioned models and disconnected networking.
- Installer upgrade/uninstall with and without app-data cleanup; portable preferences; no converted-file deletion.
- Update metadata, publisher signing, source/notices, release checksums, and rollback instructions.
