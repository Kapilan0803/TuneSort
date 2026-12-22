@echo off
setlocal
cd /d "%~dp0"
title Isai - Tamil Music Organizer
py -3 -c "import sys,sqlite3;sys.exit(sys.version_info < (3,10))" >nul 2>&1
if not errorlevel 1 (
  py -3 app.py
  goto done
)
python -c "import sys,sqlite3;sys.exit(sys.version_info < (3,10))" >nul 2>&1
if not errorlevel 1 (
  python app.py
  goto done
)
echo Python 3.10 or newer is needed. Install Python for Windows from python.org.
echo Select Add Python to PATH during setup, then try again.
pause
exit /b 1
:done
if errorlevel 1 pause
