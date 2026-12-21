@echo off
title BloodLink
cd /d "%~dp0"

if not exist package.json (
  echo Please right-click the zip file, choose Extract All, and open START from the new folder.
  pause
  exit /b
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed on this laptop.
  echo Download the LTS version from https://nodejs.org, install it, then open START again.
  pause
  exit /b
)
if not exist node_modules (
  echo First time setup. Please wait, this needs internet...
  call npm install
  if errorlevel 1 (
    echo Setup did not finish. Take a screenshot of this window.
    pause
    exit /b
  )
)
echo.
echo Starting BloodLink. Keep this window open while you use the website.
echo.
start "" /min cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:3000"
node server.js
echo.
echo BloodLink has stopped. If you did not stop it, take a screenshot of this window.
pause
