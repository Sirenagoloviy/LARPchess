# LARPchess 🍋♞

A playful, meme-filled chess web app. Every move gets a meme; every checkmate gets a fullscreen edit.

## Run it

**The exe app (Windows):** `OneDrive\Desktop\LARPchess.exe` — a **single portable exe** (~121 MB,
Electron runtime + app + media packed inside). Double-click and play; it unpacks itself to a temp
folder on first launch, so expect a few seconds of startup. Your visible Desktop is
OneDrive-redirected, so that's where the exe and the `LARPchess` shortcut live.

Rebuild the single exe after editing code/assets:

```
npm install        # once
npm run dist       # -> dist\LARPchess.exe, then copy it to the Desktop
```

Run in dev mode: `npm start` (Electron window) — or just open `index.html` in a browser;
the app is a plain web app under the hood.

## Replace the media (the fun part)

Everything lives in **`assets/`**, and the paths are also declared in the
`CONFIG` block at the very top of **`app.js`**:

| File | Purpose | Notes |
|---|---|---|
| `assets/meme-image.svg` | **Brilliant** picture (teal "!!" badge) — shown when *you* play a real brilliant move | Replace with any image; update `CONFIG.brilliantPicture` in `app.js` if renaming |
| `assets/blunder-image.png` | **Blunder** picture (red "??" badge) — shown when you blunder | Replaceable the same way (`CONFIG.blunderPicture`) |
| `assets/sounds/brilliant-scream.mp3` | Sound played with the brilliant badge; when it ends, `hikaru-edit.mp3` plays | `CONFIG.brilliantSound` |
| `assets/sounds/hikaru-edit.mp3` | Follow-up sound after the brilliant scream ends | `CONFIG.afterBrilliantSound` |
| `assets/sounds/blunder-pt-2.mp3` | Sound played with the blunder badge | `CONFIG.blunderSound` |
| `assets/sounds/opening-scam.mp3` | 1-in-5 chance to play when a game starts | `CONFIG.openingSound` |
| `assets/edits/*.mp4` | **Checkmate edit pool** — one is picked at random and played full-screen | Add/remove files and update `CONFIG.edits` in `app.js` |

If any file is missing or fails to load, the game continues normally and silently — no error screens.

### Checkmate edit behavior
- Fills the whole viewport (desktop + mobile), `object-fit: cover`, no UI/text on top.
- Playback starts immediately; if the browser blocks autoplay, it retries muted once, and if that also fails the game simply ends normally.
- When the video ends you land on the finished-game view with the final position and a **New Game** button.

## Features

- Full rules: legal moves, castling, en passant, promotion, check/checkmate/stalemate,
  50-move rule, threefold repetition, insufficient material.
- Local two-player or bot opponent (`CONFIG.aiDepth` tunes strength: 2 = fast, 3 = spicy).
- Time controls: untimed / 1 / 3 / 5 / 10 min, active clock highlighted, flag-fall = loss.
- Tap-tap **and** drag pieces; keyboard play (arrows + Enter) supported.
- Move list, undo (local games), flip board, resign (with "Sure??" confirmation).
- Settings: meme images on/off, meme sounds on/off, volume, board themes, piece style, reduced motion (persisted).
- Responsive: desktop side panels, mobile stacked layout with a compact toolbar. No horizontal scrolling.
- Accessibility: visible focus states, aria labels/roles, check / selection / legal moves conveyed by shape + icon, not color alone.
