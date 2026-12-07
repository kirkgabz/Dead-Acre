# Dead Acre

Hold the walls. Survive the night.

Dead Acre is a zombie survival base-builder that runs in the browser. By day, staff your camp, build and upgrade, and send squads into the city for food, ammo, guns and armor. At night, hold the fence against the horde. Every 7th night is a Blood Moon with the Hive Mother. The game is endless: how many days can you last?

- Plain HTML, CSS and JavaScript (ES modules) drawn on a Canvas. No build step, no frameworks, no dependencies.
- Works offline and installs as an app (PWA) in Chrome, Edge and on Android.
- Saves stay in the browser (IndexedDB). You can export a save to a file and import it again.
- The leaderboard needs only a public GitHub repository: no database, no API keys, no paid service.

## Play locally

You need [Node.js](https://nodejs.org) 18 or newer (only for the small dev server and the tests).

```bash
npm start          # serves the game on http://localhost:5173
npm test           # runs the simulation tests
```

Opening `index.html` directly from disk does not work, because browsers block ES modules on `file://`. Use the dev server or any static file server.

## Deploy on Vercel

1. Push this folder to a GitHub repository.
2. On [vercel.com](https://vercel.com), click **Add New → Project** and import the repository.
3. Use these settings: **Framework Preset:** Other. **Build Command:** leave it empty. **Output Directory:** leave it empty (the project root is served as-is).
4. Click **Deploy**. Every push to `main` deploys again.

You can also deploy from the terminal with `npx vercel --prod`.

The game is a static site, so GitHub Pages, Netlify or Cloudflare Pages work the same way: serve the repository root.

## Install it as an app

- **Chrome or Edge on a computer:** open your deployed URL. Click the install icon at the right end of the address bar, or open the browser menu and choose **Install Dead Acre**. You can also press **Install app** on the game's main menu. The game then opens in its own window, works offline, and has an icon in your Start menu or Dock.
- **Android (Chrome):** open the URL, tap the menu (⋮), then **Install app** or **Add to Home screen**. The game runs full screen in landscape.
- **iPhone or iPad (Safari):** tap **Share → Add to Home Screen**.

Updates arrive automatically: the app loads the newest version whenever it is online and falls back to its offline copy when it is not.

## Turn on the leaderboard (GitHub only, no keys)

The leaderboard is the file `leaderboard.json` in your repository.

- **Reading:** the game fetches the file straight from GitHub.
- **Submitting:** on the game over screen, a player presses **Submit**. This opens a pre-filled GitHub issue.
- **Recording:** the included GitHub Action (`.github/workflows/leaderboard.yml`) checks the entry, adds it to `leaderboard.json`, replies, and closes the issue.

To set it up:

1. Make the repository **public** and keep **Issues** turned on (Settings → General → Features).
2. Let the workflow write to the repository: **Settings → Actions → General → Workflow permissions → Read and write permissions**, then click **Save**.
3. Put your repository name in `src/config.js`:
   ```js
   export const LEADERBOARD = { repo: 'your-github-name/your-repo', branch: 'main' };
   ```
4. Commit, push, and redeploy.

Players need a free GitHub account to submit a score. Anyone can view the board in the game without one. The check is a checksum plus sanity limits: it stops typos and casual edits, but a determined cheater can still fake a score. That is the trade-off for having no server.

## How to play

The **How to play** screen in the game covers everything. The keyboard shortcuts:

| Key | Action |
| --- | --- |
| Space | Pause |
| 1 2 3 | Speed 1×, 2×, 4× |
| B / W / P / R / L | Build, World, People, Research, Log |
| M | Man the walls |
| G | Open or close the gate |
| A | Select every soldier here |
| Tab | Select the next squad |
| F | Center on the selection |
| Arrows, + / − | Pan, zoom |
| Esc | Cancel or close; opens the menu |

With a mouse:

- Wheel zooms. Right-drag pans.
- Left-drag draws a box to select soldiers.
- Right-click gives an order to the selected soldiers.

On a touch screen:

- Drag to pan. Pinch to zoom.
- Tap a soldier to select them. Double-tap a soldier to select their whole squad.

## Project layout

```
index.html              page shell (canvases + UI layer)
manifest.webmanifest    app manifest (name, icons, landscape)
sw.js                   offline cache (network first)
leaderboard.json        the leaderboard data
src/
  main.js               boot, main loop, saving, sound routing, install prompt
  config.js             leaderboard repository setting
  store.js              saves (IndexedDB), meta progress, leaderboard I/O
  audio.js              procedural sound effects and ambience (Web Audio)
  sim/                  the game rules: deterministic, no DOM, runs in Node too
  render/               canvas drawing: base, buildings, units, raids, world map
  ui/                   HUD, panels, menus, input
tests/sim.test.mjs      simulation tests (an autopilot plays whole runs)
tools/                  dev server, headless-Chrome screenshot and icon tools
```

The simulation in `src/sim` is separate from drawing and input. It runs at a fixed step from a seeded random generator, so the same seed and the same orders always produce the same game. That is what makes daily challenges fair and the tests reliable.
