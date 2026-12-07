# Dead Acre

Hold the walls. Survive the night.

Dead Acre is a zombie survival base-builder that runs in the browser. By day, staff your camp, build and upgrade, and send squads into the city for food, ammo, guns and armor. At night, hold the fence against the horde. Every 7th night is a Blood Moon with the Hive Mother. The game is endless: how many days can you last?

- Plain HTML, CSS and JavaScript (ES modules) drawn on a Canvas. No build step, no frameworks, no dependencies.
- Works offline and installs as an app (PWA) in Chrome, Edge and on Android.
- Saves stay in the browser (IndexedDB). You can export a save to a file and import it again.
- An online leaderboard runs on a small Vercel function with an Upstash Redis database (free tier). Players need no account.

## Play locally

You need [Node.js](https://nodejs.org) 18 or newer (only for the small dev server and the tests).

```bash
npm start          # serves the game on http://localhost:5173
npm test           # runs the simulation and leaderboard tests
```

Opening `index.html` directly from disk does not work, because browsers block ES modules on `file://`. Use the dev server.

The dev server also runs the leaderboard, using a temporary in-memory database that empties when you stop the server. You do not need Upstash to test it locally.

## Deploy on Vercel

1. Push this folder to a GitHub repository.
2. On [vercel.com](https://vercel.com), click **Add New → Project** and import the repository.
3. Use these settings: **Framework Preset:** Other. **Build Command:** leave it empty. **Output Directory:** leave it empty (the project root is served as-is).
4. Click **Deploy**. Every push to `main` deploys again.

You can also deploy from the terminal with `npx vercel --prod`.

The game itself is a static site. The leaderboard needs Vercel, because it runs as a Vercel function in `api/`. On another host the game still plays, and the leaderboard screen says it cannot be reached.

## Install it as an app

- **Chrome or Edge on a computer:** open your deployed URL. Click the install icon at the right end of the address bar, or open the browser menu and choose **Install Dead Acre**. You can also press **Install app** on the game's main menu. The game then opens in its own window, works offline, and has an icon in your Start menu or Dock.
- **Android (Chrome):** open the URL, tap the menu (⋮), then **Install app** or **Add to Home screen**. The game runs full screen in landscape.
- **iPhone or iPad (Safari):** tap **Share → Add to Home Screen**.

Updates arrive automatically: the app loads the newest version whenever it is online and falls back to its offline copy when it is not.

## Turn on the leaderboard (Vercel + Upstash Redis)

The leaderboard is the Vercel function `api/scores.js`. It stores the best 500 runs in an Upstash Redis database.

- **Reading:** the game asks `/api/scores` for the top 100 runs.
- **Submitting:** on the game over screen, a player types a name and presses **Submit**. No account is needed.
- **Checking:** the function refuses a run that is malformed, too old, edited after the game ended, or scored higher than the game allows. Each connection can submit at most 20 runs an hour.

To set it up, after the project is deployed on Vercel:

1. In your Vercel project, open the **Storage** tab and click **Create Database**. (You can also find it under **Integrations → Marketplace**.)
2. Choose **Upstash → Upstash for Redis**, pick the free plan and a region close to your players, and create it.
3. Connect the database to this project for all environments. Vercel adds the connection settings (`KV_REST_API_URL` and `KV_REST_API_TOKEN`) as environment variables. You never copy them by hand, and they never go into the code or the repository.
4. Open **Deployments**, click **⋯** on the latest one, and choose **Redeploy**. The function only sees the new variables after a redeploy.

To check it, open `https://your-site.vercel.app/api/scores`. It shows `{"entries":[]...}` until someone submits a score. If it shows "The leaderboard database is not connected yet.", repeat steps 3 and 4.

To remove a score, open the database in Vercel (**Storage → your database → Open in Upstash**), find the key `deadacre:board` in the Data Browser, and delete that entry.

The checks stop broken or impossible scores. They are not cheat-proof: someone who studies the code could still send a believable fake score. The simulation is deterministic, so a later version could replay each run on the server to prove it.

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
api/
  scores.js             Vercel function: leaderboard read and submit (Upstash Redis)
  _board.js             leaderboard checks and storage rules
src/
  main.js               boot, main loop, saving, sound routing, install prompt
  config.js             leaderboard API path, game version
  store.js              saves (IndexedDB), meta progress, leaderboard I/O
  audio.js              procedural sound effects and ambience (Web Audio)
  sim/                  the game rules: deterministic, no DOM, runs in Node too
  render/               canvas drawing: base, buildings, units, raids, world map
  ui/                   HUD, panels, menus, input
tests/sim.test.mjs      simulation tests (an autopilot plays whole runs)
tests/board.test.mjs    leaderboard tests (in-memory Redis)
tools/                  dev server, in-memory Redis, headless-Chrome screenshot and icon tools
```

The simulation in `src/sim` is separate from drawing and input. It runs at a fixed step from a seeded random generator, so the same seed and the same orders always produce the same game. That is what makes daily challenges fair and the tests reliable.
