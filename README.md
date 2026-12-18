# yemdr2

A minimal, distraction-free EMDR-style bilateral visual stimulation web app built for phones in landscape mode.

## Features

- Full-screen experience with zero UI while running
- **Dark** (black + white ball), **Light** (white + black ball), or **Lights** (a fixed row of lamps)
- In Lights, the lamps stay put. A brightness peak travels left and right: the center lamp is brightest, and neighbors fall off so the lit cluster reads as motion along a line
- Side-to-side timing (`0.4s` – `3.0s`) with faster defaults and presets
- Ball size, or glow spread in Lights (`S` / `M` / `L` / `XL`), and motion curve (`Steady` default, or `Smooth`)
- Automatic landscape prompt in portrait orientation and safe-area awareness for phone notches / Dynamic Island
- Screen Wake Lock support to keep the display on during a session
- Tap anywhere while running to pause, fine-tune speed/mode, or return to setup
- Zero build step — static HTML, CSS, and JS with PWA support for Add to Home Screen

## Deploy on GitHub Pages

The app files are already on `main`. Enable Pages once:

1. Open [Settings → Pages](https://github.com/granttheyeti/yemdr2/settings/pages)
2. Under **Build and deployment → Source**, choose either:
   - **Deploy from a branch** → Branch **`main`** / folder **`/ (root)`** → **Save**, or
   - **GitHub Actions**, then re-run the failed **Deploy to GitHub Pages** workflow under the Actions tab
3. Wait a minute, then open `https://granttheyeti.github.io/yemdr2/`

**Tip:** On your phone, open that URL → Share → **Add to Home Screen**. Launching from the home screen gives a true fullscreen experience with no browser chrome.

## Run Locally

Serve the repository folder with any static file server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.
