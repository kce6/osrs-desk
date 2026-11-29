// Everything you might want to change lives here.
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
  infoPages: ["stats", "gains", "pets", "clan"],  // info pages, shown in turn

  hiscoreRefreshMinutes: 10,
  weatherRefreshMinutes: 15,
  womRefreshMinutes: 60,      // Wise Old Man (gains, clan, competitions)
  womUpdateHours: 6,          // ask Wise Old Man to re-check the hiscores this often

  // ---------------- Layouts ----------------
  // On the screen: swipe left/right to switch layouts; press and hold to edit
  // (tap two blocks to swap them). Edits are saved on the Pi per layout.
  //
  // Each layout is a CSS grid on a 1280x800 screen (16px padding and gaps).
  // `areas` names the slots; `slots` puts a widget in each one.
  // Widgets: stage (animations + info pages), clock, weather, xp, fav,
  //          event (clan event countdown), resets (daily/weekly reset).
  layout: "classic",          // layout used until one is picked on the screen
  layouts: {
    classic: {
      name: "Classic",
      columns: "392px 1fr",
      rows: "190px 108px 1fr 92px",
      areas: ["a s", "b s", "c s", "d s"],
      slots: { a: "clock", b: "weather", c: "xp", d: "fav", s: "stage" },
    },
    mirrored: {
      name: "Mirrored",
      columns: "1fr 392px",
      rows: "190px 108px 1fr 92px",
      areas: ["s a", "s b", "s c", "s d"],
      slots: { a: "clock", b: "weather", c: "xp", d: "fav", s: "stage" },
    },
    cinema: {
      name: "Cinema",
      columns: "1fr 1fr 1fr 1fr",
      rows: "150px 1fr",
      areas: ["a b c d", "s s s s"],
      slots: { a: "clock", b: "weather", c: "xp", d: "event", s: "stage" },
    },
    dashboard: {
      name: "Dashboard",
      columns: "300px 1fr 300px",
      rows: "1fr 1fr 1fr",
      areas: ["a s d", "b s e", "c s f"],
      slots: { a: "clock", b: "weather", c: "resets", d: "xp", e: "fav", f: "event", s: "stage" },
    },
  },
};
