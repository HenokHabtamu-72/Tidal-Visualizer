#!/bin/bash
# Installs TIDAL for your user account: the VST3 (Ableton Live, FL Studio) and the
# Audio Unit (Logic Pro, GarageBand). Double-click it, or run it in Terminal.

cd "$(dirname "$0")" || exit 1

VST3="$HOME/Library/Audio/Plug-Ins/VST3"
AU="$HOME/Library/Audio/Plug-Ins/Components"
mkdir -p "$VST3" "$AU"

rm -rf "$VST3/TIDAL.vst3" "$AU/TIDAL.component"
cp -R "TIDAL.vst3" "$VST3/" || exit 1
cp -R "TIDAL.component" "$AU/" || exit 1

# Downloaded files are quarantined by macOS; plug-ins have to be cleared to load.
xattr -dr com.apple.quarantine "$VST3/TIDAL.vst3" "$AU/TIDAL.component" 2>/dev/null

# Make the system notice the new Audio Unit right away.
killall -9 AudioComponentRegistrar 2>/dev/null

echo ""
echo "TIDAL is installed:"
echo "  $VST3/TIDAL.vst3"
echo "  $AU/TIDAL.component"
echo ""
echo "Restart your DAW to use it."
