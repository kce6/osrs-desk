// Everything you might want to change lives here.
// These are the defaults: most of them can also be changed on the screen
// (press and hold → ⚙ Settings), and those changes win until reset there.
window.CONFIG = {
  player: "Sir Greeks",

  // Weather location. Find coordinates by searching "<city> coordinates".
  city: "Dallas, TX",         // label shown under the weather
  lat: 32.78,
  lon: -96.80,
  units: "fahrenheit",        // "fahrenheit" or "celsius"

  clock24: false,             // true = 24-hour clock

  // Clan shown on the clan page: part of its Wise Old Man group name.
  // Leave "" to use the biggest group the player is in.
  clan: "RS Generals",

  sceneSeconds: 12,           // how long each animation stays on screen
  statsEvery: 6,              // show an info page after this many animations
  statsSeconds: 20,           // how long each info page stays on screen
  infoPages: ["stats", "gains", "pets", "clan", "sports"],  // info pages, shown in turn

  hiscoreRefreshMinutes: 10,
  weatherRefreshMinutes: 15,
  womRefreshMinutes: 60,      // Wise Old Man (gains, clan, competitions)
  womUpdateHours: 6,          // ask Wise Old Man to re-check the hiscores this often

  // ---------------- GE ticker ----------------
  // Default watchlist (exact item names). Tap the ticker on the screen to search
  // for items and add/remove them; that list is saved on the Pi and wins after.
  ticker: {
    items: [
      "Twisted bow", "Scythe of Vitur (uncharged)", "Tumeken's shadow (uncharged)",
      "Dragon claws", "Elysian spirit shield", "Old school bond", "Zulrah's scales", "Abyssal whip",
    ],
    refreshMinutes: 5,
    secondsPerItem: 6,        // scroll speed
    ge: true,                 // OSRS Grand Exchange prices
    ah: true,                 // WoW auction house prices (WoW Forever): hunted drops, worn gear, dearest items
  },

  // ---------------- Games ----------------
  // "both" mixes OSRS and WoW pages; "osrs" or "wow" shows one game.
  // Also switchable on the screen (the pill on the big panel, or ⚙ Settings).
  games: "both",

  // ---------------- World of Warcraft ----------------
  // Needs a free Blizzard API key on the Pi: run `python3 setup_wow_key.py` once.
  wow: {
    characters: ["Addy Daddie"], // as shown in game (Forever names are first + last name)
    show: "recent",             // "recent": whoever he played last; "turns": take turns; or one name to pin it
    region: "us",               // us, eu, kr, tw
    flavor: "forever",          // forever, retail, classic (Era), progression (Classic progression)
    realm: "",                  // retail/classic only, e.g. "area-52"; Forever has no realms
    maxLevel: 60,
    refreshMinutes: 15,
    // Drop hunt: items he's after. Easiest to set on the screen (⚙ Settings → Player).
    // boss: as Blizzard names it in his kill statistics; chance: drop chance in % (0 = unknown);
    // got: true to mark it as his (it's also spotted by itself when he equips or rides it).
    // e.g. { item: "Whitemane's Chapeau", boss: "High Inquisitor Whitemane", chance: 15 }
    drops: [],
    // Which set of auction houses the ticker reads (1-5). Blizzard has one set per kind of
    // world and doesn't label them: if prices don't match the game, try another (⚙ Settings → WoW).
    ahSet: 2,
  },

  // ---------------- Sports ----------------
  // Favourite teams: live scores, last result and upcoming games (from ESPN).
  // Easiest to change on the screen (⚙ Settings → Sports). Here, `league` is one of
  // nfl, nba, mlb, nhl, mls, wnba, epl, ncaaf, ncaab and `id` is ESPN's team id.
  sports: {
    teams: [
      { league: "nfl", id: "6" },    // Dallas Cowboys
      { league: "nba", id: "6" },    // Dallas Mavericks
      { league: "nhl", id: "9" },    // Dallas Stars
      { league: "mlb", id: "13" },   // Texas Rangers
    ],
  },

  // ---------------- Night mode ----------------
  // Between start and end (24h clock, can cross midnight) the screen goes dark.
  // mode: "clock" = black with a dim clock, "dim" = whole screen dimmed, "off" = black.
  // Tap the screen at night to wake it for wakeMinutes.
  night: {
    enabled: true,
    start: "23:00",
    end: "07:00",
    mode: "clock",
    dim: 0.35,                // brightness at night for "clock" and "dim" (0-1)
    wakeMinutes: 2,
  },

  // ---------------- Layouts ----------------
  // On the screen: swipe left/right to switch layouts; press and hold to edit
  // (tap two blocks to swap them). Edits are saved on the Pi per layout.
  //
  // Each layout is a CSS grid on a 1280x800 screen (16px padding and gaps).
  // `areas` names the slots; `slots` puts a widget in each one.
  // Widgets: stage (animations + info pages), clock, weather, xp, fav,
  //          event (clan event countdown), resets (daily/weekly reset),
//          ticker (GE prices; best in a wide, short slot), sports (team scores),
  //          wow (WoW character; in single-game mode it shows that game's resets).
  // On the screen: press and hold, tap a block, then "Change block" to pick its widget.
  layout: "classic",          // layout used until one is picked on the screen
  layouts: {
    classic: {
      name: "Classic",
      columns: "392px 1fr",
      rows: "190px 108px 1fr 92px 56px",
      areas: ["a s", "b s", "c s", "d s", "t t"],
      slots: { a: "clock", b: "weather", c: "xp", d: "wow", s: "stage", t: "ticker" },
    },
    mirrored: {
      name: "Mirrored",
      columns: "1fr 392px",
      rows: "190px 108px 1fr 92px 56px",
      areas: ["s a", "s b", "s c", "s d", "t t"],
      slots: { a: "clock", b: "weather", c: "xp", d: "wow", s: "stage", t: "ticker" },
    },
    cinema: {
      name: "Cinema",
      columns: "1fr 1fr 1fr 1fr",
      rows: "150px 1fr 56px",
      areas: ["a b c d", "s s s s", "t t t t"],
      slots: { a: "clock", b: "weather", c: "xp", d: "wow", s: "stage", t: "ticker" },
    },
    dashboard: {
      name: "Dashboard",
      columns: "300px 1fr 300px",
      rows: "1fr 1fr 1fr 56px",
      areas: ["a s d", "b s e", "c s f", "t t t"],
      slots: { a: "clock", b: "weather", c: "sports", d: "xp", e: "wow", f: "event", s: "stage", t: "ticker" },
    },
  },
};
