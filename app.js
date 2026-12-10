(() => {
  "use strict";

  const C = window.CONFIG;
  const LOCAL_FILE = location.protocol === "file:";

  // Settings changed in the on-screen menu are saved in localStorage as
  // {"night.start": "22:30", ...} and laid over config.js here.
  const SETTINGS_KEY = "osrsDeskSettings";
  const DEFAULTS = JSON.parse(JSON.stringify(C));
  const getPath = (o, p) => p.split(".").reduce((x, k) => (x == null ? x : x[k]), o);
  const setPath = (o, p, v) => { const ks = p.split("."), last = ks.pop(); ks.reduce((x, k) => (x[k] = x[k] || {}), o)[last] = v; };
  const overrides = (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {}; } catch (e) { return {}; } })();
  for (const [p, v] of Object.entries(overrides)) setPath(C, p, v);

  // Hiscore skill name -> wiki file names. Sailing is left out on purpose.
  // `glow` tints the light behind each animation.
  const SKILLS = [
    ["Attack", "#d8402e"], ["Hitpoints", "#e04848"], ["Mining", "#6fb0c8"],
    ["Strength", "#3fb54a"], ["Agility", "#3a6fd8"], ["Smithing", "#b89a6a"],
    ["Defence", "#5c86d6"], ["Herblore", "#45b545"], ["Fishing", "#58a6d8"],
    ["Ranged", "#4fa83a"], ["Thieving", "#9a5fc8"], ["Cooking", "#b85c2a"],
    ["Prayer", "#f0f0d0"], ["Crafting", "#b8845a"], ["Firemaking", "#ff8a1a"],
    ["Magic", "#4a6aff"], ["Fletching", "#2f9a8a"], ["Woodcutting", "#5a9a3a"],
    ["Runecraft", "#e0c040"], ["Slayer", "#c02020"], ["Farming", "#5ab04a"],
    ["Construction", "#c8a870"], ["Hunter", "#a08860"],
  ].map(([name, glow]) => ({
    name,
    glow,
    gif: `${name === "Ranged" ? "Ranging" : name} cape emote.gif`,
    icon: `${name} icon.png`,
  }));

  // Hiscore "activities" that are not boss kill counts.
  const NOT_BOSSES = /clue|league|bounty|lms|pvp arena|soul wars|rifts closed|colosseum|collections|deadman|grid points/i;
  // Merge raid variants into one row on the boss list.
  const MERGE = {
    "Chambers of Xeric: Challenge Mode": "Chambers of Xeric",
    "Theatre of Blood: Hard Mode": "Theatre of Blood",
    "Tombs of Amascut: Expert Mode": "Tombs of Amascut",
  };

  // Shorter names (as players say them) so the boss tiles don't truncate.
  const SHORT = {
    "General Graardor": "Graardor", "Commander Zilyana": "Zilyana", "Kree'Arra": "Kree'arra",
    "K'ril Tsutsaroth": "K'ril", "Chambers of Xeric": "Chambers (CoX)", "Theatre of Blood": "Theatre (ToB)",
    "Tombs of Amascut": "Tombs (ToA)", "Corporeal Beast": "Corp Beast", "Thermonuclear Smoke Devil": "Thermy",
    "Alchemical Hydra": "Hydra", "Grotesque Guardians": "Grotesques", "Phantom Muspah": "Muspah",
    "King Black Dragon": "KBD", "Kalphite Queen": "Kalphite Queen", "The Hueycoatl": "Hueycoatl",
    "Dagannoth Prime": "Dag Prime", "Dagannoth Rex": "Dag Rex", "Dagannoth Supreme": "Dag Supreme",
    "Chaos Fanatic": "Chaos Fanatic", "The Royal Titans": "Royal Titans", "The Fractured Archive": "Fractured Archive",
    "Chambers of Xeric: Challenge Mode": "CoX: Challenge Mode", "Theatre of Blood: Hard Mode": "ToB: Hard Mode",
    "Tombs of Amascut: Expert Mode": "ToA: Expert Mode",
  };
  // Hiscore names whose wiki icon file is named differently.
  const BOSS_ICON = {
    "Chambers of Xeric": "Great Olm icon.png",
    "Theatre of Blood": "Verzik Vitur icon.png",
    "Tombs of Amascut": "Tumeken's Warden icon.png",
    "Thermonuclear Smoke Devil": "Thermonuclear smoke devil icon.png",
  };

  const $ = (id) => document.getElementById(id);
  // For text that isn't ours (Wi-Fi names, typed text) going into HTML.
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const wiki = (file) => {
    const enc = encodeURIComponent(file.replace(/ /g, "_"));
    return LOCAL_FILE ? `https://oldschool.runescape.wiki/images/${enc}` : `/wiki/${enc}`;
  };
  const img = (file, cls = "") =>
    `<img class="${cls}" src="${wiki(file)}" alt="" onerror="this.style.visibility='hidden'">`;

  // Preview hooks: index.html#scene=stats or #scene=Attack freezes on one scene.
  const params = new URLSearchParams(location.hash.slice(1));
  const FORCED = params.get("scene");

  /* ---------------- shared state ---------------- */
  // Everything the widgets and scenes draw from. Loaders fill it, then call updateWidgets().
  const state = {
    wx: null,         // { icon, text, temp, hi, lo } or { error: true }
    xpToday: 0,
    xpBump: false,    // total XP went up since the last poll
  };

  /* ---------------- weather (Open-Meteo, no key) ---------------- */
  const WX = {
    sun: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="13" fill="#ffd21f" stroke="#000" stroke-width="2"/><g stroke="#ffd21f" stroke-width="5" stroke-linecap="round"><path d="M32 5v8M32 51v8M5 32h8M51 32h8M13 13l6 6M45 45l6 6M13 51l6-6M45 19l6-6"/></g></svg>`,
    moon: `<svg viewBox="0 0 64 64"><path d="M40 8a24 24 0 1 0 16 38A20 20 0 0 1 40 8z" fill="#e8e3c8" stroke="#000" stroke-width="2"/></svg>`,
    cloud: `<svg viewBox="0 0 64 64"><path d="M18 50h30a11 11 0 0 0 0-22 15 15 0 0 0-28-3 12 12 0 0 0-2 25z" fill="#d9d4c8" stroke="#000" stroke-width="2"/></svg>`,
    part: `<svg viewBox="0 0 64 64"><circle cx="22" cy="22" r="11" fill="#ffd21f" stroke="#000" stroke-width="2"/><path d="M22 54h28a10 10 0 0 0 0-20 14 14 0 0 0-26-3 11 11 0 0 0-2 23z" fill="#d9d4c8" stroke="#000" stroke-width="2"/></svg>`,
    rain: `<svg viewBox="0 0 64 64"><path d="M18 40h30a11 11 0 0 0 0-22 15 15 0 0 0-28-3 12 12 0 0 0-2 25z" fill="#a9a6a0" stroke="#000" stroke-width="2"/><g stroke="#4aa8ff" stroke-width="4" stroke-linecap="round"><path d="M22 47l-3 8M34 47l-3 8M46 47l-3 8"/></g></svg>`,
    snow: `<svg viewBox="0 0 64 64"><path d="M18 40h30a11 11 0 0 0 0-22 15 15 0 0 0-28-3 12 12 0 0 0-2 25z" fill="#d9d4c8" stroke="#000" stroke-width="2"/><g fill="#fff" stroke="#000"><circle cx="22" cy="51" r="3.5"/><circle cx="34" cy="55" r="3.5"/><circle cx="46" cy="51" r="3.5"/></g></svg>`,
    storm: `<svg viewBox="0 0 64 64"><path d="M18 38h30a11 11 0 0 0 0-22 15 15 0 0 0-28-3 12 12 0 0 0-2 25z" fill="#8a8680" stroke="#000" stroke-width="2"/><path d="M34 36l-8 14h8l-4 12 12-17h-8l4-9z" fill="#ffd21f" stroke="#000" stroke-width="2"/></svg>`,
    fog: `<svg viewBox="0 0 64 64"><g stroke="#cfcabd" stroke-width="5" stroke-linecap="round"><path d="M10 22h44M6 32h52M12 42h40M18 52h28"/></g></svg>`,
  };
  function describe(code, isDay) {
    if (code === 0) return [isDay ? "sun" : "moon", "Clear"];
    if (code <= 2) return [isDay ? "part" : "cloud", code === 1 ? "Mostly clear" : "Partly cloudy"];
    if (code === 3) return ["cloud", "Overcast"];
    if (code <= 48) return ["fog", "Fog"];
    if (code <= 57) return ["rain", "Drizzle"];
    if (code <= 67) return ["rain", "Rain"];
    if (code <= 77) return ["snow", "Snow"];
    if (code <= 82) return ["rain", "Showers"];
    if (code <= 86) return ["snow", "Snow showers"];
    return ["storm", "Thunderstorm"];
  }
  async function loadWeather() {
    const url = "https://api.open-meteo.com/v1/forecast" +
      `?latitude=${C.lat}&longitude=${C.lon}` +
      "&current=temperature_2m,weather_code,is_day" +
      "&daily=temperature_2m_max,temperature_2m_min&forecast_days=1" +
      `&temperature_unit=${C.units}&timezone=auto`;
    try {
      const w = await (await fetch(url)).json();
      const [icon, text] = describe(w.current.weather_code, w.current.is_day);
      state.wx = {
        icon, text,
        temp: Math.round(w.current.temperature_2m),
        hi: Math.round(w.daily.temperature_2m_max[0]),
        lo: Math.round(w.daily.temperature_2m_min[0]),
      };
    } catch (e) {
      if (!state.wx) state.wx = { error: true };
    }
    updateWidgets();
  }

  /* ---------------- hiscores ---------------- */
  let hs = null;          // latest hiscore data
  let lastOk = 0;         // time of last successful fetch

  async function fetchHiscores() {
    if (LOCAL_FILE) return window.SAMPLE_HISCORES;
    const r = await fetch(`/api/hiscores?player=${encodeURIComponent(C.player)}`, { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }

  async function loadHiscores() {
    try {
      const data = await fetchHiscores();
      const prev = hs && totalXp(hs);
      hs = data;
      lastOk = Date.now();
      const total = totalXp(hs);
      state.xpBump = !!(prev && total > prev);

      // XP gained today: remember the first total seen each day.
      const today = new Date().toDateString();
      let base = JSON.parse(localStorage.getItem("xpBase") || "null");
      if (!base || base.day !== today) {
        base = { day: today, xp: total };
        localStorage.setItem("xpBase", JSON.stringify(base));
      }
      state.xpToday = total - base.xp;
    } catch (e) {
      // keep showing the last good numbers
    }
    updateWidgets();
  }

  const skill = (name) => hs && hs.skills.find((s) => s.name === name);
  // Totals leave Sailing out, so they read as "23 skills, all 99".
  const countedSkills = (d) => d.skills.filter((s) => s.name !== "Overall" && s.name !== "Sailing");
  const totalXp = (d) => countedSkills(d).reduce((a, s) => a + Math.max(0, s.xp), 0);
  const totalLevel = (d) => countedSkills(d).reduce((a, s) => a + Math.max(1, s.level), 0);

  // Boss kill counts, raid variants merged, highest first.
  function bossList() {
    const bosses = {};
    for (const a of hs.activities) {
      if (a.score <= 0 || NOT_BOSSES.test(a.name)) continue;
      const key = MERGE[a.name] || a.name;
      bosses[key] = bosses[key] || { name: key, kc: 0, rank: a.rank };
      bosses[key].kc += a.score;
      if (!MERGE[a.name]) bosses[key].rank = a.rank;
    }
    return Object.values(bosses).sort((a, b) => b.kc - a.kc);
  }

  /* ---------------- widgets ----------------
     Each widget renders into whatever layout slot it is placed in. Slots are CSS
     size containers, so the widget CSS (style.css, "widgets") scales with the slot.
       title:  shown in edit mode
       html(): the widget's markup
       tick:   true = re-render every second (clocks, countdowns)
  */
  const countdown = (ms) => {
    const m = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`;
  };

  function osrsResetsHtml() {
    // OSRS daily reset is 00:00 UTC; weekly reset is Wednesday 00:00 UTC.
    const now = new Date();
    const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const toWed = (3 - now.getUTCDay() + 7) % 7 || 7;
    const week = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + toWed);
    return `
      <div class="w-resets game-osrs">
        <div class="r"><span class="k">OSRS daily reset</span><span class="v">${countdown(day - now)}</span></div>
        <div class="r"><span class="k">OSRS weekly reset</span><span class="v">${countdown(week - now)}</span></div>
      </div>`;
  }

  const WIDGETS = {
    clock: {
      title: "Clock", tick: true,
      html() {
        const d = new Date();
        let h = d.getHours();
        const m = String(d.getMinutes()).padStart(2, "0");
        const time = C.clock24 ? `${String(h).padStart(2, "0")}:${m}` : `${h % 12 || 12}:${m}`;
        const ampm = C.clock24 ? "" : (h < 12 ? "AM" : "PM");
        const date = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
        return `<div class="w-clock"><div class="time">${time}<span class="ampm">${ampm}</span></div><div class="date">${date}</div></div>`;
      },
    },

    weather: {
      title: "Weather",
      html() {
        const w = state.wx;
        if (!w || w.error) return `<div class="w-weather"><div class="wx-main"><div class="wx-desc">${w ? "Weather unavailable" : "Loading weather…"}</div></div></div>`;
        return `
          <div class="w-weather">
            <div class="wx-icon">${WX[w.icon]}</div>
            <div class="wx-main">
              <div class="wx-temp">${w.temp}<span class="deg">°</span></div>
              <div class="wx-desc">${w.text}</div>
            </div>
            <div class="wx-side">
              <div><span class="dim">H</span> ${w.hi}°</div>
              <div><span class="dim">L</span> ${w.lo}°</div>
              <div class="wx-city">${C.city}</div>
            </div>
          </div>`;
      },
    },

    xp: {
      title: "Player",
      html() {
        if (gameMode() === "wow") return wowCardHtml();   // WoW-only mode: the WoW character instead
        if (featuredGame() === "wow") return wowCardHtml();   // both games, WoW tapped to the front
        if (!hs) return `<div class="w-xp"><div class="label">Waiting for hiscores…</div></div>`;
        const overall = skill("Overall");
        const mins = Math.floor((Date.now() - lastOk) / 60000);
        const stale = mins > C.hiscoreRefreshMinutes * 3;
        const updated = LOCAL_FILE ? "Preview data (28 Nov)" :
          mins < 1 ? "Updated just now" : `Updated ${mins} min ago${stale ? " — hiscores unreachable" : ""}`;
        return `
          <div class="w-xp game-osrs">
            <div class="xp-head">
              ${img("Max cape.png", "xp-icon")}
              <div><div class="player">${C.player}</div><div class="label">Total experience</div></div>
            </div>
            <div class="total-xp${state.xpBump ? " bump" : ""}">${fmt(totalXp(hs))}</div>
            <div class="xp-foot">
              <span class="xp-today${state.xpToday > 0 ? "" : " zero"}">+${fmt(state.xpToday)} xp today</span>
              <span class="dim">${overall && overall.rank > 0 ? "Rank " + fmt(overall.rank) : ""}</span>
            </div>
            <div class="updated${stale ? " stale" : ""}">${updated}</div>
          </div>`;
      },
    },

    fav: {
      title: "Most killed boss",
      html() {
        if (gameMode() === "wow") return wowCompactHtml();
        const fav = hs && bossList()[0];
        if (!fav) return "";
        return `
          <div class="w-fav game-osrs">
            ${img(bossIcon(fav.name))}
            <div class="nm"><span class="k">Most killed boss</span>${SHORT[fav.name] || fav.name}</div>
            <span class="kc">${fmt(fav.kc)} kc</span>
          </div>`;
      },
    },

    event: {
      title: "Clan event", tick: true,
      html() {
        const c = wom && wom.comp;
        if (!c) return `<div class="w-event"><div class="k">Clan event</div><div class="nm dim">No events found</div></div>`;
        const now = Date.now(), s = Date.parse(c.startsAt), e = Date.parse(c.endsAt);
        const [label, when] = now < s ? ["Next clan event", `starts in ${countdown(s - now)}`]
          : now < e ? ["Clan event live", `ends in ${countdown(e - now)}`]
          : ["Last clan event", `finished ${shortDate(c.endsAt)}`];
        return `
          <div class="w-event${now >= s && now < e ? " live" : ""}">
            <div class="k">${label}</div>
            <div class="nm">${stripEmoji(c.title)}</div>
            <div class="when">${when}</div>
          </div>`;
      },
    },

    resets: {
      title: "Resets", tick: true,
      html: () => (gameMode() === "wow" ? wowResetsHtml() : osrsResetsHtml()),
    },

    stage: { title: "Animations" },   // the rotating scenes; see buildStage()
  };

  // Re-render widgets. tickOnly = just the clock/countdown ones (called every second).
  function updateWidgets(tickOnly) {
    document.querySelectorAll(".slot[data-widget]").forEach((slot) => {
      const w = WIDGETS[slot.dataset.widget];
      if (!w || !w.html || (tickOnly && !w.tick)) return;
      const html = w.html();
      if (slot._html !== html) { slot.querySelector(".slot-body").innerHTML = html; slot._html = html; }
    });
    state.xpBump = false;
  }

  /* ---------------- layouts ----------------
     Presets live in config.js (C.layouts). Each one is a CSS grid: `areas` names
     the slots, `slots` says which widget goes in each. Touch edits (swaps) are
     saved per preset in localStorage, so they survive reboots.
  */
  const LAYOUT_KEY = "osrsDeskLayout";
  const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "null") || {};
  const layoutNames = Object.keys(C.layouts);
  let current = (params.get("layout") && C.layouts[params.get("layout")]) ? params.get("layout")
    : C.layouts[saved.preset] ? saved.preset : (C.layouts[C.layout] ? C.layout : layoutNames[0]);

  const slotsFor = (name) => ({ ...C.layouts[name].slots, ...((saved.slots || {})[name] || {}) });
  function saveLayout() {
    if (params.get("layout")) return;   // preview links don't overwrite the saved choice
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(saved));
  }

  let stageEl = null;
  function buildStage() {
    stageEl = document.createElement("div");
    stageEl.className = "stage-fit";
    stageEl.innerHTML = `<div class="stage-inner"><div id="scene" class="scene"></div><div class="timer"><div id="timer-bar" class="timer-bar"></div></div></div>
      <button class="game-pill" hidden></button>
      <div class="pin-tag">Held · tap to carry on</div>`;   // pill tap: OSRS + WoW → OSRS → WoW
  }

  // Scenes are designed at 830x754. Scale them to fit the stage's slot, and let
  // the extra room on the other axis become extra width/height.
  const DESIGN_W = 830, DESIGN_H = 754;
  function fitStage() {
    const slot = stageEl.parentElement;
    if (!slot) return;
    const w = slot.clientWidth, h = slot.clientHeight;
    const s = Math.min(w / DESIGN_W, h / DESIGN_H);
    const inner = stageEl.firstElementChild;
    inner.style.width = `${w / s}px`;
    inner.style.height = `${h / s}px`;
    inner.style.transform = `scale(${s})`;
  }

  function renderLayout() {
    const L = C.layouts[current];
    const app = $("app");
    app.style.gridTemplateColumns = L.columns;
    app.style.gridTemplateRows = L.rows;
    app.style.gridTemplateAreas = L.areas.map((r) => `"${r}"`).join(" ");
    app.innerHTML = "";
    const slots = slotsFor(current);
    for (const [slotName, widget] of Object.entries(slots)) {
      const slot = document.createElement("section");
      slot.className = `panel slot slot-${widget}`;
      slot.dataset.slot = slotName;
      slot.dataset.widget = widget;
      slot.style.gridArea = slotName;
      slot.innerHTML = `<div class="slot-body"></div><div class="slot-tag">${(WIDGETS[widget] || {}).title || widget}</div>`;
      if (widget === "stage") slot.querySelector(".slot-body").appendChild(stageEl);
      app.appendChild(slot);
    }
    updateWidgets();
    fitStage();
  }

  function setLayout(name) {
    current = name;
    saved.preset = name;
    saveLayout();
    renderLayout();
    toast(`Layout: ${C.layouts[name].name || name} (${layoutNames.indexOf(name) + 1}/${layoutNames.length})`);
  }
  const cycleLayout = (dir) =>
    setLayout(layoutNames[(layoutNames.indexOf(current) + dir + layoutNames.length) % layoutNames.length]);

  let toastTimer = null;
  function toast(msg, ms = 2200) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), ms);
  }

  /* ---------------- touch: tap, swipe, long-press edit ----------------
       tap the animations        -> next scene
       tap the small game strip  -> that game takes the large Player block
       tap a piece of WoW gear   -> its tooltip (and the Gear page is held)
       touch and hold the ticker -> the scrolling stops until you let go
       swipe left / right        -> next / previous layout
       swipe up / down           -> menu bar (Settings, Move blocks); hides by itself
       press and hold (0.8 s)    -> edit mode: tap two blocks to swap them
     Keyboard (handy over VNC or with a keyboard plugged in):
       ← / →  layouts    space  next scene    e  edit mode    m  menu bar    p  page picker    h  help
  */
  let editing = false, picked = null, editTimer = null;
  let menuOpen = false, menuTimer = null;

  // The menu bar slides in from the top and hides again after 8 seconds.
  function showMenu(on) {
    if (on) menuHintDone();
    menuOpen = on;
    document.getElementById("menubar").classList.toggle("show", on);
    clearTimeout(menuTimer);
    if (on) menuTimer = setTimeout(() => showMenu(false), 8000);
  }

  function menuTap(btn) {
    showMenu(false);
    if (btn.dataset.menu === "pages") openPages();
    if (btn.dataset.menu === "settings") openSettings();
    if (btn.dataset.menu === "edit") setEditing(true);
    if (btn.dataset.menu === "help") openHelp();
    if (btn.dataset.menu === "quit") openQuit();           // (Close needs nothing more)
  }

  function setEditing(on) {
    if (on) showMenu(false);
    editing = on;
    picked = null;
    document.body.classList.toggle("editing", on);
    document.querySelectorAll(".slot.picked").forEach((s) => s.classList.remove("picked"));
    clearTimeout(editTimer);
    if (on) editTimer = setTimeout(() => setEditing(false), 60000);   // don't get stuck in edit mode
  }

  function editTap(target) {
    const btn = target.closest("[data-act]");
    if (btn) {
      if (btn.dataset.act === "done") setEditing(false);
      if (btn.dataset.act === "settings") { setEditing(false); openSettings(); }
      if (btn.dataset.act === "widget") changeWidget();
      if (btn.dataset.act === "reset") {
        if (saved.slots) delete saved.slots[current];
        saveLayout(); renderLayout(); setEditing(true);
        toast("Layout reset");
      }
      return;
    }
    const slot = target.closest(".slot");
    if (!slot) return;
    clearTimeout(editTimer);
    editTimer = setTimeout(() => setEditing(false), 60000);
    if (!picked) { picked = slot; slot.classList.add("picked"); return; }
    if (picked !== slot) {
      const slots = slotsFor(current);
      const a = picked.dataset.slot, b = slot.dataset.slot;
      [slots[a], slots[b]] = [slots[b], slots[a]];
      saved.slots = saved.slots || {};
      saved.slots[current] = slots;
      saveLayout();
      renderLayout();
    } else {
      slot.classList.remove("picked");
    }
    picked = null;
  }

  // Edit mode: tap one block, then "Change block" to cycle what it shows
  // (any widget not already on screen; the animation block stays put).
  function changeWidget() {
    if (!picked) return toast("Tap a block first, then Change block");
    const name = picked.dataset.slot;
    const slots = slotsFor(current);
    if (slots[name] === "stage") return toast("The animation block can only be swapped");
    const used = new Set(Object.values(slots));
    const choices = Object.keys(WIDGETS).filter((w) => w !== "stage" && (w === slots[name] || !used.has(w)));
    slots[name] = choices[(choices.indexOf(slots[name]) + 1) % choices.length];
    saved.slots = saved.slots || {};
    saved.slots[current] = slots;
    saveLayout();
    renderLayout();
    picked = document.querySelector(`.slot[data-slot="${name}"]`);
    picked.classList.add("picked");
    clearTimeout(editTimer);
    editTimer = setTimeout(() => setEditing(false), 60000);
    toast(`Block: ${WIDGETS[slots[name]].title || slots[name]}`);
  }

  function nextNow() {
    if (FORCED) return;
    releasePage();                                     // a tap on a held page lets the rotation carry on
    clearTimeout(timer);
    show(nextScene());
  }

  const TAP_SLOP = 15;          // px a finger may wander and still count as a tap or a hold
  const SWIPE_SIDE = 120;       // px sideways for a layout swipe
  const SWIPE_VERTICAL = 80;    // px up or down for the menu bar
  const LONG_PRESS_MS = 800;    // press and hold for edit mode
  const TICKER_HOLD_MS = 400;   // a press on the ticker longer than this was a hold to read, not a tap

  // A finger moved from where it went down: true when that was a swipe (and it has been acted on).
  function handleSwipe(dx, dy) {
    const sideways = Math.abs(dx) > SWIPE_SIDE && Math.abs(dy) < SWIPE_SIDE;
    const vertical = Math.abs(dy) > SWIPE_VERTICAL && Math.abs(dx) < SWIPE_SIDE;
    if (!sideways && !vertical) return false;
    if (editing) return true;                          // no layout change or menu bar while moving blocks
    if (sideways) cycleLayout(dx < 0 ? 1 : -1);
    else showMenu(!menuOpen);
    return true;
  }

  // A tap that is not on the watchlist or settings (those handle their own buttons).
  function handleTap(target) {
    if (menuOpen) {                                    // a tap on a menu button acts, a tap elsewhere closes it
      const btn = target.closest("[data-menu]");
      if (btn) menuTap(btn); else showMenu(false);
      return;
    }
    if (editing) return editTap(target);
    if (target.closest("#netbar")) openWifiSetup();
    else if (target.closest(".game-pill")) cycleGames();
    else if (target.closest("[data-gear]")) openItem(Number(target.closest("[data-gear]").dataset.gear));
    else if (target.closest('.slot[data-widget="stage"]')) nextNow();
    else if (target.closest('.slot[data-widget="ticker"]')) openWatch();
    else if (target.closest('.slot[data-widget="wow"]')) swapFeatured();
  }

  function setupInput() {
    let down = null, pressTimer = null, longPressed = false;
    document.addEventListener("pointerdown", (ev) => {
      down = null;
      clearTimeout(pressTimer);
      if (wakeIfNight()) return;                       // first tap at night just wakes the screen
      if (watchOpen) {                                 // watchlist editor handles its own buttons
        const btn = ev.target.closest("[data-w]");
        if (btn) watchAction(btn);
        return;
      }
      if (settingsOpen) {                              // so does the settings menu
        const btn = ev.target.closest("[data-s]");
        if (btn) settingsAction(btn);
        return;
      }
      if (itemOpen) { closeItem(); return; }           // a gear tooltip: any touch closes it
      if (helpOpen) { closeHelp(); return; }           // so does the help sheet
      if (pagesOpen) {                                 // the page picker: a button, or outside the box to close
        const btn = ev.target.closest("[data-p]");
        if (btn) pagesAction(btn);
        else if (!ev.target.closest(".wl-box")) closePages();
        return;
      }
      if (quitOpen) {                                  // the quit question: Cancel, or the start of the hold
        const btn = ev.target.closest("[data-q]");
        if (btn) quitAction(btn, ev);
        return;
      }
      down = { x: ev.clientX, y: ev.clientY, target: ev.target };
      longPressed = false;
      clearTimeout(pressTimer);
      if (!editing && ev.target.closest('.slot[data-widget="ticker"]')) {
        down.tickerPressAt = Date.now();               // on the ticker a press holds the scrolling instead
        holdTicker(true);
        return;
      }
      pressTimer = setTimeout(() => { longPressed = true; setEditing(!editing); }, LONG_PRESS_MS);
    });
    document.addEventListener("pointercancel", () => { clearTimeout(pressTimer); holdTicker(false); cancelQuitHold(); down = null; });
    document.addEventListener("pointermove", (ev) => {
      if (quitHold && Math.hypot(ev.clientX - quitHold.x, ev.clientY - quitHold.y) > QUIT_SLOP) cancelQuitHold();
      if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > TAP_SLOP) clearTimeout(pressTimer);
    });
    document.addEventListener("pointerup", (ev) => {
      clearTimeout(pressTimer);
      holdTicker(false);
      cancelQuitHold();                                // letting go before the 2 seconds are up
      const press = down;
      down = null;
      if (!press || longPressed) return;
      const dx = ev.clientX - press.x, dy = ev.clientY - press.y;
      if (handleSwipe(dx, dy)) return;                 // a swipe may start on the ticker too
      if (Math.hypot(dx, dy) > TAP_SLOP) return;
      if (press.tickerPressAt && Date.now() - press.tickerPressAt > TICKER_HOLD_MS) return;
      handleTap(press.target);
    });
    document.addEventListener("keydown", (ev) => {
      if (wakeIfNight()) return;
      if (watchOpen) return watchKey(ev);
      if (settingsOpen) return settingsKey(ev);
      if (itemOpen) return closeItem();
      if (helpOpen) return closeHelp();
      if (ev.key === "h" || ev.key === "?") return openHelp();
      if (pagesOpen) { if (ev.key === "Escape") closePages(); return; }
      if (quitOpen) { if (ev.key === "Escape") closeQuit(); return; }
      if (ev.key === "p") return openPages();
      if (ev.key === "g") return openWatch();
      if (ev.key === "s") return openSettings();
      if (ev.key === "m") return showMenu(!menuOpen);
      if (ev.key === "ArrowRight") cycleLayout(1);
      else if (ev.key === "ArrowLeft") cycleLayout(-1);
      else if (ev.key === " ") nextNow();
      else if (ev.key === "e") setEditing(!editing);
      else if (ev.key === "Escape") setEditing(false);
    });
  }

  /* ---------------- scenes ---------------- */
  function skillScene(s) {
    const h = skill(s.name) || { level: 99, xp: 0, rank: -1 };
    const pct = Math.min(100, (h.xp / 200e6) * 100);
    return `
      <div class="view skill-view game-osrs" style="--glow:${s.glow}55; --accent:${s.glow}">
        <div class="plinth">${img(s.gif, "emote")}</div>
        <div class="skill-info">
          <div class="game-tag">Old School RuneScape</div>
          <div class="skill-name">${img(s.icon)}${s.name}</div>
          <div class="big-level">${h.level}</div>
          <div class="stat-line"><span class="k">Experience</span>${fmt(h.xp)}</div>
          ${h.rank > 0 ? `<div class="stat-line"><span class="k">Rank</span>${fmt(h.rank)}</div>` : ""}
          <div class="bar200">
            <div class="track"><div class="fill" style="width:${pct.toFixed(1)}%"></div></div>
            <div class="cap"><span>${pct.toFixed(1)}% to 200M</span><span>${fmt(Math.max(0, 200e6 - h.xp))} to go</span></div>
          </div>
        </div>
      </div>`;
  }

  function maxScene() {
    const overall = skill("Overall");
    return `
      <div class="view skill-view game-osrs" style="--glow:#ffd21f55; --accent:#ffd21f">
        <div class="plinth">${img("Max cape emote.gif", "emote")}</div>
        <div class="skill-info">
          <div class="game-tag">Old School RuneScape</div>
          <div class="skill-name">${img("Stats icon.png")}${C.player}</div>
          <div class="big-level">99s</div>
          <div class="stat-line"><span class="k">Skills at 99</span>${SKILLS.filter((s) => (skill(s.name) || {}).level >= 99).length} / ${SKILLS.length}</div>
          <div class="stat-line"><span class="k">Total experience</span>${fmt(totalXp(hs))}</div>
          ${overall && overall.rank > 0 ? `<div class="stat-line"><span class="k">Overall rank</span>${fmt(overall.rank)}</div>` : ""}
          ${new Date().getMonth() === 11 ? `<div class="tagline">Merry Christmas, ${C.player}!</div>` : ""}
        </div>
      </div>`;
  }

  function statsScene() {
    const acts = hs.activities.filter((a) => a.score > 0);
    const score = (n) => (acts.find((a) => a.name === n) || {}).score || 0;

    const all = bossList();
    const top = all.slice(0, 10);
    const totalKc = all.reduce((n, b) => n + b.kc, 0);
    const raids = all.filter((b) => ["Chambers of Xeric", "Theatre of Blood", "Tombs of Amascut"].includes(b.name))
      .reduce((n, b) => n + b.kc, 0);
    const zuk = score("TzKal-Zuk");

    const skillsTab = SKILLS.map((s) => {
      const h = skill(s.name) || { level: 1 };
      return `<div class="sk">${img(s.icon)}<span>${h.level}</span></div>`;
    }).join("") +
      `<div class="sk total"><small>Total XP</small><span>${(totalXp(hs) / 1e6).toFixed(0)}M</span></div>`;

    const notables = [
      [fmt(totalKc), "Total boss kills"],
      [fmt(raids), "Raids completed"],
      zuk > 0 ? ["Infernal", "Inferno cape", "green"] : [fmt(score("Clue Scrolls (all)")), "Clue scrolls"],
      score("Collections Logged") > 0
        ? [fmt(score("Collections Logged")), "Collection log"]
        : [fmt(score("Colosseum Glory")), "Colosseum glory"],
    ];

    return `
      <div class="view stats-view game-osrs">
        <div>
          <h2>Skills</h2>
          <div class="skills-tab">${skillsTab}</div>
        </div>
        <div>
          <h2>Top boss kill counts</h2>
          <div class="bosses">
            ${top.map((b, i) => `
              <div class="boss${i === 0 ? " first" : ""}">
                ${img(BOSS_ICON[b.name] || `${b.name} icon.png`)}
                <div class="nm">${SHORT[b.name] || b.name}</div>
                <div class="rk">${b.rank > 0 ? "Rank " + fmt(b.rank) : ""}</div>
                <div class="kc">${fmt(b.kc)}</div>
              </div>`).join("")}
          </div>
          <div class="notables">
            ${notables.map(([v, k, cls]) => `<div class="note"><div class="v ${cls || ""}">${v}</div><div class="k">${k}</div></div>`).join("")}
          </div>
        </div>
      </div>`;
  }

  // Build a play order: max cape first, then shuffled skills, stats page every N.
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // The play order depends on the game mode:
  //   osrs: max cape, shuffled skillcape emotes, an info page every N
  //   both: the same, with a WoW page after every 3rd emote
  //   wow:  the WoW pages, with the game-neutral info pages (sports) in between
  let queue = [];
  function peekScene() {
    if (!queue.length) {
      const mode = gameMode();
      if (mode === "wow") {
        queue.push({ type: "wow" }, { type: "wowgear" }, { type: "info" }, { type: "wowguild" }, { type: "wow" }, { type: "wowstats" },
          { type: "info" }, { type: "wowdrops" }, { type: "wowraids" });
      } else {
        const order = shuffle(SKILLS.slice());
        queue.push({ type: "max" });
        order.forEach((s, i) => {
          queue.push({ type: "skill", skill: s });
          if (mode === "both" && (i + 1) % 3 === 0) queue.push({ type: "wowturn" });
          if ((i + 1) % C.statsEvery === 0) queue.push({ type: "info" });
        });
      }
    }
    return queue[0];
  }

  // Info pages take turns; pages that need Wise Old Man are skipped if it's unreachable,
  // and OSRS pages are skipped in WoW-only mode.
  let infoIdx = 0, wowIdx = 0;
  const OSRS_PAGES = new Set(["stats", "gains", "pets", "clan"]);
  const available = (t) => t === "sports" ? Object.values(sports.teams).some((x) => x.name)
    : OSRS_PAGES.has(t) && (!hs || gameMode() === "wow") ? false
    : (t === "gains" || t === "clan") ? !!(wom && (t === "gains" ? wom.week : wom.group)) : true;
  const WOW_TURN = ["wow", "wowstats", "wowguild", "wow", "wowgear", "wowdrops", "wowraids"];
  function nextScene(depth = 0) {
    peekScene();
    const sc = queue.shift();
    if (depth > 40) return wowReady() ? { type: "wow" } : { type: "max" };
    if (sc.type === "wowturn") {
      for (let k = 0; k < WOW_TURN.length; k++) {
        const t = WOW_TURN[(wowIdx + k) % WOW_TURN.length];
        if (wowSceneOk(t)) { wowIdx = (wowIdx + k + 1) % WOW_TURN.length; return { type: t }; }
      }
      return nextScene(depth + 1);
    }
    if (WOW_SCENES[sc.type]) return wowSceneOk(sc.type) ? sc : nextScene(depth + 1);
    if (sc.type !== "info") return hs ? sc : nextScene(depth + 1);
    for (let k = 0; k < C.infoPages.length; k++) {
      const t = C.infoPages[(infoIdx + k) % C.infoPages.length];
      if (available(t)) { infoIdx = (infoIdx + k + 1) % C.infoPages.length; return { type: t }; }
    }
    return nextScene(depth + 1);
  }

  const INFO_SCENES = { stats: () => statsScene(), gains: () => gainsScene(), pets: () => petsScene(), clan: () => clanScene() };
  function sceneHtml(sc) {
    if (WOW_SCENES[sc.type]) return WOW_SCENES[sc.type]();
    if (INFO_SCENES[sc.type]) return INFO_SCENES[sc.type]();
    if (sc.type === "max") return maxScene();
    return skillScene(sc.skill);
  }

  /* ---------------- page picker (swipe menu → Pages, or "p") ----------------
     Every page of the big panel as a button. A picked page is held on screen
     until the panel is tapped; then the rotation carries on where it was.
     A page that has no data yet is greyed out and says why. */
  let pagesOpen = false, pinned = null;
  const PINNED_REFRESH_MS = 5 * 60 * 1000;
  const PAGE_GROUPS = [
    { title: "Old School RuneScape", pages: [["max", "Max cape"], ["stats", "Stats"], ["gains", "Gains"], ["pets", "Pet odds"], ["clan", "Clan"]] },
    { title: "World of Warcraft", pages: [["wow", "Portrait"], ["wowgear", "Gear"], ["wowstats", "Adventures"], ["wowguild", "Guild"],
      ["wowdrops", "Drop hunt"], ["wowraids", "Raids"]] },
    { title: "Other", pages: [["sports", "Sports"]] },
  ];
  const WOW_PAGE_NEEDS = {
    wowgear: "No gear data yet", wowstats: "No statistics yet", wowguild: "No guild data yet",
    wowdrops: "Pick a drop in Settings, WoW", wowraids: "After the first raid boss kill",
  };

  // Why a page cannot be shown right now ("" when it can). The Games setting is
  // not a reason: picking a page by hand works in any mode.
  function pageBlocked(type) {
    if (type === "sports") return available("sports") ? "" : "Add teams in Settings, Sports";
    if (WOW_SCENES[type]) {
      if (!wowReady()) return "No WoW character loaded";
      return wowSceneOk(type) ? "" : WOW_PAGE_NEEDS[type];
    }
    if (!hs) return "Waiting for the hiscores";
    if (type === "gains" && !(wom && wom.week)) return "Wise Old Man not reached yet";
    if (type === "clan" && !(wom && wom.group)) return "Wise Old Man not reached yet";
    return "";
  }

  function pageButtonHtml(type, label, skill) {
    const why = pageBlocked(type);
    return `<button data-p="${type}" data-skill="${skill ? skill.name : ""}" class="${why ? "off" : ""}">${
      skill ? img(skill.icon) : ""}<span>${label}</span>${why ? `<small>${why}</small>` : ""}</button>`;
  }

  function renderPages() {
    const groups = PAGE_GROUPS.map((g) => `
        <h3>${g.title}</h3>
        <div class="pg-row">${g.pages.map(([type, label]) => pageButtonHtml(type, label)).join("")}</div>`).join("");
    const skills = SKILLS.slice().sort((a, b) => a.name.localeCompare(b.name));
    $("pages").innerHTML = `
      <div class="wl-box">
        <div class="wl-head"><h2>Pages</h2><button data-p="close">Close</button></div>
        <p class="pg-hint">Tap a page to hold it on screen. Tap the page itself to carry on.</p>
        ${groups}
        <h3>Skills</h3>
        <div class="pg-row pg-skills">${skills.map((s) => pageButtonHtml("skill", s.name, s)).join("")}</div>
      </div>`;
  }

  function openPages() {
    showMenu(false);
    pagesOpen = true;
    document.body.classList.add("paging");
    renderPages();
  }
  function closePages() {
    pagesOpen = false;
    document.body.classList.remove("paging");
    $("pages").innerHTML = "";
  }
  function pagesAction(btn) {
    if (btn.dataset.p === "close") return closePages();
    if (btn.classList.contains("off")) return toast(btn.querySelector("small").textContent);
    const skill = SKILLS.find((s) => s.name === btn.dataset.skill);
    closePages();
    holdPage(skill ? { type: "skill", skill } : { type: btn.dataset.p });
  }

  // Show one page and keep it there until releasePage() (a tap on the panel).
  function holdPage(sc) {
    pinned = sc;
    document.body.classList.add("pinned");
    show(sc);
  }
  // The same for the page that is already on screen: nothing is drawn again.
  function holdCurrentPage(sc) {
    pinned = sc;
    document.body.classList.add("pinned");
    const bar = $("timer-bar");
    bar.style.transition = "none";
    bar.style.width = "100%";
    clearTimeout(timer);
    timer = setTimeout(() => show(pinned), PINNED_REFRESH_MS);
  }
  function releasePage() {
    pinned = null;
    document.body.classList.remove("pinned");
  }

  /* ---------------- help sheet (swipe menu → Help, or "h") ----------------
     One screen: a small map of the layout in use and what a touch does on its
     blocks, next to the gestures that work anywhere and what the menu holds.
     The map is drawn from the same layout data as the screen itself, so it
     follows the layout and any moved blocks. Any touch closes the sheet.

     First start: a line "Swipe up or down for the menu" stays at the top until
     the menu has been opened once (remembered in localStorage). */
  let helpOpen = false;
  const HELP_TOUCH = {          // widget -> what a touch on it does
    stage: "Tap for the next page. On the WoW Gear page, tap a piece for its tooltip. The pill at its top right picks the games.",
    wow: "Tap and this game takes the large Player block.",
    ticker: "Tap for the watchlist. Touch and hold to stop the scrolling.",
  };
  const HELP_GESTURES = [
    ["Swipe left or right", "Next or previous layout"],
    ["Swipe up or down", "The menu bar"],
    ["Press and hold", "Move blocks: tap two blocks to swap them"],
    ["Tap at night", "Wakes the screen for a few minutes"],
  ];
  const HELP_MENU = [
    ["Pages", "Go straight to any page and hold it there"],
    ["Settings", "Display, pages, night mode, players, sports, Wi-Fi"],
    ["Move blocks", "Rearrange this layout or change a block"],
    ["Quit", "Close the display (hold the button for 2 seconds)"],
  ];

  function helpMapHtml() {
    const L = C.layouts[current];
    const blocks = Object.entries(slotsFor(current)).map(([slotName, widget]) => `
          <div class="hm-block${HELP_TOUCH[widget] ? " touch" : ""}" style="grid-area:${slotName}">
            <b>${(WIDGETS[widget] || {}).title || widget}</b>
          </div>`).join("");
    return `<div class="help-map" style="grid-template-columns:${L.columns};grid-template-rows:${L.rows};grid-template-areas:${
      L.areas.map((r) => `'${r}'`).join(" ")}">${blocks}</div>`;
  }

  function openHelp() {
    showMenu(false);
    helpOpen = true;
    document.body.classList.add("helping");
    const rows = (list) => list.map(([what, does]) => `<div class="hr"><b>${what}</b><span>${does}</span></div>`).join("");
    const onScreen = Object.values(slotsFor(current)).filter((widget) => HELP_TOUCH[widget]);
    const touchRows = rows(onScreen.map((widget) => [WIDGETS[widget].title, HELP_TOUCH[widget]]));
    $("help").innerHTML = `
      <div class="wl-box help-box">
        <div class="wl-head"><h2>How to use Game Desk</h2><span class="dim">tap anywhere to close</span></div>
        <div class="help-cols">
          <div>
            <h3>This layout (${C.layouts[current].name || current})</h3>
            <div class="help-map-frame">${helpMapHtml()}</div>
            <h3>The highlighted blocks react to a touch</h3>
            <div class="help-touch">${touchRows}</div>
          </div>
          <div>
            <h3>Anywhere on the screen</h3>
            ${rows(HELP_GESTURES)}
            <h3>In the menu</h3>
            ${rows(HELP_MENU)}
          </div>
        </div>
      </div>`;
  }
  function closeHelp() {
    helpOpen = false;
    document.body.classList.remove("helping");
    $("help").innerHTML = "";
  }

  const MENU_HINT_KEY = "osrsDeskMenuHint";
  function showMenuHint() {
    if (!localStorage.getItem(MENU_HINT_KEY)) document.body.classList.add("hinting");
  }
  function menuHintDone() {
    if (!document.body.classList.contains("hinting")) return;
    document.body.classList.remove("hinting");
    localStorage.setItem(MENU_HINT_KEY, "1");
  }

  /* ---------------- quit (swipe menu → Quit) ----------------
     Closes the kiosk browser, to get at the Pi's desktop without a keyboard.
     The question is answered by holding the button for 2 seconds, so a stray
     tap cannot do it. server.py does the closing (a page cannot close a kiosk
     window by itself); pi/game-desk.desktop is the icon that starts it again. */
  let quitOpen = false, quitHold = null;
  const QUIT_HOLD_MS = 2000;
  const QUIT_SLOP = 40;         // px the finger may wander during the hold

  function openQuit() {
    showMenu(false);
    quitOpen = true;
    document.body.classList.add("quitting");
    $("quit").innerHTML = `
      <div class="wl-box quit-box">
        <h2>Quit Game Desk?</h2>
        <p>This closes the display and shows the Raspberry Pi desktop.</p>
        <button data-q="hold" class="quit-hold"><span class="fill" style="transition-duration:${QUIT_HOLD_MS}ms"></span><span class="txt">Hold for 2 seconds to quit</span></button>
        <button data-q="cancel">Cancel</button>
        <p class="quit-how"><b>To start it again:</b> double-tap the <b>Game Desk</b> icon on the desktop.<br>
          It also starts by itself whenever the Pi is switched on.</p>
      </div>`;
  }
  function closeQuit() {
    cancelQuitHold();
    quitOpen = false;
    document.body.classList.remove("quitting");
    $("quit").innerHTML = "";
  }
  function quitAction(btn, ev) {
    if (btn.dataset.q === "cancel") return closeQuit();
    btn.classList.add("holding");                      // the bar fills while the finger stays down
    quitHold = { x: ev.clientX, y: ev.clientY, timer: setTimeout(quitNow, QUIT_HOLD_MS) };
  }
  function cancelQuitHold() {
    if (!quitHold) return;
    clearTimeout(quitHold.timer);
    quitHold = null;
    const btn = document.querySelector("#quit .quit-hold");
    if (btn) btn.classList.remove("holding");
  }
  async function quitNow() {
    quitHold = null;
    if (LOCAL_FILE) { closeQuit(); return toast("Quit only works on the Pi"); }
    try {
      const r = await fetch("/api/quit", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const answer = await r.json();
      if (!answer.ok) throw new Error(answer.error || `HTTP ${r.status}`);
    } catch (e) {
      closeQuit();                                     // (when it works the browser is gone before this line)
      toast(`Could not quit: ${e.message}`);
    }
  }

  /* ---------------- Wise Old Man: gains, clan, competitions ---------------- */
  const WOM = "https://api.wiseoldman.net/v2";
  const womName = () => C.player.toLowerCase();
  let wom = null;

  async function womGet(path) {
    const r = await fetch(WOM + path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json();
  }

  async function loadWom() {
    const u = encodeURIComponent(womName());
    try {
      const [week, month, groups, comps] = await Promise.all([
        womGet(`/players/${u}/gained?period=week`),
        womGet(`/players/${u}/gained?period=month`),
        womGet(`/players/${u}/groups`),
        womGet(`/players/${u}/competitions`),
      ]);
      const next = { week, month, group: null, comp: null };

      // Clan: the configured one, else the biggest group.
      const want = (C.clan || "").toLowerCase();
      const mem = groups.find((m) => want && m.group.name.toLowerCase().includes(want)) ||
        groups.slice().sort((a, b) => b.group.memberCount - a.group.memberCount)[0];
      if (mem) {
        const [ovr, ehb] = await Promise.all([
          womGet(`/groups/${mem.group.id}/hiscores?metric=overall&limit=1000`),
          womGet(`/groups/${mem.group.id}/hiscores?metric=ehb&limit=1000`),
        ]);
        const rankIn = (list) => list.findIndex((r) => r.player.username === womName()) + 1;
        const lb = (r, i) => ({ place: i + 1, name: r.player.displayName, value: r.data.value, me: r.player.username === womName() });
        next.group = {
          ...mem.group, role: mem.role,
          ranked: ovr.length, xpRank: rankIn(ovr), ehbRank: rankIn(ehb),
          ehbBoard: ehb.map(lb).filter((r, i) => i < 4 || r.me),
        };
      }

      // Competition: running now, else the next upcoming one, else the latest finished.
      const now = Date.now();
      const cs = comps.map((c) => c.competition);
      const running = cs.find((c) => Date.parse(c.startsAt) <= now && now < Date.parse(c.endsAt));
      const upcoming = cs.filter((c) => Date.parse(c.startsAt) > now)
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
      const latest = cs.filter((c) => Date.parse(c.endsAt) <= now)
        .sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
      const pick = running || upcoming || latest;
      if (pick) next.comp = await womGet(`/competitions/${pick.id}`);

      wom = next;
      updateWidgets();
    } catch (e) {
      // keep the previous data; pages that need it are skipped if we never got any
      console.warn("Wise Old Man load failed:", e);
    }
  }

  // Wise Old Man only refreshes a player when asked. Ask every few hours.
  function womUpdate() {
    if (LOCAL_FILE) return;
    fetch(`${WOM}/players/${encodeURIComponent(womName())}`, { method: "POST" }).catch(() => {});
  }

  // WOM metric keys ("general_graardor") -> hiscore names ("General Graardor").
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  function metricName(key) {
    const hit = hs && [...hs.activities, ...hs.skills].find((a) => norm(a.name) === norm(key));
    return hit ? hit.name : key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
  const bossIcon = (name) => BOSS_ICON[MERGE[name] || name] || `${name} icon.png`;
  const hrs = (h) => `${h >= 100 ? fmt(Math.round(h)) : h.toFixed(1)} h`;
  const shortDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const stripEmoji = (s) => s.replace(/[^\p{L}\p{N}\s'&().,!-]/gu, "").replace(/\s+/g, " ").trim();

  function gainsScene() {
    const sum = (d) => {
      const skills = Object.entries(d.data.skills)
        .filter(([k]) => k !== "overall" && k !== "sailing")
        .map(([k, v]) => ({ name: metricName(k), gained: v.experience.gained }))
        .filter((x) => x.gained > 0).sort((a, b) => b.gained - a.gained);
      const bosses = Object.entries(d.data.bosses)
        .map(([k, v]) => ({ name: metricName(k), gained: v.kills.gained }))
        .filter((x) => x.gained > 0).sort((a, b) => b.gained - a.gained);
      return {
        xp: skills.reduce((n, s) => n + s.gained, 0),
        kills: bosses.reduce((n, b) => n + b.gained, 0),
        ehb: d.data.computed.ehb.value.gained,
        skills, bosses,
      };
    };
    const w = sum(wom.week), m = sum(wom.month);
    const list = (items, icon, fmtv) => items.length
      ? items.slice(0, 7).map((x) => `
          <div class="row">${img(icon(x.name))}<div class="nm">${SHORT[x.name] || x.name}</div>
          <div class="kc">+${fmtv(x.gained)}</div></div>`).join("")
      : `<div class="empty">Nothing this month yet</div>`;

    return `
      <div class="view info-view game-osrs">
        <h2>Gains <span class="sub">tracked by Wise Old Man · last checked ${shortDate(wom.month.endsAt)}</span></h2>
        <div class="tiles five">
          <div class="note"><div class="v">${fmt(w.xp)}</div><div class="k">XP this week</div></div>
          <div class="note"><div class="v">${fmt(m.xp)}</div><div class="k">XP this month</div></div>
          <div class="note"><div class="v">${fmt(w.kills)}</div><div class="k">Boss kills this week</div></div>
          <div class="note"><div class="v">${fmt(m.kills)}</div><div class="k">Boss kills this month</div></div>
          <div class="note"><div class="v">${hrs(m.ehb)}</div><div class="k">Boss hours this month</div></div>
        </div>
        <div class="cols">
          <div><h3>Bosses this month</h3>${list(m.bosses, bossIcon, fmt)}</div>
          <div><h3>Skills this month</h3>${list(m.skills, (n) => `${n} icon.png`, fmt)}</div>
        </div>
      </div>`;
  }

  // Pet drop rates (1 in N), from the OSRS Wiki "Pet" page. Raids/variable-rate pets left out.
  const PETS = {
    "Sarachnis": ["Sraracha", 3000], "General Graardor": ["Pet General Graardor", 5000],
    "Giant Mole": ["Baby Mole", 3000], "Commander Zilyana": ["Pet Zilyana", 5000],
    "Kree'Arra": ["Pet Kree'arra", 5000], "K'ril Tsutsaroth": ["Pet K'ril Tsutsaroth", 5000],
    "Vorkath": ["Vorki", 3000], "Kraken": ["Pet Kraken", 3000], "Callisto": ["Callisto cub", 1500],
    "Venenatis": ["Venenatis spiderling", 1500], "Vet'ion": ["Vet'ion Jr.", 1500],
    "Corporeal Beast": ["Pet dark core", 5000], "Nex": ["Nexling", 500],
    "Grotesque Guardians": ["Noon", 3000], "Chaos Fanatic": ["Pet chaos elemental", 1000],
    "Chaos Elemental": ["Pet chaos elemental", 300], "Thermonuclear Smoke Devil": ["Pet smoke devil", 3000],
    "Zulrah": ["Pet snakeling", 4000], "Phantom Muspah": ["Muphin", 2500], "Cerberus": ["Hellpuppy", 3000],
    "Alchemical Hydra": ["Ikkle Hydra", 3000], "Vardorvis": ["Butch", 3000], "Duke Sucellus": ["Baron", 2500],
    "The Leviathan": ["Lil'viathan", 2500], "The Whisperer": ["Wisp", 2000], "Yama": ["Yami", 2500],
    "The Hueycoatl": ["Huberte", 400], "Amoxliatl": ["Moxi", 3000], "King Black Dragon": ["Prince Black Dragon", 3000],
    "Kalphite Queen": ["Kalphite Princess", 3000], "Dagannoth Prime": ["Pet Dagannoth Prime", 5000],
    "Dagannoth Rex": ["Pet Dagannoth Rex", 5000], "Dagannoth Supreme": ["Pet Dagannoth Supreme", 5000],
    "Abyssal Sire": ["Abyssal orphan", 2560], "Skotizo": ["Skotos", 65], "TzTok-Jad": ["TzRek-Jad", 200],
    "TzKal-Zuk": ["Jal-nib-rek", 100], "Zalcano": ["Smolcano", 2250],
  };

  function petsScene() {
    const rows = hs.activities
      .filter((a) => a.score > 0 && PETS[a.name])
      .map((a) => {
        const [pet, rate] = PETS[a.name];
        return { name: a.name, pet, rate, kc: a.score, x: a.score / rate, p: 1 - Math.pow(1 - 1 / rate, a.score) };
      })
      .sort((a, b) => b.x - a.x);
    const expected = rows.reduce((n, r) => n + r.x, 0);
    const past = rows.filter((r) => r.x >= 1).length;
    const MAX = 2; // bar scale: full bar = 2x the drop rate

    return `
      <div class="view info-view game-osrs">
        <h2>Pet odds <span class="sub">kill count vs. pet drop rate</span></h2>
        <div class="tiles three">
          <div class="note"><div class="v">${expected.toFixed(1)}</div><div class="k">Pets expected by now</div></div>
          <div class="note"><div class="v">${past}</div><div class="k">Bosses past the drop rate</div></div>
          <div class="note"><div class="v">${rows[0] ? (rows[0].x).toFixed(2) + "×" : "—"}</div><div class="k">Most kills vs. rate${rows[0] ? "<br>" + (SHORT[rows[0].name] || rows[0].name) : ""}</div></div>
        </div>
        <div class="pets">
          ${rows.slice(0, 8).map((r) => `
            <div class="pet">
              ${img(bossIcon(r.name))}
              <div class="nm">${SHORT[r.name] || r.name}<small>${r.pet} · 1/${fmt(r.rate)}</small></div>
              <div class="kcs">${fmt(r.kc)} kc</div>
              <div class="pbar"><div class="fill${r.x >= 1 ? " over" : ""}" style="width:${Math.min(100, (r.x / MAX) * 100).toFixed(1)}%"></div><div class="mark"></div></div>
              <div class="pct">${r.x.toFixed(2)}×<small>${Math.round(r.p * 100)}% odds</small></div>
            </div>`).join("")}
        </div>
        <div class="foot">“odds” = chance of at least one pet in that many kills.<br>The hiscores don't show which pets he actually has.</div>
      </div>`;
  }

  function clanScene() {
    const g = wom.group, c = wom.comp;
    const me = womName();
    const role = (g.role || "member").replace(/_/g, " ").replace(/^\w/, (x) => x.toUpperCase());
    const metric = c ? ({ ehb: "Boss hours (EHB)", ehp: "Skilling hours (EHP)", overall: "Overall XP" }[c.metric] || metricName(c.metric)) : "";
    const val = (v) => c && (c.metric === "ehb" || c.metric === "ehp") ? hrs(v) : fmt(Math.round(v));

    let compHtml = `<div class="empty">No clan competitions yet</div>`;
    if (c) {
      const now = Date.now(), s = Date.parse(c.startsAt), e = Date.parse(c.endsAt);
      const status = now < s ? `Starts ${shortDate(c.startsAt)}` : now < e ? `Live · ends ${shortDate(c.endsAt)}` : `Finished ${shortDate(c.endsAt)}`;
      const parts = c.participations.slice().sort((a, b) => b.progress.gained - a.progress.gained);
      const mine = parts.find((p) => p.player.username === me);
      const myPlace = mine ? parts.indexOf(mine) + 1 : 0;
      let body;
      if (c.type === "team") {
        const teams = {};
        parts.forEach((p) => { teams[p.teamName] = (teams[p.teamName] || 0) + p.progress.gained; });
        const order = Object.entries(teams).sort((a, b) => b[1] - a[1]);
        const top = order[0][1] || 1;
        body = order.slice(0, 6).map(([t, v], i) => `
          <div class="team${mine && t === mine.teamName ? " mine" : ""}">
            <div class="nm">${i === 0 && now >= e ? "★ " : ""}${t}</div>
            <div class="tbar"><div class="fill" style="width:${(v / top * 100).toFixed(1)}%"></div></div>
            <div class="kc">${val(v)}</div>
          </div>`).join("");
        if (mine) {
          const won = now >= e && order[0][0] === mine.teamName;
          body += `<div class="mine-line">${won ? `<b>${mine.teamName} won!</b> ` : ""}${C.player} added <b>${val(mine.progress.gained)}</b> · #${myPlace} of ${parts.length} players</div>`;
        }
      } else {
        const rowsHtml = (list, offset) => list.map((p, i) => `
          <div class="row${p.player.username === me ? " mine" : ""}"><div class="pl">#${offset + i + 1}</div>
          <div class="nm">${p.player.displayName}</div><div class="kc">+${val(p.progress.gained)}</div></div>`).join("");
        body = rowsHtml(parts.slice(0, 8), 0);
        if (mine && myPlace > 8) body += `<div class="gap">…</div>` + rowsHtml([mine], myPlace - 1);
      }
      compHtml = `
        <div class="comp-title">${stripEmoji(c.title)}</div>
        <div class="comp-meta">${metric} · ${status} · ${c.participations.length} players</div>
        <div class="comp-body">${body}</div>`;
    }

    return `
      <div class="view info-view game-osrs">
        <h2>${stripEmoji(g.name)} <span class="sub">${g.clanChat ? "Clan chat: " + g.clanChat + " · " : ""}${fmt(g.memberCount)} members</span></h2>
        <div class="tiles four">
          <div class="note"><div class="v small">${role}</div><div class="k">Clan rank</div></div>
          <div class="note"><div class="v">${g.ehbRank ? "#" + g.ehbRank : "—"}</div><div class="k">Boss hours in clan</div></div>
          <div class="note"><div class="v">${g.xpRank ? "#" + g.xpRank : "—"}</div><div class="k">Total XP in clan</div></div>
          <div class="note"><div class="v">${fmt(g.ranked)}</div><div class="k">Members ranked</div></div>
        </div>
        <h3>${c && Date.now() < Date.parse(c.endsAt) ? "Current competition" : "Latest competition"}</h3>
        <div class="comp">${compHtml}</div>
        <h3>Clan boss hours leaderboard</h3>
        ${g.ehbBoard.map((r, i, a) => `
          ${i > 0 && r.place - a[i - 1].place > 1 ? `<div class="gap">…</div>` : ""}
          <div class="row compact${r.me ? " mine" : ""}"><div class="pl">#${r.place}</div>
          <div class="nm">${r.name}</div><div class="kc">${hrs(r.value)}</div></div>`).join("")}
      </div>`;
  }

  // Preload the next GIF so it starts instantly.
  function preload(sc) {
    if (sc && sc.type === "skill") new Image().src = wiki(sc.skill.gif);
    if (sc && sc.type === "wow" && wowReady() && wowChar().render) new Image().src = wowChar().render;
  }

  let timer = null;
  function show(sc) {
    const stage = $("scene");
    const old = stage.firstElementChild;
    if (old) { old.classList.add("out"); setTimeout(() => old.remove(), 500); }
    if (sc.type === "wow" && !FORCED && !pinned && C.wow.show === "turns") pickWowActive(true);   // next character's turn
    stage.insertAdjacentHTML("beforeend", sceneHtml(sc));

    const secs = INFO_SCENES[sc.type] || (WOW_SCENES[sc.type] && sc.type !== "wow") ? C.statsSeconds : C.sceneSeconds;
    updatePill();
    const bar = $("timer-bar");
    bar.style.transition = "none";
    bar.style.width = "0";
    void bar.offsetWidth;
    if (pinned) {                                      // held from the page picker: no countdown
      bar.style.width = "100%";
      clearTimeout(timer);
      timer = setTimeout(() => show(pinned), PINNED_REFRESH_MS);   // drawn again now and then, so its numbers stay fresh
      return;
    }
    if (FORCED) { bar.style.width = "40%"; return; }
    bar.style.transition = `width ${secs}s linear`;
    bar.style.width = "100%";

    clearTimeout(timer);
    preload(peekScene());
    timer = setTimeout(() => show(nextScene()), secs * 1000);
  }

  function forcedScene() {
    if (WOW_SCENES[FORCED] && wowReady()) return { type: FORCED };
    if (INFO_SCENES[FORCED] && available(FORCED)) return { type: FORCED };
    if (FORCED === "max") return { type: "max" };
    const s = SKILLS.find((k) => k.name.toLowerCase() === FORCED.toLowerCase());
    return s ? { type: "skill", skill: s } : { type: "max" };
  }

  /* ---------------- Grand Exchange ticker ----------------
     Prices from the OSRS Wiki real-time prices API (via server.py on the Pi).
       mapping     -> every tradeable item (id, name, icon); used for search
       latest      -> current instant-buy/sell prices for all items
       timeseries  -> hourly history per watched item, for the 24h change
     The watchlist is saved in localStorage; config.ticker.items is the default.
  */
  const PRICES = LOCAL_FILE ? "https://prices.runescape.wiki/api/v1/osrs" : "/api/prices";
  const WATCH_KEY = "osrsDeskWatch";
  const ge = { items: null, byId: {}, latest: {}, change: {}, watch: [] };

  async function pricesGet(path) {
    const r = await fetch(`${PRICES}/${path}`);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json();
  }

  async function loadMapping() {
    try {
      ge.items = await pricesGet("mapping");
      ge.byId = {};
      for (const it of ge.items) ge.byId[it.id] = it;
      const savedWatch = JSON.parse(localStorage.getItem(WATCH_KEY) || "null");
      if (Array.isArray(savedWatch)) ge.watch = savedWatch.filter((id) => ge.byId[id]);
      else {
        const lower = (s) => s.toLowerCase();
        ge.watch = (C.ticker.items || [])
          .map((n) => ge.items.find((it) => lower(it.name) === lower(n)))
          .filter(Boolean).map((it) => it.id);
      }
      await loadPrices();
    } catch (e) {
      console.warn("GE mapping load failed:", e);
    }
  }

  const mid = (p) => p ? (p.high && p.low ? (p.high + p.low) / 2 : p.high || p.low) : null;
  const avgMid = (pt) => pt.avgHighPrice && pt.avgLowPrice ? (pt.avgHighPrice + pt.avgLowPrice) / 2 : pt.avgHighPrice || pt.avgLowPrice;

  let changeLoadedAt = 0;
  async function loadPrices() {
    if (!ge.items) return;
    try {
      ge.latest = (await pricesGet("latest")).data;
    } catch (e) { /* keep last prices */ }
    // 24h change: refresh every 30 minutes (one small request per watched item).
    if (Date.now() - changeLoadedAt > 30 * 60000) {
      changeLoadedAt = Date.now();
      await Promise.all(ge.watch.map((id) => loadChange(id)));
    }
    updateWidgets();
  }

  async function loadChange(id) {
    try {
      const pts = (await pricesGet(`timeseries?timestep=1h&id=${id}`)).data;
      const target = Date.now() / 1000 - 86400;
      const past = pts.filter((p) => p.timestamp <= target && avgMid(p)).pop();
      if (past) ge.change[id] = avgMid(past);
    } catch (e) { /* no change shown for this item */ }
  }

  const gp = (n) => n >= 1e9 ? (n / 1e9).toFixed(2) + "B"
    : n >= 1e7 ? (n / 1e6).toFixed(1) + "M"
    : n >= 1e6 ? (n / 1e6).toFixed(2) + "M"
    : n >= 1e5 ? Math.round(n / 1e3) + "K"
    : fmt(Math.round(n));

  function tickerItemHtml(id) {
    const it = ge.byId[id], price = mid(ge.latest[id]);
    if (!it) return "";
    const past = ge.change[id];
    let chg = "";
    if (price && past) {
      const pct = (price - past) / past * 100;
      const cls = pct > 0.05 ? "up" : pct < -0.05 ? "down" : "flat";
      chg = `<span class="chg ${cls}">${pct > 0.05 ? "▲" : pct < -0.05 ? "▼" : "•"} ${Math.abs(pct).toFixed(1)}%</span>`;
    }
    return `<span class="tk">${img(it.icon)}<span class="tn">${it.name}</span><span class="tp">${price ? gp(price) : "—"}</span>${chg}</span>`;
  }

  /* ---------------- WoW auction house prices (same ticker) ----------------
     Cheapest buyout per item from Blizzard's hourly auction snapshot (server.py /api/wow/ah).
     Shown, in this order: the drops he's hunting (if anyone is selling one), what his
     characters are wearing that is on sale, then the dearest items on the auction house.
  */
  const ah = { at: 0, list: [] };
  const gold = (c) => {
    const g = c / 10000;
    return g >= 100 ? `${fmt(Math.round(g))}g` : g >= 1 ? `${Math.floor(g)}g ${Math.floor((c % 10000) / 100)}s`
      : c >= 100 ? `${Math.floor(c / 100)}s ${c % 100}c` : `${c}c`;
  };
  const ahWanted = () => C.ticker.ah !== false && C.wow && C.wow.flavor === "forever";
  // A tracked drop's item id, looked up by name once and remembered (0 = Blizzard doesn't know it).
  async function dropItemId(name) {
    const known = seenGet("wowItemIds") || {}, k = norm(name);
    if (k in known && (known[k].id || Date.now() - known[k].at < 86400000)) return known[k];
    let hit = { id: 0, at: Date.now() };
    try {
      const r = await fetch(`/api/wow/item?${new URLSearchParams({ region: C.wow.region, name })}`);
      if (r.ok) { const j = await r.json(); hit = { id: j.id, quality: j.quality, icon: j.icon, at: Date.now() }; }
      else if (r.status !== 404) return hit;   // couldn't ask: try again next time
    } catch (e) { return hit; }
    known[k] = hit;
    localStorage.setItem("wowItemIds", JSON.stringify(known));
    return hit;
  }
  async function loadAh() {
    if (!ahWanted()) return;
    if (LOCAL_FILE) { ah.list = window.SAMPLE_AH || []; ah.at = Date.now(); return updateWidgets(); }
    const c = wowChar();
    if (!c) return;
    try {
      const gear = {};
      loadedStates().forEach((st) => ((st.gear && st.gear.equipped_items) || []).forEach((i) => {
        const id = (i.item && i.item.id) || i.id;
        if (id) gear[id] = i;
      }));
      const drops = [];
      for (const d of wowDrops()) { const info = await dropItemId(d.item); drops.push({ ...d, ...info, id: d.id || info.id }); }
      const ids = [...new Set([...drops.map((d) => d.id).filter(Boolean), ...Object.keys(gear).map(Number)])].slice(0, 80);
      const qs = new URLSearchParams({ region: C.wow.region, set: C.wow.ahSet || 2, faction: c.faction.toLowerCase(), ids: ids.join(","), top: 8 });
      const r = await fetch(`/api/wow/ah?${qs}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const byId = {};
      j.items.forEach((e) => { byId[e.id] = e; });
      const list = [], seen = new Set();
      const add = (e, tag) => { if (!seen.has(e.id || e.name)) { seen.add(e.id || e.name); list.push({ ...e, tag }); } };
      drops.forEach((d) => add({ quality: d.quality || "EPIC", icon: d.icon, ...(byId[d.id] || {}), id: d.id, name: d.item }, "wanted"));
      Object.entries(gear).filter(([id]) => byId[id]).map(([id, i]) => ({ ...byId[id], name: i.name || byId[id].name, quality: (i.quality && i.quality.type) || byId[id].quality }))
        .sort((a, b) => b.min - a.min).slice(0, 6).forEach((e) => add(e, "worn"));
      j.top.forEach((e) => add(e, ""));
      ah.list = list; ah.at = j.at;
      updateWidgets();
    } catch (e) {
      console.warn("Auction house load failed:", e.message);   // keep the last prices
    }
  }
  function ahItemHtml(e) {
    let chg = "";
    if (e.min && e.prev) {
      const pct = (e.min - e.prev) / e.prev * 100;
      const cls = pct > 0.05 ? "up" : pct < -0.05 ? "down" : "flat";
      chg = `<span class="chg ${cls}">${pct > 0.05 ? "▲" : pct < -0.05 ? "▼" : "•"} ${Math.abs(pct).toFixed(1)}%</span>`;
    }
    return `<span class="tk">${e.icon ? `<img class="wi" src="${esc(e.icon)}" alt="" onerror="this.remove()">` : ""}<span class="tn" style="color:${QUALITY[e.quality] || "#fff"}">${esc(e.name || "")}</span>${
      e.tag ? `<span class="tt">${e.tag}</span>` : ""}<span class="tp">${e.min ? gold(e.min) : `<span class="dim">none for sale</span>`}</span>${chg}</span>`;
  }

  // Touch and hold the ticker to stop the scrolling; letting go continues it.
  // The scroll position comes from tickerClock(), which does not advance while
  // held, so a re-render during or after a hold does not make the ticker jump.
  let tickerHeldAt = 0, tickerPausedMs = 0;
  function tickerClock() {
    return (tickerHeldAt || Date.now()) - tickerPausedMs;
  }
  function holdTicker(on) {
    if (on === !!tickerHeldAt) return;
    if (on) {
      tickerHeldAt = Date.now();
    } else {
      tickerPausedMs += Date.now() - tickerHeldAt;
      tickerHeldAt = 0;
    }
    document.querySelectorAll(".tk-track").forEach((t) => t.classList.toggle("held", on));
  }

  // One ticker for both games: GE prices, then auction house prices. Each can be turned
  // off (Settings → Display), and a single-game mode shows only that game's prices.
  WIDGETS.ticker = {
    title: "Price ticker",
    html() {
      const mode = gameMode();
      const showGe = C.ticker.ge !== false && mode !== "wow", showAh = ahWanted() && mode !== "osrs";
      const tag = (k, cls = "") => `<span class="ge-tag ${k === "AH" ? "ah" : ""} ${cls}">${k}</span>`;
      const box = (inner) => `<div class="w-ticker">${inner}</div>`;
      if (!showGe && !showAh) return box(`<span class="dim">Prices are turned off (⚙ Settings → Display)</span>`);
      const geHtml = showGe && ge.items ? ge.watch.map(tickerItemHtml) : [];
      const ahHtml = showAh ? ah.list.map(ahItemHtml) : [];
      const only = showGe && showAh ? "" : showGe ? "GE" : "AH";
      if (!geHtml.length && !ahHtml.length) {
        return box(`${tag(only || "GE")}<span class="dim">${showGe && ge.items ? "Tap to add items to watch" : "Loading prices…"}</span>`);
      }
      const items = only ? [...geHtml, ...ahHtml].join("")
        : (geHtml.length ? tag("GE", "in") + geHtml.join("") : "") + (ahHtml.length ? tag("AH", "in") + ahHtml.join("") : "");
      // Continuous scroll: the negative delay keeps the position steady across re-renders.
      const dur = Math.max(20, (geHtml.length + ahHtml.length) * C.ticker.secondsPerItem);
      const delay = ((tickerClock() / 1000) % dur).toFixed(3);   // to the millisecond, so a re-render does not nudge it
      return box(`${only ? tag(only) : ""}
          <div class="tk-window"><div class="tk-track${tickerHeldAt ? " held" : ""}" style="animation-duration:${dur}s;animation-delay:-${delay}s">${items}${items}</div></div>`);
    },
  };

  /* ---------------- watchlist editor (tap the ticker) ---------------- */
  let watchOpen = false, query = "";

  function saveWatch() {
    localStorage.setItem(WATCH_KEY, JSON.stringify(ge.watch));
    changeLoadedAt = 0;          // fetch 24h change for any new items
    loadPrices();
  }

  function searchItems(q) {
    q = q.trim().toLowerCase();
    if (q.length < 2 || !ge.items) return [];
    const words = q.split(/\s+/);
    return ge.items
      .filter((it) => { const n = it.name.toLowerCase(); return words.every((w) => n.includes(w)); })
      .map((it) => {
        const n = it.name.toLowerCase();
        const score = (n === q ? 0 : n.startsWith(q) ? 1 : n.split(/[\s(]/).some((w) => w.startsWith(words[0])) ? 2 : 3);
        return { it, score };
      })
      .sort((a, b) => a.score - b.score || a.it.name.length - b.it.name.length || a.it.name.localeCompare(b.it.name))
      .slice(0, 6)
      .map((x) => x.it);
  }

  const KEYS = ["QWERTYUIOP", "ASDFGHJKL'", "ZXCVBNM()-"];
  function renderWatch() {
    const w = $("watch");
    const results = searchItems(query);
    w.innerHTML = `
      <div class="wl-box">
        <div class="wl-head"><h2>GE ticker watchlist</h2><button data-w="close">Done</button></div>
        <div class="wl-current">
          ${ge.watch.length ? ge.watch.map((id) => `<span class="chip">${img(ge.byId[id].icon)}${ge.byId[id].name}<button data-w="remove" data-id="${id}">✕</button></span>`).join("")
            : `<span class="dim">Nothing watched yet</span>`}
        </div>
        <div class="wl-search"><span class="q">${query || '<span class="dim">Type an item name…</span>'}</span><span class="caret"></span></div>
        <div class="wl-results">
          ${results.map((it) => {
            const on = ge.watch.includes(it.id);
            return `<button class="res${on ? " on" : ""}" data-w="${on ? "remove" : "add"}" data-id="${it.id}">
              ${img(it.icon)}<span class="rn">${it.name}</span><span class="rp">${mid(ge.latest[it.id]) ? gp(mid(ge.latest[it.id])) : ""}</span><span class="ra">${on ? "✓" : "+"}</span></button>`;
          }).join("") || (query.trim().length >= 2 ? `<div class="dim">No matching items</div>` : "")}
        </div>
        <div class="wl-keys">
          ${KEYS.map((row) => `<div class="krow">${[...row].map((k) => `<button data-w="key" data-k="${k}">${k}</button>`).join("")}</div>`).join("")}
          <div class="krow"><button class="wide" data-w="key" data-k=" ">space</button><button data-w="back">⌫</button><button data-w="clear">clear</button></div>
        </div>
      </div>`;
  }

  function openWatch() {
    if (!ge.items) { toast("Prices still loading…"); return; }
    watchOpen = true; query = params.get("q") || "";   // #watch=1&q=... is a preview hook
    document.body.classList.add("watching");
    renderWatch();
  }
  function closeWatch() {
    watchOpen = false;
    document.body.classList.remove("watching");
    $("watch").innerHTML = "";
  }

  function watchAction(btn) {
    const id = Number(btn.dataset.id);
    switch (btn.dataset.w) {
      case "close": return closeWatch();
      case "key": query += btn.dataset.k.toLowerCase(); break;
      case "back": query = query.slice(0, -1); break;
      case "clear": query = ""; break;
      case "add": if (!ge.watch.includes(id)) { ge.watch.push(id); saveWatch(); } break;
      case "remove": ge.watch = ge.watch.filter((x) => x !== id); saveWatch(); break;
    }
    renderWatch();
  }

  function watchKey(ev) {
    if (ev.key === "Escape" || ev.key === "Enter") return closeWatch();
    if (ev.key === "Backspace") query = query.slice(0, -1);
    else if (ev.key.length === 1) query += ev.key.toLowerCase();
    else return;
    renderWatch();
  }

  /* ---------------- sports: favourite teams (ESPN) ----------------
     ESPN's public site API (no key). Per team: the season schedule (record,
     last result, upcoming games) every 15 min, and the team endpoint, whose
     nextEvent carries the live score, every 10 min, or every 30 s while a game
     is on or about to start. On the Pi both go through server.py (the team
     endpoint sends no CORS headers); opened as a file, only the schedule works.
  */
  const LEAGUES = {
    nfl: ["football/nfl", "NFL"], nba: ["basketball/nba", "NBA"], mlb: ["baseball/mlb", "MLB"],
    nhl: ["hockey/nhl", "NHL"], mls: ["soccer/usa.1", "MLS"], wnba: ["basketball/wnba", "WNBA"],
    epl: ["soccer/eng.1", "Premier League"], ncaaf: ["football/college-football", "College FB"],
    ncaab: ["basketball/mens-college-basketball", "College BB"],
  };
  const SPORTS = LOCAL_FILE ? "https://site.api.espn.com/apis/site/v2/sports" : "/api/sports";
  const sports = { teams: {}, loadedAt: 0 };   // "nfl:6" -> team state
  const teamKey = (t) => `${t.league}:${t.id}`;

  async function espn(path) {
    const r = await fetch(`${SPORTS}/${path}`);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json();
  }

  function normEvent(e, teamId) {
    const c = (e.competitions || [])[0];
    if (!c || !c.competitors || c.competitors.length < 2) return null;
    const st = (c.status && c.status.type) || {};
    const side = (x) => ({
      id: String(x.team.id), abbr: x.team.abbreviation, name: x.team.shortDisplayName || x.team.displayName,
      logo: (x.team.logos && x.team.logos[0] && x.team.logos[0].href) || x.team.logo || "",
      score: x.score && typeof x.score === "object" ? x.score.displayValue : x.score, winner: x.winner,
    });
    const usC = c.competitors.find((x) => String(x.team.id) === String(teamId)) || c.competitors[0];
    const themC = c.competitors.find((x) => x !== usC);
    const bcs = c.broadcasts || [];
    const bc = bcs.find((b) => b.market && b.market.type === "National")
      || bcs.find((b) => b.market && b.market.type && b.market.type.toLowerCase() === usC.homeAway && b.type && b.type.shortName === "TV")
      || bcs[0];
    return {
      id: e.id, date: new Date(e.date), timeValid: e.timeValid !== false,
      state: st.state, completed: !!st.completed, detail: st.shortDetail || st.detail || "",
      home: usC.homeAway === "home", neutral: !!c.neutralSite, us: side(usC), them: side(themC),
      tv: bc ? (bc.media && bc.media.shortName) || (bc.names && bc.names[0]) || "" : "",
    };
  }

  async function loadTeam(cfg) {
    const key = teamKey(cfg), L = LEAGUES[cfg.league];
    if (!L) return;
    const t = sports.teams[key] || (sports.teams[key] = { key, league: cfg.league, id: String(cfg.id), events: {}, schedAt: 0 });
    if (Date.now() - t.schedAt > 15 * 60000) {
      try {
        const j = await espn(`${L[0]}/teams/${cfg.id}/schedule`);
        t.name = j.team.displayName; t.short = j.team.shortDisplayName || j.team.name; t.abbr = j.team.abbreviation;
        t.logo = j.team.logo; t.color = j.team.color;
        t.record = j.team.recordSummary || t.record; t.standing = j.team.standingSummary || t.standing;
        for (const e of j.events || []) { const n = normEvent(e, cfg.id); if (n) t.events[n.id] = n; }
        t.schedAt = Date.now();
      } catch (e) { console.warn("schedule", key, e); }
    }
    if (LOCAL_FILE) return;
    try {
      const tm = (await espn(`${L[0]}/teams/${cfg.id}`)).team;
      t.name = tm.displayName; t.abbr = tm.abbreviation; t.short = tm.shortDisplayName || t.short;
      t.logo = (tm.logos && tm.logos[0] && tm.logos[0].href) || t.logo;
      const total = ((tm.record && tm.record.items) || []).find((i) => i.type === "total");
      if (total) t.record = total.summary;
      if (tm.standingSummary) t.standing = tm.standingSummary;
      for (const e of tm.nextEvent || []) { const n = normEvent(e, cfg.id); if (n) t.events[n.id] = n; }
    } catch (e) { console.warn("team", key, e); }
  }

  // The games worth showing for one team.
  function teamGames(t) {
    const all = Object.values(t.events).sort((a, b) => a.date - b.date);
    const now = Date.now();
    return {
      live: all.find((g) => g.state === "in"),
      last: all.filter((g) => g.completed).pop(),
      next: all.filter((g) => g.state === "pre" && g.date.getTime() > now - 6 * 3600000),
    };
  }
  // One game per team for the small widget: live, else a result from the last 12 h, else the next game.
  function featured(t) {
    const g = teamGames(t);
    if (g.live) return { g: g.live, rank: 0 };
    if (g.last && Date.now() - g.last.date.getTime() < 12 * 3600000) return { g: g.last, rank: 1 };
    if (g.next[0]) return { g: g.next[0], rank: 2 };
    return g.last ? { g: g.last, rank: 3 } : null;
  }

  let sportsTimer = null;
  async function loadSports() {
    clearTimeout(sportsTimer);
    const cfgs = ((C.sports && C.sports.teams) || []).filter((t) => LEAGUES[t.league]);
    const keep = new Set(cfgs.map(teamKey));
    for (const k of Object.keys(sports.teams)) if (!keep.has(k)) delete sports.teams[k];
    await Promise.all(cfgs.map(loadTeam));
    sports.loadedAt = Date.now();
    updateWidgets();
    if (settingsOpen && !textEdit) renderSettings();   // team names in the Sports tab
    // Poll fast while a game is on or about to start.
    const hot = Object.values(sports.teams).some((t) => {
      const g = teamGames(t);
      return g.live || (g.next[0] && g.next[0].date.getTime() - Date.now() < 20 * 60000);
    });
    sportsTimer = setTimeout(loadSports, hot && !LOCAL_FILE ? 30000 : 10 * 60000);
  }

  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function clockStr(d) {
    const h = d.getHours(), m = pad2(d.getMinutes());
    return C.clock24 ? `${pad2(h)}:${m}` : `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`;
  }
  function whenStr(g) {
    const d = g.date, now = new Date();
    const day0 = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((day0(d) - day0(now)) / 86400000);
    const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 1 && days < 7 ? DAYS[d.getDay()] : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
    return g.timeValid ? `${day} ${clockStr(d)}` : `${day} · TBD`;
  }
  const shortDay = (d) => `${DAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  const vsAt = (g) => (g.neutral ? "vs" : g.home ? "vs" : "@");
  function resultTag(g) {
    const r = g.us.winner ? "W" : g.them.winner ? "L" : "T";
    return `<span class="sp-res ${r}">${r}</span>`;
  }
  const logoImg = (src, cls = "sp-logo") => src ? `<img class="${cls}" src="${src}" alt="" onerror="this.style.visibility='hidden'">` : `<span class="${cls}"></span>`;

  WIDGETS.sports = {
    title: "Sports",
    html() {
      const teams = Object.values(sports.teams).filter((t) => t.name);
      if (!((C.sports && C.sports.teams) || []).length) return `<div class="w-sports"><div class="dim sp-empty">Add teams in ⚙ Settings → Sports</div></div>`;
      if (!teams.length) return `<div class="w-sports"><div class="dim sp-empty">Loading scores…</div></div>`;
      const rows = teams.map((t) => ({ t, f: featured(t) })).filter((x) => x.f)
        .sort((a, b) => a.f.rank - b.f.rank || a.f.g.date - b.f.g.date);
      return `<div class="w-sports">${rows.map(({ t, f }) => {
        const g = f.g, scored = g.state !== "pre";
        const status = g.state === "in" ? `<span class="sp-live">● ${g.detail}</span>`
          : g.completed ? `${resultTag(g)}<span class="sp-st">${f.rank === 1 ? "Final" : shortDay(g.date)}</span>`
          : `<span class="sp-st">${g.state === "pre" ? whenStr(g) : g.detail}</span>`;
        return `<div class="sp-row ${g.state}">
          ${logoImg(g.us.logo)}<span class="sp-ab">${g.us.abbr}</span>${scored ? `<span class="sp-sc">${g.us.score ?? ""}</span>` : ""}
          <span class="sp-at">${vsAt(g)}</span>
          ${logoImg(g.them.logo)}<span class="sp-ab">${g.them.abbr}</span>${scored ? `<span class="sp-sc">${g.them.score ?? ""}</span>` : ""}
          <span class="sp-right">${status}</span>
        </div>`;
      }).join("")}</div>`;
    },
  };

  function sportsScene() {
    const order = ((C.sports && C.sports.teams) || []).map(teamKey);
    const teams = order.map((k) => sports.teams[k]).filter((t) => t && t.name).slice(0, 6);
    const line = (k, g, extra = "") => `<div class="sp-line"><span class="k">${k}</span>${extra}
      <span class="opp">${vsAt(g)} ${logoImg(g.them.logo, "sp-mini")}${g.them.name}</span>`;
    return `
      <div class="view info-view sports-view">
        <h2>Your teams <span class="sub">scores and schedules from ESPN</span></h2>
        <div class="sp-cards n${teams.length}">
          ${teams.map((t) => {
            const g = teamGames(t);
            const live = g.live ? `
              <div class="sp-big">
                ${logoImg(g.live.us.logo, "sp-blogo")}<span class="sc">${g.live.us.score ?? 0}</span>
                <span class="dash">–</span>
                <span class="sc">${g.live.them.score ?? 0}</span>${logoImg(g.live.them.logo, "sp-blogo")}
                <span class="sp-live">● LIVE · ${g.live.detail}</span>
              </div>` : "";
            const last = g.last ? `${line("Last", g.last, `${resultTag(g.last)}<b>${g.last.us.score}–${g.last.them.score}</b>`)}<span class="when">${shortDay(g.last.date)}</span></div>` : "";
            const next = g.next.filter((x) => x !== g.live).slice(0, g.live ? 1 : 2)
              .map((x, i) => `${line(i ? "Then" : "Next", x)}<span class="when">${whenStr(x)}${x.tv ? `<small>${x.tv}</small>` : ""}</span></div>`).join("");
            return `
              <div class="sp-card${g.live ? " is-live" : ""}" style="--team:#${t.color || "6e6150"}">
                <div class="sp-head">${logoImg(t.logo, "sp-tlogo")}
                  <div class="nm">${t.name}${[t.record, t.standing].filter(Boolean).map((x) => `<small>${x}</small>`).join("")}</div>
                  <span class="lg">${LEAGUES[t.league][1]}</span></div>
                ${live}${last}${next || (g.live ? "" : `<div class="sp-line dim">No games scheduled</div>`)}
              </div>`;
          }).join("")}
        </div>
      </div>`;
  }
  INFO_SCENES.sports = sportsScene;

  // Team lists for the settings picker, fetched once per league.
  const leagueTeams = {};
  async function loadLeagueTeams(league) {
    if (leagueTeams[league]) return leagueTeams[league];
    const j = await espn(`${LEAGUES[league][0]}/teams${LOCAL_FILE ? "?limit=1000" : ""}`);
    return (leagueTeams[league] = ((j.sports[0].leagues[0].teams) || []).map(({ team: t }) => ({
      league, id: String(t.id), name: t.displayName, abbr: t.abbreviation,
      logo: t.logos && t.logos[0] && t.logos[0].href,
    })).sort((a, b) => a.name.localeCompare(b.name)));
  }

  /* ---------------- World of Warcraft (Blizzard API via server.py) ----------------
     One character: profile, render, gear, statistics, PvP and professions.
     server.py holds the API key and caches; without a key (or opened as a
     file without sample data) the WoW pages and widgets just stay hidden.
  */
  const WOW_CLASS = {
    Warrior: "#C69B6D", Paladin: "#F48CBA", Hunter: "#AAD372", Rogue: "#FFF468", Priest: "#FFFFFF",
    Shaman: "#0070DD", Mage: "#3FC7EB", Warlock: "#8788EE", Druid: "#FF7C0A", "Death Knight": "#C41E3A",
    Monk: "#00FF98", "Demon Hunter": "#A330C9", Evoker: "#33937F",
  };
  const QUALITY = { POOR: "#9d9d9d", COMMON: "#ffffff", UNCOMMON: "#1eff00", RARE: "#0070dd", EPIC: "#a335ee",
    LEGENDARY: "#ff8000", ARTIFACT: "#e6cc80", HEIRLOOM: "#00ccff" };
  const FLAVOR_NAME = { forever: "WoW Forever", retail: "World of Warcraft", classic: "WoW Classic", progression: "WoW Classic" };
  // Several characters: each has its own state; the pages show the "active" one,
  // chosen by C.wow.show: "recent" (last played), "turns" (rotate), or a pinned name.
  const wowSlug = (n) => n.trim().toLowerCase().replace(/\s+/g, "-");
  const wowNames = () => {
    const W = C.wow || {};
    const list = Array.isArray(W.characters) ? W.characters : W.character ? [W.character] : [];
    return list.map((n) => String(n).trim()).filter(Boolean);
  };
  const blankWow = () => ({ profile: null, media: null, gear: null, stats: null, pvp: null, prof: null, raids: null, mounts: null,
    guild: null, error: null, at: 0 });
  const wowStates = {};
  let wowState = blankWow(), wowActive = "";
  const wowReady = () => !!wowState.profile;
  const wowLoaded = () => wowNames().filter((n) => wowStates[wowSlug(n)] && wowStates[wowSlug(n)].profile);

  async function wowGet(name, part = "") {
    const W = C.wow;
    const qs = new URLSearchParams({ region: W.region, flavor: W.flavor, name: wowSlug(name), realm: W.realm || "", part });
    const r = await fetch(`/api/wow/character?${qs}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { status: r.status });
    return j;
  }

  // The guild's slug: from the API's link to it, the Armory's slug, or made from the name.
  const guildSlug = (g) => {
    if (!g || !g.name) return "";
    const m = g.key && g.key.href && g.key.href.match(/\/guild\/(?:[^/?]+\/)?([^/?]+)\?/);
    return (m && decodeURIComponent(m[1])) || g.slug || g.name.trim().toLowerCase().replace(/'/g, "").replace(/\s+/g, "-");
  };
  async function wowGuildGet(slug) {
    const W = C.wow;
    const qs = new URLSearchParams({ region: W.region, flavor: W.flavor, name: slug, realm: W.realm || "" });
    const r = await fetch(`/api/wow/guild?${qs}`);
    if (!r.ok) throw new Error(`guild: HTTP ${r.status}`);
    return r.json();
  }

  async function loadWowChar(name, i) {
    const st = wowStates[wowSlug(name)] || (wowStates[wowSlug(name)] = blankWow());
    if (LOCAL_FILE) {
      if (window.SAMPLE_WOW && i === 0) { Object.assign(st, window.SAMPLE_WOW, { at: Date.now() }); wowNews(st); }
      return;
    }
    try {
      st.profile = await wowGet(name);
      st.error = null;
      const parts = { media: "/character-media", gear: "/equipment", stats: "/achievements/statistics",
        pvp: "/pvp-summary", prof: "/professions", raids: "/raids", mounts: "/collections/mounts" };
      await Promise.all(Object.entries(parts).map(async ([k, p]) => {
        try { st[k] = await wowGet(name, p); } catch (e) { /* keep the last copy; media lags for new characters */ }
      }));
      const gs = guildSlug(st.profile.guild);
      if (!gs) st.guild = null;
      else try { st.guild = await wowGuildGet(gs); } catch (e) { /* keep the last copy */ }
      st.at = Date.now();
      wowNews(st);
    } catch (e) {
      st.error = e.status === 503 ? "nokey" : e.status === 404 ? "notfound" : "down";
      if (st.error !== "down") console.warn("WoW:", name, e.message);
    }
  }

  async function loadWow() {
    const names = wowNames();
    if (!C.wow || !names.length) return;
    for (let i = 0; i < names.length; i++) await loadWowChar(names[i], i);   // one at a time: go easy on Blizzard
    pickWowActive();
    dropNews();
    loadAh();   // prices for what he's wearing and hunting (the server keeps an hourly snapshot)
    if (settingsOpen && !textEdit && (sTab === 3 || sTab === 6)) renderSettings();   // levels in the WoW characters list
    if (wowJump && gameMode() !== "osrs" && !FORCED) queue.unshift({ type: wowJump });   // a first kill or new epic
    wowJump = null;
  }

  // Raid first kills and new epic gear: compared with what this display saw before
  // (kept in localStorage, so a reload doesn't repeat them). The first look only records.
  const seenGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const raidKills = (st) => ((st.raids && st.raids.raids) || []).flatMap((r) =>
    (r.bosses || []).filter((b) => b.done).map((b) => `${r.name}|${b.name}`));
  function wowNews(st) {
    const msgs = [];
    let kill = false;
    if (st.raids && Array.isArray(st.raids.raids)) {   // account-wide, so one list for every character
      const kills = raidKills(st), seen = seenGet("wowRaidKills");
      const fresh = seen ? kills.filter((k) => !seen.includes(k)) : [];
      if (fresh.length) {
        kill = true;
        const names = fresh.map((k) => k.split("|")[1]);
        msgs.push(names.length > 1 ? `First kills!\n${names.map((n) => `• ${n}`).join("\n")}` : `First kill: ${names[0]}!`);
      }
      localStorage.setItem("wowRaidKills", JSON.stringify([...new Set([...(seen || []), ...kills])]));
    }
    const items = (st.gear && st.gear.equipped_items) || [];
    const p = st.profile || {};
    if (items.length && p.name) {
      const epics = items.filter((i) => /^(EPIC|LEGENDARY)$/.test(i.quality && i.quality.type))
        .map((i) => ({ id: String((i.item && i.item.id) || i.name), name: i.name }));
      const all = seenGet("wowEpics") || {}, key = wowSlug(`${p.name} ${p.surname || ""}`), seen = all[key];
      const fresh = seen ? epics.filter((e) => !seen.includes(e.id)) : [];
      if (fresh.length) msgs.push(fresh.length > 1 ? `New epics for ${p.name}!\n${fresh.map((e) => `• ${e.name}`).join("\n")}`
        : `New epic for ${p.name}: ${fresh[0].name}`);
      all[key] = [...new Set([...(seen || []), ...epics.map((e) => e.id)])];
      localStorage.setItem("wowEpics", JSON.stringify(all));
    }
    if (!msgs.length) return;
    toast(msgs.join("\n\n"), 12000);   // each note in its own paragraph
    if (wowJump !== "wowraids" && wowJump !== "wowdrops") wowJump = kill ? "wowraids" : "wowgear";   // loadWow shows it next
  }
  let wowJump = null;

  const lastPlayed = (n) => { const p = (wowStates[wowSlug(n)] || {}).profile; return (p && p.last_login_timestamp) || 0; };

  // Choose which character the WoW pages show. `advance` moves "turns" mode on to the next one.
  function pickWowActive(advance = false) {
    const names = wowNames(), ready = wowLoaded(), show = C.wow.show || "recent";
    const prev = wowActive;
    let pick;
    if (!ready.length) pick = names[0] || "";
    else if (show !== "recent" && show !== "turns" && ready.some((n) => wowSlug(n) === wowSlug(show))) pick = show;
    else if (show === "turns") {
      const at = ready.findIndex((n) => wowSlug(n) === wowSlug(prev || ""));
      pick = at < 0 ? ready[0] : advance ? ready[(at + 1) % ready.length] : ready[at];
    } else pick = ready.reduce((a, b) => (lastPlayed(b) > lastPlayed(a) ? b : a));
    wowActive = pick;
    wowState = (pick && wowStates[wowSlug(pick)]) || blankWow();
    if (prev && pick && wowSlug(prev) !== wowSlug(pick) && show === "recent" && wowReady()) {
      queue = [];
      toast(`Now showing ${wowChar().name}, played most recently`);
    }
    updateWidgets();
    updatePill();
  }

  // A flat, display-ready view of the character.
  /* What a WoW character gained today, like the OSRS "xp today".
     The first level and experience seen each day are remembered per character.
     Blizzard gives the experience into the current level, not a lifetime total,
     so a day with a level-up reads "+1 level today" and other days "+N xp today".
     A character read from the Armory page (privacy switch off) has no experience
     value at all: only levels show for it, until the owner turns the switch on. */
  let wowBase = JSON.parse(localStorage.getItem("wowBase") || "null") || { day: "", chars: {} };

  // The remembered start of today for one character (made on first sight).
  function wowDayBase(slug, level, xp) {
    const today = new Date().toDateString();
    let changed = false;
    if (wowBase.day !== today) {
      wowBase = { day: today, chars: {} };
      changed = true;
    }
    let base = wowBase.chars[slug];
    if (!base) {
      base = wowBase.chars[slug] = { level, xp };
      changed = true;
    } else if (base.xp === null && xp !== null && level === base.level) {
      base.xp = xp;                                    // experience became readable during the day: count from now
      changed = true;
    }
    if (changed) localStorage.setItem("wowBase", JSON.stringify(wowBase));
    return base;
  }

  // "+2 levels today", "+12,345 xp today", or "" when nothing was gained.
  function wowTodayText(base, level, xp) {
    if (level > base.level) {
      const levels = level - base.level;
      return `+${levels} level${levels > 1 ? "s" : ""} today`;
    }
    if (xp !== null && base.xp !== null && xp > base.xp) return `+${fmt(xp - base.xp)} xp today`;
    return "";
  }

  function wowChar() {
    const p = wowState.profile;
    if (!p) return null;
    const xp = typeof p.experience === "number" ? p.experience : null;
    const today = wowTodayText(wowDayBase(wowSlug(wowActive), p.level, xp), p.level, xp);
    const nm = (x) => (x && (x.name || x)) || "";
    const first = p.name || wowActive;
    const name = p.surname && !first.includes(p.surname) ? `${first} ${p.surname}` : first;
    const assets = {};
    for (const a of (wowState.media && wowState.media.assets) || []) assets[a.key] = a.value;
    const cls = nm(p.character_class);
    return {
      name, level: p.level, cls, race: nm(p.race), faction: nm(p.faction), guild: nm(p.guild),
      today,                                           // e.g. "+1 level today"; "" when nothing gained
      color: WOW_CLASS[cls] || "#f8b700",
      ilvl: p.equipped_item_level || p.average_item_level || 0,
      ach: p.achievement_points || 0,
      lastLogin: p.last_login_timestamp || 0,
      render: assets["main-raw"] || assets.main || assets.inset || "",
      avatar: assets.avatar || assets["avatar-sd"] || "",
      hk: (wowState.pvp && wowState.pvp.honorable_kills) || 0,
      max: C.wow.maxLevel || 60,
    };
  }
  const ago = (ts) => {
    if (!ts) return "";
    const m = Math.round((Date.now() - ts) / 60000);
    return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
  };
  const wowAvatar = (c, cls = "wow-av") => c.avatar
    ? `<img class="${cls}" src="${esc(c.avatar)}" alt="" onerror="this.style.visibility='hidden'">`
    : `<span class="${cls} wow-av-letter" style="--accent:${c.color}">${esc(c.cls.charAt(0) || "?")}</span>`;

  // Statistics worth showing, matched by name (Blizzard omits counters that are still 0).
  // Names checked against real WoW Forever /achievements/statistics data (Dec 2026).
  const STAT_PICKS = [
    [/^quests completed$/i, "Quests completed"], [/^creatures killed$/i, "Creatures killed"],
    [/^total deaths$/i, "Deaths"], [/^total 5-player dungeons entered$|^dungeons? entered$/i, "Dungeons entered"],
    [/^most gold ever owned$|^total gold acquired$/i, "Gold", "gold"],
    [/^flight paths taken$/i, "Flight paths taken"], [/^number of times hearthed$|^hearthstones? used$/i, "Hearthstones used"],
    [/^total killing blows$/i, "Killing blows"], [/^fish caught$/i, "Fish caught"],
    [/^epic items looted$/i, "Epic items looted"], [/^deaths from falling$/i, "Deaths from falling"],
    [/^beverages consumed$/i, "Drinks"], [/^times camped$/i, "Times camped"],
  ];
  function wowStatList() {
    const flat = [];
    const walk = (cats) => (cats || []).forEach((c) => { (c.statistics || []).forEach((s) => flat.push(s)); walk(c.sub_categories); });
    walk(wowState.stats && wowState.stats.categories);
    const out = [];
    for (const [re, label, kind] of STAT_PICKS) {
      const s = flat.find((x) => re.test(x.name));
      if (s && s.quantity > 0) out.push({ label, kind, v: s.quantity });
    }
    return out;
  }
  const goldStr = (copper) => `${fmt(Math.floor(copper / 10000))}g`;

  function wowProfessions() {
    const list = [...((wowState.prof && wowState.prof.primaries) || []), ...((wowState.prof && wowState.prof.secondaries) || [])];
    return list.map((p) => {
      const t = (p.tiers && p.tiers[p.tiers.length - 1]) || p;   // retail has tiers; classic doesn't
      return { name: p.profession && p.profession.name, pts: t.skill_points || 0, max: t.max_skill_points || 0 };
    }).filter((p) => p.name && p.max);
  }

  function wowHeroScene() {
    const c = wowChar();
    const pct = Math.min(100, (c.level / c.max) * 100);
    return `
      <div class="view skill-view wow-view game-wow" style="--glow:${c.color}44; --accent:${c.color}">
        <div class="wow-render">${c.render ? `<img src="${esc(c.render)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'wow-norender',textContent:'Portrait not rendered yet'}))">`
          : `<div class="wow-norender">${wowAvatar(c, "wow-av big")}<span>Blizzard renders the portrait<br>a few hours after he logs out</span></div>`}</div>
        <div class="skill-info">
          <div class="game-tag">${FLAVOR_NAME[C.wow.flavor] || "World of Warcraft"}</div>
          <div class="skill-name">${esc(c.name)}</div>
          <div class="wow-sub"><span style="color:${c.color}">${esc(c.race)} ${esc(c.cls)}</span>${c.guild ? `<span class="guild">&lt;${esc(c.guild)}&gt;</span>` : ""}</div>
          <div class="big-level">${c.level}</div>
          <div class="bar200">
            <div class="track"><div class="fill" style="width:${pct.toFixed(1)}%"></div></div>
            <div class="cap"><span>Level ${c.level} of ${c.max}</span><span>${c.level >= c.max ? "Max level!" : `${c.max - c.level} to go`}</span></div>
          </div>
          ${c.ilvl ? `<div class="stat-line"><span class="k">Item level</span>${c.ilvl}</div>` : ""}
          ${c.ach ? `<div class="stat-line"><span class="k">Achievement points</span>${fmt(c.ach)}</div>` : ""}
          ${c.hk ? `<div class="stat-line"><span class="k">Honorable kills</span>${fmt(c.hk)}</div>` : ""}
          ${c.lastLogin ? `<div class="stat-line"><span class="k">Last played</span>${ago(c.lastLogin)}</div>` : ""}
        </div>
      </div>`;
  }

  // The pieces the Gear page lists, in its order (tabard and shirt are left out).
  const wowGearItems = () => ((wowState.gear && wowState.gear.equipped_items) || [])
    .filter((i) => !/TABARD|SHIRT/.test(i.slot && i.slot.type));

  /* Gear tooltip: tap a piece on the Gear page for what the game's own tooltip says.
     Everything comes from the equipment data that is already loaded (the Armory
     page and the developer API give the same fields), so nothing is fetched.
     Opening one holds the Gear page, so that the next piece can be looked at too. */
  let itemOpen = false;
  // The text out of one of Blizzard's "display" shapes.
  const shownText = (x) => (x && (x.display_string || (x.display && x.display.display_string))) || "";

  function itemTipHtml(i) {
    const lines = [];
    const add = (text, cls = "") => { if (text) lines.push(`<div class="${cls}">${esc(text)}</div>`); };
    const pair = (left, right) => { if (left || right) lines.push(`<div class="two"><span>${esc(left || "")}</span><span>${esc(right || "")}</span></div>`); };

    if (i.level && i.level.value) add(`Item Level ${i.level.value}`, "gold");
    add(i.binding && i.binding.name);
    add(typeof i.unique_equipped === "string" ? i.unique_equipped : shownText(i.unique_equipped));
    pair(i.inventory_type && i.inventory_type.name, i.is_subclass_hidden ? "" : i.item_subclass && i.item_subclass.name);
    if (i.weapon) {
      pair(shownText(i.weapon.damage), shownText(i.weapon.attack_speed));
      add(shownText(i.weapon.dps));
    }
    if (i.armor) add(shownText(i.armor) || `${i.armor.value} Armor`);
    if (i.shield_block) add(shownText(i.shield_block) || `${i.shield_block.value} Block`);
    for (const s of i.stats || []) add(shownText(s) || `+${s.value} ${(s.type && s.type.name) || ""}`);
    for (const e of i.enchantments || []) add(e.display_string, "green");
    for (const s of i.spells || []) add(s.description, "green");
    add(shownText(i.durability));
    for (const r of Object.values(i.requirements || {})) add(shownText(r));
    if (i.set) {
      add(i.set.display_string, "gold gap");
      for (const e of i.set.effects || []) add(e.display_string, e.is_active ? "green" : "grey");
    }
    if (i.description) add(`"${i.description}"`, "gold");
    const price = i.sell_price && i.sell_price.display_strings;
    if (price) {
      const coins = [[price.gold, "g"], [price.silver, "s"], [price.copper, "c"]].filter(([n]) => Number(n) > 0).map(([n, unit]) => n + unit);
      if (coins.length) add(`Sell price: ${coins.join(" ")}`, "grey gap");
    }
    return `
      <div class="item-box" style="--q:${QUALITY[i.quality && i.quality.type] || "#fff"}">
        <div class="item-name">${esc(i.name || "")}</div>
        ${lines.join("") || `<div class="grey">No details for this piece</div>`}
        <div class="item-foot">${esc((i.slot && i.slot.name) || "")} · tap anywhere to close</div>
      </div>`;
  }

  function openItem(index) {
    const item = wowGearItems()[index];
    if (!item) return;
    if (!pinned) holdCurrentPage({ type: "wowgear" });
    itemOpen = true;
    document.body.classList.add("iteming");
    $("item").innerHTML = itemTipHtml(item);
  }
  function closeItem() {
    itemOpen = false;
    document.body.classList.remove("iteming");
    $("item").innerHTML = "";
  }

  function wowGearScene() {
    const c = wowChar();
    const items = wowGearItems();
    return `
      <div class="view info-view wide game-wow" style="--accent:${c.color}">
        <h2>${esc(c.name)}'s gear <span class="sub">${c.ilvl ? `item level ${c.ilvl} · ` : ""}${items.length} items equipped</span></h2>
        <div class="wow-gear">
          ${items.map((i, n) => `
            <div class="gi" data-gear="${n}" style="--q:${QUALITY[i.quality && i.quality.type] || "#fff"}">
              <span class="sl">${esc((i.slot && i.slot.name) || "")}</span>
              <span class="nm">${esc(i.name || "")}</span>
              <span class="il">${i.level && i.level.value ? i.level.value : ""}</span>
            </div>`).join("") || `<div class="dim">No gear data yet</div>`}
        </div>
      </div>`;
  }

  function wowStatsScene() {
    const c = wowChar();
    const stats = wowStatList().slice(0, 8);
    const profs = wowProfessions().slice(0, 6);
    return `
      <div class="view info-view game-wow" style="--accent:${c.color}">
        <h2>${esc(c.name)}'s adventures <span class="sub">Level ${c.level} ${esc(c.cls)}${c.lastLogin ? ` · last played ${ago(c.lastLogin)}` : ""}</span></h2>
        ${stats.length ? `<div class="notables wow-stats">
          ${stats.map((s) => `<div class="note"><div class="v">${s.kind === "gold" ? goldStr(s.v) : fmt(s.v)}</div><div class="k">${s.label}</div></div>`).join("")}
        </div>` : profs.length ? "" : `<div class="dim">No statistics yet</div>`}
        ${profs.length ? `<h3>Professions</h3><div class="wow-profs">${profs.map((p) => `
          <div class="pf"><span class="nm">${esc(p.name)}</span>
            <div class="pbar"><div class="fill" style="width:${Math.min(100, (p.pts / p.max) * 100).toFixed(1)}%"></div></div>
            <span class="pv">${p.pts} / ${p.max}</span></div>`).join("")}</div>` : ""}
      </div>`;
  }
  // Raid progress (Armory raid achievements: account-wide). Raids and bosses come from the
  // data, so new raids show up by themselves. Biggest raids first.
  const wowRaids = () => ((wowState.raids && wowState.raids.raids) || [])
    .filter((r) => r.bosses && r.bosses.length)
    .map((r) => ({ ...r, down: r.bosses.filter((b) => b.done).length }))
    .sort((a, b) => b.bosses.length - a.bosses.length);
  function wowRaidsScene() {
    const c = wowChar(), raids = wowRaids();
    const down = raids.reduce((n, r) => n + r.down, 0), total = raids.reduce((n, r) => n + r.bosses.length, 0);
    return `
      <div class="view info-view wide game-wow" style="--accent:${c.color}">
        <h2>Raid progress <span class="sub">${down} of ${total} bosses down · whole account</span></h2>
        <div class="wow-raids">
          ${raids.map((r) => `
            <div class="raid${r.down === r.bosses.length ? " cleared" : ""}">
              <div class="rh">${r.icon ? `<img src="${esc(r.icon)}" alt="" onerror="this.remove()">` : ""}
                <span class="rn">${esc(r.name)}</span><span class="rc">${r.down} / ${r.bosses.length}</span></div>
              <div class="pbar"><div class="fill" style="width:${((r.down / r.bosses.length) * 100).toFixed(1)}%"></div></div>
              ${r.bosses.length > 1 ? `<ul>${r.bosses.map((b) => `<li class="${b.done ? "done" : ""}">${b.done ? "✓" : "·"} ${esc(b.name)}</li>`).join("")}</ul>` : ""}
              ${r.down === r.bosses.length ? `<div class="rdone">Cleared!</div>` : ""}
            </div>`).join("") || `<div class="dim">No raid data yet</div>`}
        </div>
      </div>`;
  }
  // Guild page: Blizzard's guild roster. Rank names aren't shared, only numbers (0 = Guild Master).
  const rankName = (r) => (r === 0 ? "Guild Master" : `Rank ${r + 1}`);
  function wowGuildScene() {
    const c = wowChar(), g = wowState.guild, max = c.max;
    const mine = new Set(wowNames().map(wowSlug));
    const meSlug = wowSlug(c.name);
    const list = g.members.slice().sort((a, b) => b.level - a.level || a.rank - b.rank || a.name.localeCompare(b.name));
    const full = (m) => (m.surname ? `${m.name} ${m.surname}` : m.name);
    const me = g.members.find((m) => m.slug === meSlug || wowSlug(full(m)) === meSlug);
    const place = me ? list.indexOf(me) + 1 : 0;
    const atMax = g.members.filter((m) => m.level >= max).length;
    const classes = {};
    g.members.forEach((m) => { if (m.cls) classes[m.cls] = (classes[m.cls] || 0) + 1; });
    const clsList = Object.entries(classes).sort((a, b) => b[1] - a[1]);
    const top = clsList.length ? clsList[0][1] : 1;
    // Top of the level board, plus his own characters wherever they are.
    const board = list.map((m, i) => ({ ...m, place: i + 1, me: mine.has(m.slug) || mine.has(wowSlug(full(m))) }))
      .filter((m) => m.place <= 6 || m.me).slice(0, 9);
    const founded = g.created ? new Date(g.created).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "";
    return `
      <div class="view info-view wide game-wow" style="--accent:${c.color}">
        <h2>&lt;${esc(g.name)}&gt; <span class="sub">${fmt(g.member_count)} members${g.faction ? ` · ${esc(g.faction)}` : ""}${founded ? ` · founded ${founded}` : ""}</span></h2>
        <div class="tiles four">
          <div class="note"><div class="v small">${me ? rankName(me.rank) : "—"}</div><div class="k">${esc(c.name.split(" ")[0])}'s guild rank</div></div>
          <div class="note"><div class="v">${place ? `#${place}` : "—"}</div><div class="k">By level, of ${fmt(g.members.length)}</div></div>
          <div class="note"><div class="v">${fmt(atMax)}</div><div class="k">Members at level ${max}</div></div>
          <div class="note"><div class="v">${g.members.length ? Math.round(g.members.reduce((n, m) => n + m.level, 0) / g.members.length) : "—"}</div><div class="k">Average level</div></div>
        </div>
        <div class="cols">
          <div><h3>Highest level</h3>
            ${board.map((m, i, a) => `
              ${i > 0 && m.place - a[i - 1].place > 1 ? `<div class="gap">…</div>` : ""}
              <div class="row compact${m.me ? " mine" : ""}"><div class="pl">#${m.place}</div>
                <div class="nm"><span style="color:${WOW_CLASS[m.cls] || "inherit"}">${esc(full(m))}</span><small>${rankName(m.rank)}</small></div>
                <div class="kc">${m.level}</div></div>`).join("")}
          </div>
          <div><h3>Classes</h3>
            <div class="wow-classes">${clsList.map(([cls, n]) => `
              <div class="wc"><span class="nm" style="color:${WOW_CLASS[cls] || "inherit"}">${esc(cls)}</span>
                <div class="pbar"><div class="fill" style="width:${((n / top) * 100).toFixed(1)}%;background:${WOW_CLASS[cls] || "var(--accent)"}"></div></div>
                <span class="pv">${n}</span></div>`).join("")}</div>
          </div>
        </div>
      </div>`;
  }

  /* Drop hunt: items he's after (Settings → Player). For each: his kills of the boss, from
     Blizzard's "Boss Kills" statistics (summed over his characters), and whether he has it:
     equipped on any character, in his mounts, seen on him before, or ticked in Settings.
     Kills, not drops: an item that dropped but went to someone else in the roll can't be seen. */
  const wowDrops = () => (Array.isArray(C.wow.drops) ? C.wow.drops : []).filter((d) => d && d.item && d.boss);
  const killRe = /^(.+?) kills \((.+)\)$/i;
  function killStats(st) {
    if (!st || !st.stats) return null;   // not shared for this character
    const out = [];
    const walk = (cats) => (cats || []).forEach((c) => {
      (c.statistics || []).forEach((s) => { const m = (s.name || "").match(killRe); if (m) out.push({ boss: m[1], where: m[2], n: s.quantity || 0 }); });
      walk(c.sub_categories);
    });
    walk(st.stats.categories);
    return out;
  }
  const loadedStates = () => wowLoaded().map((n) => wowStates[wowSlug(n)]);
  const charName = (st) => { const p = st.profile || {}; return p.surname ? `${p.name} ${p.surname}` : p.name || ""; };
  const sameName = (a, b) => norm(a) === norm(b);
  // Everything he's wearing or riding, by lowercased name.
  function ownedNames() {
    const have = new Set();
    for (const st of loadedStates()) {
      ((st.gear && st.gear.equipped_items) || []).forEach((i) => i.name && have.add(norm(i.name)));
      ((st.mounts && st.mounts.mounts) || []).forEach((m) => m.mount && m.mount.name && have.add(norm(m.mount.name)));
    }
    return have;
  }
  function dropRows() {
    const have = ownedNames(), got = seenGet("wowDropsGot") || {};
    const raidDone = new Set(loadedStates().flatMap(raidKills).map((k) => norm(k.split("|")[1])));
    return wowDrops().map((d) => {
      let kills = 0, shared = false;
      const by = [], hidden = [];
      for (const st of loadedStates()) {
        const ks = killStats(st);
        if (!ks) { hidden.push(charName(st)); continue; }
        shared = true;
        const n = ks.filter((k) => sameName(k.boss, d.boss)).reduce((a, k) => a + k.n, 0);
        if (n) by.push(`${charName(st).split(" ")[0]} ${fmt(n)}`);
        kills += n;
      }
      if (shared) hidden.forEach((h) => by.push(`${h.split(" ")[0]} hidden`));
      const owned = !!d.got || have.has(norm(d.item)) || !!got[norm(d.item)];
      const rate = Number(d.chance) > 0 ? Number(d.chance) / 100 : 0;
      return { ...d, kills, shared, by, hidden, owned, rate, killedOnce: raidDone.has(norm(d.boss)),
        x: rate * kills, p: rate ? 1 - Math.pow(1 - rate, kills) : 0 };
    });
  }
  // A drop he's newly wearing: note it (once), and remember it so it stays "got" if he takes it off.
  function dropNews() {
    const drops = wowDrops();
    if (!drops.length || !loadedStates().length) return;
    const have = ownedNames(), got = seenGet("wowDropsGot");
    const first = !got, next = got || {};
    const fresh = [];
    for (const r of dropRows()) {
      const k = norm(r.item);
      if (!next[k] && have.has(k)) { next[k] = { at: Date.now(), kills: r.kills }; if (!first) fresh.push(r); }
    }
    localStorage.setItem("wowDropsGot", JSON.stringify(next));
    if (!fresh.length) return;
    toast(fresh.map((r) => `Got it! ${r.item}${r.kills ? `\nafter ${fmt(r.kills)} ${r.boss} kill${r.kills === 1 ? "" : "s"}` : ""}`).join("\n\n"), 12000);
    if (wowJump !== "wowraids") wowJump = "wowdrops";
  }
  function wowDropsScene() {
    const c = wowChar(), rows = dropRows();
    const gotN = rows.filter((r) => r.owned).length;
    const hidden = [...new Set(rows.flatMap((r) => r.hidden))];
    const MAX = 2;   // bar scale: full bar = 2× the drop rate
    return `
      <div class="view info-view wide game-wow" style="--accent:${c.color}">
        <h2>Drop hunt <span class="sub">${rows.length} wanted · ${gotN} got</span></h2>
        <div class="wow-drops">
          ${rows.map((r) => `
            <div class="drop${r.owned ? " got" : ""}">
              <div class="dh"><span class="it">${esc(r.item)}</span>${r.owned ? `<span class="badge">✓ Got it</span>` : `<span class="badge hunt">Hunting</span>`}</div>
              <div class="db">from ${esc(r.boss)}</div>
              <div class="dk"><span class="v">${r.shared ? fmt(r.kills) : r.killedOnce ? "✓" : "?"}</span>
                <span class="k">${r.shared ? `kill${r.kills === 1 ? "" : "s"}${r.by.length > 1 || r.hidden.length ? `<small>${esc(r.by.join(" · "))}</small>` : ""}`
                  : r.killedOnce ? "killed (count hidden)" : "kill count hidden"}</span></div>
              ${r.rate ? `
                <div class="pbar"><div class="fill${r.x >= 1 ? " over" : ""}" style="width:${Math.min(100, (r.x / MAX) * 100).toFixed(1)}%"></div><div class="mark"></div></div>
                <div class="dp">${fmt(Math.round(r.rate * 1000) / 10)}% drop · ${r.shared ? `${Math.round(r.p * 100)}% odds by now` : "odds need kill counts"}</div>`
                : `<div class="dp dim">Drop chance not set</div>`}
            </div>`).join("")}
        </div>
        <div class="foot">Counts his kills of each boss, not the drops: if it dropped and someone else won the roll, that doesn't show.${
          hidden.length ? `<br>Kill counts for ${esc(hidden.join(" and "))} are hidden: turn on “Share my game data with community developers” at account.blizzard.com/privacy.` : ""}</div>
      </div>`;
  }

  const WOW_SCENES = { wow: wowHeroScene, wowgear: wowGearScene, wowstats: wowStatsScene, wowraids: wowRaidsScene,
    wowguild: wowGuildScene, wowdrops: wowDropsScene };
  // The raids page joins the rotation once a boss is down (before then it's just empty lists).
  const wowSceneOk = (t) => wowReady() && (t === "wow"
    || (t === "wowgear" ? !!(wowState.gear && wowState.gear.equipped_items)
      : t === "wowraids" ? wowRaids().some((r) => r.down > 0)
      : t === "wowguild" ? !!(wowState.guild && wowState.guild.members && wowState.guild.members.length)
      : t === "wowdrops" ? wowDrops().length > 0
      : wowStatList().length > 0 || wowProfessions().length > 0));

  // Widgets: a compact character strip, plus game-aware versions used by other blocks.
  function wowCompactHtml() {
    const c = wowChar();
    if (!c) return `<div class="w-wow"><div class="dim">${wowState.error === "nokey" ? "WoW: add a Blizzard API key" : wowState.error === "notfound" ? "WoW character not found yet" : "Loading WoW…"}</div></div>`;
    return gameStripHtml("game-wow", c.color, wowAvatar(c), FLAVOR_NAME[C.wow.flavor] || "WoW", c.name, c.level);
  }
  // The small strip of one game: picture, game name over character name, level.
  function gameStripHtml(gameClass, accent, pictureHtml, gameName, characterName, level) {
    return `
      <div class="w-wow ${gameClass}" style="--accent:${accent}">
        ${pictureHtml}
        <div class="nm"><span class="k">${gameName}</span>${esc(characterName)}</div>
        <span class="lv"><small>Lv</small>${level}</span>
      </div>`;
  }
  // The same strip for OSRS, used when WoW has the large Player block.
  function osrsCompactHtml() {
    return gameStripHtml("game-osrs", "var(--yellow)", img("Max cape.png", "osrs-av"),
      "Old School RuneScape", C.player, fmt(totalLevel(hs)));
  }

  // With both games on, one has the large Player block and the other the small
  // strip. Tapping the strip swaps them; the choice is saved with the layout.
  function featuredGame() {
    return gameMode() === "both" && saved.featured === "wow" ? "wow" : "osrs";
  }
  function swapFeatured() {
    if (gameMode() !== "both") return;
    saved.featured = featuredGame() === "wow" ? "osrs" : "wow";
    saveLayout();
    updateWidgets();
  }

  function wowCardHtml() {
    const c = wowChar();
    const pct = Math.min(100, (c.level / c.max) * 100);
    return `
      <div class="w-xp game-wow" style="--accent:${c.color}">
        <div class="xp-head">${wowAvatar(c)}
          <div><div class="player">${esc(c.name)}</div><div class="label" style="color:${c.color}">${esc(c.race)} ${esc(c.cls)}</div></div>
        </div>
        <div class="total-xp">Level ${c.level}</div>
        <div class="lvbar"><div style="width:${pct.toFixed(1)}%"></div></div>
        <div class="xp-foot">${c.today ? `<span class="xp-today">${c.today}</span>`
          : `<span class="dim">${c.level >= c.max ? "Max level" : `${c.max - c.level} levels to ${c.max}`}</span>`}<span class="dim">${c.ilvl ? `ilvl ${c.ilvl}` : ""}</span></div>
        <div class="updated">${LOCAL_FILE ? "Preview data" : c.lastLogin ? `Last played ${ago(c.lastLogin)}` : ""}</div>
      </div>`;
  }
  function wowResetsHtml() {
    // WoW resets (US/NA): daily 15:00 UTC, weekly Tuesday 15:00 UTC. EU: 07:00 UTC, Wednesday.
    const eu = C.wow.region === "eu", hr = eu ? 7 : 15, wd = eu ? 3 : 2;
    const now = new Date();
    let day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hr);
    if (day <= now) day += 86400000;
    let week = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + ((wd - now.getUTCDay() + 7) % 7), hr);
    if (week <= now) week += 7 * 86400000;
    return `
      <div class="w-resets game-wow">
        <div class="r"><span class="k">WoW daily reset</span><span class="v">${countdown(day - now)}</span></div>
        <div class="r"><span class="k">WoW weekly reset</span><span class="v">${countdown(week - now)}</span></div>
      </div>`;
  }

  WIDGETS.wow = {
    title: "WoW character", tick: true,
    // In OSRS-only mode this block shows the OSRS resets instead; in WoW-only mode, the WoW resets.
    // With both games on it is the strip of the game that is not featured (tap it to swap).
    html: () => {
      const g = gameMode();
      if (g === "osrs") return osrsResetsHtml();
      if (g === "wow") return wowResetsHtml();
      return featuredGame() === "wow" ? osrsCompactHtml() : wowCompactHtml();
    },
  };

  // Which game(s) to show right now: the setting, adjusted for what has data.
  function gameMode() {
    const osrsOk = !!hs, wowOk = wowReady();
    const g = params.get("games") || C.games || "both";   // #games=wow is a preview hook
    if (g === "both") return !wowOk ? "osrs" : !osrsOk ? "wow" : "both";
    if (g === "wow") return wowOk ? "wow" : "osrs";
    return !osrsOk && wowOk ? "wow" : "osrs";
  }
  const GAME_LABEL = { both: "OSRS + WoW", osrs: "OSRS", wow: "WoW" };
  function updatePill() {
    const p = document.querySelector(".game-pill");
    if (!p) return;
    p.hidden = !wowReady();
    p.textContent = GAME_LABEL[params.get("games") || C.games || "both"];
  }
  function cycleGames() {
    const order = ["both", "osrs", "wow"];
    const next = order[(order.indexOf(C.games || "both") + 1) % order.length];
    setPath(C, "games", next);
    saveSettings();
    queue = [];
    updatePill();
    toast(`Showing: ${GAME_LABEL[next]}`);
    nextNow();
  }

  /* ---------------- Wi-Fi setup ----------------
     server.py talks to NetworkManager (nmcli). If the Pi has no internet for two
     checks in a row (~35 s after boot), the Wi-Fi screen opens by itself: pick a
     network, type the password on the on-screen keyboard, done. NetworkManager
     remembers it. A banner stays up while offline; tap it to get back here.
  */
  const wifi = { available: false, online: true, ssid: null, signal: 0, offlineChecks: 0, autoOpened: false };

  async function checkWifi() {
    if (LOCAL_FILE) return;
    try {
      const r = await fetch("/api/wifi/status", { cache: "no-store" });
      if (r.ok) Object.assign(wifi, await r.json());
    } catch (e) { /* server not reachable: leave as is */ }
    const offline = wifi.available && !wifi.online;
    wifi.offlineChecks = offline ? wifi.offlineChecks + 1 : 0;
    if (!offline) wifi.autoOpened = false;
    document.body.classList.toggle("offline", offline);
    if (wifi.offlineChecks >= 2 && !wifi.autoOpened && !watchOpen && !(textEdit && textEdit.spec.type === "wifi")) {
      wifi.autoOpened = true;
      openWifiSetup();
    }
    if (settingsOpen && !textEdit && sTab === 5) renderSettings();
    setTimeout(checkWifi, offline ? 20000 : 120000);
  }

  const bars = (sig) => `<span class="bars">${[20, 40, 60, 80].map((t) => `<i class="${sig >= t ? "on" : ""}"></i>`).join("")}</span>`;

  function openWifiSetup() {
    if (!settingsOpen) openSettings();
    sTab = 5;
    openWifiPicker();
  }

  function openWifiPicker() {
    textEdit = { spec: SETTINGS.find((s) => s.type === "wifi"), mode: "list", nets: null, value: "", shift: false };
    scanWifi();
  }

  async function scanWifi() {
    const t = textEdit;
    t.busy = true; t.error = ""; renderSettings();
    try {
      const j = await (await fetch("/api/wifi/scan", { cache: "no-store" })).json();
      t.nets = j.networks || [];
      if (j.error) t.error = j.error;
    } catch (e) { t.nets = []; t.error = "Couldn't scan for networks"; }
    t.busy = false;
    if (textEdit === t) renderSettings();
  }

  async function connectWifi(ssid, password) {
    const t = textEdit;
    t.busy = true; t.error = ""; renderSettings();
    let res;
    try {
      const r = await fetch("/api/wifi/connect", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ssid, password }),
      });
      res = r.ok ? await r.json() : { ok: false, error: `Server said ${r.status}` };
    } catch (e) { res = { ok: false, error: "Couldn't reach the Pi's server" }; }
    t.busy = false;
    if (res.ok) {
      toast(`Connected to ${ssid}`);
      t.mode = "done"; t.value = "";
      if (textEdit === t) renderSettings();
      setTimeout(() => location.reload(), 2500);   // fetch everything fresh
      return;
    }
    t.error = res.error || "Couldn't connect";
    if (textEdit === t) renderSettings();
  }

  function wifiHtml() {
    const t = textEdit;
    if (t.mode === "done") return `
      <div class="wl-box st-box wifi-box"><div class="wl-head"><h2>Wi-Fi</h2></div>
        <div class="wifi-big">✓ Connected to ${esc(t.net ? t.net.ssid : "")}<small>Loading the dashboard…</small></div></div>`;
    if (t.mode === "pass") {
      const shown = t.show ? esc(t.value) : "•".repeat(t.value.length);
      return `
        <div class="wl-box st-box wifi-box">
          <div class="wl-head"><h2>Password for ${esc(t.net.ssid)}</h2>
            <div class="st-btns"><button data-s="wback">Back</button><button class="primary" data-s="wconnect"${t.busy ? " disabled" : ""}>Connect</button></div></div>
          <div class="wl-search wifi-pass"><span class="q">${shown || `<span class="dim">Type the Wi-Fi password…</span>`}</span><span class="caret"></span>
            <button class="wifi-show" data-s="wshow">${t.show ? "Hide" : "Show"}</button></div>
          <div class="st-hint ${t.error ? "wifi-err" : ""}">${t.busy ? "Connecting… this can take up to a minute."
            : t.error ? esc(t.error) : "Capitals matter. ⇧ = caps lock, #+= = numbers and symbols."}</div>
          ${keysHtml("s")}
        </div>`;
    }
    const nets = t.nets || [];
    return `
      <div class="wl-box st-box wifi-box">
        <div class="wl-head"><h2>Wi-Fi</h2>
          <div class="st-btns"><button data-s="wrescan"${t.busy ? " disabled" : ""}>Rescan</button><button class="primary" data-s="cancel">Close</button></div></div>
        <div class="st-hint">${wifi.online ? `Connected${wifi.ssid ? ` to <b>${esc(wifi.ssid)}</b>` : ""}. Tap a network to switch.`
          : `<span class="sp-live">Not connected to the internet.</span> Tap your Wi-Fi network:`}</div>
        <div class="wifi-list">${t.busy ? `<div class="dim">Looking for networks…</div>`
          : nets.map((n, i) => `<button class="res${n.active ? " on" : ""}" data-s="wpick" data-o="${i}">
              ${bars(n.signal)}<span class="rn">${esc(n.ssid)}</span>
              <span class="rp">${n.active ? "connected" : n.security ? "secured" : "open"}</span></button>`).join("")
            || `<div class="dim">${t.error ? esc(t.error) : "No networks found. Tap Rescan."}</div>`}</div>
        <div class="st-foot"><span class="dim">Hidden network or a wired connection?<br>Plug in a keyboard and run <b>sudo nmtui</b>.</span></div>
      </div>`;
  }

  function wifiAction(act, btn) {
    const t = textEdit;
    if (t.busy && act !== "cancel") return;
    switch (act) {
      case "cancel": textEdit = null; break;
      case "wrescan": return scanWifi();
      case "wpick": {
        const n = t.nets[Number(btn.dataset.o)];
        if (n.active && wifi.online) { toast(`Already on ${n.ssid}`); return; }
        t.net = n;
        if (!n.security) return connectWifi(n.ssid, "");
        Object.assign(t, { mode: "pass", value: "", password: true, shift: false, sym: false, show: false, error: "" });
        break;
      }
      case "wback": Object.assign(t, { mode: "list", password: false, error: "" }); break;
      case "wshow": t.show = !t.show; break;
      case "ok":
      case "wconnect":
        if (t.mode !== "pass") return;
        if (t.value.length < 8) { t.error = "Wi-Fi passwords are at least 8 characters"; break; }
        return connectWifi(t.net.ssid, t.value);
      case "key": t.value += t.sym || keyUpper(t) ? btn.dataset.k : btn.dataset.k.toLowerCase(); t.error = ""; break;
      case "shift": t.shift = !t.shift; break;
      case "sym": t.sym = !t.sym; break;
      case "back": t.value = t.value.slice(0, -1); break;
      case "clear": t.value = ""; break;
    }
    renderSettings();
  }

  /* ---------------- settings menu (press and hold → ⚙ Settings, or "s") ----------------
     Each entry edits one config.js value. Changes apply right away and are saved
     in localStorage (only the ones that differ from config.js). Player, clan,
     weather place and units reload the page when the menu closes.
  */
  const TABS = ["Display", "Pages", "Night", "Player", "Sports", "Wi-Fi", "WoW"];
  const TAB_ORDER = [0, 1, 2, 3, 6, 4, 5];   // shown with WoW next to Player; the numbers stay put for #settings=1&tab=N
  const RELOAD = new Set(["player", "clan", "city", "lat", "lon", "units", "wow.characters", "wow.region"]);
  const pad2 = (n) => String(n).padStart(2, "0");
  const fmtTime = (v) => {
    const [h, m] = v.split(":").map(Number);
    return C.clock24 ? `${pad2(h)}:${pad2(m)}` : `${h % 12 || 12}:${pad2(m)} ${h < 12 ? "AM" : "PM"}`;
  };
  const SETTINGS = [
    { tab: 0, label: "Layout", type: "choice", noPath: true,
      get: () => current, set: (v) => setLayout(v), options: () => layoutNames.map((n) => [n, C.layouts[n].name || n]) },
    { tab: 0, label: "Games", path: "games", type: "choice", options: [["both", "OSRS + WoW"], ["osrs", "OSRS"], ["wow", "WoW"]],
      after: () => { queue = []; updatePill(); nextNow(); } },
    { tab: 0, label: "Clock", path: "clock24", type: "choice", options: [[false, "12-hour"], [true, "24-hour"]] },
    { tab: 0, label: "Temperature", path: "units", type: "choice", options: [["fahrenheit", "°F"], ["celsius", "°C"]] },
    { tab: 0, label: "Ticker speed", path: "ticker.secondsPerItem", type: "step", min: 2, max: 20, step: 1, fmt: (v) => `${v} s per item` },
    { tab: 0, label: "GE prices (OSRS)", path: "ticker.ge", type: "choice", options: [[true, "On"], [false, "Off"]] },
    { tab: 0, label: "Auction prices (WoW)", path: "ticker.ah", type: "choice", options: [[true, "On"], [false, "Off"]], after: () => loadAh() },
    { tab: 0, label: "GE items", type: "run", text: "Edit watchlist…", run: () => { closeSettings(); openWatch(); } },

    { tab: 1, label: "Each animation", path: "sceneSeconds", type: "step", min: 4, max: 60, step: 2, fmt: (v) => `${v} seconds` },
    { tab: 1, label: "Info page every", path: "statsEvery", type: "step", min: 1, max: 23, step: 1, fmt: (v) => `${v} animation${v > 1 ? "s" : ""}` },
    { tab: 1, label: "Each info page", path: "statsSeconds", type: "step", min: 5, max: 90, step: 5, fmt: (v) => `${v} seconds` },
    { tab: 1, label: "Info pages", path: "infoPages", type: "checks",
      options: [["stats", "Stats"], ["gains", "Gains"], ["pets", "Pet odds"], ["clan", "Clan"], ["sports", "Sports"]] },

    { tab: 2, label: "Night mode", path: "night.enabled", type: "choice", options: [[true, "On"], [false, "Off"]] },
    { tab: 2, label: "Starts", path: "night.start", type: "time" },
    { tab: 2, label: "Ends", path: "night.end", type: "time" },
    { tab: 2, label: "Screen at night", path: "night.mode", type: "choice", options: [["clock", "Dim clock"], ["dim", "Dimmed"], ["off", "Black"]] },
    { tab: 2, label: "Night brightness", path: "night.dim", type: "step", min: 0.05, max: 0.8, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
    { tab: 2, label: "Tap wakes it for", path: "night.wakeMinutes", type: "step", min: 1, max: 15, step: 1, fmt: (v) => `${v} min` },
    { tab: 2, label: "Preview", type: "run", text: "Show night screen", run: () => { closeSettings(); previewNight(); } },

    { tab: 3, label: "OSRS player", path: "player", type: "text", hint: "RuneScape name, as on the hiscores" },
    { tab: 3, label: "WoW characters", path: "wow.characters", type: "chars", hint: "As shown in game. WoW Forever names are first and last name." },
    { tab: 3, label: "WoW shows", path: "wow.show", type: "choice",
      options: () => [["recent", "Last played"], ["turns", "Take turns"], ...wowNames().map((n) => [n, n])],
      after: () => { pickWowActive(); queue = []; } },
    { tab: 3, label: "WoW region", path: "wow.region", type: "choice", options: [["us", "US/NA"], ["eu", "EU"], ["kr", "KR"], ["tw", "TW"]] },
    { tab: 6, label: "Drop hunt", path: "wow.drops", type: "drops", after: () => loadAh() },
    { tab: 6, label: "Loot lists", type: "note", text: () => lootStatusText() },
    { tab: 6, label: "Auction house", path: "wow.ahSet", type: "choice", options: [1, 2, 3, 4, 5].map((n) => [n, `Set ${n}`]),
      after: () => { ah.list = []; loadAh(); } },
    { tab: 6, label: "Which set?", type: "note",
      text: "Each kind of world has its own auction houses and Blizzard doesn't label them. If the ticker's prices don't match the game, try another set." },
    { tab: 6, label: "Hidden kill counts?", type: "note",
      text: "Blizzard only shares boss kills if “Share my game data with community developers” is on, at account.blizzard.com/privacy." },
    { tab: 3, label: "Clan", path: "clan", type: "text", empty: "Biggest group", hint: "Part of the Wise Old Man group name. Empty = biggest group he's in." },
    { tab: 3, label: "Weather", path: "city", type: "city", hint: "Type a town, then Search and pick one" },

    { tab: 4, label: "Teams", path: "sports.teams", type: "teams", after: () => loadSports() },

    { tab: 5, label: "Network", type: "wifi" },
  ];
  const PATHS = [...SETTINGS.filter((s) => s.path).map((s) => s.path), "lat", "lon"];

  let settingsOpen = false, sTab = 0, textEdit = null, needReload = false, resetArmed = false, idleTimer = null;
  const sGet = (s) => (s.get ? s.get() : s.path ? getPath(C, s.path) : undefined);
  const sOptions = (s) => (typeof s.options === "function" ? s.options() : s.options);

  function sSet(s, v) {
    if (s.set) return s.set(v);
    setPath(C, s.path, v);
    if (RELOAD.has(s.path)) needReload = true;
    saveSettings();
    if (s.after) s.after();
  }

  function saveSettings() {
    const out = {};
    for (const p of PATHS) {
      const v = getPath(C, p);
      if (JSON.stringify(v) !== JSON.stringify(getPath(DEFAULTS, p))) out[p] = v;
    }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(out));
    updateWidgets();
    applyNight();
  }

  function controlHtml(s, n) {
    const v = sGet(s);
    switch (s.type) {
      case "choice":
        return sOptions(s).map(([val, label], o) =>
          `<button class="seg${JSON.stringify(val) === JSON.stringify(v) ? " on" : ""}" data-s="choice" data-n="${n}" data-o="${o}">${label}</button>`).join("");
      case "checks":
        return sOptions(s).map(([val, label], o) =>
          `<button class="seg${v.includes(val) ? " on" : ""}" data-s="check" data-n="${n}" data-o="${o}">${v.includes(val) ? "✓ " : ""}${label}</button>`).join("");
      case "step":
      case "time":
        return `<button class="stp" data-s="step" data-n="${n}" data-d="-1">−</button>
          <span class="st-val">${s.type === "time" ? fmtTime(v) : s.fmt(v)}</span>
          <button class="stp" data-s="step" data-n="${n}" data-d="1">+</button>`;
      case "text":
      case "city":
        return `<span class="st-val st-text">${v || `<span class="dim">${s.empty || "—"}</span>`}</span>
          <button data-s="text" data-n="${n}">Change</button>`;
      case "run":
        return `<button data-s="run" data-n="${n}">${s.text}</button>`;
      case "note":
        return `<span class="st-note dim">${typeof s.text === "function" ? s.text() : s.text}</span>`;
      case "wifi":
        if (!wifi.available) return `<span class="st-val st-text dim">${LOCAL_FILE ? "Only on the Pi" : "Managed by the system (no NetworkManager)"}</span>`;
        return `<span class="st-val st-text">${wifi.ssid ? `${bars(wifi.signal)} ${esc(wifi.ssid)}` : `<span class="dim">Not connected</span>`}${wifi.online ? "" : ` <span class="sp-live">· no internet</span>`}</span>
          <button data-s="wifi" data-n="${n}">Change</button>`;
      case "teams":
        return (v || []).map((t, o) => {
          const st = sports.teams[teamKey(t)];
          const name = (st && st.name) || `${(LEAGUES[t.league] || [, t.league])[1]} #${t.id}`;
          return `<span class="chip">${logoImg(st && st.logo, "sp-mini")}${name}<button data-s="tremove" data-n="${n}" data-o="${o}">✕</button></span>`;
        }).join("") + `<button data-s="tadd" data-n="${n}">+ Add team</button>`;
      case "chars":
        return (v || []).map((name, o) => {
          const st = wowStates[wowSlug(name)] || {};
          const p = st.profile;
          const note = p ? ` <span class="dim">Lv ${p.level}</span>` : st.error === "notfound" ? ` <span class="dim">not found</span>` : "";
          return `<span class="chip">${esc(name)}${note}<button data-s="cremove" data-n="${n}" data-o="${o}">✕</button></span>`;
        }).join("") + `<button data-s="cadd" data-n="${n}">+ Add character</button>`;
      case "drops":
        return (v || []).map((d, o) => `<span class="chip">${esc(d.item)} <span class="dim">· ${esc(d.boss)}${d.chance ? ` · ${d.chance}%` : ""}</span>
            <button class="${d.got ? "on" : ""}" data-s="dgot" data-n="${n}" data-o="${o}">${d.got ? "✓ Got it" : "Got it?"}</button>
            <button data-s="dremove" data-n="${n}" data-o="${o}">✕</button></span>`).join("")
          + `<button data-s="dadd" data-n="${n}">+ Add drop</button>`;
    }
    return "";
  }

  // Adding a drop: pick the boss, then the item from its loot list (with the drop chance,
  // where known). The loot lists come from the AtlasLoot addon (tools/atlasloot_loot.py);
  // without them, or for anything they lack, the item is typed and the chance picked by hand.
  const DROP_CHANCES = [0, 1, 2, 3, 5, 8, 10, 15, 20, 25, 33, 50];
  let wowLoot = null;   // null = not asked yet, [] = none
  let lootStatus = null;
  // "AtlasLoot 1.6.1 · 472 bosses · checked 2 h ago", for Settings → WoW.
  async function loadLootStatus() {
    if (LOCAL_FILE) return;
    try { lootStatus = await (await fetch("/api/wow/loot/status")).json(); } catch (e) { /* keep the last one */ }
    if (settingsOpen && !textEdit && sTab === 6) renderSettings();
  }
  function lootStatusText() {
    const s = lootStatus;
    if (!s) return LOCAL_FILE ? "Only on the Pi" : "Checking…";
    if (!s.bosses) return `No loot lists yet${s.error ? ` (${esc(s.error)})` : s.auto ? ": downloading AtlasLoot…" : ""}`;
    const name = (s.file_name || "").replace(/\.zip$/i, "").replace(/-\d{6}-\d+$/, "") || `AtlasLoot ${s.version || ""}`;
    return `${esc(name)} · ${fmt(s.bosses)} bosses, ${fmt(s.drops)} drops<br>${
      !s.auto ? "Automatic updates are off" : s.error ? `Last check failed (${esc(s.error)}); trying again soon`
      : s.checked ? `Checked for a newer version ${ago(s.checked)} · checks once a day` : "Checks for a newer version once a day"}`;
  }
  async function loadLoot() {
    try {
      const r = LOCAL_FILE ? null : await fetch("/api/wow/loot");
      wowLoot = LOCAL_FILE ? (window.SAMPLE_LOOT || []) : r.ok ? (await r.json()).instances || [] : [];
    } catch (e) { wowLoot = []; }
    if (textEdit && textEdit.spec.type === "drops" && textEdit.step === "boss") { textEdit.bosses = knownBosses(); renderSettings(); }
  }
  function knownBosses() {
    const out = new Map();
    // Loot lists first: every boss, rare and trash list of every dungeon and raid.
    (wowLoot || []).forEach((inst) => inst.bosses.forEach((b) => {
      const key = b.extra ? `${norm(inst.name)}|${norm(b.name)}` : norm(b.name);
      if (!out.has(key)) out.set(key, { name: b.name, where: inst.name, n: 0, items: b.items });
    }));
    for (const st of loadedStates()) {
      (killStats(st) || []).forEach((k) => {
        const o = out.get(norm(k.boss)) || { name: k.boss, where: k.where, n: 0 };
        o.n += k.n; out.set(norm(k.boss), o);
      });
      ((st.raids && st.raids.raids) || []).forEach((r) => (r.bosses || []).forEach((b) => {
        if (!out.has(norm(b.name))) out.set(norm(b.name), { name: b.name, where: r.name, n: 0 });
      }));
    }
    return [...out.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }
  const LOOT_PAGE = 8;
  function dropPickerHtml() {
    const t = textEdit;
    if (t.step === "loot") {
      const pages = Math.ceil(t.items.length / LOOT_PAGE), page = t.items.slice(t.page * LOOT_PAGE, (t.page + 1) * LOOT_PAGE);
      const mine = new Set(wowDrops().map((d) => norm(d.item)));
      return `
      <div class="wl-box st-box">
        <div class="wl-head"><h2>${esc(t.boss)}</h2><button data-s="cancel">Cancel</button></div>
        <div class="st-hint">Tap the item he's after.${pages > 1 ? ` Page ${t.page + 1} of ${pages}.` : ""}</div>
        <div class="wl-results st-teams st-loot">
          ${page.map((it) => `<button class="res${mine.has(norm(it.name)) ? " on" : ""}" data-s="ipick" data-o="${t.items.indexOf(it)}"><span></span><span class="rn">${esc(it.name)}</span>
            <span class="rp">${it.chance ? `${it.chance < 10 ? it.chance.toFixed(1) : Math.round(it.chance)}% drop` : ""}</span><span class="ra">${mine.has(norm(it.name)) ? "✓" : "+"}</span></button>`).join("")}
        </div>
        <div class="st-btns st-lootnav">
          ${pages > 1 ? `<button data-s="lpage" data-o="-1">‹ Back</button><button data-s="lpage" data-o="1">More ›</button>` : ""}
          <button data-s="itype">Something else…</button>
        </div>
      </div>`;
    }
    if (t.step === "chance") return `
      <div class="wl-box st-box">
        <div class="wl-head"><h2>Drop chance</h2><button data-s="cancel">Cancel</button></div>
        <div class="st-hint">${esc(t.item)} from ${esc(t.boss)}: about how often does it drop? (Wowhead lists it.)</div>
        <div class="st-chances">${DROP_CHANCES.map((p) => `<button class="seg" data-s="cpick" data-o="${p}">${p ? `${p}%` : "Not sure"}</button>`).join("")}</div>
      </div>`;
    const words = t.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = (t.bosses || []).filter((b) => words.every((w) => `${b.name} ${b.where}`.toLowerCase().includes(w))).slice(0, 6);
    return `
      <div class="wl-box st-box">
        <div class="wl-head"><h2>Which boss drops it?</h2><button data-s="cancel">Cancel</button></div>
        <div class="wl-search"><span class="q">${esc(t.value) || `<span class="dim">Filter, or type a boss name…</span>`}</span><span class="caret"></span></div>
        <div class="wl-results st-teams st-bosses">
          ${t.value.trim() ? `<button class="res" data-s="bpick" data-o="-1"><span></span><span class="rn">Use “${esc(t.value.trim())}”</span><span class="rp"></span><span class="ra">+</span></button>` : ""}
          ${list.map((b, i) => `<button class="res" data-s="bpick" data-o="${t.bosses.indexOf(b)}"><span></span><span class="rn">${esc(b.name)}</span>
            <span class="rp">${esc(b.where)}${b.n ? ` · ${fmt(b.n)} kill${b.n === 1 ? "" : "s"}` : ""}${b.items && b.items.length ? ` · ${b.items.length} drops` : ""}</span><span class="ra">+</span></button>`).join("")
            || (t.value.trim() ? "" : `<div class="dim">${wowLoot ? "No bosses listed: type the boss's name" : "Loading bosses…"}</div>`)}
        </div>
        ${keysHtml("s")}
      </div>`;
  }

  function teamPickerHtml() {
    const t = textEdit;
    const words = t.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const mine = new Set((sGet(t.spec) || []).map(teamKey));
    const list = (t.teams || []).filter((x) => words.every((w) => `${x.name} ${x.abbr}`.toLowerCase().includes(w))).slice(0, 6);
    return `
      <div class="wl-box st-box">
        <div class="wl-head"><h2>Add teams</h2><button class="primary" data-s="cancel">Done</button></div>
        <div class="st-leagues">${Object.entries(LEAGUES).map(([k, [, name]]) =>
          `<button class="seg${k === t.league ? " on" : ""}" data-s="league" data-o="${k}">${name}</button>`).join("")}</div>
        <div class="wl-search"><span class="q">${esc(t.value) || `<span class="dim">Filter by name…</span>`}</span><span class="caret"></span></div>
        <div class="wl-results st-teams">${t.busy ? `<div class="dim">Loading teams…</div>`
          : list.map((x) => {
            const on = mine.has(teamKey(x));
            return `<button class="res${on ? " on" : ""}" data-s="tpick" data-o="${x.id}">${logoImg(x.logo, "sp-mini")}<span class="rn">${x.name}</span><span class="rp">${x.abbr}</span><span class="ra">${on ? "✓" : "+"}</span></button>`;
          }).join("") || `<div class="dim">No matching teams</div>`}</div>
        ${keysHtml("s", false)}
      </div>`;
  }

  async function loadPickerTeams() {
    const t = textEdit;
    t.busy = true; t.teams = null; renderSettings();
    try { t.teams = await loadLeagueTeams(t.league); }
    catch (e) { t.teams = []; toast("Couldn't load the team list"); }
    t.busy = false;
    if (textEdit === t) renderSettings();
  }

  // Names auto-capitalise each word (⇧ flips the next letter). Passwords type
  // exactly what is shown: ⇧ works like caps lock and #+= switches to symbols.
  const SYMS = ["1234567890", "!@#$%^&*()", "-_=+[]{}\\|", ";:'\",.<>/?", "`~"];
  const keyUpper = (t) => (t.password ? !!t.shift : t.shift !== (!t.value || t.value.endsWith(" ")));
  function keysHtml(attr, digits = true) {
    const t = textEdit, upper = keyUpper(t);
    const rows = t.sym ? SYMS : digits ? ["1234567890", ...KEYS] : KEYS;
    return `<div class="wl-keys">
      ${rows.map((row) => `<div class="krow">${[...row].map((k) => `<button data-${attr}="key" data-k="${esc(k)}">${esc(t.sym || upper ? k : k.toLowerCase())}</button>`).join("")}</div>`).join("")}
      <div class="krow"><button class="${t.shift ? "on" : ""}" data-${attr}="shift">⇧</button>${t.password ? `<button class="${t.sym ? "on" : ""}" data-${attr}="sym">${t.sym ? "ABC" : "#+="}</button>` : ""}<button class="wide" data-${attr}="key" data-k=" ">space</button><button data-${attr}="back">⌫</button><button data-${attr}="clear">clear</button></div>
    </div>`;
  }

  function renderSettings() {
    const el = $("settings");
    if (textEdit && textEdit.spec.type === "teams") { el.innerHTML = teamPickerHtml(); return; }
    if (textEdit && textEdit.spec.type === "wifi") { el.innerHTML = wifiHtml(); return; }
    if (textEdit && textEdit.spec.type === "drops" && textEdit.step !== "item") { el.innerHTML = dropPickerHtml(); return; }
    if (textEdit) {
      const s = textEdit.spec, city = s.type === "city";
      const res = textEdit.results;
      el.innerHTML = `
        <div class="wl-box st-box">
          <div class="wl-head"><h2>${textEdit.label || s.label}</h2>
            <div class="st-btns"><button data-s="cancel">Cancel</button><button class="primary" data-s="ok">${city ? "Search" : textEdit.okText || "Save"}</button></div></div>
          <div class="st-hint">${textEdit.hint || s.hint || ""}</div>
          <div class="wl-search"><span class="q">${esc(textEdit.value) || `<span class="dim">${s.empty || "Type…"}</span>`}</span><span class="caret"></span></div>
          ${city ? `<div class="wl-results st-places">${
            textEdit.busy ? `<div class="dim">Searching…</div>`
            : res ? (res.length ? res.map((r, i) => `<button class="res" data-s="pick" data-o="${i}"><span></span><span class="rn">${r.label}</span><span class="rp">${r.lat.toFixed(2)}, ${r.lon.toFixed(2)}</span><span class="ra">+</span></button>`).join("")
                    : `<div class="dim">No places found</div>`) : ""}</div>` : ""}
          ${keysHtml("s")}
        </div>`;
      return;
    }
    el.innerHTML = `
      <div class="wl-box st-box">
        <div class="wl-head"><h2>Settings</h2><button class="primary" data-s="close">Done</button></div>
        <div class="st-tabs">${TAB_ORDER.map((i) => `<button class="${i === sTab ? "on" : ""}" data-s="tab" data-i="${i}">${TABS[i]}</button>`).join("")}</div>
        <div class="st-rows">
          ${SETTINGS.map((s, n) => s.tab !== sTab ? "" :
            `<div class="st-row${s.type === "teams" || s.type === "chars" || s.type === "drops" ? " st-col" : ""}"><span class="st-label">${s.label}</span><div class="st-ctl">${controlHtml(s, n)}</div></div>`).join("")}
        </div>
        <div class="st-foot">
          <span class="dim">${needReload ? "Player / weather changes apply when you tap Done." : "Changes are saved on this screen and apply right away."}</span>
          <button data-s="resetall">${resetArmed ? "Tap again to reset everything" : "Reset to defaults"}</button>
        </div>
      </div>`;
  }

  function bumpIdle() {
    clearTimeout(idleTimer);
    // Don't leave it up all day (but stay put while Wi-Fi still needs setting up).
    idleTimer = setTimeout(() => settingsOpen && !(wifi.available && !wifi.online) && closeSettings(), 180000);
  }

  function openSettings() {
    showMenu(false);
    if (watchOpen) closeWatch();
    settingsOpen = true; textEdit = null; resetArmed = false;
    document.body.classList.add("setting");
    renderSettings();
    if (sTab === 6) loadLootStatus();
    bumpIdle();
  }

  function closeSettings() {
    settingsOpen = false; textEdit = null;
    clearTimeout(idleTimer);
    document.body.classList.remove("setting");
    $("settings").innerHTML = "";
    if (needReload) { toast("Applying…"); setTimeout(() => location.reload(), 400); }
  }

  let nightPreview = false;
  function previewNight() { nightPreview = true; wakeUntil = 0; applyNight(); }

  async function searchPlaces() {
    const q = textEdit.value.trim();
    if (q.length < 2) return;
    textEdit.busy = true; renderSettings();
    const t = textEdit;
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`);
      const j = await r.json();
      t.results = (j.results || []).map((p) => ({
        label: [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null, p.country_code === "US" ? null : p.country].filter(Boolean).join(", "),
        lat: p.latitude, lon: p.longitude,
      }));
    } catch (e) {
      t.results = [];
      toast("Couldn't reach the place search");
    }
    t.busy = false;
    if (textEdit === t) renderSettings();
  }

  function settingsAction(btn) {
    bumpIdle();
    const s = SETTINGS[Number(btn.dataset.n)];
    const act = btn.dataset.s;
    if (act !== "resetall") resetArmed = false;
    if (textEdit && textEdit.spec.type === "wifi") return wifiAction(act, btn);
    if (textEdit) {
      const t = textEdit;
      switch (act) {
        case "key": {
          const k = btn.dataset.k;
          t.value += t.sym || keyUpper(t) ? k : k.toLowerCase();
          if (!t.password) t.shift = false;
          t.results = null; break;
        }
        case "shift": t.shift = !t.shift; break;
        case "sym": t.sym = !t.sym; break;
        case "back": t.value = t.value.slice(0, -1); t.results = null; break;
        case "clear": t.value = ""; t.results = null; break;
        case "cancel": textEdit = null; break;
        case "league": t.league = btn.dataset.o; t.value = ""; loadPickerTeams(); return;
        case "tpick": {
          const cur = sGet(t.spec) || [];
          const key = `${t.league}:${btn.dataset.o}`;
          sSet(t.spec, cur.some((x) => teamKey(x) === key) ? cur.filter((x) => teamKey(x) !== key)
            : [...cur, { league: t.league, id: btn.dataset.o }]);
          break;
        }
        case "bpick": {
          const o = Number(btn.dataset.o);
          const boss = o < 0 ? t.value.trim().replace(/\s+/g, " ") : t.bosses[o].name;
          if (!boss) break;
          const items = (o >= 0 && t.bosses[o].items) || [];
          Object.assign(t, { boss, items, page: 0, value: "", shift: false, label: "Which item?", okText: "Next",
            hint: `The item's name as in game (from ${esc(boss)}). Mounts work too.`, step: items.length ? "loot" : "item" });
          break;
        }
        case "lpage": {
          const pages = Math.ceil(t.items.length / LOOT_PAGE);
          t.page = (t.page + Number(btn.dataset.o) + pages) % pages; break;
        }
        case "itype": t.step = "item"; break;
        case "ipick": {
          const it = t.items[Number(btn.dataset.o)];
          Object.assign(t, { item: it.name, itemId: it.id });
          if (!it.chance) { t.step = "chance"; break; }
          sSet(t.spec, [...(sGet(t.spec) || []), { item: it.name, boss: t.boss, chance: Math.round(it.chance * 10) / 10, id: it.id }]);
          textEdit = null; break;
        }
        case "cpick":
          sSet(t.spec, [...(sGet(t.spec) || []), { item: t.item, boss: t.boss, chance: Number(btn.dataset.o), ...(t.itemId ? { id: t.itemId } : {}) }]);
          textEdit = null; break;
        case "ok":
          if (t.spec.type === "city") { searchPlaces(); return; }
          if (t.spec.type === "drops") {
            const item = t.value.trim().replace(/\s+/g, " ");
            if (item) Object.assign(t, { item, itemId: 0, step: "chance" });
            break;
          }
          if (t.spec.type === "chars") {
            const name = t.value.trim().replace(/\s+/g, " "), cur = sGet(t.spec) || [];
            if (name && !cur.some((x) => wowSlug(x) === wowSlug(name))) sSet(t.spec, [...cur, name]);
            textEdit = null; break;
          }
          sSet(t.spec, t.value.trim()); textEdit = null; break;
        case "pick": {
          const p = t.results[Number(btn.dataset.o)];
          sSet(t.spec, p.label);
          setPath(C, "lat", Math.round(p.lat * 100) / 100);
          setPath(C, "lon", Math.round(p.lon * 100) / 100);
          saveSettings(); textEdit = null; break;
        }
      }
      return renderSettings();
    }
    switch (act) {
      case "close": return closeSettings();
      case "tab": sTab = Number(btn.dataset.i); if (sTab === 6) loadLootStatus(); break;
      case "choice": sSet(s, sOptions(s)[Number(btn.dataset.o)][0]); break;
      case "check": {
        const val = sOptions(s)[Number(btn.dataset.o)][0];
        const cur = sGet(s);
        const next = cur.includes(val) ? cur.filter((x) => x !== val) : sOptions(s).map((o) => o[0]).filter((x) => x === val || cur.includes(x));
        if (!next.length) { toast("Keep at least one info page"); break; }
        sSet(s, next); break;
      }
      case "step": {
        const d = Number(btn.dataset.d);
        if (s.type === "time") {
          const m = (minutesOf(sGet(s)) + d * 30 + 1440) % 1440;
          sSet(s, `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`);
        } else {
          const v = Math.round((sGet(s) + d * s.step) * 100) / 100;
          sSet(s, Math.min(s.max, Math.max(s.min, v)));
        }
        break;
      }
      case "text": textEdit = { spec: s, value: sGet(s) || "", shift: false, results: null }; break;
      case "run": return s.run();
      case "wifi": return openWifiPicker();
      case "tremove": sSet(s, sGet(s).filter((_, i) => i !== Number(btn.dataset.o))); break;
      case "cremove": {
        const gone = sGet(s)[Number(btn.dataset.o)];
        sSet(s, sGet(s).filter((_, i) => i !== Number(btn.dataset.o)));
        if (wowSlug(C.wow.show || "") === wowSlug(gone)) sSet(SETTINGS.find((x) => x.path === "wow.show"), "recent");
        break;
      }
      case "cadd": textEdit = { spec: s, value: "", shift: false, results: null }; break;
      case "dadd": textEdit = { spec: s, value: "", shift: false, results: null, step: "boss", bosses: knownBosses() }; loadLoot(); break;
      case "dremove": sSet(s, sGet(s).filter((_, i) => i !== Number(btn.dataset.o))); break;
      case "dgot": sSet(s, sGet(s).map((d, i) => (i === Number(btn.dataset.o) ? { ...d, got: !d.got } : d))); break;
      case "tadd":
        textEdit = { spec: s, value: "", shift: false, results: null, league: "nfl", teams: null };
        loadPickerTeams();
        return;
      case "resetall":
        if (!resetArmed) { resetArmed = true; break; }
        localStorage.removeItem(SETTINGS_KEY);
        localStorage.removeItem(MENU_HINT_KEY);         // a fresh start shows "Swipe up or down for the menu" again
        toast("Settings reset");
        setTimeout(() => location.reload(), 400);
        return;
    }
    renderSettings();
  }

  function settingsKey(ev) {
    bumpIdle();
    if (!textEdit) {
      if (ev.key === "Escape" || ev.key === "Enter") closeSettings();
      else if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
        const at = TAB_ORDER.indexOf(sTab);
        sTab = TAB_ORDER[(at + (ev.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]; renderSettings();
      }
      return;
    }
    if (textEdit.spec.type === "wifi" && textEdit.mode !== "pass") {
      if (ev.key === "Escape") { textEdit = null; renderSettings(); }
      return;
    }
    if (ev.key === "Escape") textEdit = null;
    else if (ev.key === "Enter") return settingsAction({ dataset: { s: "ok" } });
    else if (ev.key === "Backspace") { textEdit.value = textEdit.value.slice(0, -1); textEdit.results = null; }
    else if (ev.key.length === 1) { textEdit.value += ev.key; textEdit.results = null; }
    else return;
    renderSettings();
  }

  /* ---------------- night mode ----------------
     Between night.start and night.end the screen goes dark:
       "clock" = black screen with a dim clock, "dim" = everything dimmed, "off" = black.
     Tapping the screen at night wakes it for night.wakeMinutes.
  */
  let wakeUntil = 0;
  const minutesOf = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  function isNightTime() {
    const N = C.night;
    if (nightPreview) return true;
    if (params.get("night")) return params.get("night") !== "0";   // preview hook: #night=1 / #night=0
    if (!N || !N.enabled) return false;
    const d = new Date(), now = d.getHours() * 60 + d.getMinutes();
    const s = minutesOf(N.start), e = minutesOf(N.end);
    return s <= e ? (now >= s && now < e) : (now >= s || now < e);
  }
  const nightActive = () => isNightTime() && Date.now() >= wakeUntil;

  function applyNight() {
    const on = nightActive();
    const el = $("night");
    document.body.classList.toggle("night", on);
    if (!on) { el.innerHTML = ""; return; }
    const mode = C.night.mode || "clock";
    el.dataset.mode = mode;
    el.style.setProperty("--night-dim", String(C.night.dim));
    el.innerHTML = mode === "clock" ? WIDGETS.clock.html() : "";
  }

  // Returns true if the tap was used to wake the screen.
  function wakeIfNight() {
    if (!nightActive()) return false;
    if (nightPreview) { nightPreview = false; applyNight(); return true; }
    wakeUntil = Date.now() + C.night.wakeMinutes * 60000;
    applyNight();
    toast(`Awake for ${C.night.wakeMinutes} min`);
    return true;
  }

  /* ---------------- start ---------------- */
  async function start() {
    buildStage();
    renderLayout();
    window.addEventListener("resize", fitStage);
    setupInput();
    if (params.get("edit")) setEditing(true);
    setInterval(() => updateWidgets(true), 1000);
    applyNight();
    setInterval(() => { applyNight(); }, 15000);
    loadMapping();
    setInterval(() => { if (ge.items) loadPrices(); else loadMapping(); }, C.ticker.refreshMinutes * 60000);
    setInterval(loadMapping, 24 * 3600000);   // new items appear in the GE occasionally
    if (params.get("watch")) setTimeout(openWatch, 3000);
    if (params.get("settings")) {           // preview hook: #settings=1&tab=2, or &field=city&q=paris
      sTab = Number(params.get("tab") || 0);
      openSettings();
      const f = SETTINGS.find((s) => s.path && s.path === params.get("field"));
      if (f) {
        if (f.type === "teams") {
          textEdit = { spec: f, value: params.get("q") || "", shift: false, results: null, league: params.get("league") || "nfl" };
          loadPickerTeams();
        } else {
          textEdit = { spec: f, value: params.get("q") ?? (sGet(f) || ""), shift: false, results: null };
          if (f.type === "city" && params.get("q")) searchPlaces(); else renderSettings();
        }
      }
    }
    loadWeather();
    setInterval(loadWeather, C.weatherRefreshMinutes * 60000);
    loadSports();                            // reschedules itself (faster during games)
    // Give NetworkManager time to join a known network after boot; then checkWifi reschedules itself.
    setTimeout(checkWifi, params.get("wifi") ? 500 : 15000);
    if (params.get("wifi")) setTimeout(openWifiSetup, 1500);   // preview hook: #wifi=1

    womUpdate();
    setInterval(womUpdate, C.womUpdateHours * 3600000);
    await Promise.all([loadHiscores(), loadWom(), loadWow()]);
    setInterval(loadWow, ((C.wow && C.wow.refreshMinutes) || 15) * 60000);
    setInterval(loadHiscores, C.hiscoreRefreshMinutes * 60000);
    setInterval(loadWom, C.womRefreshMinutes * 60000);
    setInterval(updateWidgets, 30000);   // "Updated N min ago"

    // Wait until the first hiscore load succeeds before starting the slideshow.
    // Start the slideshow once either game has data (OSRS hiscores or the WoW character).
    while (!hs && !wowReady()) {
      await new Promise((r) => setTimeout(r, 15000));
      await Promise.all([loadHiscores(), loadWow()]);
    }
    show(FORCED ? forcedScene() : nextScene());
    showMenuHint();
  }

  start();
})();
