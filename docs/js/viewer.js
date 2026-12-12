// Visionneuse d'une carte : card.html?c=<dossier dans cards/>
// Mode AR (MindAR suit l'image de la carte) ou mode aperçu sans caméra.
import * as THREE from 'three';
import { createChromaMaterial } from './chroma.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const hint = $('hint');
const bar = $('bar');
const startScreen = $('start');
const goButton = $('go');
const noCamButton = $('nocam');

const params = new URLSearchParams(location.search);
const requested = params.get('c') || 'living';
const cardId = /^[a-z0-9_-]+$/i.test(requested) ? requested : 'living';
const base = `./cards/${cardId}/`;

function showHint(text) {
  hint.textContent = text;
  hint.hidden = !text;
}

function isHttpUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url, location.href).protocol);
  } catch {
    return false;
  }
}

// --- Contenu 3D commun aux deux modes -------------------------------------
// Unités : largeur de la carte = 1, origine au centre, y vers le haut.
function buildContent(card) {
  const group = new THREE.Group();
  const buttons = [];
  let video = null;

  if (card.video) {
    video = document.createElement('video');
    video.src = base + card.video.src;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'auto';
    video.loop = Boolean(card.video.loop);
    video.crossOrigin = 'anonymous';

    const texture = new THREE.VideoTexture(video);
    const width = card.video.width ?? 1;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(width, width / (card.video.aspect ?? 16 / 9)),
      createChromaMaterial(texture, card.video.chroma),
    );
    plane.position.set(card.video.x ?? 0, card.video.y ?? 0, 0.01);
    plane.renderOrder = 1;
    group.add(plane);
  }

  const loader = new THREE.TextureLoader();
  for (const link of card.links ?? []) {
    if (!link.icon || !isHttpUrl(link.url)) continue;
    const map = loader.load(base + link.icon);
    map.colorSpace = THREE.SRGBColorSpace;
    const size = link.size ?? 0.14;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
    mesh.position.set(link.x ?? 0, link.y ?? 0, 0.02);
    mesh.renderOrder = 2;
    mesh.userData.url = link.url;
    group.add(mesh);
    buttons.push(mesh);
  }

  return { group, video, buttons };
}

function buildLinkBar(card, video) {
  bar.replaceChildren();
  for (const link of card.links ?? []) {
    if (!isHttpUrl(link.url)) continue;
    const a = document.createElement('a');
    a.className = 'btn';
    a.href = link.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = link.label ?? link.url;
    bar.append(a);
  }
  if (video) {
    const sound = document.createElement('button');
    const refresh = () => { sound.textContent = video.muted ? 'Activer le son' : 'Couper le son'; };
    sound.addEventListener('click', () => { video.muted = !video.muted; refresh(); });
    video.addEventListener('volumechange', refresh);
    refresh();
    bar.append(sound);
  }
  bar.hidden = bar.childElementCount === 0;
}

// Lecture avec repli en muet si le navigateur refuse le son.
async function playVideo(video) {
  if (!video) return;
  if (video.ended) video.currentTime = 0;
  try {
    await video.play();
  } catch {
    video.muted = true;
    try { await video.play(); } catch { /* lecture impossible : on garde l'image fixe */ }
  }
}

// Toucher une icône 3D ouvre son lien.
function enableTaps(canvas, camera, buttons, isActive) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  canvas.addEventListener('click', (event) => {
    if (!isActive()) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(buttons, false)[0];
    if (hit && !window.open(hit.object.userData.url, '_blank', 'noopener')) {
      location.href = hit.object.userData.url;
    }
  });
}

// --- Mode AR ----------------------------------------------------------------
async function startAR(card, content) {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({
    container: stage,
    imageTargetSrc: base + card.target,
    uiLoading: 'no',
    uiScanning: 'no',
    uiError: 'no',
  });
  const { renderer, scene, camera } = mindar;
  const anchor = mindar.addAnchor(0);
  anchor.group.add(content.group);

  let tracking = false;
  anchor.onTargetFound = () => {
    tracking = true;
    showHint('');
    playVideo(content.video);
  };
  anchor.onTargetLost = () => {
    tracking = false;
    showHint('Pointez la caméra vers la carte');
    content.video?.pause();
  };

  await mindar.start();
  enableTaps(renderer.domElement, camera, content.buttons, () => tracking);
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
  showHint('Pointez la caméra vers la carte');

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) content.video?.pause();
    else if (tracking) playVideo(content.video);
  });
}

// --- Mode aperçu (sans caméra) ---------------------------------------------
function startPreview(card, content) {
  const ratio = card.ratio ?? 1;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  stage.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);

  const image = new THREE.TextureLoader().load(base + card.image);
  image.colorSpace = THREE.SRGBColorSpace;
  const cardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, ratio),
    new THREE.MeshBasicMaterial({ map: image }),
  );
  scene.add(cardMesh, content.group);

  // Cadre assez large pour la carte et pour ce qui en dépasse (la vidéo).
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const fitHeight = (size.y * 1.25) / 2 / Math.tan(halfFov);
    const fitWidth = (size.x * 1.1) / 2 / Math.tan(halfFov) / camera.aspect;
    camera.position.set(center.x, center.y, Math.max(fitHeight, fitWidth));
    camera.lookAt(center.x, center.y, 0);
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  enableTaps(renderer.domElement, camera, content.buttons, () => true);
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
  playVideo(content.video);
  return { renderer, scene, camera };
}

// --- Démarrage --------------------------------------------------------------
async function main() {
  let card;
  try {
    const response = await fetch(base + 'card.json');
    if (!response.ok) throw new Error(String(response.status));
    card = await response.json();
  } catch {
    $('title').textContent = 'Carte introuvable';
    $('lead').textContent = `Aucune carte « ${cardId} » à cette adresse.`;
    goButton.hidden = true;
    return;
  }

  document.title = `${card.name} – carte augmentée`;
  $('title').textContent = card.name;
  if (card.image) {
    $('preview').src = base + card.image;
    $('preview').hidden = false;
  }

  const content = buildContent(card);
  buildLinkBar(card, content.video);

  const cameraAvailable = window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia);

  // Le premier appui « débloque » la vidéo pour la suite (exigence iOS/Android).
  const unlockVideo = () => {
    const { video } = content;
    if (!video) return;
    video.muted = false;
    video.play().then(() => video.pause()).catch(() => { video.muted = true; });
  };

  const preview = (message) => {
    startScreen.hidden = true;
    window.__viewer = startPreview(card, content);
    showHint(message ?? '');
  };

  noCamButton.hidden = false;
  noCamButton.addEventListener('click', () => { unlockVideo(); preview(); });

  if (!cameraAvailable) {
    $('lead').textContent = 'La caméra n’est pas disponible dans ce navigateur.';
    goButton.textContent = 'Voir la carte';
    noCamButton.hidden = true;
    goButton.addEventListener('click', () => { unlockVideo(); preview(); });
  } else {
    goButton.textContent = 'Démarrer la caméra';
    goButton.addEventListener('click', async () => {
      unlockVideo();
      goButton.disabled = true;
      goButton.textContent = 'Démarrage…';
      try {
        await startAR(card, content);
        startScreen.hidden = true;
      } catch (error) {
        console.warn('AR indisponible', error);
        preview('Caméra indisponible : aperçu sans réalité augmentée');
      }
    });
  }
  goButton.disabled = false;

  if (params.has('preview')) preview();
}

main();
