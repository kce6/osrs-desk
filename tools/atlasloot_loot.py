#!/usr/bin/env python3
"""Build cache/wow_loot.json (boss -> drops, with drop chances) from the AtlasLoot addon.

The display's "Add drop" picker reads that file: pick a boss, see what it drops, tap the item.

  python3 tools/atlasloot_loot.py <where AtlasLoot is>

<where AtlasLoot is> can be:
  - the addon's .zip from CurseForge ("AtlasLoot Classic Forever"), or
  - a folder that holds AtlasLootClassic_DungeonsAndRaids (WoW's Interface/AddOns folder,
    or the unpacked zip).

Only the addon's data is read (as text; nothing in it is run). AtlasLoot is GPLv2, so the
file this writes stays in cache/ (not in git): don't publish it without its licence.
"""
import io
import json
import os
import re
import sys
import zipfile

MODULE = "AtlasLootClassic_DungeonsAndRaids"
FILES = ("data.lua", "forever.lua")          # later files only add instances the first lacks
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "cache", "wow_loot.json")


def read_module(src):
    """{file name: text} for the module's .lua and .toc files, from a zip or a folder."""
    out = {}
    if os.path.isfile(src):
        with zipfile.ZipFile(src) as z:
            for n in z.namelist():
                parts = n.replace("\\", "/").split("/")
                if len(parts) >= 2 and parts[-2] == MODULE and parts[-1].endswith((".lua", ".toc")):
                    out[parts[-1]] = io.TextIOWrapper(z.open(n), encoding="utf-8", errors="replace").read()
        return out
    for root, _dirs, files in os.walk(src):
        if os.path.basename(root) == MODULE:
            for f in files:
                if f.endswith((".lua", ".toc")):
                    with open(os.path.join(root, f), encoding="utf-8", errors="replace") as fh:
                        out[f] = fh.read()
            break
    return out


def strip(line):
    """(code, comment): the line without its strings' contents mattering for brace counting."""
    code, comment = line, ""
    m = re.search(r"--(?!\[\[)", re.sub(r'"(?:[^"\\]|\\.)*"', lambda s: '"' + "_" * (len(s.group()) - 2) + '"', line))
    if m:
        code, comment = line[:m.start()], line[m.start() + 2:].strip()
    return code, comment


def spaced(key):
    s = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", key).replace("  ", " ").strip()
    return re.sub(r"(?<=[a-z])of ", " of ", s).replace(" Of ", " of ").replace("Ahn Qiraj", "Ahn'Qiraj")


def clean_item(name):
    return re.sub(r"\s*\((?:[^()]*)\)\s*$", "", name).strip()


def parse_instances(text):
    instances, inst, boss, depth = [], None, None, 0
    for raw in text.splitlines():
        code, comment = strip(raw)
        flat = re.sub(r'"(?:[^"\\]|\\.)*"', '""', code)
        opens, closes = flat.count("{"), flat.count("}")
        m = re.match(r'data\["([^"]+)"\]\s*=\s*\{', code)
        if m and depth == 0:
            inst = {"key": m.group(1), "name": "", "raid": False, "bosses": []}
            instances.append(inst)
            boss, depth = None, 1
            continue
        if inst is None:
            continue
        before = depth
        if before == 1:                                    # instance header
            if re.match(r"\s*name\s*=", code) and "GetAreaInfo" not in code:
                q = re.findall(r'"((?:[^"\\]|\\.)*)"', code)
                if q and q[0].strip():
                    inst["name"] = q[0].strip()
            if re.match(r"\s*ContentType\s*=", code):
                inst["raid"] = "RAID" in code.upper()
        elif before == 2 and opens > closes:               # a boss entry opens
            boss = {"name": "", "npc": [], "items": {}, "extra": False}
            inst["bosses"].append(boss)
        elif before == 3 and boss is not None:             # boss fields
            if re.match(r"\s*name\s*=", code):
                q = re.findall(r'"((?:[^"\\]|\\.)*)"', code)
                boss["name"] = (q[0] if q else "").strip()
            elif re.match(r"\s*npcID\s*=", code):
                boss["npc"] = [int(n) for n in re.findall(r"\d+", code.split("=", 1)[1])]
            elif re.match(r"\s*ExtraList\s*=\s*true", code):
                boss["extra"] = True
        elif before == 4 and boss is not None and opens == closes and opens:   # one item row
            body = code.strip().lstrip("{").strip()
            names = [clean_item(n) for n in comment.split(" / ")] if comment else []
            m = re.match(r"\d+\s*,\s*(\d+)\s*[,}]", body)
            ids = [int(m.group(1))] if m else [int(n) for n in re.findall(r"\]\s*=\s*(\d+)", body)]
            if len(names) != len(ids):
                names = [clean_item(comment)] * len(ids) if comment else [""] * len(ids)
            for iid, nm in zip(ids, names):
                if nm and iid not in boss["items"]:
                    boss["items"][iid] = nm
        depth += opens - closes
        if depth <= 0:
            inst, boss, depth = None, None, 0
    return instances


def parse_droprates(text):
    rates, npc = {}, None
    for line in text.splitlines():
        m = re.match(r"\s*\[(\d+)\]\s*=\s*\{", line)
        if m:
            npc = int(m.group(1))
            rates[npc] = {}
            continue
        m = re.match(r"\s*\[(\d+)\]\s*=\s*([\d.]+)", line)
        if m and npc is not None:
            rates[npc][int(m.group(1))] = float(m.group(2))
    return rates


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    mod = read_module(sys.argv[1])
    if "data.lua" not in mod:
        sys.exit(f"Couldn't find {MODULE}/data.lua in {sys.argv[1]}")
    rates = parse_droprates(mod.get("droprate.lua", ""))
    seen, out = set(), []
    for f in FILES:
        for inst in parse_instances(mod.get(f, "")):
            if inst["key"] in seen:
                continue
            seen.add(inst["key"])
            name = inst["name"] or spaced(inst["key"])
            bosses = []
            for b in inst["bosses"]:
                if not b["name"] or (not b["items"] and b["extra"]):
                    continue   # a boss with no loot listed yet is kept: the picker lets you type the item
                items = []
                for iid, nm in b["items"].items():
                    chance = next((rates[n][iid] for n in b["npc"] if iid in rates.get(n, {})), None)
                    items.append({"id": iid, "name": nm, **({"chance": chance} if chance else {})})
                bosses.append({"name": b["name"] or "?", "items": items, **({"extra": True} if b["extra"] else {})})
            if bosses:
                out.append({"name": name, "raid": inst["raid"], "bosses": bosses})
    tocs = sorted((n for n in mod if n.endswith(".toc")), key=lambda n: "Forever" not in n)   # the Forever one first
    version = next((l.split(":", 1)[1].strip() for n in tocs for l in mod[n].splitlines() if l.startswith("## Version:")), "")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump({"source": "AtlasLoot Classic (GPLv2)", "version": version, "instances": out}, fh, ensure_ascii=False)
    nb = sum(len(i["bosses"]) for i in out)
    ni = sum(len(b["items"]) for i in out for b in i["bosses"])
    nc = sum(1 for i in out for b in i["bosses"] for it in b["items"] if "chance" in it)
    print(f"{len(out)} instances, {nb} bosses, {ni} drops ({nc} with a drop chance) -> {OUT}")


if __name__ == "__main__":
    main()
