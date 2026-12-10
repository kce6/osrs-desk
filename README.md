# osrs-desk

A Raspberry Pi desk display for a gamer: a clock, the local weather, favourite
sports teams, and two games side by side.

- **Old School RuneScape:** live hiscores, skillcape emote animations for every
  99, boss kills, GE prices, clan events.
- **World of Warcraft:** characters, level, gear, statistics and raid progress
  from Blizzard.

Show both, or tap to focus on one.

Built for a 1280×800 screen (Raspberry Pi 4 + 10.1" HDMI display), running
full-screen in Chromium.

## How it works

```
Chromium (kiosk)  ──►  server.py on localhost:8080
                         ├─ /                → index.html, app.js, style.css, config.js
                         ├─ /api/hiscores    → proxies the OSRS hiscores JSON (Jagex sends no CORS headers)
                         ├─ /wiki/<file>     → OSRS Wiki images, downloaded once and cached in ./cache
                         ├─ /api/prices/...  → OSRS Wiki real-time GE prices (cached)
                         ├─ /api/sports/...  → ESPN scores and schedules (cached)
                         ├─ /api/wow/character → Blizzard WoW profile API + Armory (token + cache; key in secrets.json)
                         └─ /api/wifi/...    → Wi-Fi status / scan / connect via nmcli
Straight from the browser (both allow cross-origin requests, no API key):
  Open-Meteo        → weather, and place search in the settings menu
  Wise Old Man API  → gains, clan, competitions (~7 requests/hour; their limit is 20/min)
```

No build step and no dependencies: plain HTML/CSS/JS and a Python
standard-library server.

| File | What it does |
|---|---|
| `config.js` | Defaults: players, games, clan, weather, units, clock, timings, teams, layout presets |
| `app.js` | Data polling, widgets, layouts + touch input, scenes and rotation, settings menu |
| `style.css` | The interface: a neutral dark theme; each game's pages keep its own colours |
| `server.py` | Static files + the API proxies and caches (hiscores, wiki images, prices, sports, WoW, Wi-Fi) |
| `setup_wow_key.py` | Saves a Blizzard API client ID/secret to `secrets.json` (never committed) |
| `sample-data.js` | Preview data used only when `index.html` is opened directly as a file (the WoW kills and gear are made up) |
| `pi/` | systemd service and kiosk launcher for the Pi |

### Scenes

* **Max cape** intro, then each skillcape emote in random order (12 s each),
  with that skill's XP, rank and progress to 200M.
* Every 6 skills, one **info page**, taking turns (`infoPages` in `config.js`):
  * **Stats:** skills tab, top 10 boss kill counts (raid hard modes merged in),
    total boss kills, raids, Inferno cape and collection log.
  * **Gains:** XP and boss kills this week and month, top bosses and skills
    gained (Wise Old Man).
  * **Pet odds:** kill count against each boss's pet drop rate (rates from the
    OSRS Wiki "Pet" page, hard-coded in `app.js`). Shows odds only; the
    hiscores don't say which pets you own.
  * **Clan:** your Wise Old Man group, your rank in it, the current or latest
    competition, and the clan boss-hours leaderboard.
  * **Sports:** each favourite team's record and standing, live score, last
    result and next two games with TV channel.
* **WoW pages** (in "both" mode, one after every 3rd emote):
  * **Portrait:** level, progress to max level, item level, achievement
    points, honorable kills and last played.
  * **Gear:** coloured by item quality.
  * **Adventures:** statistics such as quests completed and deaths, plus
    professions.
  * **Raids:** a boss checklist per raid (once a boss is down).
* Pages that need Wise Old Man are skipped if it can't be reached.
* The page asks Wise Old Man to re-check the hiscores every 6 hours, since it
  only updates a player when someone asks.
* Sailing is deliberately left out.

### Layouts and widgets

The screen is a CSS grid of **slots**, each holding one **widget**:

