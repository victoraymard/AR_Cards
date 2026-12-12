# AR_Cards
### Cartes de visite en réalité augmentée

Voici une courte vidéo illustrant l'application d'origine :<br>
[![SC2 Video](https://img.youtube.com/vi/V9O4jtTvWyM/0.jpg)](https://youtu.be/V9O4jtTvWyM)

Le projet existe en deux versions :

- **Version web** (`docs/`) : la carte s'anime directement dans le navigateur du téléphone, sans application à installer. On y arrive par un QR code ou une puce NFC.
- **Version Unity + Vuforia** (`Assets/`) : l'application mobile d'origine, conservée comme source des visuels et des vidéos.

## Version web

Suivi d'image avec [MindAR](https://github.com/hiukim/mind-ar-js) 1.2.5 et Three.js 0.160 (copies locales dans `docs/vendor/`, aucun build nécessaire). La vidéo sur fond vert est incrustée par un shader repris de `Assets/ar_living/GreenScreenReplacer.shader`.

```
docs/
  card.html            visionneuse : card.html?c=<carte>
  js/viewer.js         mode AR + aperçu sans caméra
  js/chroma.js         incrustation fond vert
  cards/living/        une carte = un dossier (card.json, target.mind, vidéo, icônes)
  qr/living.svg        QR code de l'adresse publique
  tools/compile.html   compile un visuel en cible MindAR
tools/
  dev-server.mjs       serveur local
  make_qr.py           générateur de QR code
```

### Essayer en local

```bash
node tools/dev-server.mjs
```

Puis ouvrir `http://localhost:8123/card.html?c=living`. Ajouter `&preview` pour l'aperçu sans caméra. Sur téléphone, la caméra exige une adresse HTTPS : tester sur la version publiée.

### Publier

GitHub → Settings → Pages → branche `master`, dossier `/docs`. La carte est alors à l'adresse
`https://victoraymard.github.io/AR_Cards/card.html?c=living`.

### QR code et puce NFC

Les deux ne contiennent que l'adresse de la carte.

- QR code : `docs/qr/living.svg`. Pour une autre adresse :
  ```bash
  python3 tools/make_qr.py "https://exemple.fr/card.html?c=living" docs/qr/living.svg
  ```
- NFC : écrire un enregistrement « URL » avec la même adresse sur une puce NTAG213/215, avec une application comme NFC Tools.

Si le QR code est imprimé sur la face suivie par la caméra, recompiler la cible à partir du visuel final.

### Ajouter une carte

1. Créer `docs/cards/<nom>/` avec le visuel `target.jpg`, la vidéo et les icônes.
2. Compiler la cible : ouvrir `http://localhost:8123/tools/compile.html?c=<nom>` (écrit `target.mind` dans le dossier).
3. Copier `docs/cards/living/card.json` et l'adapter. Les positions sont exprimées en largeurs de carte, origine au centre, `y` vers le haut.
4. Vérifier le placement avec `card.html?c=<nom>&preview`, puis générer le QR code.
