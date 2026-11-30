# Genie launch website

A standalone React + Vite + TypeScript site for the free Windows beta. Space Grotesk and Sora are bundled locally. The charcoal/ivory visual system matches the desktop app.

## Run

```powershell
cd D:\genie\website
npm ci
npm run dev
```

Local preview: `http://127.0.0.1:5187`. From the parent project, `npm run site:dev` and `npm run site:build` are also available. The desktop app remains a separate project.

```powershell
npm run build       # TypeScript check + production dist/
npm run preview     # Serve dist/ at http://127.0.0.1:4174
npm test            # Chrome browser tests; start the dev server first
```

## What works

- Interactive hero that exports a real screenshot as JPEG, PNG or WebP using the browser encoder, with quality control and a downloadable result.
- Scoped Ctrl+Alt+C / Enter / Escape demo, sample selection, format choices, conversion progress, cancel, and replay. No real files are read or uploaded.
- Interactive trim timeline with playback and boundaries, image-size preview, illustrative PDF page ordering, and archive selection.
- Real app screenshots, theme switching, enlarged screenshot dialog, FAQs, getting-started guide, release notes, and privacy information.
- Free-beta download chooser, edition comparison, version/file-size information, and SHA-256 verification.
- Mobile navigation, keyboard access, native dialog focus trapping, persistent theme and motion preferences, and system reduced-motion support.

## Deploy on Vercel

The site is prepared for your Vercel hosting and Hostinger-registered domain. It has not been published to either account.

1. Put this project in a repository and import it into Vercel. If importing the full Genie repository, set **Root Directory** to `website`; if importing only this folder, leave the root as `.`.
2. Use **Vite**, `npm run build`, and output directory `dist`. `vercel.json` already provides these settings and response headers.
3. Configure the public environment variables from `.env.example`, then deploy. With no download URLs, the production chooser honestly says **Public download coming soon** instead of pointing visitors to missing files.
4. Add the Hostinger domain and, if desired, its `www` hostname in the Vercel project's domain settings. Add **the exact DNS records Vercel provides** in Hostinger's DNS management. Keep unrelated email and verification records. Choose one hostname as the canonical domain and redirect the other in Vercel.
5. Set `VITE_SITE_URL` to the final HTTPS origin and redeploy. The page sets its canonical URL from this value.

Official references: [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite), [custom-domain setup](https://vercel.com/docs/domains/working-with-domains/add-a-domain).

## Connect the real downloads

Your Hostinger account is domain-only. It does not currently provide a place to upload the installers. Keep the installer files outside the website bundle.

One option is a **public Vercel Blob store**: upload the two existing release executables through its dashboard, then copy their public HTTPS URLs into the two environment variables below. GitHub Release asset URLs or another public binary host also work. No download-host credential belongs in a `VITE_` variable; these values are public URLs only. Review the download host's storage and bandwidth allowances before publishing. [Vercel Blob documentation](https://vercel.com/docs/vercel-blob)

| Environment variable | Value |
| --- | --- |
| `VITE_SETUP_URL` | Public HTTPS URL for `Genie-0.1.2-x64-Setup.exe` |
| `VITE_PORTABLE_URL` | Public HTTPS URL for `Genie-0.1.2-x64-Portable.exe` |
| `VITE_SITE_URL` | Final HTTPS website URL |

The actual binaries and checksums are in `../release/`. The dev server streams those files at `/downloads/` so local download links work without duplicating 369 MB in the website. This middleware is development-only. For an independent clone without the parent release folder, configure HTTPS download URLs instead.

After setting the URLs, redeploy; Vite embeds them at build time. Verify each link downloads the executable and that its checksum matches `src/config.ts`. The HTML `download` attribute is a hint; an external host should serve a download-compatible content type/disposition.

## Release maintenance

After packaging, run `node scripts/release-manifest.mjs` from the parent project. It updates the website copy of the release metadata, including filenames, sizes and checksums. Update the release notes in `src/App.tsx`. Upload the new binaries, update both environment variables, and rebuild. Keep old versioned URLs intact for users who still need them.

## Structure

`src/App.tsx` contains the presentation and demo components. `src/style.css` holds the responsive theme and motion system. `public/images/` contains real desktop screenshots; `public/fonts/` and `public/licenses/` include the local fonts and their licenses. `scripts/capture.mjs` creates design-review screenshots while the dev server is running.

No account backend, payment processor, analytics, email collection, or cloud file conversion is included. This is the free-beta launch site you requested.
