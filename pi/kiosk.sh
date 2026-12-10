#!/bin/sh
# Launched from the desktop autostart: waits for the local server, then opens
# the dashboard full-screen. Chromium is called `chromium` on newer Pi OS
# releases and `chromium-browser` on older ones.

BROWSER=$(command -v chromium || command -v chromium-browser)

# One kiosk at a time (the desktop icon may be tapped twice). The file also tells
# server.py which browser to close for "Quit": `exec` below keeps this process ID.
PID_FILE="${XDG_RUNTIME_DIR:-/tmp}/osrs-desk-kiosk.pid"
if [ -f "$PID_FILE" ]; then
  OLD_PID=$(cat "$PID_FILE")
  if [ -r "/proc/$OLD_PID/cmdline" ] && grep -q kiosk "/proc/$OLD_PID/cmdline"; then
    exit 0
  fi
fi
echo $$ > "$PID_FILE"

# Wait (up to ~60s) for server.py to come up.
for i in $(seq 1 60); do
  curl -s -o /dev/null http://localhost:8080/ && break
  sleep 1
done

exec "$BROWSER" \
  --kiosk \
  --noerrdialogs \
  --disable-infobars \
  --disable-session-crashed-bubble \
  --check-for-update-interval=31536000 \
  --password-store=basic \
  --overscroll-history-navigation=0 \
  --disable-pinch \
  http://localhost:8080/
