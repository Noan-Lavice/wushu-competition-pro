#!/usr/bin/env bash
# Essai de l'APK sur un émulateur Android (intégration continue) :
# installation, lancement, capture d'écran et contrôle de l'écran affiché.
set -euo pipefail
APK="$1"
OUT="$2"
PACKAGE=com.wushucompetitionpro.officiels
mkdir -p "$OUT"
exec > >(tee "$OUT/smoke-android.log") 2>&1

adb wait-for-device
adb install -r "$APK"
adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1
# Premier lancement : ouverture de la base SQLite locale, puis écran d'appairage.
for i in $(seq 1 30); do
  sleep 3
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
  adb shell cat /sdcard/ui.xml > "$OUT/android-ecran.xml" 2>/dev/null || true
  if grep -q "Nom de l" "$OUT/android-ecran.xml"; then
    break
  fi
done
adb exec-out screencap -p > "$OUT/capture-android.png"
adb logcat -d -t 400 > "$OUT/android-logcat.txt" || true

if ! adb shell pidof "$PACKAGE" > /dev/null; then
  echo "L'application ne tourne plus après son lancement (plantage ?)."
  grep -E "FATAL|AndroidRuntime|ReactNativeJS" "$OUT/android-logcat.txt" | tail -40 || true
  exit 1
fi
if grep -q "\[wcp\] Démarrage impossible" "$OUT/android-logcat.txt"; then
  echo "L'application affiche « Démarrage impossible »."
  grep "\[wcp\]" "$OUT/android-logcat.txt" | tail -5
  exit 1
fi
if ! grep -q "Nom de l" "$OUT/android-ecran.xml"; then
  echo "L'écran d'appairage n'est pas apparu."
  grep -E "ReactNativeJS|FATAL" "$OUT/android-logcat.txt" | tail -40 || true
  exit 1
fi
echo "APK installé et lancé : écran d'appairage affiché."
