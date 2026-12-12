# Bibliothèques embarquées

- MindAR 1.2.5 (MIT) : `mindar-image-three.prod.js`, `mindar-image.prod.js`, `controller-mGt1s8dJ.js`, `ui-fBadYuor.js`
- Three.js 0.160.0 (MIT) : `three.module.min.js`, `CSS3DRenderer.js`, `three-addons/`

## Modifications de MindAR

Dans `controller-mGt1s8dJ.js`, méthode `_computeMatching` du suivi :

1. Le programme GPU était mis en cache une seule fois, avec les dimensions de la
   première cible. Avec des cartes verticales et horizontales dans le même fichier
   `.mind`, les points hors du format de la première carte étaient ignorés et les
   cartes horizontales n'étaient jamais suivies. Le cache dépend maintenant du format.
2. La variance est bornée à zéro : sur un aplat uni, l'arrondi pouvait la rendre
   négative et produire des `NaN`.

À reporter en cas de mise à jour de MindAR.
