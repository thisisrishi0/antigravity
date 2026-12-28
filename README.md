# CutFlow — Mobile Video Editor for iPhone

A fast, touch-first CapCut-style mobile video editor built as an installable iPhone **Progressive Web App (PWA)** using React, TypeScript, HTML5 Canvas, Web Audio API, and `MediaRecorder`.

## Features

- **Built for 9:16 streamer clipping**: Turn 16:9 Twitch/YouTube/Kick VODs into vertical Shorts/Reels/TikToks with 4 instant layouts—**Cam + Game (Stacked)**, **Blur BG (Full 16:9 HUD)**, **Corner Cam (PiP)**, and **Full Fill**—with independent Facecam corner presets, Cam X/Y/Zoom, Split Height %, Game Pan X, divider color, and *Apply to All*.
- **iPhone-first PWA**: Full-screen `100dvh` layout, Dynamic Island & Home Indicator safe areas, custom app icon, offline service worker, and Safari **Add to Home Screen** support.
- **Multi-track touch timeline**: Fixed center playhead (CapCut style), adaptive time ruler, pinch-to-zoom, filmstrip video/image clips with drag-to-trim handles, transition nodes between clips, overlay bars, and waveform audio track.
- **Fast clipping controls**: **Split** at playhead (`S`), one-tap **Trim In** (`[`) and **Trim Out** (`]`), **Speed** (`0.25x–4x`), **Volume & Mute**, **Rotate / Flip**, **Fit / Fill**, **Reorder**, **Duplicate**, and **Delete** with full **Undo / Redo**.
- **Hook bars, captions & stickers**: One-tap viral **Hook Bar** templates (`WAIT FOR THE CLUTCH`, `NO WAY HE HIT THAT`, etc.), 8 caption style presets, 7 fonts, colors & background pills, entrance/exit animations (Fade, Pop, Slide, Typewriter), bold badge stickers & emoji grid, drag with snap-to-center guides, and two-finger pinch to resize/rotate.
- **Filters, color grading & transitions**: 12 LUT-like filter presets, Brightness/Contrast/Saturation/Warmth/Fade/Vignette sliders with *Apply to All*, and 8 transitions (Dissolve, Black Fade, White Fade, Slide Left, Slide Up, Zoom In, Camera Flash).
- **Audio & voiceover**: Import MP3/M4A/WAV files, record live microphone **Voiceover** straight onto the timeline, fade in/out, mute/volume mixing, plus built-in procedural royalty-free beats & SFX.
- **Real client-side export**: Renders offscreen using the exact same Canvas compositor + mixed Web Audio track. Prioritizes native **MP4** on iPhone Safari and opens the **iOS Share Sheet** so you can tap **Save Video** directly into Photos (720p/1080p, 30/60fps).

## Run on your iPhone

1. Open the deployed GitHub Pages URL in **Safari** on your iPhone.
2. Tap the **Share** button → **Add to Home Screen** → **Add**.
3. Launch **CutFlow** from your Home Screen.

## Local development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Notes

- All video processing, audio mixing, and exporting run 100% locally on your device—no media is ever uploaded to a server.
- Because `thisisrishi0/antigravity` starts as a private repository, GitHub Pages requires either making the repository **Public** (Settings → General → Danger Zone → Change visibility) or having a GitHub Pro/Team plan, and setting **Settings → Pages → Source** to **GitHub Actions**.