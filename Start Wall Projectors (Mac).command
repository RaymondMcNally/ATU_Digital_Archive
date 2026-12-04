#!/bin/bash
# ======================================================================
#  Wall projectors for the shared room (ATU Digital Archive)
#  Opens the room's wall view full screen on two projectors.
#  Set the projectors up as extended displays (System Settings > Displays,
#  not mirrored) and arrange them to the right of the main screen.
# ======================================================================

# --- settings ---------------------------------------------------------
# Site address: the live site, or http://localhost:8000/ when running
# "Start Archive (Mac).command" on this computer.
SITE="https://raymondmcnally.github.io/ATU_Digital_Archive/"
ROOM="studio"           # the same room code the headsets join
LAYOUT="WIDE"           # WIDE = one picture across both, SAME = the same on each
P1_X=1920; P1_Y=0       # where each projector sits on the desktop
P2_X=3840; P2_Y=0
P_W=1920;  P_H=1080     # projector resolution
# ----------------------------------------------------------------------

APP="Google Chrome"
[ -d "/Applications/Google Chrome.app" ] || APP="Microsoft Edge"
if [ ! -d "/Applications/$APP.app" ]; then echo "Could not find Google Chrome or Microsoft Edge."; read -r; exit 1; fi

URL1="${SITE}viewer/shared.html?view=wall&room=${ROOM}"; URL2="$URL1"
if [ "$LAYOUT" = "WIDE" ]; then URL1="${URL1}&split=left"; URL2="${URL2}&split=right"; fi

open -na "$APP" --args --user-data-dir="/tmp/atu-wall-1" --no-first-run --new-window --kiosk \
  --window-position=$P1_X,$P1_Y --window-size=$P_W,$P_H "$URL1"
sleep 1
open -na "$APP" --args --user-data-dir="/tmp/atu-wall-2" --no-first-run --new-window --kiosk \
  --window-position=$P2_X,$P2_Y --window-size=$P_W,$P_H "$URL2"
echo "Wall projectors started for room \"$ROOM\". To close them: click a projector picture and press Cmd+Q."
