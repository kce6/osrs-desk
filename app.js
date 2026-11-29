(() => {
  "use strict";

  const C = window.CONFIG;
  const LOCAL_FILE = location.protocol === "file:";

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

  /* ---------------- clock ---------------- */
  function tickClock() {
    const d = new Date();
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, "0");
    if (C.clock24) {
      $("time").textContent = `${String(h).padStart(2, "0")}:${m}`;
      $("ampm").textContent = "";
    } else {
      $("ampm").textContent = h < 12 ? "AM" : "PM";
      h = h % 12 || 12;
      $("time").textContent = `${h}:${m}`;
    }
    $("date").textContent = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  }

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
      $("wx-icon").innerHTML = WX[icon];
      $("wx-temp").textContent = Math.round(w.current.temperature_2m);
      $("wx-desc").textContent = text;
      $("wx-hi").textContent = Math.round(w.daily.temperature_2m_max[0]);
      $("wx-lo").textContent = Math.round(w.daily.temperature_2m_min[0]);
    } catch (e) {
      $("wx-desc").textContent = "Weather unavailable";
    }
    $("wx-city").textContent = C.city;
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
      renderXp(prev);
    } catch (e) {
      // keep showing the last good numbers
    }
    renderUpdated();
  }

  const skill = (name) => hs && hs.skills.find((s) => s.name === name);
  // Total without Sailing, so it reads as "23 skills, all 99".
  const totalXp = (d) => d.skills.filter((s) => s.name !== "Overall" && s.name !== "Sailing")
    .reduce((a, s) => a + Math.max(0, s.xp), 0);

  function renderXp(prev) {
    const total = totalXp(hs);
    const el = $("total-xp");
    el.textContent = fmt(total);
    if (prev && total > prev) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }

    // XP gained today: remember the first total seen each day.
    const today = new Date().toDateString();
    let base = JSON.parse(localStorage.getItem("xpBase") || "null");
    if (!base || base.day !== today) {
      base = { day: today, xp: total };
      localStorage.setItem("xpBase", JSON.stringify(base));
    }
    const gained = total - base.xp;
    const t = $("xp-today");
    t.textContent = `+${fmt(gained)} xp today`;
    t.classList.toggle("zero", gained <= 0);

    const overall = skill("Overall");
    $("xp-rank").textContent = overall && overall.rank > 0 ? `Rank ${fmt(overall.rank)}` : "";

    const fav = bossList()[0];
    $("xp-fav").innerHTML = fav ? `${img(BOSS_ICON[fav.name] || `${fav.name} icon.png`)}
      <div><span class="k">Most killed boss</span>${SHORT[fav.name] || fav.name}</div>
      <span class="kc">${fmt(fav.kc)} kc</span>` : "";
  }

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

  function renderUpdated() {
    const el = $("xp-updated");
    if (!lastOk) { el.textContent = "Waiting for hiscores…"; return; }
    const mins = Math.floor((Date.now() - lastOk) / 60000);
    const stale = mins > C.hiscoreRefreshMinutes * 3;
    el.textContent = LOCAL_FILE ? "Preview data (28 Nov)" :
      mins < 1 ? "Updated just now" : `Updated ${mins} min ago${stale ? " — hiscores unreachable" : ""}`;
    el.classList.toggle("stale", stale);
  }

  /* ---------------- scenes ---------------- */
  function skillScene(s) {
    const h = skill(s.name) || { level: 99, xp: 0, rank: -1 };
    const pct = Math.min(100, (h.xp / 200e6) * 100);
    return `
      <div class="view skill-view" style="--glow:${s.glow}55; --accent:${s.glow}">
        <div class="plinth">${img(s.gif, "emote")}</div>
        <div class="skill-info">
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
      <div class="view skill-view" style="--glow:#ffd21f55; --accent:#ffd21f">
        <div class="plinth">${img("Max cape emote.gif", "emote")}</div>
        <div class="skill-info">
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
      <div class="view stats-view">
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
  let queue = [];
  function peekScene() {
    if (!queue.length) {
      const order = shuffle(SKILLS.slice());
      queue.push({ type: "max" });
      order.forEach((s, i) => {
        queue.push({ type: "skill", skill: s });
        if ((i + 1) % C.statsEvery === 0) queue.push({ type: "info" });
      });
    }
    return queue[0];
  }

  // Info pages take turns; pages that need Wise Old Man are skipped if it's unreachable.
  let infoIdx = 0;
  const available = (t) => (t === "gains" || t === "clan") ? !!(wom && (t === "gains" ? wom.week : wom.group)) : true;
  function nextScene() {
    peekScene();
    const sc = queue.shift();
    if (sc.type !== "info") return sc;
    for (let k = 0; k < C.infoPages.length; k++) {
      const t = C.infoPages[(infoIdx + k) % C.infoPages.length];
      if (available(t)) { infoIdx = (infoIdx + k + 1) % C.infoPages.length; return { type: t }; }
    }
    return { type: "stats" };
  }

  const INFO_SCENES = { stats: () => statsScene(), gains: () => gainsScene(), pets: () => petsScene(), clan: () => clanScene() };
  function sceneHtml(sc) {
    if (INFO_SCENES[sc.type]) return INFO_SCENES[sc.type]();
    if (sc.type === "max") return maxScene();
    return skillScene(sc.skill);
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
      <div class="view info-view">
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
      <div class="view info-view">
        <h2>Pet odds <span class="sub">kill count vs. pet drop rate</span></h2>
        <div class="tiles three">
          <div class="note"><div class="v">${expected.toFixed(1)}</div><div class="k">Pets expected by now</div></div>
          <div class="note"><div class="v">${past}</div><div class="k">Bosses past the drop rate</div></div>
          <div class="note"><div class="v">${rows[0] ? (rows[0].x).toFixed(2) + "×" : "—"}</div><div class="k">Most kills vs. rate${rows[0] ? " · " + (SHORT[rows[0].name] || rows[0].name) : ""}</div></div>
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
        <div class="foot">“odds” = chance of at least one pet in that many kills. The hiscores don't show which pets he actually has.</div>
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
      <div class="view info-view">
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
  }

  let timer = null;
  function show(sc) {
    const stage = $("scene");
    const old = stage.firstElementChild;
    if (old) { old.classList.add("out"); setTimeout(() => old.remove(), 500); }
    stage.insertAdjacentHTML("beforeend", sceneHtml(sc));

    const secs = INFO_SCENES[sc.type] ? C.statsSeconds : C.sceneSeconds;
    const bar = $("timer-bar");
    bar.style.transition = "none";
    bar.style.width = "0";
    void bar.offsetWidth;
    if (FORCED) { bar.style.width = "40%"; return; }
    bar.style.transition = `width ${secs}s linear`;
    bar.style.width = "100%";

    clearTimeout(timer);
    preload(peekScene());
    timer = setTimeout(() => show(nextScene()), secs * 1000);
  }

  function forcedScene() {
    if (INFO_SCENES[FORCED] && available(FORCED)) return { type: FORCED };
    if (FORCED === "max") return { type: "max" };
    const s = SKILLS.find((k) => k.name.toLowerCase() === FORCED.toLowerCase());
    return s ? { type: "skill", skill: s } : { type: "max" };
  }

  /* ---------------- start ---------------- */
  async function start() {
    $("player").textContent = C.player;
    $("xp-icon").src = wiki("Max cape.png");
    tickClock();
    setInterval(tickClock, 1000);
    loadWeather();
    setInterval(loadWeather, C.weatherRefreshMinutes * 60000);

    womUpdate();
    setInterval(womUpdate, C.womUpdateHours * 3600000);
    await Promise.all([loadHiscores(), loadWom()]);
    setInterval(loadHiscores, C.hiscoreRefreshMinutes * 60000);
    setInterval(loadWom, C.womRefreshMinutes * 60000);
    setInterval(renderUpdated, 30000);

    // Wait until the first hiscore load succeeds before starting the slideshow.
    while (!hs) {
      await new Promise((r) => setTimeout(r, 15000));
      await loadHiscores();
    }
    show(FORCED ? forcedScene() : nextScene());
  }

  start();
})();
