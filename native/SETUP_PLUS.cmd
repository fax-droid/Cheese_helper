@echo off
setlocal
cd /d "%~dp0"
call SETUP.cmd plus
exit /b %errorlevel%
