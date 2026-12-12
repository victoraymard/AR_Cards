// Incrustation fond vert : portage de Assets/ar_living/GreenScreenReplacer.shader.
// Même distance en Cr/Cb et même smoothstep, mais on sort de l'alpha au lieu
// de mélanger avec un GrabPass : c'est l'image caméra derrière le canvas qui apparaît.
import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 keyColor;
  uniform float sensitivity;
  uniform float smoothing;
  uniform float despill;
  varying vec2 vUv;

  vec2 crcb(vec3 c) {
    float y = 0.2989 * c.r + 0.5866 * c.g + 0.1145 * c.b;
    return vec2(0.7132 * (c.r - y), 0.5647 * (c.b - y));
  }

  void main() {
    vec3 col = texture2D(map, vUv).rgb;
    float alpha = smoothstep(sensitivity, sensitivity + smoothing,
                             distance(crcb(col), crcb(keyColor)));
    // Retire le reflet vert qui reste sur les contours (cheveux, épaules).
    float spill = col.g - max(col.r, col.b);
    if (spill > 0.0) col.g -= spill * despill;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createChromaMaterial(texture, chroma = {}) {
  // Texture laissée sans espace colorimétrique : on compare et on affiche
  // les valeurs sRGB telles quelles, comme le faisait le shader Unity.
  texture.colorSpace = THREE.NoColorSpace;
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: texture },
      keyColor: { value: new THREE.Color().setStyle(chroma.key ?? '#00ff00', THREE.NoColorSpace) },
      sensitivity: { value: chroma.sensitivity ?? 0.03 },
      smoothing: { value: chroma.smooth ?? 0.3 },
      despill: { value: chroma.despill ?? 0.8 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