| Widget | Shows |
|---|---|
| `stage` | The animations and info pages (scaled to fit any slot) |
| `clock` | Time and date |
| `weather` | Current weather, high/low |
| `xp` | Total XP, XP today, overall rank |
| `wow` | The WoW character (in single-game mode, that game's resets) |
| `fav` | Most-killed boss |
| `event` | Clan event countdown (live / next / last) |
| `resets` | Daily and weekly reset countdowns |
| `ticker` | Scrolling Grand Exchange prices with 24h change |
| `sports` | Favourite teams: live scores first, then today's results and upcoming games |

Four presets ship in `config.js` (`layouts`):

- **Classic:** tiles on the left, animations on the right.
- **Mirrored:** the same, flipped.
- **Cinema:** animations full-width, an info strip on top.
- **Dashboard:** animations in the middle, tiles on both sides.

Add your own by copying one:

- `areas` is a `grid-template-areas`.
- `slots` maps each area letter to a widget.

Every slot is a CSS size container, so widgets size themselves from the slot
(`cqw`/`cqh` units and `@container` rules in `style.css`). That is what lets
any widget go in any slot.

A new widget is one entry in `WIDGETS` in `app.js`:

- `title`
- `html()`
- `tick: true` if it should re-render every second

**On the touchscreen:**

| Gesture | Does |
|---|---|
| Tap the animations | Next scene |
| Tap the small game strip | With both games on: that game takes the large Player block and the other moves to the strip (level only). Saved |
| Swipe left / right | Next / previous layout |
| Swipe up / down | Menu bar at the top: **Pages**, **⚙ Settings**, **Move blocks** (edit mode), **Help**, **Quit**, **Close**. It hides by itself after 8 seconds. Until it has been opened once, a line at the top says "Swipe up or down for the menu" |
| Menu bar → **Pages** | A button for every page of the big panel: the info pages, the WoW pages and each skill. The picked page is held on screen (tag "Held · tap to carry on") until you tap it; then the rotation carries on. A page with no data yet is greyed out and says why |
| Menu bar → **Help** | One screen: a small map of the layout in use with the blocks that react to a touch highlighted and explained, the gestures that work anywhere, and what the menu holds. Tap anywhere to close |
| Menu bar → **Quit** | Asks first; **hold the button for 2 seconds** to close the display and get to the Pi's desktop. The **Game Desk** icon on the desktop starts it again |
| Press and hold | Edit mode: tap two blocks to swap them, or one block and **Change block** to pick what it shows; **⚙ Settings**, **Reset** or **Done** |
| Touch and hold the ticker | The scrolling stops so you can read it; let go and it continues. (Press and hold for edit mode works everywhere else) |
| Tap a piece on the WoW **Gear** page | The game's tooltip for it: stats, armor, weapon damage, effects, set bonus, durability. The Gear page is held meanwhile; tap anywhere to close the tooltip, tap the page to carry on |
| Tap the GE ticker | Watchlist: search items with the on-screen keyboard, tap to add, ✕ to remove |
| Tap at night | Wake the screen for a couple of minutes |

**Keyboard:**

- `←` / `→`: layouts
- `space`: next scene
- `e`: edit mode
- `g`: watchlist
- `s`: settings
- `Esc`: exit

### Settings menu

Swipe up or down anywhere, then tap **⚙ Settings** (or press and hold, then tap **⚙ Settings**). Seven tabs:

* **Display:** layout, games, 12/24-hour clock, °F/°C, ticker speed, GE and
  auction prices on/off, edit the GE watchlist.
* **Pages:** how long each animation and info page stays up, how often info
  pages come round, and which info pages are shown.
* **Night:** on/off, start and end times, dim clock / dimmed / black,
  brightness, wake time, and a button to preview it.
* **Player:** OSRS player, WoW characters and which one is shown, WoW region,
  clan, and weather location (search a town with
  [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) and pick one).
* **WoW:** the drop hunt list (see Drop hunt) and which auction house set the
  ticker reads.
* **Sports:** favourite teams. **+ Add team** picks a league (NFL, NBA, MLB,
  NHL, MLS, WNBA, Premier League, college football and basketball) and filters
  its teams by name.
* **Wi-Fi:** the current network, and a picker to change it.

Changes apply as you tap. Player, clan, place and units reload the page when
you tap **Done**.

Only the values that differ from `config.js` are saved, in localStorage
(`osrsDeskSettings`), so `config.js` stays the defaults. **Reset to defaults**
(tap twice) clears them.

Adding a setting is one line in `SETTINGS` in `app.js`.

### GE ticker

Prices come from the OSRS Wiki
[real-time prices API](https://oldschool.runescape.wiki/w/RuneScape:Real-time_Prices)
through `server.py` (`/api/prices/...`), which adds the descriptive User-Agent
the wiki asks for and caches responses:

- Item list: 24 h
- Prices: 1 min
- History: 10 min

The price shown is the middle of the current instant-buy and instant-sell
prices. The change is against the hourly average from 24 hours earlier.

The default watchlist is `ticker.items` in `config.js`. Edits made on the
screen are saved in localStorage and take over from it.

### Games: OSRS, WoW or both

Set by any of:

- `games` in `config.js`
- ⚙ Settings → Display
- The pill in the top-right corner of the big panel: tap to cycle
  **OSRS + WoW → OSRS → WoW**

| Mode | Big panel | Blocks |
|---|---|---|
| OSRS + WoW | Skillcape emotes and OSRS info pages, with a WoW page after every 3rd emote | OSRS total XP, plus a WoW character strip |
| OSRS | OSRS only | The WoW strip shows the OSRS daily/weekly resets |
| WoW | WoW pages, with sports in between | The XP block becomes the WoW character card; the strip shows WoW resets |

The WoW character card has a "today" line like the OSRS one: **+N xp today**, or
**+N levels today** on a day with a level-up (Blizzard reports experience into the
current level only, so the two are not added up). It appears only when something
was gained. A character read from the Armory page has no experience value, so it
shows levels only until its owner turns on "Share my game data with community
developers". Blizzard updates a character when it logs out, so the line moves
once per play session.

If a game has no data (no WoW key yet, hiscores down) the screen falls back to
the other one, and the pill hides while there's only one game.

### World of Warcraft

Character data comes from Blizzard's official API, which needs a free client
ID and secret:

1. Sign in at <https://develop.battle.net/access/clients>.
2. Create a client (any name, redirect URL `http://localhost`).
3. On the Pi, run:

```sh
cd ~/osrs-desk && python3 setup_wow_key.py    # paste the ID and secret (hidden)
systemctl --user restart osrs-desk
```

The key is checked and saved to `secrets.json` (gitignored, never served by
`server.py`). `server.py` fetches and refreshes the access token itself.

The characters are `wow` in `config.js` (or ⚙ Settings → Player):

- `characters`: a list of names, as shown in game
- `show`: which one the WoW pages use (see below)
- `region`: `us`, `eu`, `kr` or `tw`
- `flavor`: `forever`, `retail`, `classic` or `progression`
- `realm`: for retail and Classic only

#### Several characters

Add them under ⚙ Settings → Player → WoW characters (**+ Add character**, ✕
to remove). "WoW shows" picks which one the WoW pages use:

| WoW shows | The WoW pages show |
|---|---|
| Last played (default) | Whichever listed character Blizzard saw most recently (last login, or the Armory's last update), with a short "Now showing …" note when it switches. |
| Take turns | The next character at each WoW portrait page; its gear and stats pages follow. |
| A name | Always that character. |

"Last played" switches by itself within about half an hour of Blizzard
noticing he changed character:

- The display checks every 15 min.
- Armory data is cached for 15 min.

Neither Blizzard's API nor the Armory says who is online right now, so "Last
played" is the closest thing.

Characters can't be listed from a BattleTag (that needs a Battle.net sign-in
that expires daily), so each one is added by name.

#### WoW Forever

`flavor: "forever"` uses:

- Namespace: `profile-forever-{region}`
- Character paths without a realm: `/profile/wow/character/addy-daddie`
  (first and last name, lowercase, hyphenated)

Blizzard hasn't documented Forever in its API docs yet; this follows what the
community has found works.

- A character appears in the API from level 10, after logging out.
- The portrait render can take some hours to show up (the page shows a
  placeholder until then).
- Statistics Blizzard hasn't counted yet are simply missing.

#### Armory fallback

Blizzard's developer API answers 404 for two kinds of character:

- **Under level 10.** Not listed anywhere yet.
- **Owner has data sharing off.** Battle.net has a privacy switch, "Share my
  game data with community developers" (account.blizzard.com/privacy). With it
  off, the API hides the account's characters while Blizzard's own Armory still
  shows them. Addy Daddie is one of these (Dec 2026: 4 of his guild's 122
  members were, all active and all on the Armory).

**The fix is his to make:** once he turns that switch on, the API answers and
the display picks up everything by itself (statistics, boss kill counts,
mounts). Nothing needs changing here.

Until then, `server.py` falls back to the Armory character page, which embeds
the profile as data:

- Level, class, race and guild
- Portrait
- Gear
- Professions
- Honorable kills
- No statistics, boss kill counts or mounts

That page is not an API, so if Blizzard changes it the fallback stops and the
"not found yet" message comes back.

#### Raids

The Raids page shows a card per raid with a boss checklist and a progress bar.
It comes from the Armory's raid achievements ("Conqueror of the Wilds" lists
every Hyjal Summit boss, and so on), so it works for characters the API skips.

- **Account-wide:** these achievements cover the whole account, so the page
  shows the account's progress, not one character's.
- **New raids appear by themselves:** raids and bosses are read from the data.
- **When it shows:** the page joins the rotation once a boss is down. Preview
  it any time with `#scene=wowraids`.
- **No weekly lockouts:** nothing publishes them.

Notes on screen:

- **"First kill: …!"** when a boss is killed for the first time. The Raids
  page comes on next.
- **"New epic for …"** when a new epic or legendary item appears in a
  character's gear. The gear page comes on next.

What has been seen is kept in the browser's storage, so the very first load
only records, and a reload doesn't repeat them.

In Dec 2026 nobody had a raid kill yet, so what a finished achievement looks
like on the Armory is a guess: `server.py` accepts the usual "done" markers. If
kills don't tick once raids are out, that's the place to look (`DONE_KEYS` in
`server.py`).

#### Guild

The Guild page (`#scene=wowguild`) shows the active character's guild, from
Blizzard's guild API (`/api/wow/guild`, cached for an hour):

- Members, faction and when it was founded
- His guild rank, and his place in the guild by level
- Members at max level, and the average level
- The highest-level members, with his own characters highlighted
- A class breakdown

Blizzard shares rank numbers but not the guild's own rank names, so ranks read
"Guild Master", "Rank 2", "Rank 3" and so on. This works for characters the API
hides too, because the guild roster still lists them.

OSRS has its own Clan page, from Wise Old Man (see Scenes).

#### Drop hunt

The Drop hunt page (`#scene=wowdrops`) tracks items he's after, like the OSRS
pet odds page. Set them up in **⚙ Settings → WoW → + Add drop**:

1. Search for the boss. Bosses he has killed come first.
2. Tap the item in the boss's loot list. If the list has its drop chance, the
   drop is saved straight away.
3. Otherwise pick the drop chance, or "Not sure".

"Something else…" lets you type an item that isn't listed (a mount, say), and
"Use …" takes a boss name as typed.

**Loot lists** come from the
[AtlasLoot Classic Forever](https://www.curseforge.com/wow/addons/atlasloot-forever)
addon: every dungeon and raid boss, rares and trash, with drop chances for
about 6 in 10 items (the ones that exist in classic WoW; Forever's new items
have none yet).

**They update by themselves.** When `server.py` starts, and once a day after
that, it asks CurseForge for the addon's newest WoW Forever release. If it is
newer than the one the lists were built from, the server downloads it (about
2 MB), rebuilds `cache/wow_loot.json` and deletes the download. So a fresh Pi
gets its loot lists on first start, with nothing to copy over.

- **⚙ Settings → WoW → Loot lists** shows the addon version in use and when it
  last checked.
- If a check fails (no internet yet, CurseForge down), the lists it has are
  kept and it tries again in 15 minutes.
- If a new release converts to far fewer bosses than before (the addon's
  format changed), the old lists are kept. That is the place to look if the
  version stops moving: `tools/atlasloot_loot.py`.
- To switch the check off, start the server with `OSRS_NO_LOOT_UPDATE=1`.
- To build from a copy you already have instead:
  `python3 tools/atlasloot_loot.py "<AtlasLoot zip, or WoW's Interface/AddOns folder>"`
- AtlasLoot is GPLv2, so the file stays out of git. Only the converter is in
  this repo, and it reads the addon as text without running it.
- Without the file the picker still works: the boss list is his own kills and
  the item is typed.
- Dec 2026: the addon lists the Hyjal and Barrow Deeps bosses but not their
  loot yet.

Each drop shows:

- **Kills:** how many times he has killed that boss, from Blizzard's "Boss
  Kills" statistics, added up over his characters.
- **Odds:** with a drop chance set, the chance he'd have seen it by now.
- **Got it:** ticked by itself when the item is equipped on any of his
  characters or is in his mounts. It stays ticked if he takes it off. He can
  also tap **Got it?** in Settings (for something sitting in his bags).

A **"Got it! …"** note shows the first time it's spotted, and the page comes on
next.

Limits:

- It counts kills, not drops. If the item dropped and someone else won the
  roll, nothing records that.
- Kill counts and mounts need the developer API, so they're hidden for a
  character whose owner has data sharing off (see Armory fallback). The page
  says so and shows "?" until it's turned on.
- In `config.js` the list is `wow.drops`.

#### Auction house prices

The price ticker also carries WoW auction house prices (WoW Forever only),
after the GE items and marked **AH**. In this order:

1. **Wanted:** the drops on his hunt list, with the cheapest one for sale, or
   "none for sale".
2. **Worn:** what his characters are wearing that is on sale right now (up to
   six, dearest first). For "of the Bear"-style items the price is for any
   version of the item.
3. **The dearest items** on the auction house that have at least five listings
   (so one silly price doesn't count).

How it works:

- Blizzard publishes every listing about once an hour. `server.py` downloads
  his faction's auction house (about 20 MB), keeps the cheapest buyout per item,
  and saves it in `cache/`. The download happens in the background.
- The ▲▼ change compares with the snapshot from about a day ago, so it appears
  once the display has been running for six hours or more.
- Prices are per single item, in gold / silver / copper.

Settings:

- **⚙ Settings → Display:** "GE prices (OSRS)" and "Auction prices (WoW)" turn
  each half of the ticker on or off. A single-game mode shows only that game's
  prices.
- **⚙ Settings → WoW → Auction house:** which set of auction houses to read.
  Each kind of world (Normal, PvP, Roleplay…) has its own set and Blizzard
  doesn't label them. Set 2 is a best guess for "Normal": **check one price
  against the game, and try another set if it's off.**

### Sports

Scores come from ESPN's public site API (`site.api.espn.com`, no key). It is
not an official, documented API, so it could change without notice; all of it
lives in the "sports" section of `app.js`.

How often it checks:

- Each team's schedule: every 15 minutes
- Each team's page (which carries the live score): every 10 minutes, or every
  30 seconds while a game is on or about to start

Everything goes through `server.py` (ESPN doesn't reliably allow cross-origin
requests), so sports don't load when `index.html` is opened as a file.

The default teams are in `sports.teams` in `config.js`.

### Night mode

`night` in `config.js`: between `start` and `end` the screen does one of:

- `mode: "clock"`: shows a dim clock
- `mode: "dim"`: dims everything
- `mode: "off"`: goes black

A tap wakes it for `wakeMinutes`.

The backlight stays on. For a truly dark screen, use the monitor's own
brightness, or turn the HDMI output off with `wlr-randr` from a cron job.

Choices are saved in the browser's localStorage on the Pi, per layout.
Preview any layout with `index.html#layout=cinema` (add `&edit=1` for edit
mode).

### Ideas not built yet

* **Live loot / level-up feed:** the [Dink](https://github.com/pajlads/DinkPlugin)
  RuneLite plugin can post drops, pets, levels and collection log slots to any
  webhook URL. Point it at the Pi (`server.py` would need a POST endpoint and
  to listen on the LAN instead of `127.0.0.1`).
* **Collection log page:** sync it to TempleOSRS with their RuneLite plugin,
  then read `templeosrs.com/api/collection-log/...`.
* **Quests / diaries / combat achievements:** the WikiSync API exists, but the
  wiki asks third-party projects not to build on it.
* **More widgets:** OSRS news headlines, "on this day" milestones from Wise
  Old Man.
* **Auto-update:** a nightly `git pull` so pushed changes show up on their own.

## Change things

Most things can be changed from the on-screen settings menu. Everything else
is in `config.js`: edit it and reload.

Settings changed on the screen win over `config.js` until they are reset.

Preview a single scene on any computer by opening `index.html` directly (uses
the sample data), optionally with a hash:

- OSRS: `#scene=max`, `#scene=Mining`, `#scene=stats`, `#scene=gains`,
  `#scene=pets`, `#scene=clan`
- WoW: `#scene=wow`, `#scene=wowgear`, `#scene=wowstats`, `#scene=wowraids`, `#scene=wowguild`, `#scene=wowdrops`
- Other pages: `#scene=sports`
- Game mode: `#games=wow`
- Layout: `#layout=cinema` (add `&edit=1` for edit mode)
- Menus: `#settings=1&tab=2`, `#wifi=1`
- Night: `#night=1` (or `#night=0`)

Run it with live data on any computer with Python 3:

```sh
python3 server.py     # then open http://localhost:8080
```

## Pi setup

On Raspberry Pi OS (desktop, auto-login enabled):

```sh
# 1. Get the code
git clone <this repo> ~/osrs-desk

# 2. Start the server at login
mkdir -p ~/.config/systemd/user
cp ~/osrs-desk/pi/osrs-desk.service ~/.config/systemd/user/
systemctl --user enable --now osrs-desk
sudo loginctl enable-linger "$USER"

# 3. Open the dashboard full-screen at login (labwc desktop)
chmod +x ~/osrs-desk/pi/kiosk.sh
mkdir -p ~/.config/labwc
echo "$HOME/osrs-desk/pi/kiosk.sh &" >> ~/.config/labwc/autostart

# 3b. A "Game Desk" icon on the desktop, to start it again after Quit
cp ~/osrs-desk/pi/game-desk.desktop ~/Desktop/
mkdir -p ~/.local/share/applications ~/.config/libfm
cp ~/osrs-desk/pi/game-desk.desktop ~/.local/share/applications/   # also in the menu, under Games
# Start it on a double-tap instead of asking "Execute / Open?" first
grep -q '^quick_exec=' ~/.config/libfm/libfm.conf 2>/dev/null || printf '[config]\nquick_exec=1\n' >> ~/.config/libfm/libfm.conf

# 4. Stop the screen from going blank
sudo raspi-config   # Display Options → Screen Blanking → No

# 5. Let the dashboard set up Wi-Fi (on-screen network picker)
sudo cp ~/osrs-desk/pi/50-osrs-desk-wifi.rules /etc/polkit-1/rules.d/
sudo usermod -aG netdev "$USER"
```

Reboot. To get out of kiosk mode: swipe up or down → **Quit** → hold the button
for 2 seconds (or, with a keyboard, `Alt+F4`). The **Game Desk** icon on the
desktop starts it again; `pi/kiosk.sh` only ever runs one kiosk.

How Quit works: a web page cannot close a kiosk window, so the page asks
`server.py` (`POST /api/quit`, accepted from the dashboard itself only).
`pi/kiosk.sh` leaves the browser's process ID in
`$XDG_RUNTIME_DIR/osrs-desk-kiosk.pid`, and the server closes that process and
no other, after checking that it really is a `--kiosk` browser.

### Wi-Fi

If the Pi has no internet about 35 seconds after starting, the Wi-Fi screen
opens by itself:

1. Tap the network.
2. Type the password on the on-screen keyboard (⇧ is caps lock, `#+=` has
   numbers and symbols).
3. Tap **Connect**. NetworkManager remembers it.

While offline, a red "No internet" banner stays at the top (tap it to come
back). ⚙ Settings → Wi-Fi changes network later.

How it works:

- `server.py` uses `nmcli`: `/api/wifi/status`, `/scan`, `/connect`.
- Connect only accepts requests from the dashboard itself.
- A failed password doesn't leave a broken saved network behind.
- NetworkManager can say "connected (local only)" when its own internet check
  is off or blocked, so `server.py` confirms with a quick connection before
  calling it offline.

Hidden networks: plug in a keyboard and run `sudo nmtui`.

### Updating

```sh
cd ~/osrs-desk && git pull
```

Then reboot (or `systemctl --user restart osrs-desk` and press `F5`).

## Credits

- Old School RuneScape and its artwork are © Jagex Ltd. This project is not
  affiliated with Jagex. Images are loaded at runtime from the
  [OSRS Wiki](https://oldschool.runescape.wiki/) and are not part of this
  repository.
- World of Warcraft is © Blizzard Entertainment. Character data and renders
  come from Blizzard's API and the WoW Armory at runtime. This project is not
  affiliated with Blizzard.
- Weather by [Open-Meteo](https://open-meteo.com/).
