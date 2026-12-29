@echo off
setlocal
cd /d "%~dp0"
echo Registers the Cheese native companion for this Windows user.
echo Creates an isolated Python environment here and installs python-chess.
if not exist ".venv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (python -m venv .venv) else (py -3 -m venv .venv)
)
if not exist ".venv\Scripts\python.exe" goto failed
".venv\Scripts\python.exe" -m pip install "python-chess==1.999" "chess==1.11.2" || goto failed
".venv\Scripts\python.exe" test_native.py || goto failed
".venv\Scripts\python.exe" register.py || goto failed
if /i "%~1"=="plus" (
  echo Downloading the six Plus engines and Maia models. Keep this window open.
  ".venv\Scripts\python.exe" download_engines.py || goto failed
  echo Cheese Plus is ready. Restart Firefox and load Cheese_Plus_1.6.8_Firefox.zip.
) else (
  echo Cheese is ready. Restart Firefox and load Cheese_1.6.7_Firefox.zip.
  echo For Plus, run GET_PLUS_ENGINES.cmd before loading the Plus ZIP.
)
pause
exit /b 0
:failed
echo Setup stopped. Check the message above and use Python 3.11 or newer.
pause
exit /b 1