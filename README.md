# Chess – Fun Games With Friends

Chess for Fun Games With Friends. The game page is served by the website itself at https://chris2pr.com/play/chess/ (listed on https://chris2pr.com/games/chess/). This server, at https://chess.chris2pr.com/, is only needed for online play (friend rooms and quick match); bots and same-screen work without it.

When you change the game, copy `index.html`, `engine.js`, `fgwf-ads.js`, `favicon.svg`, `LICENSE.txt` and `fonts/` into the website's `play/chess/` folder as well, and redeploy this server.

- **Computer:** bots from 100 to 3000 (approximate Elo). The bot thinks in a Web Worker, so the page never freezes.
- **Play a friend:** create a room, share the 6-letter code or the invite link (`?room=CODE`).
- **Quick match:** paired with the next player who picks the same time control.
- **Same screen:** two players on one device.
- Clocks (3+2, 5, 10, 15+10, no clock), draw offers, resign, rematch, reconnect after a reload, move list, PGN copy, sounds.

No npm packages are needed. Node 18 or newer.

## Run it on your computer
```
node server.js        # then open http://localhost:3000
npm test              # rules check + two simulated online players
```

## Put it online (Render, like QuizRush and Cart Rush)
1. Create a GitHub repository (for example `CHESS`) and upload every file and folder here.
2. On render.com: **New → Web Service** → pick the repository. Runtime **Node**, build command `npm install`, start command `npm start`, plan **Free**. (Or **New → Blueprint**: it reads `render.yaml`.)
3. In the service: **Settings → Custom Domains → Add** `chess.chris2pr.com`. Render shows a CNAME target such as `fgwf-chess.onrender.com`.
4. Where chris2pr.com's DNS is managed, add a **CNAME** record: name `chess`, value the target from step 3. Wait a few minutes for HTTPS.
5. The game page on chris2pr.com already sends online requests to `https://chess.chris2pr.com/`; once the domain works, online play works there.

The free Render plan sleeps when nobody plays; the first visit can take up to a minute to wake it, like the other games. Online rooms live in memory, so a restart ends games in progress. Keep `numInstances: 1`.

## Ads (AdSense)
- **Site page:** chris2pr.com shows AdSense banners around the game (set the slot ids in the site's `content/site.json`, run `node build.mjs`).
- **Inside the game:** `fgwf-ads.js` uses Google's H5 Games Ads (Ad Placement API): one ad before play and a full-screen ad after a game ends, never during a game, at most one every 2 minutes. To turn it on after Google approves H5 Games Ads, put your publisher id (`ca-pub-5036923847628916`) in `CLIENT` at the top of `fgwf-ads.js` and redeploy. Test with `?adtest` in the address.

## Copyright
All code and the piece drawings are original (see `LICENSE.txt`). The rules of chess belong to no one. Fonts are Cinzel and Inter under the SIL Open Font License (`fonts/OFL.txt`), which allows ad-supported sites. Nothing is loaded from other servers except Google's ad script once ads are on.
