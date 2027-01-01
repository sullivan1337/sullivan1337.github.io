@echo off
title StudioCut Local FFmpeg Bridge (Windows)
cd /d "%~dp0"

where py >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    py -3 ffmpeg-bridge.py
    goto :end
)

where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    python ffmpeg-bridge.py
    goto :end
)

echo.
echo [!] Python 3 was not found on PATH.
echo     Install Python 3 from https://www.python.org/downloads/ or via:
echo     winget install Python.Python.3.12
echo.

:end
pause
