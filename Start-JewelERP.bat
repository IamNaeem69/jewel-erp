@echo off
title JewelFlow ERP Server
cd /d "%~dp0"
set PATH=C:\Program Files\nodejs;%PATH%
echo Starting JewelFlow ERP on http://localhost:3456 ...
start "" http://localhost:3456
node server/index.js
pause
