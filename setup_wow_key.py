#!/usr/bin/env python3
"""Save a Blizzard API client ID and secret for the WoW pages.

1. Go to https://develop.battle.net/access/clients and sign in with Battle.net.
2. Create a client (any name; the redirect URL can be http://localhost).
3. Run:  python3 setup_wow_key.py   and paste the Client ID and Client secret.

The secret is typed hidden, checked against Blizzard, and saved to secrets.json
next to this file (readable only by you; listed in .gitignore). server.py reads it.
"""
import base64
import getpass
import json
import os
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "secrets.json")


def check(client_id, secret):
    auth = base64.b64encode(f"{client_id}:{secret}".encode()).decode()
    req = urllib.request.Request(
        "https://oauth.battle.net/token", data=b"grant_type=client_credentials",
        headers={"Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return "access_token" in json.load(r)


def main():
    print("Blizzard API key for the WoW pages (https://develop.battle.net/access/clients)\n")
    client_id = input("Client ID: ").strip()
    secret = getpass.getpass("Client secret (hidden as you type or paste): ").strip()
    if not client_id or not secret:
        sys.exit("Both are needed. Nothing saved.")
    print("Checking with Blizzard...")
    try:
        ok = check(client_id, secret)
    except urllib.error.HTTPError as e:
        sys.exit(f"Blizzard said {e.code}: the ID or secret isn't right. Nothing saved.")
    except OSError as e:
        sys.exit(f"Couldn't reach Blizzard ({e}). Nothing saved.")
    if not ok:
        sys.exit("Blizzard didn't return a token. Nothing saved.")
    data = {}
    if os.path.exists(PATH):
        with open(PATH) as f:
            data = json.load(f)
    data.update(blizzard_client_id=client_id, blizzard_client_secret=secret)
    fd = os.open(PATH, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(data, f, indent=2)
    print("Saved. The key works. Restart server.py (or the osrs-desk service) to use it.")


if __name__ == "__main__":
    main()
