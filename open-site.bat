@echo off
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel% neq 0 (
  where py >nul 2>nul
  if %errorlevel% neq 0 (
    echo Python was not found. Install it, or open index.html directly.
    pause
    exit /b 1
  )
  start "" /min cmd /c "py -m http.server 8000"
) else (
  start "" /min cmd /c "python -m http.server 8000"
)

timeout /t 2 >nul
start "" "http://localhost:8000"
exit
