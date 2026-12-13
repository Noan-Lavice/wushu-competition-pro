"""Contrôle grossier d'une capture d'écran de l'application (intégration continue).

Au premier lancement, l'application doit afficher l'écran d'appairage, dont le
bouton principal est ambre (#f59e0b). L'écran « Démarrage impossible » n'a pas
d'ambre mais un bandeau rouge. Les teintes sont testées par plages : les
captures du simulateur iOS peuvent être en Display P3.

Usage : python ci-screen-check.py capture.png
"""
import sys

from PIL import Image

image = Image.open(sys.argv[1]).convert('RGB')
image.thumbnail((480, 1040))
data = image.tobytes()
total = len(data) // 3
amber = red = 0
for i in range(0, len(data), 3):
    r, g, b = data[i], data[i + 1], data[i + 2]
    if r > 200 and 120 < g < 195 and b < 100:
        amber += 1
    elif r > 170 and g < 90 and b < 90:
        red += 1
print(f"Capture : ambre (bouton principal) {amber / total:.2%}, rouge (erreur) {red / total:.2%}")
if amber / total < 0.005:
    print("Écran d'appairage non reconnu sur la capture.")
    sys.exit(1)
print("Écran d'appairage reconnu sur la capture.")
