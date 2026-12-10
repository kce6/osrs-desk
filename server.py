#!/usr/bin/env python3
"""Tiny local server for the OSRS desk display (standard library only).

  /                 -> serves this folder (index.html etc.)
  /api/hiscores     -> proxies the OSRS hiscores JSON (Jagex sends no CORS headers)
  /wiki/<file>      -> OSRS Wiki image, downloaded once and cached in ./cache
  /api/prices/<ep>  -> OSRS Wiki real-time GE prices (mapping, latest, timeseries),
                       cached, with the descriptive User-Agent the wiki asks for
  /api/sports/...   -> ESPN scores/schedules for favourite teams (cached)
  /api/wow/character -> a World of Warcraft character from Blizzard's API (token + cache;
                       key in secrets.json, see setup_wow_key.py)
  /api/wow/guild    -> guild summary and roster
  /api/wow/ah       -> auction house prices (cheapest buyout per item, hourly snapshot)
  /api/wow/item     -> an item's id, quality and icon by name
  /api/wow/loot     -> boss loot lists for the drop picker (cache/wow_loot.json, made by
                       tools/atlasloot_loot.py from the AtlasLoot addon)
  /api/wifi/...     -> Wi-Fi status, scan and connect through NetworkManager (nmcli),
                       for the on-screen Wi-Fi setup

Run:  python3 server.py      then open http://localhost:8080
"""
import base64
import gzip
import http.server
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

