# yemdr

A minimal, distraction-free EMDR-style bilateral visual stimulation web app built for phones in landscape mode.

## Features

- Pure black (`#000000`) full-screen experience with zero UI while running
- Choice of **White** or **Neon Blue** ball
- Adjustable side-to-side pass timing (`0.4s` – `3.0s`) with presets and live preview
- Ball size (`S` / `M` / `L`) and motion curve (`Smooth` sine ease or `Steady` linear)
- Automatic landscape prompt in portrait orientation and safe-area awareness for phone notches / Dynamic Island
- Screen Wake Lock support to keep the display on during a session
- Tap anywhere while running to pause, fine-tune speed/color, or return to setup
- Zero build step — static HTML, CSS, and JS with PWA support for Add to Home Screen

## Deploy on GitHub Pages

This repo includes a GitHub Actions workflow (`.github/workflows/pages.yml`) that deploys the static site on every push to `main`.

1. Merge to `main` (the Pages workflow tries to enable GitHub Actions Pages automatically).
2. If the first deploy fails with “Pages site … Not Found”, open **Settings → Pages**, set **Source** to **GitHub Actions**, then re-run the failed workflow under the Actions tab.
3. Confirm the **Deploy to GitHub Pages** workflow succeeds.

The live app will be at `https://granttheyeti.github.io/yemdr2/`.

**Tip:** On your phone, open that URL → Share → **Add to Home Screen**. Launching from the home screen gives a true fullscreen experience with no browser chrome.

## Run Locally

Serve the repository folder with any static file server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.
