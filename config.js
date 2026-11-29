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
};
