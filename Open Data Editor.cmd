@echo off
cd /d "%~dp0"
node scripts\data-editor.mjs
if errorlevel 1 pause
