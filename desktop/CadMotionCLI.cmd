@echo off
setlocal
set "CADMOTION_DESKTOP=%~dp0"
"%~dp0resources\python\python.exe" -B -E -s -X utf8 "%~dp0resources\app\scripts\cm.py" %*
exit /b %errorlevel%
