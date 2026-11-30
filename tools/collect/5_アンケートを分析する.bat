@echo off
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Run the 0_ bat file first.
  pause
  exit /b 1
)
node "%~dp0aggregate.js" "%~dp0.." --yes
if errorlevel 1 (
  pause
  exit /b 1
)
set "PY="
python -c "import sys" >nul 2>nul
if not errorlevel 1 set "PY=python"
if not defined PY (
  py -3 -c "import sys" >nul 2>nul
  if not errorlevel 1 set "PY=py -3"
)
if not defined PY (
  echo Python is not installed. Installing Python with winget...
  winget install -e --id Python.Python.3.13 --accept-source-agreements --accept-package-agreements
  echo Close this window and run this bat file again. If python is still not found, restart the PC.
  pause
  exit /b 1
)
%PY% -c "import pandas, numpy, scipy, matplotlib" >nul 2>nul
if errorlevel 1 (
  echo Installing the Python packages for the analysis...
  %PY% -m pip install --user pandas numpy scipy matplotlib
  if errorlevel 1 (
    echo Installation failed. Run: %PY% -m pip install --user pandas numpy scipy matplotlib
    pause
    exit /b 1
  )
)
%PY% "%~dp0analyze_surveys.py" "%~dp0.." --open
pause
