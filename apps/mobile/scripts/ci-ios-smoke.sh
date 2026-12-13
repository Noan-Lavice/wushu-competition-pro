#!/usr/bin/env bash
# Essai de l'application sur un simulateur iPhone (intégration continue) :
# installation, lancement, capture d'écran, puis contrôles :
#  - l'écran d'appairage est reconnu sur la capture (ci-screen-check.py) ;
#  - le journal du système ne contient pas « [wcp] Démarrage impossible »
#    (en version « release », React Native n'y écrit que les erreurs).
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
echo "Droits (entitlements) de l'application :"
codesign -d --entitlements - "$APP" 2>&1 || echo "(aucune signature)"
echo "Droits simulés (section __entitlements, trousseau compris) :"
strings -a "$APP/WushuCompetitionPro" | grep -E "application-identifier|keychain-access-groups|get-task-allow" | head -5 || echo "(aucun)"
xcrun simctl install "$DEVICE" "$APP"
START=$(date '+%Y-%m-%d %H:%M:%S')
xcrun simctl launch "$DEVICE" "$BUNDLE"
sleep 40
xcrun simctl io "$DEVICE" screenshot "$OUT/capture-ios.png"
xcrun simctl spawn "$DEVICE" log show --info --debug --start "$START" --style compact \
  --predicate 'process == "WushuCompetitionPro"' > "$OUT/ios-journal.txt" 2>&1 || true
grep "\[wcp\]" "$OUT/ios-journal.txt" || true
if grep -q "\[wcp\] Démarrage impossible" "$OUT/ios-journal.txt"; then
  echo "L'application affiche « Démarrage impossible » (voir ci-dessus et capture-ios.png)."
  exit 1
fi
VENV="${RUNNER_TEMP:-/tmp}/wcp-venv"
python3 -m venv "$VENV" > /dev/null
"$VENV/bin/pip" install --quiet pillow
if ! "$VENV/bin/python" "$(dirname "$0")/ci-screen-check.py" "$OUT/capture-ios.png"; then
  tail -60 "$OUT/ios-journal.txt" || true
  exit 1
fi
if ! xcrun simctl spawn "$DEVICE" launchctl list | grep -q "$BUNDLE"; then
  echo "L'application ne tourne plus après son lancement (plantage ?)."
  xcrun simctl spawn "$DEVICE" log show --last 2m --predicate "process == \"WushuCompetitionPro\"" | tail -60 || true
  exit 1
fi
echo "Application lancée sur le simulateur."