PORT = 8080
ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(ROOT, "cache")
UA = "osrs-desk-display/1.0 (personal Raspberry Pi dashboard)"
HISCORE_URL = "https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?player="
WIKI_URL = "https://oldschool.runescape.wiki/images/"
HISCORE_TTL = 120  # seconds; the page polls every few minutes anyway
PRICES_URL = "https://prices.runescape.wiki/api/v1/osrs/"
# endpoint -> (cache seconds, allowed query params)
PRICE_ENDPOINTS = {
    "mapping": (24 * 3600, ()),
    "latest": (60, ("id",)),
    "timeseries": (600, ("id", "timestep")),
}
_price_cache = {}  # full upstream URL -> (time, bytes)
# ESPN's public (undocumented) site API: scores and schedules, no key needed.
SPORTS_URL = "https://site.api.espn.com/apis/site/v2/sports/"
SPORTS_PATH = re.compile(r"^([a-z]+)/([a-z0-9.\-]+)/teams(?:/(\d{1,6})(/schedule)?)?$")
SPORTS_TTL = {"teams": 24 * 3600, "team": 30, "schedule": 30 * 60}
SAFE_NAME = re.compile(r"^[\w .'()&+-]{1,120}\.(gif|png|jpg|jpeg|webp)$", re.I)
TYPES = {"gif": "image/gif", "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}

# World of Warcraft character data from Blizzard's API. Needs a free client
# ID/secret (develop.battle.net), saved by setup_wow_key.py into secrets.json
# or given as BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET.
SECRETS = os.path.join(ROOT, "secrets.json")
WOW_REGIONS = ("us", "eu", "kr", "tw")
# flavor -> profile namespace prefix, and whether character paths include the realm
WOW_FLAVORS = {"forever": ("profile-forever", False), "retail": ("profile", True),
               "classic": ("profile-classic1x", True), "progression": ("profile-classic", True)}
WOW_PARTS = {"": 600, "/character-media": 6 * 3600, "/equipment": 1800, "/achievements/statistics": 3600,
             "/pvp-summary": 3600, "/professions": 3600, "/reputations": 3600, "/collections/mounts": 6 * 3600,
             "/achievements": 3600, "/raids": 900}   # /raids comes from the Armory, not the API
WOW_SLUG = re.compile(r"^[^\W\d_](?:[^\W_]|[-'])*$", re.U)  # lowercase name slug, letters/hyphens/apostrophes
_wow_token = {"value": None, "expires": 0}
_wow_cache = {}


def wow_credentials():
    cid, secret = os.environ.get("BLIZZARD_CLIENT_ID"), os.environ.get("BLIZZARD_CLIENT_SECRET")
    if not (cid and secret) and os.path.exists(SECRETS):
        with open(SECRETS) as f:
            s = json.load(f)
        cid, secret = s.get("blizzard_client_id"), s.get("blizzard_client_secret")
    return (cid, secret) if cid and secret else None


def wow_token():
    with _lock:
        if _wow_token["value"] and time.time() < _wow_token["expires"] - 300:
            return _wow_token["value"]
    creds = wow_credentials()
    if not creds:
        return None
    auth = base64.b64encode(f"{creds[0]}:{creds[1]}".encode()).decode()
    req = urllib.request.Request("https://oauth.battle.net/token", data=b"grant_type=client_credentials",
                                 headers={"Authorization": "Basic " + auth, "User-Agent": UA,
                                          "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=20) as r:
        tok = json.load(r)
    with _lock:
        _wow_token.update(value=tok["access_token"], expires=time.time() + int(tok.get("expires_in", 3600)))
    return tok["access_token"]

# Armory fallback (WoW Forever): Blizzard's developer API returns 404 for characters under
# level 10, and for any character whose owner has "Share my game data with community
# developers" turned off (account.blizzard.com/privacy). The public Armory page still shows
# the second kind (4 of one guild's 122 members in Dec 2026), minus statistics and collections.
# That page embeds the profile as `var characterProfileInitialState = {...}`. Unofficial:
# if Blizzard changes the page, this quietly stops working and the 404 stands.
ARMORY_TTL = 900
_armory_cache = {}
GEAR_ORDER = ["HEAD", "NECK", "SHOULDER", "BACK", "CHEST", "SHIRT", "TABARD", "WRIST", "HANDS", "WAIST",
              "LEGS", "FEET", "FINGER_1", "FINGER_2", "TRINKET_1", "TRINKET_2", "MAIN_HAND", "OFF_HAND", "RANGED"]


def armory_page(region, name, sub, pick):
    """The page's embedded state, passed through `pick` (which raises if it's not usable); cached."""
    url = f"https://worldofwarcraft.blizzard.com/en-us/forever/{region}/armory/character/{urllib.parse.quote(name)}{sub}"
    with _lock:
        hit = _armory_cache.get(url)
    if hit and time.time() - hit[0] < ARMORY_TTL:
        return hit[1]
    marker = "var characterProfileInitialState = "
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
        with urllib.request.urlopen(req, timeout=20) as r:
            html = r.read().decode("utf-8", "replace")
        state, _ = json.JSONDecoder().raw_decode(html, html.index(marker) + len(marker))
        out = pick(state)
    except Exception:
        return hit[1] if hit else None
    with _lock:
        _armory_cache[url] = (time.time(), out)
    return out


def armory_character(region, name):
    def pick(state):
        c = state["character"]
        if not isinstance(c, dict) or not c.get("level"):
            raise ValueError("no character")
        return c
    return armory_page(region, name, "", pick)


# Raid progress, from the Armory's "Raids" achievements (one per raid, a step per boss).
# These are account-wide, and work for characters the developer API skips. Checked Dec 2026,
# before anyone had a kill: what a finished achievement looks like is a guess, so any of
# the usual "done" markers counts.
DONE_KEYS = ("completed", "isCompleted", "complete", "time", "timeCompleted", "completedTimestamp",
             "completed_timestamp", "completedAt", "dateCompleted", "earned", "isEarned")
done = lambda o: isinstance(o, dict) and any(o.get(k) for k in DONE_KEYS)


def raid_progress(category):
    raids = {}   # raid name -> {"name", "icon", "bosses": {boss: done}}; Blizzard lists each raid twice
    def add(a):
        if not isinstance(a, dict):
            return
        desc, steps = (a.get("description") or "").strip(), a.get("steps") or []
        m = re.search(r"encounters in (.+?)\.?$", desc)
        if m and steps:
            raid = m.group(1)
            bosses = [(s.get("description") or "").strip() for s in steps if isinstance(s, dict)]
            kills = [done(a) or done(s) for s in steps if isinstance(s, dict)]
        else:
            m = re.match(r"(?:Defeat|Kill) (.+?)\.?$", desc)
            raid = m.group(1) if m else a.get("name") or "?"
            bosses, kills = [raid], [done(a)]
        raid = raid[:1].upper() + raid[1:]
        r = raids.setdefault(raid, {"name": raid, "icon": (a.get("icon") or {}).get("url", ""), "bosses": {}})
        for b, k in zip(bosses, kills):
            if b:
                r["bosses"][b] = r["bosses"].get(b, False) or bool(k)
    def walk(cat):
        if isinstance(cat, dict):
            for a in cat.get("achievementsList") or []:
                add(a)
            for sub in cat.get("subcategories") or []:
                walk(sub)
    walk(category)
    return [{"name": r["name"], "icon": r["icon"], "bosses": [{"name": b, "done": k} for b, k in r["bosses"].items()]}
            for r in raids.values() if r["bosses"]]


def armory_raids(region, name):
    def pick(state):
        cat = state["achievementCategory"]
        if not isinstance(cat, dict) or "achievementsList" not in cat:
            raise ValueError("no achievements")
        return {"raids": raid_progress(cat), "source": "armory"}
    return armory_page(region, name, "/achievements/raids", pick)


# Guild summary and roster, from the developer API (works for WoW Forever guilds, which
# have no realm). Rank names aren't shared: 0 is the Guild Master, the rest are numbers.
GUILD_TTL = 3600
_guild_cache = {}
CLASS_IDS = {1: "Warrior", 2: "Paladin", 3: "Hunter", 4: "Rogue", 5: "Priest", 6: "Death Knight", 7: "Shaman",
             8: "Mage", 9: "Warlock", 10: "Monk", 11: "Druid", 12: "Demon Hunter", 13: "Evoker"}


def api_get(region, path, namespace, query="", timeout=20):
    token = wow_token()
    if not token:
        raise LookupError("no key")
    url = f"https://{region}.api.blizzard.com{path}?namespace={namespace}-{region}&locale=en_US{query}"
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + token, "User-Agent": UA,
                                               "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
    return json.loads(body)


# Auction house (WoW Forever). Blizzard publishes every listing of each auction house about
# once an hour (~20 MB for a big one). We keep only the cheapest buyout per item and how many
# listings there are, plus a day of hourly snapshots for the "since yesterday" change.
# Auction houses come in sets (Alliance, Horde, Blackwater), one set per kind of world;
# Blizzard doesn't say which set is which, so the display's setting picks one (wow.ahSet).
AH_TTL = 3600
AH_KEEP = 26 * 3600
_ah = {}          # house id -> {"at", "prices": {id: [min, listings]}, "hist": [[ts, {id: min}], ...]}
_ah_busy = set()
_ah_index = {}    # region -> (time, {"ALLIANCE": [ids], "HORDE": [...], "NEUTRAL": [...]})
_items = None     # item id (str) -> {"name", "quality", "icon"}, kept in cache/wow_items.json
_item_miss = {}   # id or name -> time we last failed to find it
ITEMS_FILE = os.path.join(CACHE, "wow_items.json")


def ah_houses(region):
    with _lock:
        hit = _ah_index.get(region)
    if hit and time.time() - hit[0] < 24 * 3600:
        return hit[1]
    idx = api_get(region, "/data/wow/ruleset/2/auctions/index", "dynamic-forever")
    out = {"ALLIANCE": [], "HORDE": [], "NEUTRAL": []}
    for a in idx.get("auctions") or []:
        kind = "ALLIANCE" if "Alliance" in a.get("name", "") else "HORDE" if "Horde" in a.get("name", "") else "NEUTRAL"
        out[kind].append(a["id"])
    with _lock:
        _ah_index[region] = (time.time(), out)
    return out


def ah_file(region, house):
    return os.path.join(CACHE, f"wow_ah_{region}_{house}.json")


def ah_refresh(region, house):
    """Download one auction house and boil it down. Runs in its own thread."""
    try:
        prices = {}
        base = f"/data/wow/ruleset/2/auctions/{house}"
        for path in (base, base + "/commodities"):
            try:
                doc = api_get(region, path, "dynamic-forever", timeout=120)
            except urllib.error.HTTPError:
                continue
            for a in doc.get("auctions") or []:
                qty = a.get("quantity") or 1
                unit = a.get("unit_price") or (a.get("buyout") or 0) / qty
                iid = (a.get("item") or {}).get("id")
                if not iid or unit <= 0:
                    continue
                p = prices.get(iid)
                if p is None:
                    prices[iid] = [unit, 1]
                else:
                    p[1] += 1
                    if unit < p[0]:
                        p[0] = unit
            del doc
        if not prices:
            return
        now = time.time()
        with _lock:
            st = _ah.setdefault((region, house), {"at": 0, "prices": {}, "hist": []})
            st["hist"] = [h for h in st["hist"] if now - h[0] < AH_KEEP] + [[now, {str(k): int(v[0]) for k, v in prices.items()}]]
            st["prices"], st["at"] = {str(k): [int(v[0]), v[1]] for k, v in prices.items()}, now
            body = json.dumps(st)
        with open(ah_file(region, house) + ".tmp", "w") as f:
            f.write(body)
        os.replace(ah_file(region, house) + ".tmp", ah_file(region, house))
    except Exception:
        pass   # keep what we have; the next request tries again
    finally:
        with _lock:
            _ah_busy.discard((region, house))


def ah_state(region, house):
    """The latest snapshot (loading it, or starting a refresh, as needed)."""
    key = (region, house)
    with _lock:
        st = _ah.get(key)
    if st is None and os.path.exists(ah_file(region, house)):
        try:
            with open(ah_file(region, house)) as f:
                st = json.load(f)
            with _lock:
                _ah[key] = st
        except (OSError, ValueError):
            st = None
    if st is None or time.time() - st["at"] > AH_TTL:
        with _lock:
            start = key not in _ah_busy
            _ah_busy.add(key)
        if start:
            t = threading.Thread(target=ah_refresh, args=key, daemon=True)
            t.start()
            if st is None:
                t.join(90)   # first time: wait for it
                with _lock:
                    st = _ah.get(key)
    return st


def ah_entry(st, iid):
    p = st["prices"].get(str(iid))
    if not p:
        return None
    # "Before": the snapshot nearest to a day ago, if we have one at least 6 hours old.
    old = [h for h in st["hist"] if st["at"] - h[0] >= 6 * 3600]
    prev = min(old, key=lambda h: abs(st["at"] - h[0] - 86400))[1].get(str(iid)) if old else None
    return {"id": int(iid), "min": p[0], "n": p[1], "prev": prev}


def item_info(region, iid=None, name=None):
    """Name, quality and icon of an item, by id or exact name; remembered on disk."""
    global _items
    with _lock:
        if _items is None:
            try:
                with open(ITEMS_FILE) as f:
                    _items = json.load(f)
            except (OSError, ValueError):
                _items = {}
        if iid is not None and str(iid) in _items:
            return dict(_items[str(iid)], id=int(iid))
        if name:
            for k, v in _items.items():
                if v["name"] and v["name"].lower() == name.lower():
                    return dict(v, id=int(k))
        miss = _item_miss.get(iid if iid is not None else name.lower())
    if miss and time.time() - miss < 24 * 3600:
        return None
    try:
        q = f"&id={int(iid)}&_pageSize=1" if iid is not None else "&name.en_US=" + urllib.parse.quote(name) + "&_pageSize=50"
        res = api_get(region, "/data/wow/search/item", "static-forever", q).get("results") or []
        pick = None
        for r in res:
            d = r.get("data") or {}
            nm = (d.get("name") or {}).get("en_US", "")
            if iid is not None or nm.lower() == name.lower():
                pick = {"id": d.get("id") or iid, "name": nm, "quality": (d.get("quality") or {}).get("type", "")}
                break
        if not pick and iid is not None:
            pick = {"id": int(iid), "name": "", "quality": ""}   # not in the search index: the icon may still exist
        if not pick or not pick["id"]:
            with _lock:
                _item_miss[name.lower()] = time.time()
            return None
        try:
            media = api_get(region, f"/data/wow/media/item/{pick['id']}", "static-forever")
            pick["icon"] = next((a["value"] for a in media.get("assets") or [] if a.get("key") == "icon"), "")
        except Exception:
            pick["icon"] = ""
        with _lock:
            _items[str(pick["id"])] = {k: pick[k] for k in ("name", "quality", "icon")}
            body = json.dumps(_items)
        with open(ITEMS_FILE + ".tmp", "w") as f:
            f.write(body)
        os.replace(ITEMS_FILE + ".tmp", ITEMS_FILE)
        return pick
    except LookupError:
        raise
    except Exception:
        return None


def wow_guild(region, flavor, slug, realm):
    prefix, needs_realm = WOW_FLAVORS[flavor]
    base = f"/data/wow/guild/{urllib.parse.quote(realm) + '/' if needs_realm else ''}{urllib.parse.quote(slug)}"
    key = (region, flavor, slug, realm)
    with _lock:
        hit = _guild_cache.get(key)
    if hit and time.time() - hit[0] < GUILD_TTL:
        return hit[1]
    try:
        g = api_get(region, base, prefix)
        roster = api_get(region, base + "/roster", prefix)
    except Exception:
        if hit:
            return hit[1]
        raise
    members = []
    for m in roster.get("members") or []:
        c = m.get("character") or {}
        members.append({"name": c.get("name"), "surname": c.get("surname") or "", "slug": c.get("slug") or c.get("name", "").lower(),
                        "level": c.get("level") or 0, "cls": CLASS_IDS.get((c.get("playable_class") or {}).get("id"), ""),
                        "rank": m.get("rank", 9)})
    out = {"name": g.get("name"), "slug": slug, "members": members, "member_count": g.get("member_count") or len(members),
           "created": g.get("created_timestamp"), "faction": (g.get("faction") or {}).get("name", ""),
           "achievement_points": g.get("achievement_points") or 0}
    with _lock:
        _guild_cache[key] = (time.time(), out)
    return out


# Boss loot lists for the drop picker come from the AtlasLoot Classic Forever addon
# (tools/atlasloot_loot.py converts it). Once a day, and at start-up, we look on CurseForge
# for a newer release, download it and rebuild cache/wow_loot.json. If anything looks wrong
# (no network, a changed format, far fewer bosses) the lists we have are kept.
# Set OSRS_NO_LOOT_UPDATE=1 to switch the check off.
LOOT_FILE = os.path.join(CACHE, "wow_loot.json")
LOOT_MOD = 1422985                    # CurseForge project id of "AtlasLoot Classic Forever"
LOOT_FILES_URL = f"https://www.curseforge.com/api/v1/mods/{LOOT_MOD}/files"
LOOT_FOREVER = 88568                  # CurseForge's game-version id for WoW Forever
LOOT_EVERY = 24 * 3600
LOOT_MAX_ZIP = 30 * 1024 * 1024
_loot_status = {"checked": 0, "error": ""}


def loot_meta():
    try:
        with open(LOOT_FILE, encoding="utf-8") as f:
            head = f.read(600)        # the small fields come first, before "instances"
        return {k: (m.group(1) or m.group(2)) for k in ("version", "file_id", "file_name", "built", "bosses", "drops")
                for m in [re.search(rf'"{k}": (?:"([^"]*)"|(\d+))', head)] if m}
    except OSError:
        return {}


def loot_update():
    """One check: is there a newer release than the one our lists were built from?"""
    _loot_status["checked"] = time.time()
    try:
        files = json.loads(fetch(LOOT_FILES_URL + "?pageIndex=0&pageSize=20&sort=dateCreated&sortDescending=true", 30)).get("data") or []
        ok = [f for f in files if f.get("releaseType") == 1 and LOOT_FOREVER in (f.get("gameVersionTypeIds") or [])]
        if not ok:
            raise ValueError("no Forever release listed")
        newest, have = ok[0], loot_meta()
        if str(newest["id"]) == str(have.get("file_id")):
            _loot_status["error"] = ""
            return
        if not 0 < (newest.get("fileLength") or 0) <= LOOT_MAX_ZIP:
            raise ValueError("unexpected file size")
        req = urllib.request.Request(f"{LOOT_FILES_URL}/{int(newest['id'])}/download", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read(LOOT_MAX_ZIP + 1)
        if len(body) > LOOT_MAX_ZIP or body[:2] != b"PK":
            raise ValueError("download isn't the addon's zip")
        zpath = os.path.join(CACHE, "atlasloot.zip")
        with open(zpath, "wb") as f:
            f.write(body)
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        try:
            import atlasloot_loot
        finally:
            sys.path.pop(0)
        # Far fewer bosses than before means the addon's format changed: keep the old lists.
        atlasloot_loot.build(zpath, LOOT_FILE, min_bosses=max(100, int(have.get("bosses") or 0) // 2),
                             meta={"file_id": newest["id"], "file_name": newest.get("displayName") or newest.get("fileName") or "",
                                   "built": int(time.time() * 1000)})
        os.remove(zpath)
        _loot_status["error"] = ""
    except Exception as e:
        _loot_status["error"] = str(e)[:160]


def loot_loop():
    while True:
        loot_update()
        time.sleep(900 if _loot_status["error"] else LOOT_EVERY)   # e.g. no Wi-Fi yet at start-up: try again soon


def armory_part(c, part):
    """The Armory's character data, reshaped like the developer API's response for `part`."""
    named = lambda k: {"name": c[k].get("name", "")} if isinstance(c.get(k), dict) else None
    if part == "":
        return {"name": c.get("name"), "surname": c.get("surname"), "level": c.get("level"),
                "character_class": named("class"), "race": named("race"), "faction": named("faction"),
                "guild": dict(named("guild"), slug=c["guild"].get("slug", "")) if named("guild") else None,
                "last_login_timestamp": (c.get("lastUpdatedTimestamp") or {}).get("epoch"),
                "source": "armory"}
    if part == "/character-media":
        media = c.get("media") or {}
        return {"assets": [{"key": k, "value": v["url"]} for k, v in media.items() if isinstance(v, dict) and v.get("url")]}
    if part == "/equipment":
        items = [i for i in (c.get("gear") or {}).values() if isinstance(i, dict) and i.get("name")]
        rank = lambda i: GEAR_ORDER.index(i["slot"]["type"]) if (i.get("slot") or {}).get("type") in GEAR_ORDER else 99
        return {"equipped_items": sorted(items, key=rank)}
    if part == "/pvp-summary":
        return {"honorable_kills": ((c.get("pvp") or {}).get("honorableKills") or {}).get("value", 0)}
    if part == "/professions":
        profs = c.get("professions") or {}
        conv = lambda ps: [{"profession": {"name": p.get("name")},
                            "tiers": [{"skill_points": t.get("skillPoints", 0), "max_skill_points": t.get("maxSkillPoints", 0)}
                                      for t in p.get("tiers") or []]} for p in ps or [] if isinstance(p, dict)]
        return {"primaries": conv(profs.get("primaries")), "secondaries": conv(profs.get("secondaries"))}
    return None   # statistics, reputations, ... aren't on the Armory page: the 404 stands


# Wi-Fi through NetworkManager. OSRS_NMCLI can point at a stand-in for testing.
NMCLI = os.environ.get("OSRS_NMCLI") or shutil.which("nmcli")
LOCAL_ORIGINS = {None, f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"}
_wifi_lock = threading.Lock()  # one nmcli change at a time

os.makedirs(CACHE, exist_ok=True)
_hiscore_cache = {}  # player -> (time, bytes)
_lock = threading.Lock()


def fetch(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def nm(args, timeout=20):
    """Run nmcli (no shell) with untranslated output."""
    env = dict(os.environ, LC_ALL="C", LANG="C")
    return subprocess.run([NMCLI, *args], capture_output=True, text=True, timeout=timeout, env=env)


def terse_fields(line):
    """Split one line of `nmcli -t` output; values escape ':' as '\\:'."""
    return [p.replace("\\:", ":").replace("\\\\", "\\") for p in re.split(r"(?<!\\):", line)]


def wifi_networks(rescan="no"):
    r = nm(["-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "dev", "wifi", "list", "--rescan", rescan], timeout=30)
    best = {}
    for line in r.stdout.splitlines():
        f = terse_fields(line)
        if len(f) < 4 or not f[1]:
            continue  # hidden networks have no SSID
        net = {"ssid": f[1], "signal": int(f[2]) if f[2].isdigit() else 0,
               "security": f[3] if f[3] not in ("", "--") else "", "active": f[0].strip() == "*"}
        old = best.get(net["ssid"])
        if not old:
            best[net["ssid"]] = net
        else:  # one SSID, several access points / bands: merge them
            old["active"] = old["active"] or net["active"]
            old["signal"] = max(old["signal"], net["signal"])
            old["security"] = old["security"] or net["security"]
    return sorted(best.values(), key=lambda n: (not n["active"], -n["signal"]))[:20]


def internet_reachable():
    if os.environ.get("OSRS_NMCLI"):   # stand-in nmcli for tests: trust its state only
        return False
    for host, port in (("1.1.1.1", 443), ("8.8.8.8", 53)):
        try:
            socket.create_connection((host, port), timeout=3).close()
            return True
        except OSError:
            pass
    return False


def wifi_status():
    if not NMCLI:
        return {"available": False}
    state = nm(["-t", "-f", "STATE", "general"]).stdout.strip()
    nets = wifi_networks()
    cur = next((n for n in nets if n["active"]), None)
    # NetworkManager says "connected (local only)" when its own connectivity check is
    # off or blocked, even with working internet: confirm before calling it offline.
    online = state == "connected" or (state.startswith("connected") and internet_reachable())
    return {"available": True, "state": state, "online": online,
            "ssid": cur["ssid"] if cur else None, "signal": cur["signal"] if cur else 0}


# pi/kiosk.sh writes the kiosk browser's process ID here, so that Quit closes that
# browser and no other.
KIOSK_PID_FILE = os.path.join(os.environ.get("XDG_RUNTIME_DIR") or "/tmp", "osrs-desk-kiosk.pid")


def quit_kiosk():
    """Closes the kiosk browser that pi/kiosk.sh started (swipe menu -> Quit)."""
    try:
        with open(KIOSK_PID_FILE) as f:
            pid = int(f.read().strip())
    except (OSError, ValueError):
        return {"ok": False, "error": "the browser was not started by pi/kiosk.sh"}
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as f:
            command_line = f.read()
    except OSError:
        return {"ok": False, "error": "the kiosk browser is not running"}
    if b"--kiosk" not in command_line:
        return {"ok": False, "error": "that process is not the kiosk browser"}
    os.kill(pid, signal.SIGTERM)
    return {"ok": True}


def wifi_connect(ssid, password):
    if not NMCLI:
        return {"ok": False, "error": "NetworkManager (nmcli) isn't available"}
    if not isinstance(ssid, str) or not 1 <= len(ssid.encode()) <= 32:
        return {"ok": False, "error": "Bad network name"}
    if not isinstance(password, str) or len(password) > 64 or (password and len(password) < 8):
        return {"ok": False, "error": "Wi-Fi passwords are 8 to 64 characters"}
    with _wifi_lock:
        names = lambda: set(nm(["-t", "-f", "NAME", "connection", "show"]).stdout.splitlines())
        before = names()
        args = ["dev", "wifi", "connect", ssid] + (["password", password] if password else [])
        try:
            r = nm(args, timeout=60)
        except subprocess.TimeoutExpired:
            r = None
        if r and r.returncode == 0:
            return {"ok": True}
        # Don't leave a saved profile with a wrong password behind.
        for name in names() - before:
            nm(["connection", "delete", name])
        err = (r.stderr or r.stdout).strip() if r else "Timed out"
        if re.search(r"secrets were required|802-1x|psk|password", err, re.I):
            err = "Wrong password?"
        elif "No network with SSID" in err:
            err = "Network not found. Move closer or rescan."
        return {"ok": False, "error": err.replace("Error: ", "")[:160]}


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        pass  # keep the Pi's journal quiet

    # Static files: make the browser re-check them (a cheap 304) so an update shows up
    # after a reload instead of an old cached app.js/style.css.
    def send_header(self, keyword, value):
        if keyword.lower() == "cache-control":
            self._cache_set = True
        super().send_header(keyword, value)

    def end_headers(self):
        if not getattr(self, "_cache_set", False):
            super().send_header("Cache-Control", "no-cache")
        self._cache_set = False
        super().end_headers()

    def send_bytes(self, body, ctype, cache="no-store", status=200):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path == "/api/hiscores":
            return self.hiscores(urllib.parse.parse_qs(url.query).get("player", [""])[0])
        if url.path.startswith("/wiki/"):
            return self.wiki(urllib.parse.unquote(url.path[len("/wiki/"):]))
        if url.path.startswith("/api/prices/"):
            return self.prices(url.path[len("/api/prices/"):], urllib.parse.parse_qs(url.query))
        if url.path.startswith("/api/sports/"):
            return self.sports(url.path[len("/api/sports/"):])
        if url.path == "/api/wow/character":
            return self.wow_character(urllib.parse.parse_qs(url.query))
        if url.path == "/api/wow/guild":
            return self.wow_guild(urllib.parse.parse_qs(url.query))
        if url.path == "/api/wow/loot/status":
            return self.send_json(dict(loot_meta(), checked=int(_loot_status["checked"] * 1000), error=_loot_status["error"],
                                       auto=not os.environ.get("OSRS_NO_LOOT_UPDATE")))
        if url.path == "/api/wow/loot":   # boss -> drops, built by tools/atlasloot_loot.py
            try:
                with open(LOOT_FILE, "rb") as f:
                    return self.send_bytes(f.read(), "application/json")
            except OSError:
                return self.send_json({"error": "no loot lists (run tools/atlasloot_loot.py)"}, 404)
        if url.path in ("/api/wow/ah", "/api/wow/item"):
            return self.wow_ah(urllib.parse.parse_qs(url.query), url.path.endswith("item"))
        if url.path in ("/api/wifi/status", "/api/wifi/scan"):
            if not NMCLI:
                return self.send_json({"available": False, "networks": []})
            try:
                if url.path.endswith("status"):
                    return self.send_json(wifi_status())
                return self.send_json({"available": True, "networks": wifi_networks("yes")})
            except (OSError, subprocess.SubprocessError) as e:
                return self.send_json({"available": False, "error": str(e)[:160]})
        # Never serve the cache, code, the Blizzard key, or git internals as static files.
        p = urllib.parse.unquote(url.path).lower()
        if (p.startswith(("/cache/", "/.git")) or p.endswith(".py") or "secrets" in p
                or ".." in p or "\\" in p):
            return self.send_error(404)
        return super().do_GET()

    def send_json(self, obj, status=200):
        return self.send_bytes(json.dumps(obj).encode(), "application/json", status=status)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path not in ("/api/wifi/connect", "/api/quit"):
            return self.send_error(404)
        # Only the dashboard itself may change Wi-Fi or close the browser (not some other web page).
        if self.headers.get("Origin") not in LOCAL_ORIGINS or self.headers.get("Content-Type") != "application/json":
            return self.send_error(403)
        if path == "/api/quit":
            try:
                return self.send_json(quit_kiosk())
            except OSError as e:
                return self.send_json({"ok": False, "error": str(e)[:160]})
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1024:
            return self.send_error(413)
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return self.send_error(400)
        try:
            return self.send_json(wifi_connect(body.get("ssid"), body.get("password") or ""))
        except (OSError, subprocess.SubprocessError) as e:
            return self.send_json({"ok": False, "error": str(e)[:160]})

    def hiscores(self, player):
        player = player.strip()[:12]
        if not player:
            return self.send_error(400, "player required")
        now = time.time()
        with _lock:
            hit = _hiscore_cache.get(player)
        if hit and now - hit[0] < HISCORE_TTL:
            return self.send_bytes(hit[1], "application/json")
        try:
            body = fetch(HISCORE_URL + urllib.parse.quote(player))
            json.loads(body)  # make sure it's real JSON before caching
            with _lock:
                _hiscore_cache[player] = (now, body)
            return self.send_bytes(body, "application/json")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return self.send_error(404, "player not found")
        except Exception:
            pass
        if hit:  # Jagex down: serve the last good copy
            return self.send_bytes(hit[1], "application/json")
        return self.send_error(502, "hiscores unreachable")

    def prices(self, endpoint, qs):
        if endpoint not in PRICE_ENDPOINTS:
            return self.send_error(404)
        ttl, allowed = PRICE_ENDPOINTS[endpoint]
        params = {k: qs[k][0] for k in allowed if k in qs and re.fullmatch(r"[\w]{1,12}", qs[k][0])}
        upstream = PRICES_URL + endpoint + ("?" + urllib.parse.urlencode(params) if params else "")
        return self.cached_json(upstream, ttl)

    def sports(self, path):
        m = SPORTS_PATH.match(path)
        if not m:
            return self.send_error(404)
        kind = "schedule" if m.group(4) else "team" if m.group(3) else "teams"
        upstream = SPORTS_URL + path + ("?limit=1000" if kind == "teams" else "")
        return self.cached_json(upstream, SPORTS_TTL[kind])

    def wow_guild(self, qs):
        """/api/wow/guild?region=us&flavor=forever&name=unlimited-breadsticks[&realm=..]"""
        q = lambda k, d="": qs.get(k, [d])[0]
        region, flavor, slug, realm = q("region", "us"), q("flavor", "forever"), q("name"), q("realm")
        if region not in WOW_REGIONS or flavor not in WOW_FLAVORS or not re.fullmatch(r"[^\W_](?:[^\W_]|[-'])*", slug, re.U) \
                or len(slug) > 60 or slug != slug.lower():
            return self.send_json({"error": "bad parameters"}, 400)
        if WOW_FLAVORS[flavor][1] and not re.fullmatch(r"[a-z0-9-]{2,40}", realm):
            return self.send_json({"error": "realm needed"}, 400)
        try:
            return self.send_json(wow_guild(region, flavor, slug, realm))
        except LookupError:
            return self.send_json({"error": "no Blizzard API key (run setup_wow_key.py)"}, 503)
        except urllib.error.HTTPError as e:
            return self.send_json({"error": f"Blizzard said {e.code}"}, 404 if e.code == 404 else 502)
        except Exception:
            return self.send_json({"error": "Blizzard unreachable"}, 502)

    def wow_ah(self, qs, item_only):
        """/api/wow/ah?region=us&set=2&faction=alliance&ids=1,2,3&top=8   prices (WoW Forever only)
           /api/wow/item?region=us&name=Runecloth                        one item, by exact name"""
        q = lambda k, d="": qs.get(k, [d])[0]
        region = q("region", "us")
        if region not in WOW_REGIONS:
            return self.send_json({"error": "bad parameters"}, 400)
        try:
            if item_only:
                name = q("name").strip()
                if not 2 <= len(name) <= 80:
                    return self.send_json({"error": "bad parameters"}, 400)
                info = item_info(region, name=name)
                return self.send_json(info) if info else self.send_json({"error": "no such item"}, 404)
            faction = {"alliance": "ALLIANCE", "horde": "HORDE"}.get(q("faction", "alliance").lower(), "NEUTRAL")
            if not re.fullmatch(r"[1-9]", q("set", "2")) or not re.fullmatch(r"(\d{1,7}(,\d{1,7}){0,79})?", q("ids")) \
                    or not re.fullmatch(r"\d{1,2}", q("top", "0")):
                return self.send_json({"error": "bad parameters"}, 400)
            houses = ah_houses(region)[faction]
            n = int(q("set", "2"))
            if n > len(houses):
                return self.send_json({"error": "no such auction house"}, 404)
            st = ah_state(region, houses[n - 1])
            if not st or not st["prices"]:
                return self.send_json({"error": "no auction data yet"}, 503)
            named = lambda e: dict(e, **{k: v for k, v in (item_info(region, iid=e["id"]) or {}).items() if k != "id"})
            items = [named(e) for e in (ah_entry(st, i) for i in q("ids").split(",") if i) if e]
            # Dearest items: several listings (one silly price doesn't count), and a known name.
            top, want = [], int(q("top", "0"))
            if want:
                dear = sorted((k for k, v in st["prices"].items() if v[1] >= 5), key=lambda k: -st["prices"][k][0])
                for k in dear[:want * 3]:
                    e = named(ah_entry(st, k))
                    if e.get("name"):
                        top.append(e)
                    if len(top) >= want:
                        break
            return self.send_json({"at": int(st["at"] * 1000), "house": houses[n - 1], "kinds": len(st["prices"]),
                                   "sets": len(houses), "items": items, "top": top})
        except LookupError:
            return self.send_json({"error": "no Blizzard API key (run setup_wow_key.py)"}, 503)
        except urllib.error.HTTPError as e:
            return self.send_json({"error": f"Blizzard said {e.code}"}, 502)
        except Exception:
            return self.send_json({"error": "Blizzard unreachable"}, 502)

    def wow_character(self, qs):
        """/api/wow/character?region=us&flavor=forever&name=addy-daddie[&realm=..][&part=/equipment]"""
        q = lambda k, d="": qs.get(k, [d])[0]
        region, flavor, name, realm, part = q("region", "us"), q("flavor", "forever"), q("name"), q("realm"), q("part")
        if region not in WOW_REGIONS or flavor not in WOW_FLAVORS or part not in WOW_PARTS:
            return self.send_json({"error": "bad parameters"}, 400)
        if not WOW_SLUG.match(name) or len(name) > 40 or name != name.lower():
            return self.send_json({"error": "bad character name"}, 400)
        prefix, needs_realm = WOW_FLAVORS[flavor]
        if needs_realm and not re.fullmatch(r"[a-z0-9-]{2,40}", realm):
            return self.send_json({"error": "realm needed"}, 400)
        if part == "/raids":
            if flavor != "forever":
                return self.send_json({"error": "raid progress is only read for WoW Forever"}, 404)
            body = armory_raids(region, name)
            return self.send_json(body) if body else self.send_json({"error": "no raid data from the Armory"}, 502)
        path =f"/profile/wow/character/{urllib.parse.quote(realm) + '/' if needs_realm else ''}{urllib.parse.quote(name)}{part}"
        upstream = f"https://{region}.api.blizzard.com{path}?namespace={prefix}-{region}&locale=en_US"
        now = time.time()
        with _lock:
            hit = _wow_cache.get(upstream)
        if hit and now - hit[0] < WOW_PARTS[part]:
            return self.send_bytes(hit[1], "application/json")
        try:
            token = wow_token()
        except Exception:
            token = None
            if hit:
                return self.send_bytes(hit[1], "application/json")
        if not token:
            return self.send_json({"error": "no Blizzard API key (run setup_wow_key.py)"}, 503)
        req = urllib.request.Request(upstream, headers={"Authorization": "Bearer " + token, "User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read()
            json.loads(body)
            with _lock:
                _wow_cache[upstream] = (now, body)
            return self.send_bytes(body, "application/json")
        except urllib.error.HTTPError as e:
            if e.code == 401:
                with _lock:
                    _wow_token["value"] = None   # token expired early: fetch a new one next time
            if hit:
                return self.send_bytes(hit[1], "application/json")
            # The developer API skips some Forever characters that the public Armory shows.
            if e.code == 404 and flavor == "forever":
                c = armory_character(region, name)
                body = armory_part(c, part) if c else None
                if body is not None:
                    return self.send_json(body)
            # 404: not found yet (Blizzard lists characters from level 10, after they log out)
            return self.send_json({"error": f"Blizzard said {e.code}"}, 404 if e.code == 404 else 502)
        except Exception:
            if hit:
                return self.send_bytes(hit[1], "application/json")
            return self.send_json({"error": "Blizzard unreachable"}, 502)

    def cached_json(self, upstream, ttl):
        now = time.time()
        with _lock:
            hit = _price_cache.get(upstream)
        if hit and now - hit[0] < ttl:
            return self.send_bytes(hit[1], "application/json")
        try:
            body = fetch(upstream, timeout=30)
            json.loads(body)
            with _lock:
                _price_cache[upstream] = (now, body)
            return self.send_bytes(body, "application/json")
        except Exception:
            if hit:  # upstream down: serve the last good copy
                return self.send_bytes(hit[1], "application/json")
            return self.send_error(502, "upstream unreachable")

    def wiki(self, name):
        name = name.replace(" ", "_")
        if not SAFE_NAME.match(name):
            return self.send_error(400)
        path = os.path.join(CACHE, name)
        ctype = TYPES[name.rsplit(".", 1)[1].lower()]
        if os.path.exists(path):
            with open(path, "rb") as f:
                return self.send_bytes(f.read(), ctype, "max-age=86400")
        if os.path.exists(path + ".missing"):
            return self.send_error(404)
        try:
            body = fetch(WIKI_URL + urllib.parse.quote(name))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                open(path + ".missing", "w").close()
            return self.send_error(404 if e.code == 404 else 502)
        except Exception:
            return self.send_error(502)
        with open(path + ".tmp", "wb") as f:
            f.write(body)
        os.replace(path + ".tmp", path)
        return self.send_bytes(body, ctype, "max-age=86400")


if __name__ == "__main__":
    if not os.environ.get("OSRS_NO_LOOT_UPDATE"):
        threading.Thread(target=loot_loop, daemon=True).start()
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"OSRS desk display on http://localhost:{PORT}")
    server.serve_forever()
