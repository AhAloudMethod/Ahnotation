@echo off
where python >nul 2>nul
if errorlevel 1 (
  echo Python is not installed.
  pause
  exit /b 1
)
if "%~1"=="" (
  echo Drag and drop the experiment folder onto this file.
  pause
  exit /b 1
)
python "%~dp0analyze_surveys.py" "%~1"
pause
