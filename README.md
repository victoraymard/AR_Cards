# AR_Cards
### Cartes de visite en réalité augmentée

Voici une courte vidéo illustrant l'application d'origine :<br>
[![SC2 Video](https://img.youtube.com/vi/V9O4jtTvWyM/0.jpg)](https://youtu.be/V9O4jtTvWyM)

Le projet existe en deux versions :

- **Version web** (`docs/`) : la carte s'anime directement dans le navigateur du téléphone, sans application à installer. On y arrive par un QR code ou une puce NFC.
- **Version Unity + Vuforia** (`Assets/`) : l'application mobile d'origine, conservée comme source des visuels et des vidéos.

## Version web

Suivi d'image avec [MindAR](https://github.com/hiukim/mind-ar-js) 1.2.5 et Three.js 0.160 (copies locales dans `docs/vendor/`, aucun build nécessaire). La vidéo sur fond vert est incrustée par un shader repris de `Assets/ar_living/GreenScreenReplacer.shader`.

La caméra s'ouvre dès l'arrivée sur la page (le navigateur demande l'autorisation).

| Adresse | Effet |
| --- | --- |
| `card.html` | reconnaît toutes les cartes |
| `card.html?c=living` | ne suit que cette carte (démarrage plus rapide) |
| `card.html?c=living&preview` | affiche la carte sans caméra |

| Carte | Contenu |
| --- | --- |
| `living` | portrait animé, boutons LinkedIn et site |
| `holo1` | hologramme assis sur un tabouret 3D |
| `holo2` | boutons sur les icônes imprimées |
| `3d` | tête en 3D, vidéo et textes |
| `cdv4` | vidéo, boutons LinkedIn et site |

```
docs/
  card.html            visionneuse
  js/viewer.js         caméra, suivi, touchers, son, aperçu
  js/content.js        construit une carte depuis son card.json
  js/chroma.js         incrustation fond vert
  cards/index.json     liste des cartes et adresses des liens (LinkedIn, site)
  cards/all.mind       cible MindAR de toutes les cartes
  cards/<carte>/       card.json, target.jpg, target.mind, vidéos, modèles
  qr/                  un QR code par carte, et all.svg pour la page générale
  tools/compile.html   compile les visuels en cibles MindAR
tools/
  dev-server.mjs       serveur local
  make_qr.py           générateur de QR code
  obj_to_glb.py        convertit un modèle OBJ en GLB léger
```

### Essayer en local

```bash
node tools/dev-server.mjs
```

Puis ouvrir `http://localhost:8123/card.html`. Sur téléphone, la caméra exige une adresse HTTPS : tester sur la version publiée.

### Publier

GitHub Pages sert le dossier `/docs` de la branche `master` : `https://victoraymard.github.io/AR_Cards/`.

### QR code et puce NFC

Les deux ne contiennent que l'adresse de la carte.

- QR code : `docs/qr/<carte>.svg`. Pour une autre adresse :
  ```bash
  python3 tools/make_qr.py "https://exemple.fr/card.html?c=living" docs/qr/living.svg
  ```
- NFC : écrire un enregistrement « URL » avec la même adresse sur une puce NTAG213/215, avec une application comme NFC Tools.

Si le QR code est imprimé sur la face suivie par la caméra, recompiler la cible à partir du visuel final.

### Changer un lien

Modifier l'adresse dans `docs/cards/index.json` : toutes les cartes l'utilisent.

### Ajouter une carte

1. Créer `docs/cards/<nom>/` avec le visuel `target.jpg` et les médias, et un `card.json` copié d'une autre carte. Les positions sont exprimées en largeurs de carte, origine au centre, `y` vers le haut.
2. Ajouter `<nom>` à la fin de la liste dans `docs/cards/index.json`.
3. Vérifier le placement avec `card.html?c=<nom>&preview`.
4. Compiler les cibles, serveur local lancé : ouvrir `tools/compile.html?c=<nom>`, puis `tools/compile.html?all`. L'ordre des cartes dans `index.json` doit rester celui de la compilation de `all.mind`.
5. Générer le QR code.
