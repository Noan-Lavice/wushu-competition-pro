#!/usr/bin/env bash
# Essai de l'application sur un simulateur iPhone (intégration continue) :
# installation, lancement, capture d'écran.
set -euo pipefail
APP="$1"
OUT="$2"
BUNDLE=com.wushucompetitionpro.officiels
mkdir -p "$OUT"
exec > >(tee "$OUT/smoke-ios.log") 2>&1

DEVICE=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
data = json.load(sys.stdin)["devices"]
for runtime in sorted(data, reverse=True):
    if "iOS" not in runtime:
        continue
    for d in data[runtime]:
        if d["name"].startswith("iPhone"):
            print(d["udid"]); sys.exit(0)
sys.exit(1)')
echo "Simulateur : $DEVICE"
xcrun simctl boot "$DEVICE" || true
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$APP"
xcrun simctl launch "$DEVICE" "$BUNDLE"
sleep 40
xcrun simctl io "$DEVICE" screenshot "$OUT/capture-ios.png"
if ! xcrun simctl spawn "$DEVICE" launchctl list | grep -q "$BUNDLE"; then
  echo "L'application ne tourne plus après son lancement (plantage ?)."
  xcrun simctl spawn "$DEVICE" log show --last 2m --predicate "process == \"WushuCompetitionPro\"" | tail -60 || true
  exit 1
fi
echo "Application lancée sur le simulateur."
