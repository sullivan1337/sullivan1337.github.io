#!/bin/bash
# Double-clickable macOS launcher for StudioCut Local FFmpeg Bridge
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if command -v python3 >/dev/null 2>&1; then
  python3 ffmpeg-bridge.py
else
  echo "[!] Python 3 not found. Install Xcode Command Line Tools or Homebrew Python:"
  echo "    xcode-select --install"
  read -r -p "Press Enter to exit..."
fi
