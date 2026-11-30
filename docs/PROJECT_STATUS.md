# Genie implementation map

The supplied Electron + React plan is the product brief. **Genie** uses a smaller core installer and separately configured local engine packs. The updated visual direction is soothing warm charcoal and soft ivory, with subtle grain, muted clay/sage icons, and restrained motion; the original studio layout and workflows are preserved.

| Stage | Implemented |
| --- | --- |
| Foundation | Electron/Vite/React/TypeScript, sandboxed preload API, shared validation, single instance, tray, foreground Explorer helper, optional clipboard fallback, cursor-clamped popup |
| Conversion core | Bundled FFmpeg/FFprobe, sharp, PDF tools, archive engine, queue/concurrency, cancellation, retry, SQLite history, output rules, no-overwrite commits, hardware encoder probe/fallback |
| Editing | Video/audio trim, capability-token media protocol with real byte ranges, proxy previews, thumbnails, keyboard controls, compression, merging, crop/rotate, metadata/cover art, subtitles, watermark, PDF pages, archive/extract, rename copies |
| Daily workflow | Smart format chips, presets/custom hotkeys, drop/browse, context-menu/Send To support, watch folders, settings, light/dark/system theme, reduced motion, notifications, diagnostics, onboarding |
| Local extensions | Configurable Pandoc/LibreOffice, Whisper.cpp/model, Real-ESRGAN, rembg, trusted executable plugin manifests, standalone CLI |
| Distribution | Per-user NSIS and portable targets, installer option page, optional user-data removal, source/resources separation, binary notices, Windows CI, installer smoke, checksum generation instructions |
| Visuals | Warm charcoal/soft ivory/system themes, subtle local grain texture, locally bundled Space Grotesk body/Sora heading fonts, semantic line icons, folded-file application icon, staggered format chips, activity rows, trim timeline, compact progress, drawn success check, reduced-motion support |
| Popup lifecycle | Renderer readiness handshake, revision-checked close acknowledgements, native-dialog focus guard, transient-blur grace period, DPI-safe display bounds, fresh same-file reopening, full-studio handoff for trimming, keyboard-aware completion dismissal |

## Deliberate boundaries

Queue pause stops waiting jobs; it does not suspend a running Windows process. Fast cuts use packet copy and can begin at an earlier keyframe. PDF optimization rewrites objects and may not shrink an already optimized file. PDF text conversion does not reconstruct layout or OCR scanned pages. Batch rename creates copies, preserving originals. Archives with unsafe paths or links are rejected.

Large model/Office packs are optional, as requested. Public release infrastructure, signing credentials, and clean-machine beta testing are separate release steps; the app does not invent a release host or download models behind the user's back.

Read `VERIFICATION.md` for actual evidence and the remaining acceptance matrix. Run instructions and all local-engine/plugin contracts are in the root README.
