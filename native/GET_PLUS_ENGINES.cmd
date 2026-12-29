@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (echo Run SETUP.cmd first. & pause & exit /b 1)
".venv\Scripts\python.exe" download_engines.py
if errorlevel 1 echo Command failed. Review the error above.
pause
