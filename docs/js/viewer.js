// Visionneuse des cartes. La caméra s'ouvre dès l'arrivée sur la page.
//   card.html               reconnaît toutes les cartes de cards/index.json
//   card.html?c=living      ne suit que la carte cards/living/
//   ...&preview             affiche la carte sans caméra
import * as THREE from 'three';
import { buildCard, isHttpUrl } from './content.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const params = new URLSearchParams(location.search);
const only = params.get('c');

let muted = false; // choix de l'utilisateur, ou lecture avec son refusée
let mutedByBrowser = false;
let current = null; // carte affichée

function showHint(text) {
  $('hint').textContent = text;
  $('hint').hidden = !text;
}

async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} : ${response.status}`);
  return response.json();
}

// --- Vidéo et son -----------------------------------------------------------
async function play(card) {
  for (const video of card.videos) {
    if (video.ended) video.currentTime = 0;
    video.muted = muted;
    try {
      await video.play();
    } catch (error) {
      // AbortError : pause() arrivé entre-temps (carte perdue), rien à corriger.
      if (error.name !== 'NotAllowedError') continue;
      // Pas encore de geste sur la page : lecture muette, son au premier toucher.
      muted = mutedByBrowser = true;
      video.muted = true;
      await video.play().catch(() => {});
    }
  }
  refreshSound();
}

const pause = (card) => card?.videos.forEach((video) => video.pause());

function setMuted(value) {
  muted = value;
  mutedByBrowser = false;
  current?.videos.forEach((video) => {
    video.muted = value;
    if (!value && video.paused && !video.ended) video.play().catch(() => {});
  });
  refreshSound();
}

function refreshSound() {
  const button = $('sound');
  button.hidden = !current?.hasSound;
  button.textContent = muted ? 'Activer le son' : 'Couper le son';
}

// --- Barre de boutons -------------------------------------------------------
function showCard(card) {
  current = card;
  $('links').replaceChildren(...card.links.map((link) => {
    const a = document.createElement('a');
    a.className = 'btn';
    a.href = link.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = link.label;
    return a;
  }));
  $('bar').hidden = false;
  refreshSound();
}

function openLink(url) {
  if (!isHttpUrl(url)) return;
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.click();
}

// Les touchers sont écoutés sur #stage et non sur le canvas : MindAR pose un
// calque CSS3D transparent par-dessus, qui les intercepterait.
let tapContext = null;
const raycaster = new THREE.Raycaster();
stage.addEventListener('click', (event) => {
  const card = tapContext?.card();
  if (card) {
    const rect = stage.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    ), tapContext.camera);
    const hit = raycaster.intersectObjects(card.buttons, false)[0];
    if (hit) return openLink(hit.object.userData.url);
  }
  if (mutedByBrowser) setMuted(false);
});

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8888aa, 2.2));
  const sun = new THREE.DirectionalLight(0xfff4d6, 1.8);
  sun.position.set(0.5, 1, 2);
  scene.add(sun);
}

// --- Réalité augmentée --------------------------------------------------------
async function startAR(ids, shared) {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({
    container: stage,
    imageTargetSrc: only ? `./cards/${only}/target.mind` : './cards/all.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no',
  });
  const { renderer, scene, camera } = mindar;
  addLights(scene);

  let visible = null;
  const scanning = ids.length > 1 ? 'Pointez la caméra vers une carte' : 'Pointez la caméra vers la carte';

  ids.forEach((id, index) => {
    const anchor = mindar.addAnchor(index);
    let loading = null; // contenu chargé à la première détection
    const load = () => (loading ??= buildCard(id, shared).then((card) => {
      anchor.group.add(card.group);
      return card;
    }));
    if (ids.length === 1) load().catch(() => {});

    anchor.onTargetFound = async () => {
      visible = id;
      showHint('');
      try {
        const card = await load();
        if (visible !== id) return;
        if (current !== card) showCard(card);
        play(card);
      } catch (error) {
        console.warn(error);
        loading = null;
        showHint('Contenu de la carte indisponible');
      }
    };
    anchor.onTargetLost = () => {
      loading?.then(pause, () => {});
      if (visible !== id) return;
      visible = null;
      showHint(scanning);
    };
  });

  try {
    await mindar.start();
  } catch (error) {
    mindar.video?.srcObject?.getTracks().forEach((track) => track.stop());
    mindar.video = null; // sinon MindAR plante au prochain redimensionnement
    throw error;
  }
  tapContext = { camera, card: () => (visible && current?.id === visible ? current : null) };
  renderer.setAnimationLoop((time) => {
    current?.update(time);
    renderer.render(scene, camera);
  });
  if (!visible) showHint(scanning);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause(current);
    else if (visible && current?.id === visible) play(current);
  });
}

// --- Sans caméra --------------------------------------------------------------
async function startPreview(id, shared) {
  const card = await buildCard(id, shared);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  stage.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  addLights(scene);
  const image = new THREE.TextureLoader().load(`./cards/${id}/target.jpg`);
  image.colorSpace = THREE.SRGBColorSpace;
  scene.add(new THREE.Mesh(
    new THREE.PlaneGeometry(1, card.ratio),
    new THREE.MeshBasicMaterial({ map: image }),
  ), card.group);

  // Cadre la carte et ce qui en dépasse en hauteur ; les bords transparents
  // des vidéos peuvent sortir de l'écran sur les côtés.
  const box = new THREE.Box3().setFromObject(scene);
  const height = box.max.y - box.min.y;
  const centerY = (box.max.y + box.min.y) / 2;
  const resize = () => {
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    camera.aspect = stage.clientWidth / stage.clientHeight;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max((height * 1.3) / 2 / tan, 1.15 / 2 / tan / camera.aspect);
    camera.position.set(0, centerY, distance);
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  tapContext = { camera, card: () => card };
  showCard(card);
  renderer.setAnimationLoop((time) => {
    card.update(time);
    renderer.render(scene, camera);
  });
  play(card);
}

async function showFallback(ids, shared) {
  tapContext = null;
  stage.replaceChildren();
  $('retry').hidden = false;
  $('bar').hidden = false;
  if (ids.length === 1) return startPreview(ids[0], shared);

  $('gallery').replaceChildren(...ids.map((id) => {
    const a = document.createElement('a');
    a.href = `?c=${encodeURIComponent(id)}&preview`;
    const img = document.createElement('img');
    img.src = `./cards/${id}/target.jpg`;
    img.alt = `Carte ${id}`;
    a.append(img);
    return a;
  }));
  $('gallery').hidden = false;
}

// --- Démarrage ----------------------------------------------------------------
async function main() {
  $('sound').addEventListener('click', () => setMuted(!muted));
  $('retry').addEventListener('click', () => {
    params.delete('preview');
    const query = params.toString();
    location.href = location.pathname + (query ? `?${query}` : '');
  });

  let shared;
  try {
    shared = await loadJson('./cards/index.json');
  } catch (error) {
    console.warn(error);
    return showHint('Chargement impossible, vérifiez votre connexion');
  }
  if (only && !shared.cards.includes(only)) return showHint('Aucune carte à cette adresse');
  const ids = only ? [only] : shared.cards;

  if (params.has('preview')) {
    showHint('');
    return showFallback(ids, shared);
  }

  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    showHint('Ouvrez cette page dans Safari ou Chrome pour utiliser la caméra');
    return showFallback(ids, shared);
  }
  showHint('Ouverture de la caméra…');
  try {
    await startAR(ids, shared);
  } catch (error) {
    console.warn('AR indisponible', error);
    showHint('Caméra indisponible : autorisez-la puis réessayez');
    await showFallback(ids, shared);
  }
}

main().catch((error) => {
  console.error(error);
  showHint('Cette carte n’a pas pu être affichée');
});
