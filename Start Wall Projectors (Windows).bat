@echo off
rem ======================================================================
rem  Wall projectors for the shared room (ATU Digital Archive)
rem  Opens the room's wall view full screen on two projectors.
rem  Set the projectors up as extended displays first (Windows key + P,
rem  "Extend"), then check their positions in Settings > System > Display.
rem ======================================================================

rem --- settings -----------------------------------------------------------
rem Site address: the live site, or http://localhost:8000/ when running
rem "Start Archive (Windows).bat" on this computer.
set "SITE=https://raymondmcnally.github.io/ATU_Digital_Archive/"
rem Room code: the same one the headsets join.
set "ROOM=studio"
rem WIDE = one picture spread across both projectors
rem SAME = the same picture on each projector
set "LAYOUT=WIDE"
rem Where each projector sits on the desktop, and its resolution.
set "P1_X=1920"
set "P1_Y=0"
set "P2_X=3840"
set "P2_Y=0"
set "P_W=1920"
set "P_H=1080"
rem ------------------------------------------------------------------------

set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" (
  echo Could not find Microsoft Edge or Google Chrome.
  pause
  exit /b 1
)

set "URL1=%SITE%viewer/shared.html?view=wall&room=%ROOM%"
set "URL2=%URL1%"
if /i "%LAYOUT%"=="WIDE" (
  set "URL1=%SITE%viewer/shared.html?view=wall&room=%ROOM%&split=left"
  set "URL2=%SITE%viewer/shared.html?view=wall&room=%ROOM%&split=right"
)

start "" "%BROWSER%" --user-data-dir="%TEMP%\atu-wall-1" --no-first-run --new-window --kiosk --window-position=%P1_X%,%P1_Y% --window-size=%P_W%,%P_H% "%URL1%"
start "" "%BROWSER%" --user-data-dir="%TEMP%\atu-wall-2" --no-first-run --new-window --kiosk --window-position=%P2_X%,%P2_Y% --window-size=%P_W%,%P_H% "%URL2%"

echo Wall projectors started for room "%ROOM%".
echo To close them: click a projector picture and press Alt+F4.
timeout /t 5 >nul
