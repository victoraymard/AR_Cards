// Construit le contenu 3D d'une carte à partir de cards/<id>/card.json.
// Unités : largeur de la carte = 1, origine au centre, x à droite, y vers le
// haut de la carte, z vers le spectateur.
import * as THREE from 'three';
import { createChromaMaterial } from './chroma.js';

export function isHttpUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

function place(object, item) {
  object.position.fromArray(item.position ?? [0, 0, 0]);
  if (item.quaternion) object.quaternion.fromArray(item.quaternion);
  if (item.rotateX) object.rotation.x = THREE.MathUtils.degToRad(item.rotateX);
  if (Array.isArray(item.scale)) object.scale.fromArray(item.scale);
  return object;
}

function loadTexture(url) {
  const texture = new THREE.TextureLoader().load(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const builders = {
  video(item, card, base) {
    const video = document.createElement('video');
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    video.loop = Boolean(item.loop);
    video.src = base + item.src;
    card.videos.push(video);
    const texture = new THREE.VideoTexture(video);
    let material;
    if (item.chroma) {
      material = createChromaMaterial(texture, item.chroma);
    } else {
      texture.colorSpace = THREE.SRGBColorSpace;
      material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
    }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(item.width, item.width / item.aspect), material);
    mesh.renderOrder = 1;
    return mesh;
  },

  // Icône, ou halo animé si la carte imprimée porte déjà l'icône.
  link(item, card, base, shared) {
    const link = shared.links[item.link];
    if (!link || !isHttpUrl(link.url)) return null;
    const { size } = item;
    const group = new THREE.Group();
    const visual = item.icon
      ? new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({ map: loadTexture(base + item.icon), transparent: true, depthWrite: false }),
      )
      : new THREE.Mesh(
        new THREE.RingGeometry(size * 0.45, size * 0.52, 48),
        new THREE.MeshBasicMaterial({ color: 0x7b5cf0, transparent: true, depthWrite: false }),
      );
    visual.renderOrder = 2;
    card.pulses.push(visual);
    // Zone de toucher invisible, plus large que l'icône.
    const touch = new THREE.Mesh(
      new THREE.CircleGeometry(size * 0.75, 24),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    touch.userData.url = link.url;
    card.buttons.push(touch);
    group.add(visual, touch);
    return group;
  },

  async model(item, card, base) {
    const { GLTFLoader } = await import('../vendor/three-addons/loaders/GLTFLoader.js');
    const holder = new THREE.Group();
    holder.add((await new GLTFLoader().loadAsync(base + item.src)).scene);
    return holder;
  },

  box: (item) => new THREE.Mesh(
    new THREE.BoxGeometry(...item.size),
    new THREE.MeshStandardMaterial({ color: item.color, roughness: 1 }),
  ),

  cylinder: (item) => new THREE.Mesh(
    new THREE.CylinderGeometry(item.radius, item.radius, item.height, 48),
    new THREE.MeshStandardMaterial({ color: item.color, roughness: 1 }),
  ),

  disc: (item) => new THREE.Mesh(
    new THREE.CircleGeometry(item.radius, 64),
    new THREE.MeshBasicMaterial({ color: item.color }),
  ),

  text(item) {
    const px = 96;
    const font = `600 ${px * 0.6}px system-ui, -apple-system, sans-serif`;
    const canvas = document.createElement('canvas');
    let ctx = canvas.getContext('2d');
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(item.text).width + px);
    canvas.height = px;
    ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(20, 18, 43, .82)';
    ctx.beginPath();
    ctx.arc(px / 2, px / 2, px / 2, Math.PI / 2, -Math.PI / 2);
    ctx.arc(canvas.width - px / 2, px / 2, px / 2, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.font = font;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text, canvas.width / 2, px / 2);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry((item.height * canvas.width) / px, item.height),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.renderOrder = 2;
    return mesh;
  },
};

export async function buildCard(id, shared) {
  const base = `./cards/${id}/`;
  const response = await fetch(`${base}card.json`);
  if (!response.ok) throw new Error(`Carte ${id} : ${response.status}`);
  const data = await response.json();

  const card = {
    id,
    ratio: data.ratio,
    group: new THREE.Group(),
    videos: [],
    buttons: [],
    pulses: [],
    hasSound: data.items.some((item) => item.type === 'video' && !item.silent),
    links: (data.links ?? []).map((key) => shared.links[key]).filter((link) => link && isHttpUrl(link.url)),
    update(time) {
      const scale = 1 + 0.06 * Math.sin(time / 300);
      for (const mesh of card.pulses) mesh.scale.setScalar(scale);
    },
  };
  const objects = await Promise.all(data.items.map(async (item) => {
    const object = await builders[item.type]?.(item, card, base, shared);
    return object && place(object, item);
  }));
  card.group.add(...objects.filter(Boolean));
  return card;
}
