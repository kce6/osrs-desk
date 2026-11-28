# osrs-desk

A Raspberry Pi desk display for an Old School RuneScape player: a clock, the
local weather, live total XP from the hiscores, skillcape emote animations for
every 99, and a boss kill-count page.

Built for a 1280×800 screen (Raspberry Pi 4 + 10.1" HDMI display), running
full-screen in Chromium.

## How it works

```
Chromium (kiosk)  ──►  server.py on localhost:8080
                         ├─ /                → index.html, app.js, style.css, config.js
                         ├─ /api/hiscores    → proxies the OSRS hiscores JSON (Jagex sends no CORS headers)
                         └─ /wiki/<file>     → OSRS Wiki images, downloaded once and cached in ./cache
Weather comes straight from Open-Meteo (free, no API key).
```

No build step and no dependencies: plain HTML/CSS/JS and a Python
standard-library server.

| File | What it does |
|---|---|
| `config.js` | Player name, weather location, units, clock format, timings |
| `app.js` | Clock, weather, hiscores polling, scene rotation |
| `style.css` | The OSRS-style interface |
| `server.py` | Static files + hiscores proxy + wiki image cache |
| `sample-data.js` | A hiscores snapshot used only when `index.html` is opened directly as a file |
| `pi/` | systemd service and kiosk launcher for the Pi |

### Scenes

* **Max cape** intro, then each skillcape emote in random order (12 s each),
  with that skill's XP, rank and progress to 200M.
* **Stats page** every 6 skills: skills tab, top 10 boss kill counts (raid hard
  modes merged in), total boss kills, raids, Inferno cape and collection log.
* Sailing is deliberately left out.

## Change things

Edit `config.js` and reload. To change the player, just change `player`.

Preview a single scene on any computer by opening `index.html` directly (uses
the sample data), optionally with a hash:
`index.html#scene=stats`, `#scene=max`, `#scene=Mining`.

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

# 4. Stop the screen from going blank
sudo raspi-config   # Display Options → Screen Blanking → No
```

Reboot. To get out of kiosk mode, plug in a keyboard and press `Alt+F4`.

**Wi-Fi:** to join a new network, run `sudo nmtui` (keyboard attached, or over
SSH) or use the network icon on the desktop.

**Updating:** `cd ~/osrs-desk && git pull`, then reboot (or
`systemctl --user restart osrs-desk` and press `F5`).

## Credits

Old School RuneScape and its artwork are © Jagex Ltd. This project is not
affiliated with Jagex. Images are loaded at runtime from the
[OSRS Wiki](https://oldschool.runescape.wiki/) and are not part of this
repository. Weather by [Open-Meteo](https://open-meteo.com/).
