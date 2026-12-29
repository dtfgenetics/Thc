import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildLeafletSurface, sampleLeafletSurface } from './atlas-leaf-geometry.mjs?v=2';

import { buildBractSurface } from './atlas-flower-geometry.mjs?v=1';
import { loadPhotoTextures, applyPhotoTextures } from './atlas-photo-textures-v1.mjs?v=1';
import { createAtlasTapTracker } from './anatomy-explorer/atlas-tap-tracker.mjs?v=2';
import { createSpecimenController, decodeHashState, encodeHashState, explodedOffset, evidenceIdForHotspot } from './atlas-specimen-controller-v1.js?v=1';
import { createSectioning } from './atlas-sectioning-v1.js?v=1';
import { createAnnotationEngine } from './atlas-annotation-v1.js?v=1';
import { createMaterialLibrary } from './atlas-material-library-v1.js?v=1';
import { createMicroscopicScene, resolvePerfHook } from './atlas-microscopy-v1.js?v=1';
import { attachContextRecovery } from './atlas-context-recovery-v1.js?v=1';
import { buildSpecimenControls } from './atlas-specimen-ui-v1.js?v=1';
import { loadValidatedGlb } from './atlas-glb-loader-v1.js?v=1';
import { createPerfMonitor, perfRequested } from './atlas-perf-monitor-v1.js?v=1';

const HOTSPOT_URL = '/atlas/data/hotspots-v4.json';
const MODEL_MANIFEST_URL = '/atlas/models/model-manifest-v4.json';
const DEFAULT_MODEL_URL = '/atlas/models/cannabis-specimen-v1.glb';

export const PLANT_ATLAS_V4_VERSION = '4.5.0';

const DEFAULT_HOTSPOTS = [
  { id: 'root-system', label: 'Root system', detail: 'Primary, lateral & fine absorbing roots', route: '/atlas/root-system/', copy: 'Primary and lateral roots branch into fine absorbing roots that anchor the plant, acquire water and ions, respire, and interact with the rhizosphere.', anchors: [[0.5, 0.12, 0.5]], radius: 0.13, focus: 0.44 },
  { id: 'stem-vascular', label: 'Stem & vascular system', detail: 'Main stem, branches, xylem & phloem pathway', route: '/atlas/stem-vascular/', copy: 'The main stem and branches form a continuous vascular skeleton. Xylem moves water and minerals; phloem redistributes sugars and other assimilates among sources and sinks.', anchors: [[0.5, 0.38, 0.5], [0.5, 0.57, 0.5]], radius: 0.075, focus: 0.42 },
  { id: 'leaf-module', label: 'Fan leaves', detail: 'Serrated leaflets, petioles, blades & veins', route: '/atlas/leaf-module/', copy: 'Fan leaves are major photosynthetic organs. Their blades capture light while stomata regulate gas exchange and transpiration, and petioles connect each leaf to the vascular system.', anchors: [[0.28, 0.52, 0.5], [0.72, 0.55, 0.5], [0.31, 0.69, 0.52], [0.69, 0.72, 0.48]], radius: 0.12, focus: 0.39 },
  { id: 'flower-anatomy', label: 'Flowers & inflorescences', detail: 'Female floral clusters, bracts & sugar leaves', route: '/atlas/flower-anatomy/', copy: 'Female inflorescences contain densely packed floral structures, subtending bracts, sugar leaves, stigmas, and resinous surfaces that change substantially through maturation.', anchors: [[0.5, 0.89, 0.5], [0.35, 0.78, 0.51], [0.66, 0.79, 0.49]], radius: 0.09, focus: 0.29 },
  { id: 'trichomes-resin', label: 'Glandular trichomes', detail: 'Stalks and secretory gland heads', route: '/atlas/trichomes-resin/', copy: 'Glandular trichomes include stalks, secretory disc cells, and gland heads. Their form and density vary by tissue, developmental stage, genotype, and environmental conditions.', anchors: [[0.52, 0.91, 0.48]], radius: 0.04, focus: 0.16, priority: 30 },
];

function supportsWebGL() {
  try {
    const probe = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (probe.getContext('webgl2') || probe.getContext('webgl')));
  } catch {
    return false;
  }
}

async function loadJSON(url, fallback) {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn(`[Plant Atlas V4] Could not load ${url}; using embedded defaults.`, error);
    return fallback;
  }
}

async function loadHotspots() {
  const data = await loadJSON(HOTSPOT_URL, { hotspots: DEFAULT_HOTSPOTS });
  return Array.isArray(data?.hotspots) && data.hotspots.length >= 5 ? data.hotspots : DEFAULT_HOTSPOTS;
}

async function loadModelManifest() {
  return loadJSON(MODEL_MANIFEST_URL, {
    schemaVersion: 1,
    preferredModel: { enabled: false, url: DEFAULT_MODEL_URL, label: 'Production photoreal Cannabis specimen' },
    fallback: { mode: 'procedural-pbr', label: 'Built-in high-detail PBR botanical specimen' },
  });
}

function createSeededRandom(seed = 0x50c9a7) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function createCanvasTexture(draw, width = 256, height = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Grayscale relief is non-color data. These deterministic patterns suggest
// epidermal texture and longitudinal ridges, not measured microanatomy.
function createReliefTexture(kind, size) {
  const texture = createCanvasTexture((ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const u = (x + 0.5) / w, v = (y + 0.5) / h;
        const wave = (a, b, phase = 0) => Math.sin(2 * Math.PI * (a * u + b * v) + phase);
        // TubeGeometry uses longitudinal U and circumferential V.
        let relief;
        if (kind === 'stem') relief = 0.5 + 0.15 * wave(1, 12) + 0.035 * wave(9, 19);
        else if (kind === 'root') relief = 0.5 + 0.10 * wave(2, 8) + 0.065 * wave(7, 17) * wave(19, 5);
        else if (kind === 'leaf') relief = 0.5 + 0.045 * wave(15, 17) * wave(23, -11) + 0.10 * Math.exp(-Math.pow((u - 0.5) * 35, 2));
        else relief = 0.5 + 0.08 * wave(7, 13) * wave(11, -7) + 0.035 * wave(19, 23);
        const value = Math.round(255 * THREE.MathUtils.clamp(relief, 0, 1));
        const k = 4 * (y * w + x);
        image.data[k] = image.data[k + 1] = image.data[k + 2] = value;
        image.data[k + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }, size, size);
  texture.colorSpace = THREE.NoColorSpace;
  texture.name = 'AtlasRelief:' + kind;
  if (kind === 'leaf' || kind === 'flower') {
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  return texture;
}

// Tangent-space normal map from the relief height field: real light response
// on veins/ridges instead of bump alone. Same deterministic patterns.
function createNormalTexture(kind, size, strength = 2.2) {
  const height = (u, v) => {
    const wave = (a, b, phase = 0) => Math.sin(2 * Math.PI * (a * u + b * v) + phase);
    if (kind === 'stem') return 0.5 + 0.15 * wave(1, 12) + 0.035 * wave(9, 19);
    if (kind === 'root') return 0.5 + 0.10 * wave(2, 8) + 0.065 * wave(7, 17) * wave(19, 5);
    if (kind === 'leaf') return 0.5 + 0.045 * wave(15, 17) * wave(23, -11) + 0.10 * Math.exp(-Math.pow((u - 0.5) * 35, 2));
    return 0.5 + 0.08 * wave(7, 13) * wave(11, -7) + 0.035 * wave(19, 23);
  };
  const texture = createCanvasTexture((ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    const eps = 1 / size;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const u = (x + 0.5) / w, v = (y + 0.5) / h;
        const dx = (height(u + eps, v) - height(u - eps, v)) * strength;
        const dy = (height(u, v + eps) - height(u, v - eps)) * strength;
        const inv = 1 / Math.hypot(dx, dy, 1);
        const k = 4 * (y * w + x);
        image.data[k] = Math.round(255 * (0.5 - dx * inv * 0.5));
        image.data[k + 1] = Math.round(255 * (0.5 + dy * inv * 0.5));
        image.data[k + 2] = Math.round(255 * (0.5 + inv * 0.5));
        image.data[k + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }, size, size);
  texture.colorSpace = THREE.NoColorSpace;
  texture.name = 'AtlasNormal:' + kind;
  if (kind === 'leaf' || kind === 'flower') {
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  return texture;
}

// Grayscale roughness variation: waxy veins/sheen areas smoother, matte
// interveinal tissue rougher. Multiplies material.roughness (set to 1).
function createRoughnessTexture(kind, size, random) {
  const texture = createCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = kind === 'leaf' ? '#9e9e9e' : '#b4b4b4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i += 1) {
      const v = Math.floor(120 + random() * 90);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      const r = 1 + random() * 5;
      ctx.fillRect(random() * w, random() * h, r, r);
    }
    if (kind === 'leaf') {
      // Smoother (darker = less rough) midrib + lateral veins: waxy cuticle.
      ctx.strokeStyle = 'rgba(70,70,70,0.85)';
      ctx.lineWidth = Math.max(2, w * 0.012);
      ctx.beginPath(); ctx.moveTo(w * 0.5, h); ctx.lineTo(w * 0.5, 0); ctx.stroke();
      ctx.lineWidth = Math.max(1, w * 0.005);
      for (let i = 1; i <= 11; i += 1) {
        const t = i / 12, y = h * (1 - t), reach = w * 0.46 * Math.sin(Math.PI * Math.min(1, t * 1.08));
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(w * 0.5, y);
          ctx.quadraticCurveTo(w * 0.5 + side * reach * 0.55, y - h * 0.028, w * 0.5 + side * reach, y - h * 0.075);
          ctx.stroke();
        }
      }
    }
  }, size, size);
  texture.colorSpace = THREE.NoColorSpace;
  texture.name = 'AtlasRoughness:' + kind;
  if (kind === 'leaf' || kind === 'flower') {
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  return texture;
}

function buildProceduralTextures(isTouch) {
  const random = createSeededRandom(0x51eed);
  const colorSize = isTouch ? 256 : 1024;
  const detailScale = (colorSize / 256) ** 2;
  const leaf = createCanvasTexture((ctx, w, h) => {
    // Base (v=0, canvas bottom) deep green to a brighter apex, with darker
    // margins so each leaflet reads as a shaped blade, not a flat card.
    const gradient = ctx.createLinearGradient(0, h, 0, 0);
    gradient.addColorStop(0, '#12351d');
    gradient.addColorStop(0.45, '#256b31');
    gradient.addColorStop(1, '#4d9a45');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    const margin = ctx.createLinearGradient(0, 0, w, 0);
    margin.addColorStop(0, 'rgba(6,26,12,0.55)');
    margin.addColorStop(0.22, 'rgba(6,26,12,0)');
    margin.addColorStop(0.78, 'rgba(6,26,12,0)');
    margin.addColorStop(1, 'rgba(6,26,12,0.55)');
    ctx.fillStyle = margin;
    ctx.fillRect(0, 0, w, h);
    // Interveinal mottling: soft lighter/darker patches break up flat color.
    for (let i = 0; i < 90 * detailScale; i += 1) {
      const cx = random() * w, cy = random() * h, r = (0.04 + random() * 0.12) * w;
      const blotch = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      const light = random() > 0.45;
      blotch.addColorStop(0, light ? 'rgba(140,190,100,0.10)' : 'rgba(8,34,16,0.12)');
      blotch.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = blotch;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 0.13;
    for (let i = 0; i < 2600 * detailScale; i += 1) {
      const value = Math.floor(68 + random() * 92);
      ctx.fillStyle = `rgb(${Math.floor(value * 0.42)},${value},${Math.floor(value * 0.46)})`;
      const size = 0.45 + random() * 1.7;
      ctx.fillRect(random() * w, random() * h, size, size);
    }
    // Lateral veins angle from the midrib toward the serration teeth,
    // matching the modeled vein lines so texture and geometry agree.
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = '#b7d996';
    ctx.lineWidth = 1.4;
    for (let i = 1; i <= 11; i += 1) {
      const t = i / 12, y = h * (1 - t), reach = w * 0.46 * Math.sin(Math.PI * Math.min(1, t * 1.08));
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5, y);
        ctx.quadraticCurveTo(w * 0.5 + side * reach * 0.55, y - h * 0.028, w * 0.5 + side * reach, y - h * 0.075);
        ctx.stroke();
      }
    }
    // Fine secondary vein web between the lateral veins.
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#c4e2a4';
    ctx.lineWidth = Math.max(0.6, w * 0.0022);
    for (let i = 0; i < 260 * detailScale; i += 1) {
      const x = random() * w, y = random() * h;
      const drift = (x < w * 0.5 ? -1 : 1) * (0.02 + random() * 0.05) * w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + drift * 0.5, y - h * 0.02, x + drift, y - h * (0.03 + random() * 0.03));
      ctx.stroke();
    }
    // Tertiary vein web + epidermal cell noise: close-zoom surface life.
    ctx.globalAlpha = 0.09;
    ctx.strokeStyle = '#d8efba';
    ctx.lineWidth = Math.max(0.4, w * 0.0011);
    for (let i = 0; i < 700 * detailScale; i += 1) {
      const x = random() * w, y = random() * h;
      const drift = (x < w * 0.5 ? -1 : 1) * (0.008 + random() * 0.02) * w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + drift, y - h * (0.012 + random() * 0.02));
      ctx.stroke();
    }
    ctx.globalAlpha = 0.07;
    for (let i = 0; i < 5200 * detailScale; i += 1) {
      const value = Math.floor(90 + random() * 110);
      ctx.fillStyle = `rgb(${Math.floor(value * 0.45)},${value},${Math.floor(value * 0.5)})`;
      const size = 0.35 + random() * 0.9;
      ctx.fillRect(random() * w, random() * h, size, size);
    }
    // Vein shadow pass offset below the highlight pass: embossed relief.
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#0d2c15';
    ctx.lineWidth = Math.max(1.6, w * 0.004);
    for (let i = 1; i <= 11; i += 1) {
      const t = i / 12, y = h * (1 - t) + h * 0.006, reach = w * 0.46 * Math.sin(Math.PI * Math.min(1, t * 1.08));
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5, y);
        ctx.quadraticCurveTo(w * 0.5 + side * reach * 0.55, y - h * 0.028, w * 0.5 + side * reach, y - h * 0.075);
        ctx.stroke();
      }
    }
    // Tapered midrib: wide pale base narrowing to the apex, like a real blade.
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#d3e8b4';
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - w * 0.011, h);
    ctx.lineTo(w * 0.5 + w * 0.011, h);
    ctx.lineTo(w * 0.5 + w * 0.0016, 0);
    ctx.lineTo(w * 0.5 - w * 0.0016, 0);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }, colorSize, colorSize);
  const stem = createCanvasTexture((ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, w, 0);
    gradient.addColorStop(0, '#314f2d');
    gradient.addColorStop(0.5, '#768f5a');
    gradient.addColorStop(1, '#294329');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = '#d6cb98';
    for (let x = 10; x < w; x += 20 + random() * 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 9, h * 0.33, x - 7, h * 0.66, x + 4, h);
      ctx.stroke();
    }
    // Pale lenticel dashes scattered along the stem surface.
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#e6ddba';
    for (let i = 0; i < 420 * detailScale; i += 1) {
      ctx.fillRect(random() * w, random() * h, 2 + random() * 5, 1.2);
    }
    ctx.globalAlpha = 1;
  }, colorSize, colorSize);
  const root = createCanvasTexture((ctx, w, h) => {
    // TubeGeometry U runs along the root: older crown tissue is deeper tan,
    // tapering to pale growing tips so depth reads at a glance.
    const taper = ctx.createLinearGradient(0, 0, w, 0);
    taper.addColorStop(0, '#a98a64');
    taper.addColorStop(0.45, '#c8b496');
    taper.addColorStop(1, '#e8dbc2');
    ctx.fillStyle = taper;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#8a6f4d';
    for (let y = 8; y < h; y += 14 + random() * 12) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.33, y + 5, w * 0.66, y - 5, w, y + 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 1000 * detailScale; i += 1) {
      const tone = Math.floor(145 + random() * 72);
      ctx.fillStyle = `rgb(${tone},${Math.floor(tone * 0.91)},${Math.floor(tone * 0.73)})`;
      ctx.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 3);
    }
  }, colorSize, colorSize);
  const flower = createCanvasTexture((ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w * 0.5, h * 0.4, 8, w * 0.5, h * 0.5, w * 0.68);
    gradient.addColorStop(0, '#98b975');
    gradient.addColorStop(0.48, '#64854d');
    gradient.addColorStop(1, '#304b2c');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    // Overlapping bract-scale arcs give the inflorescence clustered depth
    // instead of a smooth radial wash; pale tips catch the key light.
    for (let row = 0; row < 9; row += 1) {
      for (let col = 0; col < 7; col += 1) {
        const cx = (col + (row % 2 ? 0.5 : 0)) * (w / 7), cy = row * (h / 8.2);
        const scale = ctx.createRadialGradient(cx, cy, 2, cx, cy, w * 0.11);
        scale.addColorStop(0, 'rgba(196,220,150,0.34)');
        scale.addColorStop(0.72, 'rgba(96,138,74,0.18)');
        scale.addColorStop(1, 'rgba(24,44,24,0.30)');
        ctx.fillStyle = scale;
        ctx.beginPath();
        ctx.ellipse(cx, cy, w * 0.105, h * 0.085, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#f4f6dc';
    for (let i = 0; i < 900 * detailScale; i += 1) ctx.fillRect(random() * w, random() * h, 1.2, 1.2);
    // Amber pistil flecks + deep crevices between bract scales.
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#d99a55';
    for (let i = 0; i < 260 * detailScale; i += 1) ctx.fillRect(random() * w, random() * h, 1.6, 2.6);
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#16280f';
    ctx.lineWidth = Math.max(1, w * 0.003);
    for (let i = 0; i < 140 * detailScale; i += 1) {
      const x = random() * w, y = random() * h;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (random() - 0.5) * w * 0.05, y + h * 0.03, x + (random() - 0.5) * w * 0.08, y + h * 0.06);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, colorSize, colorSize);
  const reliefSize = isTouch ? 128 : 256;
  const roughRandom = createSeededRandom(0x9079);
  return { leaf, stem, root, flower,
    leafRelief: createReliefTexture('leaf', reliefSize),
    stemRelief: createReliefTexture('stem', reliefSize),
    rootRelief: createReliefTexture('root', reliefSize),
    flowerRelief: createReliefTexture('flower', reliefSize),
    leafNormal: createNormalTexture('leaf', reliefSize, 2.6),
    stemNormal: createNormalTexture('stem', reliefSize, 2.0),
    rootNormal: createNormalTexture('root', reliefSize, 1.8),
    flowerNormal: createNormalTexture('flower', reliefSize, 2.2),
    leafRoughness: createRoughnessTexture('leaf', reliefSize, roughRandom),
    stemRoughness: createRoughnessTexture('stem', reliefSize, roughRandom),
    rootRoughness: createRoughnessTexture('root', reliefSize, roughRandom),
    flowerRoughness: createRoughnessTexture('flower', reliefSize, roughRandom) };
}

function serratedLeafletGeometry(length = 1, width = 0.2, teeth = 10) {
  const { positions, uvs, indices } = buildLeafletSurface(length, width, teeth);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function tubeBetween(points, radius, material, tubularSegments = 14, radialSegments = 7, tipRatio = 1, ridge = 0) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => point.isVector3 ? point : new THREE.Vector3(...point)));
  const geometry = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  if (tipRatio !== 1 || ridge) {
    const vertices = geometry.attributes.position;
    for (let i = 0; i <= tubularSegments; i += 1) {
      const t = i / tubularSegments, center = curve.getPointAt(t);
      // Convex taper: stems and roots hold their girth near the base and
      // narrow faster toward the tip, instead of a straight cone.
      const ratio = 1 + (tipRatio - 1) * Math.pow(t, 1.35);
      for (let j = 0; j <= radialSegments; j += 1) {
        const k = i * (radialSegments + 1) + j;
        const dx = vertices.getX(k) - center.x, dy = vertices.getY(k) - center.y, dz = vertices.getZ(k) - center.z;
        // Longitudinal fluting: real cannabis stems and older roots are
        // ribbed, not turned on a lathe. Ridge depth fades toward the tip.
        const flute = ridge ? 1 + ridge * Math.min(1, t * 14) * (1 - t * 0.55) * Math.cos(Math.atan2(dz, dx) * 6) : 1;
        vertices.setXYZ(k, center.x + dx * ratio * flute,
          center.y + dy * ratio,
          center.z + dz * ratio * flute);
      }
    }
    vertices.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cylinderBetween(a, b, radius, material, radialSegments = 10) {
  const start = a.isVector3 ? a : new THREE.Vector3(...a);
  const end = b.isVector3 ? b : new THREE.Vector3(...b);
  const direction = new THREE.Vector3().subVectors(end, start);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius, direction.length(), radialSegments), material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Merge static meshes that share one material into a single draw call.
// Root/stem/node tubes were ~380 individual meshes; geometry, materials and
// silhouettes are unchanged, only the mesh count drops. Counts by original
// name are kept in userData so diagnostics stay truthful after merging.
function mergeStaticMeshes(group, material, mergedName) {
  const parts = group.children.filter((child) => child.isMesh && !child.isInstancedMesh && child.material === material);
  if (parts.length < 2) return null;
  if (!group.userData.semanticParts) {
    group.userData.semanticParts = group.children.map(part => {
      const anchor = new THREE.Object3D();
      anchor.name = part.name;
      anchor.position.copy(part.position);
      anchor.quaternion.copy(part.quaternion);
      anchor.scale.copy(part.scale);
      anchor.parent = group;
      anchor.geometry = { parameters: { path: part.geometry?.parameters?.path } };
      return anchor;
    });
  }
  const counts = {};
  let vertexTotal = 0, indexTotal = 0;
  const prepared = parts.map((mesh) => {
    counts[mesh.name] = (counts[mesh.name] || 0) + 1;
    mesh.updateMatrix();
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrix);
    vertexTotal += geometry.attributes.position.count;
    indexTotal += geometry.index ? geometry.index.count : geometry.attributes.position.count;
    return geometry;
  });
  const positions = new Float32Array(vertexTotal * 3);
  const normals = new Float32Array(vertexTotal * 3);
  const uvs = new Float32Array(vertexTotal * 2);
  const indices = new Uint32Array(indexTotal);
  let vertexOffset = 0, indexOffset = 0;
  for (const geometry of prepared) {
    positions.set(geometry.attributes.position.array, vertexOffset * 3);
    if (geometry.attributes.normal) normals.set(geometry.attributes.normal.array, vertexOffset * 3);
    if (geometry.attributes.uv) uvs.set(geometry.attributes.uv.array, vertexOffset * 2);
    const source = geometry.index ? geometry.index.array : null;
    const count = source ? source.length : geometry.attributes.position.count;
    for (let i = 0; i < count; i += 1) indices[indexOffset + i] = (source ? source[i] : i) + vertexOffset;
    vertexOffset += geometry.attributes.position.count;
    indexOffset += count;
    geometry.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = mergedName;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.mergedCounts = counts;
  mesh.userData.mergedParts = parts.length;
  for (const part of parts) group.remove(part);
  group.add(mesh);
  return mesh;
}

function buildProceduralSpecimen({ renderer, isTouch }) {
  const textures = buildProceduralTextures(isTouch);
  // Lifelike wind: one shared time uniform drives a cheap vertex-shader sway
  // on foliage/flower/stem materials. Amplitude scales with local height so
  // bases stay planted while tips flutter; per-vertex phase from position
  // desynchronizes leaflets. No per-frame geometry rebuild. The boot loop
  // only advances time when motion is allowed and the tab is visible.
  const windTime = { value: 0 };
  const applyWind = (material, strength, flutter) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windTime;
      shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float windH = clamp(position.y, 0.0, 1.4);
          float windPhase = position.x * 7.3 + position.z * 5.1 + position.y * 2.7;
          #ifdef USE_INSTANCING
            windPhase += instanceMatrix[3].x * 3.7 + instanceMatrix[3].y * 2.9 + instanceMatrix[3].z * 4.3;
            windH = clamp(windH + instanceMatrix[3].y * 0.12, 0.0, 1.6);
          #endif
          float gust = 0.65 + 0.35 * sin(uWindTime * 0.45 + windPhase * 0.22);
          float sway = sin(uWindTime * 1.35 + windPhase) * ${strength.toFixed(4)} * gust;
          float flut = sin(uWindTime * 3.9 + windPhase * 2.6) * ${flutter.toFixed(4)};
          transformed.x += (sway + flut) * windH * windH;
          transformed.z += (sway * 0.62 + flut * 0.5) * windH * windH;
          transformed.y -= abs(sway) * 0.35 * windH;
        }`,
      );
    };
    material.customProgramCacheKey = () => `atlas-wind-${strength}-${flutter}`;
    return material;
  };
  const random = createSeededRandom(0xc4aab15);
  const rootMaterial = new THREE.MeshStandardMaterial({ map: textures.root, bumpMap: textures.rootRelief, bumpScale: 0.008, normalMap: textures.rootNormal, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap: textures.rootRoughness, color: 0xe1d0b6, roughness: 1, metalness: 0 });
  // Fine absorbing roots sit paler than structural roots: instant depth cue.
  const fineRootMaterial = rootMaterial.clone();
  fineRootMaterial.color.setHex(0xf2e7d2); fineRootMaterial.userData.photoTint = 0xf5ead6;
  fineRootMaterial.roughness = 0.88;
  const stemMaterial = new THREE.MeshStandardMaterial({ map: textures.stem, bumpMap: textures.stemRelief, bumpScale: 0.009, normalMap: textures.stemNormal, normalScale: new THREE.Vector2(0.6, 0.6), roughnessMap: textures.stemRoughness, color: 0x758d58, roughness: 1, metalness: 0 });
  const leafMaterial = new THREE.MeshPhysicalMaterial({ map: textures.leaf, bumpMap: textures.leafRelief, bumpScale: 0.004, normalMap: textures.leafNormal, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: textures.leafRoughness, color: 0xd7e8c8, roughness: 1, metalness: 0, clearcoat: 0.14, clearcoatRoughness: 0.5, sheen: 0.55, sheenRoughness: 0.55, sheenColor: 0x9fd47a, side: THREE.DoubleSide, thickness: 0.32, thicknessMap: textures.leafRelief, attenuationColor: new THREE.Color(0x7fb85a), attenuationDistance: 0.55, specularIntensity: 0.65 });
  const flowerMaterial = new THREE.MeshPhysicalMaterial({ map: textures.flower, bumpMap: textures.flowerRelief, bumpScale: 0.005, normalMap: textures.flowerNormal, normalScale: new THREE.Vector2(0.65, 0.65), roughnessMap: textures.flowerRoughness, color: 0xdce8c4, roughness: 1, metalness: 0, clearcoat: 0.16, clearcoatRoughness: 0.45, sheen: 0.7, sheenRoughness: 0.45, sheenColor: 0xcfe39a, thickness: 0.24, thicknessMap: textures.flowerRelief, attenuationColor: new THREE.Color(0x8fbc62), attenuationDistance: 0.45 });
  // Bract tone variants so clusters read as many flowers, not one blob.
  const flowerPaleMaterial = flowerMaterial.clone();
  flowerPaleMaterial.color.setHex(0xeef0cd); flowerPaleMaterial.userData.photoTint = 0xf2f4da;
  const flowerDeepMaterial = flowerMaterial.clone();
  flowerDeepMaterial.color.setHex(0xb9cfa0); flowerDeepMaterial.userData.photoTint = 0xc4d6ac;
  const flowerMaterials = [flowerMaterial, flowerMaterial, flowerPaleMaterial, flowerDeepMaterial];
  const sugarLeafMaterial = leafMaterial.clone();
  sugarLeafMaterial.color.setHex(0xe2eecb); sugarLeafMaterial.userData.photoTint = 0xe8f2d4;
  sugarLeafMaterial.roughness = 0.92;
  const stigmaMaterial = new THREE.MeshPhysicalMaterial({ color: 0xf6b98a, roughness: 0.42, sheen: 0.8, sheenRoughness: 0.4, sheenColor: 0xffd9b0, emissive: 0x5a2408, emissiveIntensity: 0.14 });
  // Pistils mature cream -> amber -> rust; a real cola shows all three.
  const stigmaCream = stigmaMaterial.clone(); stigmaCream.color.setHex(0xf7ead2);
  const stigmaRust = stigmaMaterial.clone(); stigmaRust.color.setHex(0xc97a3d);
  const stigmaMaterials = [stigmaCream, stigmaMaterial, stigmaMaterial, stigmaRust];
  const trichomeMaterial = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, transmission: 0.45, thickness: 0.05, ior: 1.4, transparent: true, opacity: 0.92, clearcoat: 0.6, iridescence: 0.4, iridescenceIOR: 1.3, emissive: 0x2a3316, emissiveIntensity: 0.22 });
  const veinMaterial = new THREE.LineBasicMaterial({ color: 0xcdeaab, transparent: true, opacity: 0.55 });
  const glintTexture = createCanvasTexture((ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(255,255,240,1)');
    gradient.addColorStop(0.4, 'rgba(240,246,210,0.55)');
    gradient.addColorStop(1, 'rgba(240,246,210,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, 64, 64);
  const glintMaterial = new THREE.PointsMaterial({ map: glintTexture, color: 0xf6f8dc, size: 0.028, sizeAttenuation: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
  // Per-fan tint variation: real canopies are never one flat green.
  const leafMaterials = [leafMaterial];
  // Senescence hint: oldest fans yellow from the margins as chlorophyll
  // breaks down late in flower — a real mature plant is never uniform green.
  const senescentMaterial = leafMaterial.clone();
  senescentMaterial.color.setHex(0xd8d9a4); senescentMaterial.userData.photoTint = 0xe3e0ae;
  senescentMaterial.sheenColor = new THREE.Color(0xe6d98f);
  for (const tint of [0xc4dcb2, 0xe4efc9, 0xb9d6ae]) {
    const variant = leafMaterial.clone();
    variant.color.setHex(tint); variant.userData.photoTint = tint;
    leafMaterials.push(variant);
  }
  applyWind(stemMaterial, 0.004, 0.001);
  leafMaterials.forEach((material) => applyWind(material, 0.016, 0.007));
  applyWind(sugarLeafMaterial, 0.012, 0.006);
  applyWind(senescentMaterial, 0.016, 0.007);
  flowerMaterials.forEach((material) => applyWind(material, 0.007, 0.0025));
  stigmaMaterials.forEach((material) => applyWind(material, 0.01, 0.006));
  let fanLeafCounter = 0;
  Object.values(textures).forEach((texture) => { texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); });
  // Plate-derived PBR layer: real approved-plate pixels (veins, trichome
  // frost, stem ribs, root fibre) swap in over the procedural canvas maps
  // when they load; failure keeps the procedural specimen untouched.
  // Base materials go near-white because albedo carries plate colour.
  rootMaterial.userData.photoTint = 0xffffff;
  stemMaterial.userData.photoTint = 0xeef2e2;
  leafMaterial.userData.photoTint = 0xffffff;
  flowerMaterial.userData.photoTint = 0xffffff;
  loadPhotoTextures(THREE, { anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) })
    .then((photo) => applyPhotoTextures(photo, {
      leaf: [...leafMaterials, sugarLeafMaterial, senescentMaterial],
      flower: flowerMaterials,
      stem: [stemMaterial],
      root: [rootMaterial, fineRootMaterial],
    }))
    .catch(() => {});

  const model = new THREE.Group();
  model.name = 'CannabisSpecimenProceduralPBR';
  model.userData.plantAtlasGenerated = true;
  model.userData.specimenProvenance = 'self-made procedural specimen v4.5.0, seeded deterministic, no external asset';
  model.userData.windTime = windTime;
  model.userData.glintMaterial = glintMaterial;

  const roots = new THREE.Group();
  roots.name = 'Roots';
  const rootAxisPoints = [
    new THREE.Vector3(0, 0.12, 0),
    new THREE.Vector3(-0.03, -0.52, 0.02),
    new THREE.Vector3(0.02, -1.15, -0.05),
    new THREE.Vector3(0.05, -1.78, 0.04),
  ];
  const rootAxis = new THREE.CatmullRomCurve3(rootAxisPoints);
  const primaryRoot = tubeBetween(rootAxisPoints, 0.108, rootMaterial, 28, 12, 0.1, 0.05);
  primaryRoot.name = 'PrimaryRoot';
  roots.add(primaryRoot);
  // A separate deterministic stream keeps the existing above-ground specimen stable.
  const rootDetailRandom = createSeededRandom(0xf17e008);
  const rootParentLinks = [];
  const addRootBranch = (name, points, radius, segments, sides, tipRatio, parent, t) => {
    const mesh = tubeBetween(points, radius, name === 'LateralRoot' ? rootMaterial : fineRootMaterial, segments, sides, tipRatio);
    mesh.name = name;
    rootParentLinks.push({ mesh, parent, t });
    roots.add(mesh);
    return mesh;
  };
  const majorRootCount = isTouch ? 16 : 26;
  const finePerMajor = isTouch ? 5 : 7;
  for (let i = 0; i < majorRootCount; i += 1) {
    const angle = (i / majorRootCount) * Math.PI * 2 + (random() - 0.5) * 0.3;
    const yStart = -0.2 - random() * 0.95;
    const rootT = (0.12 - yStart) / 1.9;
    const start = rootAxis.getPointAt(rootT);
    random(); random(); // Retain the seeded sequence used by the remaining specimen.
    const length = 0.95 + random() * 1.0;
    // Laterals run outward first and only then dive, like the REF plate,
    // instead of plunging diagonally from the crown.
    const end = new THREE.Vector3(Math.cos(angle) * length, yStart - 0.34 - random() * 0.5, Math.sin(angle) * length);
    const mid = start.clone().lerp(end, 0.45).add(new THREE.Vector3((random() - 0.5) * 0.22, 0.1 + (random() - 0.5) * 0.14, (random() - 0.5) * 0.22));
    const parentPoints = [start, mid, end];
    const lateral = addRootBranch('LateralRoot', parentPoints, 0.03 + random() * 0.032, 17, 7, 0.08, primaryRoot, rootT);
    const parentCurve = lateral.geometry.parameters.path;
    for (let j = 0; j < finePerMajor; j += 1) {
      const t = 0.18 + (j / finePerMajor) * 0.7;
      const branchStart = parentCurve.getPointAt(t);
      const sideAngle = angle + (random() > 0.5 ? 1 : -1) * (0.48 + random() * 0.9);
      const branchLength = 0.24 + random() * 0.42;
      const branchEnd = branchStart.clone().add(new THREE.Vector3(Math.cos(sideAngle) * branchLength, -0.18 - random() * 0.3, Math.sin(sideAngle) * branchLength));
      const fineRadius = 0.006 + random() * 0.008;
      const fine = addRootBranch('FineRoot', [branchStart, branchStart.clone().lerp(branchEnd, 0.55).add(new THREE.Vector3(0, -0.055, 0)), branchEnd], fineRadius, 10, 5, 0.18, lateral, t);
      // Illustrative third-order roots, not microscopic root hairs. Limit added
      // meshes to half the fine-root count on both quality tiers.
      if (j % 2 === 0) {
        const detailT = 0.42 + rootDetailRandom() * 0.26;
        const detailStart = fine.geometry.parameters.path.getPointAt(detailT);
        const detailAngle = sideAngle + (rootDetailRandom() < 0.5 ? -1 : 1) * (0.7 + rootDetailRandom() * 0.65);
        const detailLength = 0.10 + rootDetailRandom() * 0.12;
        const detailEnd = detailStart.clone().add(new THREE.Vector3(Math.cos(detailAngle) * detailLength, -0.06 - rootDetailRandom() * 0.08, Math.sin(detailAngle) * detailLength));
        const detailMid = detailStart.clone().lerp(detailEnd, 0.55).add(new THREE.Vector3(0, -0.02, 0));
        addRootBranch('ThirdOrderRoot', [detailStart, detailMid, detailEnd], fineRadius * 0.24, 6, 4, 0.12, fine, detailT);
      }
    }
  }
  // Crown flare where stem meets root: buttressed transition, not a seam.
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.175, 0.38, 16), rootMaterial);
  crown.position.y = 0.02;
  crown.name = 'RootCrown';
  crown.castShadow = true;
  roots.add(crown);
  // Root-hair fuzz: thousands of pale sub-pixel points along the fine-root
  // shell give the absorbing zone its soft halo without extra geometry.
  const hairRandom = createSeededRandom(0x4a12);
  const hairCount = isTouch ? 800 : 2000;
  const hairPositions = new Float32Array(hairCount * 3);
  for (let i = 0; i < hairCount; i += 1) {
    const angle = hairRandom() * Math.PI * 2;
    const depth = Math.pow(hairRandom(), 0.7);
    const radius = 0.25 + depth * 1.45 * (0.55 + hairRandom() * 0.6);
    hairPositions[i * 3] = Math.cos(angle) * radius;
    hairPositions[i * 3 + 1] = -0.25 - depth * 1.75 + (hairRandom() - 0.5) * 0.22;
    hairPositions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const hairGeometry = new THREE.BufferGeometry();
  hairGeometry.setAttribute('position', new THREE.BufferAttribute(hairPositions, 3));
  const rootHairs = new THREE.Points(hairGeometry, new THREE.PointsMaterial({ color: 0xe9dcC4, size: 0.016, sizeAttenuation: true, transparent: true, opacity: 0.26, depthWrite: false }));
  rootHairs.name = 'RootHairs';
  roots.add(rootHairs);
  model.add(roots);
  // Measure the first tube-ring center against the actual parent curve. Store only
  // numeric diagnostics, keeping Object3D references out of serializable userData.
  let maxRootGap = 0;
  for (const { mesh, parent, t } of rootParentLinks) {
    const positions = mesh.geometry.getAttribute('position');
    const radial = mesh.geometry.parameters.radialSegments;
    const center = new THREE.Vector3();
    for (let i = 0; i < radial; i += 1) center.add(new THREE.Vector3().fromBufferAttribute(positions, i));
    maxRootGap = Math.max(maxRootGap, center.divideScalar(radial).distanceTo(parent.geometry.parameters.path.getPointAt(t)));
  }
  model.userData.rootAttachmentGap = maxRootGap;
  mergeStaticMeshes(roots, rootMaterial, 'RootSystemMerged');
  mergeStaticMeshes(roots, fineRootMaterial, 'FineRootsMerged');

  const stem = new THREE.Group();
  stem.name = 'StemAndBranches';
  const stemPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.035, 1.5, -0.02),
    new THREE.Vector3(-0.025, 3.15, 0.025),
    new THREE.Vector3(0.025, 4.75, -0.01),
    new THREE.Vector3(0, 5.72, 0.015),
  ];
  const stemAxis = new THREE.CatmullRomCurve3(stemPoints);
  const mainStem = tubeBetween(stemPoints, 0.118, stemMaterial, 42, 16, 0.32, 0.055);
  mainStem.name = 'MainStem';
  stem.add(mainStem);
  // The main stem has monotonically increasing height. Locate junctions on its
  // actual curved centerline rather than projecting them onto a straight axis.
  const stemPointAtHeight = (y) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 32; i += 1) {
      const mid = (lo + hi) * 0.5;
      if (stemAxis.getPoint(mid).y < y) lo = mid;
      else hi = mid;
    }
    return stemAxis.getPoint((lo + hi) * 0.5);
  };

  // Opposite pairs low on the stem, shortening and steepening upward: the
  // REF silhouette is a tapered cone of foliage, not a bare pole with
  // horizontal sticks. Reach shrinks faster than height so upper tiers
  // nestle against the main cola.
  const branchDefs = [
    [-1, 1.02, 1.55, 0.28], [1, 1.14, 1.58, -0.24],
    [-1, 1.52, 1.52, -0.3], [1, 1.64, 1.5, 0.27],
    [-1, 2.02, 1.42, 0.26], [1, 2.14, 1.4, -0.28],
    [-1, 2.5, 1.3, -0.24], [1, 2.62, 1.28, 0.24],
    [-1, 2.96, 1.14, 0.2], [1, 3.08, 1.12, -0.2],
    [-1, 3.38, 0.96, -0.16], [1, 3.5, 0.96, 0.16],
    [-1, 3.78, 0.76, 0.11], [1, 3.9, 0.76, -0.11],
  ];
  // Illustrative radial arrangement, not a measured plant or cultivation target.
  // Rotate successive pairs around the stem while preserving the authored lengths.
  const branchRotationAxis = new THREE.Vector3(0, 1, 0);
  const pairAzimuths = [0, 1.13, 2.26, 0.57, 1.70, 2.83, 0.91];
  const branchEnds = [];
  branchDefs.forEach(([side, y, reach, z], index) => {
    const origin = stemPointAtHeight(y);
    const azimuth = pairAzimuths[Math.floor(index / 2)];
    // Upward angle steepens with height (about 33 degrees low, 44 high);
    // branches leave the node, bow slightly outward under their own load,
    // then turn up toward the light at the tip.
    const rise = 1.04 - index * 0.024;
    const end = origin.clone().add(new THREE.Vector3(side * reach, rise, z).applyAxisAngle(branchRotationAxis, azimuth));
    const shoulder = origin.clone().lerp(end, 0.3).add(new THREE.Vector3(side * 0.05, -0.05, (random() - 0.5) * 0.08).applyAxisAngle(branchRotationAxis, azimuth));
    const mid = origin.clone().lerp(end, 0.66).add(new THREE.Vector3(side * 0.03, 0.07, (random() - 0.5) * 0.09).applyAxisAngle(branchRotationAxis, azimuth));
    const branchPoints = [origin, shoulder, mid, end];
    const branch = tubeBetween(branchPoints, Math.max(0.03, 0.068 - index * 0.0028), stemMaterial, 21, 9, 0.3, 0.04);
    branch.name = 'LateralBranch';
    branch.userData.attachment = origin.toArray();
    stem.add(branch);
    const twig = end.clone().add(new THREE.Vector3(side * 0.16, 0.34, z * 0.14).applyAxisAngle(branchRotationAxis, azimuth));
    stem.add(cylinderBetween(end.clone().lerp(origin, 0.035), twig, 0.02, stemMaterial, 7));
    // Short branchlets along the branch carry the mid-branch fans, so
    // foliage sits on wood instead of floating off a bare stick. They merge
    // into the stem draw call with everything else.
    for (const t of [0.42, 0.68]) {
      const base = branch.geometry.parameters.path.getPointAt(t);
      const dir = new THREE.Vector3(side * (0.34 - t * 0.1), 0.42, (t < 0.5 ? -1 : 1) * 0.2).applyAxisAngle(branchRotationAxis, azimuth);
      stem.add(cylinderBetween(base.clone().lerp(origin, 0.02), base.clone().add(dir.multiplyScalar(0.62 - index * 0.012)), 0.016, stemMaterial, 6));
    }
    const ringPositions = branch.geometry.getAttribute('position');
    const ringRadial = branch.geometry.parameters.radialSegments;
    const ringCenter = new THREE.Vector3();
    for (let i = 0; i < ringRadial; i += 1) ringCenter.add(new THREE.Vector3().fromBufferAttribute(ringPositions, i));
    ringCenter.divideScalar(ringRadial);
    branchEnds.push({ end, side, index, y, azimuth, curve: branch.geometry.parameters.path, attachment: origin.toArray(), ringCenter: ringCenter.toArray() });
  });
  model.userData.branchDiagnostics = branchEnds.map(({ curve, attachment, ringCenter }) => ({
    attachment, ringCenter,
    delta: curve.getPointAt(1).sub(curve.getPointAt(0)).toArray(),
  }));
  mergeStaticMeshes(stem, stemMaterial, 'StemAndBranchesMerged');
  model.add(stem);

  const nodes = new THREE.Group();
  nodes.name = 'Nodes';
  const nodeRingMaterial = stemMaterial.clone();
  nodeRingMaterial.color.setHex(0x5c7247);
  const budMaterial = new THREE.MeshPhysicalMaterial({ color: 0x9fbf72, roughness: 0.55, sheen: 0.6, sheenColor: 0xd8edae });
  branchDefs.forEach(([, y], index) => {
    const node = new THREE.Mesh(new THREE.SphereGeometry(0.112 + (index < 5 ? 0.014 : 0), 14, 9), stemMaterial);
    node.position.copy(stemPointAtHeight(y));
    node.scale.set(1.2, 0.72, 1.08);
    node.castShadow = true;
    nodes.add(node);
    // Raised node ring + axillary bud: the junction detail real stems show.
    const stemRadius = 0.118 * (1 - (y / 5.72) * 0.68);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(stemRadius * 1.04, 0.014, 6, 20), nodeRingMaterial);
    ring.position.copy(stemPointAtHeight(y));
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = true;
    ring.name = 'NodeRing';
    nodes.add(ring);
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 7), budMaterial);
    const budAngle = pairAzimuths[Math.floor(index / 2)] + (index % 2 ? 0.5 : -0.5);
    bud.position.copy(stemPointAtHeight(y + 0.07)).add(new THREE.Vector3(Math.cos(budAngle) * stemRadius * 1.15, 0.02, Math.sin(budAngle) * stemRadius * 1.15));
    bud.scale.set(0.75, 1.5, 0.75);
    bud.rotation.z = Math.cos(budAngle) * -0.45;
    bud.rotation.x = Math.sin(budAngle) * 0.45;
    bud.castShadow = true;
    bud.name = 'AxillaryBud';
    nodes.add(bud);
  });
  mergeStaticMeshes(nodes, stemMaterial, 'NodeSwellingsMerged');
  mergeStaticMeshes(nodes, nodeRingMaterial, 'NodeRingsMerged');
  mergeStaticMeshes(nodes, budMaterial, 'AxillaryBudsMerged');
  model.add(nodes);

  // Reuse identical blade buffers and batch each fan's vein segments in fan-local
  // coordinates. Keep all existing vein points, leaflet angles and mesh silhouettes.
  const bladeGeometries = new Map();
  // Three deterministic blade variants (twist + camber) so no two leaflets in
  // a fan share the exact same silhouette — the biggest procedural tell.
  const bladeGeometry = (length, width, teeth, variant = 0) => {
    const key = [length, width, teeth, variant].join(':');
    if (!bladeGeometries.has(key)) {
      const geometry = serratedLeafletGeometry(length, width, teeth);
      if (variant > 0) {
        const twist = variant === 1 ? 0.2 : -0.16;
        const lift = variant === 1 ? 0.05 : -0.035;
        const pos = geometry.attributes.position;
        for (let i = 0; i < pos.count; i += 1) {
          const x = pos.getX(i), y = pos.getY(i), t = y / length;
          pos.setZ(i, pos.getZ(i) + twist * x * t + lift * length * Math.sin(Math.PI * t) * (1 - Math.abs(x) / Math.max(width, 0.001)));
        }
        pos.needsUpdate = true;
        geometry.computeVertexNormals();
      }
      bladeGeometries.set(key, geometry);
    }
    return bladeGeometries.get(key);
  };
  const veinPathCache = new Map();
  function createFanLeaf(attachment, scale, yaw, pitch, roll = 0, azimuth = 0, leafletCount = 7) {
    const fanMaterial = attachment.y < 1.55 ? senescentMaterial : leafMaterials[fanLeafCounter % leafMaterials.length];
    fanLeafCounter += 1;
    const fan = new THREE.Group();
    fan.name = 'FanLeaf';
    // Long petiole: on the REF plate the stalk is about a third of the fan
    // diameter and holds the blade clear of the branch.
    const petioleLength = 0.54;
    const petiole = cylinderBetween([0, -petioleLength, 0], [0, 0, 0], 0.017, stemMaterial, 6);
    petiole.name = 'FanLeafPetiole';
    petiole.userData.attachment = attachment.toArray();
    fan.add(petiole);
    const veinSegments = [];
    // Cannabis foliage is palmately compound with variable odd leaflet counts.
    // Kew Plants of the World Online, Flora Zambesiaca: 3–7(11) leaflets;
    // CFIA Biology of Cannabis sativa: 3–13. These are illustrative forms.
    const half = (leafletCount - 1) / 2;
    fan.userData.leafletCount = leafletCount;
    const angles = Array.from({length:leafletCount}, (_, i) => (i-half) * (leafletCount===3?.58:leafletCount===5?.48:leafletCount===7?.46:.39));
    angles.forEach((angle, index) => {
      const distance = Math.abs(index - half);
      // Central leaflet dominates; outer leaflets step down hard, the way a
      // real palmate fan grades from the long middle finger to the short
      // basal pair.
      const length = 1.32 - distance * 0.155;
      const width = 0.19 - distance * 0.014;
      const leaflet = new THREE.Group();
      // Petiolule: each leaflet rides its own short stalk from the fan center,
      // longest on the central leaflet — real palmate structure.
      const petioluleLength = 0.15 - distance * 0.021;

      // Blades are instanced globally after all fans are placed (one draw
      // call per geometry+material instead of ~320 individual meshes).
      bladeRecords.push({
        geometry: bladeGeometry(length, width, isTouch ? 12 : 14, (index + fanLeafCounter) % 3),
        material: fanMaterial,
        fan: null, leaflet, petioluleLength, central: distance === 0,
      });
      const key = [length, width, isTouch ? 12 : 14].join(':');
      if (!veinPathCache.has(key)) {
        const surface = buildLeafletSurface(length, width, isTouch ? 12 : 14);
        const veinPoint = (t, u) => {
          const [x, y, z] = sampleLeafletSurface(surface, t, u);
          return new THREE.Vector3(x, y, z + 0.0015);
        };
        const paths = [Array.from({length: 13}, (_, i) => veinPoint(0.02 + i * 0.075, 0))];
        [0.23, 0.4, 0.57, 0.73].forEach((t) => {
          for (const side of [-1, 1]) {
            paths.push(Array.from({length: 5}, (_, i) => veinPoint(t + i * 0.0175, side * i * 0.18)));
          }
        });
        veinPathCache.set(key, paths);
      }
      const veinPaths = veinPathCache.get(key);
      leaflet.rotation.z = angle;
      // Outer leaflets fold back out of the fan plane and twist a little;
      // a perfectly planar fan is the clearest procedural tell.
      leaflet.rotation.x = distance * 0.032 + (distance % 2 ? 0.04 : -0.02) + (random() - 0.5) * 0.05;
      leaflet.rotation.y = (index - half) * 0.045 + (random() - 0.5) * 0.04;
      leaflet.updateMatrix();
      for (const points of veinPaths) {
        for (let i = 1; i < points.length; i += 1) {
          const a = points[i - 1].clone(); a.y += petioluleLength;
          const b = points[i].clone(); b.y += petioluleLength;
          veinSegments.push(a.applyMatrix4(leaflet.matrix), b.applyMatrix4(leaflet.matrix));
        }
      }
      fan.add(leaflet);
    });
    const veins = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(veinSegments), veinMaterial);
    veins.name = 'FanLeafVeins';
    fan.add(veins);
    fan.scale.setScalar(scale);
    // Orient the fan like a real leaf: petiole reaching out from the branch,
    // central leaflet pointing outward and up at roughly 35-45 degrees,
    // blade plane tilted so its top surface catches light and the outer
    // leaflets spray sideways and droop. The old upright-fan pose read as
    // a palm frond stuck on a stick.
    const sideSign = Math.sign(yaw) || 1;
    const headingSpread = Math.min(0.55, Math.max(0, 1.35 - Math.abs(yaw)));
    const outward = new THREE.Vector3(sideSign, 0, 0)
      .applyAxisAngle(branchRotationAxis, azimuth - sideSign * headingSpread);
    const elevation = 1.18 + pitch * 0.62 + (random() - 0.5) * 0.36;
    const yAxis = outward.clone().multiplyScalar(Math.cos(elevation))
      .add(new THREE.Vector3(0, Math.sin(elevation), 0)).normalize();
    const xAxis = new THREE.Vector3(0, 1, 0).cross(yAxis).normalize();
    const zAxis = xAxis.clone().cross(yAxis).normalize();
    fan.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    fan.quaternion.premultiply(new THREE.Quaternion()
      .setFromAxisAngle(yAxis, roll * 1.6 + (random() - 0.5) * 0.4));
    // Transform the petiole's proximal end onto the actual parent axis.
    fan.position.copy(attachment).add(new THREE.Vector3(0, petioleLength * scale, 0).applyQuaternion(fan.quaternion));
    for (const record of bladeRecords) if (!record.fan) record.fan = fan;
    return fan;
  }

  const bladeRecords = [];
  const leaves = new THREE.Group();
  leaves.name = 'FanLeaves';
  branchEnds.forEach(({ curve, side, index, azimuth }) => {
    const scale = Math.max(0.6, 1.27 - index * 0.047);
    const count = [9,7,7,9,7,7,7,7,5,7,5,5,5,3][index];
    leaves.add(createFanLeaf(curve.getPointAt(0.88), scale, side < 0 ? -1.05 : 1.05, -0.52 + (random() - 0.5) * 0.14, side * -0.06, azimuth, count));
    leaves.add(createFanLeaf(curve.getPointAt(0.56), scale * 0.78, side < 0 ? -0.76 : 0.76, -0.45 + (random() - 0.5) * 0.1, side * 0.05, azimuth, count));
    if (!isTouch && index < 10) {
      leaves.add(createFanLeaf(curve.getPointAt(0.73), scale * 0.6, side < 0 ? -1.45 : 1.45, -0.34 + (random() - 0.5) * 0.12, side * -0.04, azimuth, count));
    }
    // Inner-canopy fan fills the silhouette gaps between branch tiers.
    if (index < (isTouch ? 6 : 10)) {
      leaves.add(createFanLeaf(curve.getPointAt(0.38), scale * 0.52, side < 0 ? -0.35 : 0.35, -0.62 + (random() - 0.5) * 0.12, side * 0.08, azimuth, Math.max(3, count - 2)));
    }
  });
  [4.35, 4.62, 4.88, 5.12].forEach((y, index) => {
    const scale = 0.8 - index * 0.09;
    leaves.add(createFanLeaf(stemPointAtHeight(y), scale, index % 2 ? 1.5 : -1.5, -0.38, index % 2 ? 0.05 : -0.05, 0, index<2?5:3));
  });
  model.add(leaves);
  {
    const groups = new Map();
    for (const record of bladeRecords) {
      const key = `${record.geometry.uuid}|${record.material.uuid}`;
      if (!groups.has(key)) groups.set(key, { ...record, list: [] });
      groups.get(key).list.push(record);
    }
    const bladeMatrix = new THREE.Matrix4();
    const offsetMatrix = new THREE.Matrix4();
    for (const group of groups.values()) {
      const instanced = new THREE.InstancedMesh(group.geometry, group.material, group.list.length);
      instanced.name = 'FanLeafletBlades';
      instanced.castShadow = true;
      instanced.receiveShadow = true;
      group.list.forEach((record, i) => {
        record.fan.updateMatrix();
        record.leaflet.updateMatrix();
        offsetMatrix.makeTranslation(0, record.petioluleLength, 0);
        bladeMatrix.multiplyMatrices(record.fan.matrix, record.leaflet.matrix).multiply(offsetMatrix);
        instanced.setMatrixAt(i, bladeMatrix);
        if (record.central) record.fan.userData.centralBlade = { meshId: instanced.id, index: i };
      });
      instanced.instanceMatrix.needsUpdate = true;
      leaves.add(instanced);
    }
    const petioluleGeometry = new THREE.CylinderGeometry(0.006 * 0.82, 0.006, 1, 5);
    const petiolules = new THREE.InstancedMesh(petioluleGeometry, stemMaterial, bladeRecords.length);
    petiolules.name = 'Petiolules';
    petiolules.castShadow = true;
    petiolules.receiveShadow = true;
    const stalkMatrix = new THREE.Matrix4();
    const stalkOffset = new THREE.Matrix4();
    const stalkScale = new THREE.Matrix4();
    bladeRecords.forEach((record, i) => {
      stalkOffset.makeTranslation(0, (record.petioluleLength - 0.01) / 2, 0);
      stalkScale.makeScale(1, record.petioluleLength + 0.01, 1);
      stalkMatrix.multiplyMatrices(record.fan.matrix, record.leaflet.matrix).multiply(stalkOffset).multiply(stalkScale);
      petiolules.setMatrixAt(i, stalkMatrix);
    });
    petiolules.instanceMatrix.needsUpdate = true;
    leaves.add(petiolules);
    model.userData.petioluleInstances = bladeRecords.length;
    model.userData.bladeInstanceGroups = groups.size;
    model.userData.bladeInstances = bladeRecords.length;
  }

  // Shared low-poly floral geometry; educational proportions, not a measured scan.
  const bractSides = isTouch ? 8 : 10;
  const bractRings = isTouch ? 6 : 8;
  const bractSurface = buildBractSurface(bractRings, bractSides);
  const bractGeometry = new THREE.BufferGeometry();
  bractGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bractSurface.positions, 3));
  bractGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(bractSurface.uvs, 2));
  bractGeometry.setIndex(bractSurface.indices);
  bractGeometry.computeVertexNormals();
  const headGeometry = new THREE.SphereGeometry(0.016, 5, 4);
  // Unit stigma: gently curved tapered tube along +Y, instanced per branch.
  const stigmaCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.16, 0.54, 0.07), new THREE.Vector3(0.42, 1, 0.2)]);
  const stigmaGeometry = new THREE.TubeGeometry(stigmaCurve, 6, 0.032, 4, false);
  {
    const pos = stigmaGeometry.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const t = THREE.MathUtils.clamp(pos.getY(i), 0, 1);
      const center = stigmaCurve.getPointAt(t);
      const ratio = 1 - t * 0.65;
      pos.setX(i, center.x + (pos.getX(i) - center.x) * ratio);
      pos.setZ(i, center.z + (pos.getZ(i) - center.z) * ratio);
    }
    pos.needsUpdate = true;
    stigmaGeometry.computeVertexNormals();
  }
  const stalkGeometry = new THREE.CylinderGeometry(0.003, 0.004, 0.048, 4);
  const up = new THREE.Vector3(0, 1, 0);

  // Separate stream: cluster variation must not reshuffle the rest of the plant.
  const flowerRandom = createSeededRandom(0xb10c);
  function createFlowerCluster(position, scale = 1, twist = 0) {
    const cluster = new THREE.Group();
    cluster.name = 'FemaleInflorescence';
    // Dense inner core so gaps between bracts read as shadowed flower mass,
    // never as a hollow shell.
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 18), flowerDeepMaterial);
    core.name = 'InflorescenceCore';
    core.scale.set(0.95, 3.2, 0.95);
    core.position.y = 0.5;
    cluster.add(core);
    const bracts = [];
    const bractCount = isTouch ? 28 : 46;
    const clusterLean = (flowerRandom() - 0.5) * 0.16;
    const bractTransforms = [];
    const stigmaTransforms = [];
    for (let i = 0; i < bractCount; i += 1) {
      const t = i / Math.max(1, bractCount - 1);
      const angle = i * 2.399963229728653 + (flowerRandom() - 0.5) * 0.35;
      // Stacked bract whorls along a rachis: bulges with pinched waists
      // between them, widest in the lower third, tapering to a pointed
      // crown. A smooth envelope read as a pinecone.
      const whorl = 0.8 + 0.3 * Math.pow(Math.abs(Math.sin(t * Math.PI * 4.5)), 1.4);
      const profile = (0.66 + 0.34 * Math.sin(Math.min(1, t * 2.6) * Math.PI * 0.5)) * (1 - Math.pow(t, 1.7) * 0.66);
      const envelope = 0.225 * profile * whorl * (0.85 + flowerRandom() * 0.3);
      const tone = flowerMaterials[Math.floor(flowerRandom() * flowerMaterials.length)];
      const position = new THREE.Vector3(Math.cos(angle) * envelope, t * 1.04 + (flowerRandom() - 0.5) * 0.045, Math.sin(angle) * envelope);
      const s = (0.7 + flowerRandom() * 0.52) * (1 - t * 0.26);
      const scaleVec = new THREE.Vector3(s * (0.8 + flowerRandom() * 0.2), s * 1.5, s * 0.96);
      // Bracts hug the rachis and point up; only the lowest flare outward.
      const flare = Math.max(0, 0.3 - t * 0.42);
      const rotation = new THREE.Euler(Math.sin(angle) * flare + (flowerRandom() - 0.5) * 0.3, angle, -Math.cos(angle) * flare + (flowerRandom() - 0.5) * 0.3);
      const matrix = new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation), scaleVec);
      // Baked AO feel: inner/lower bracts darker; anthocyanin blush on some
      // crown tips where cool nights purple real colas.
      const ao = 0.62 + t * 0.38;
      const color = new THREE.Color(tone.color.r / flowerMaterial.color.r, tone.color.g / flowerMaterial.color.g, tone.color.b / flowerMaterial.color.b).multiplyScalar(ao);
      if (t > 0.72 && flowerRandom() > 0.62) color.lerp(new THREE.Color(0x9a7fae), 0.34);
      bractTransforms.push({ matrix, color });
      bracts.push({ matrix, position });
      // Two unequal stigmatic branches emerge from the same bract apex.
      if (i % (isTouch ? 2 : 1) === 0) {
        const apex = new THREE.Vector3().fromArray(bractSurface.positions, bractSurface.tip * 3).applyMatrix4(matrix);
        for (const side of [-1, 1]) {
          const length = side < 0 ? 0.145 : 0.195;
          const tip = apex.clone().add(new THREE.Vector3(side * 0.075, length, 0.035));
          const dir = tip.clone().sub(apex);
          const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
          const stigmaTone = stigmaMaterials[Math.floor(flowerRandom() * stigmaMaterials.length)];
          stigmaTransforms.push({
            matrix: new THREE.Matrix4().compose(apex, quat, new THREE.Vector3(0.19, dir.length(), 0.19)),
            color: new THREE.Color(stigmaTone.color.r / stigmaMaterial.color.r, stigmaTone.color.g / stigmaMaterial.color.g, stigmaTone.color.b / stigmaMaterial.color.b),
          });
        }
      }
    }
    // One instanced draw per organ type per cluster instead of ~90 meshes.
    const bractInstances = new THREE.InstancedMesh(bractGeometry, flowerMaterial, bractTransforms.length);
    bractInstances.name = 'FloralBracts';
    bractInstances.castShadow = true;
    bractInstances.receiveShadow = true;
    bractTransforms.forEach((entry, i) => { bractInstances.setMatrixAt(i, entry.matrix); bractInstances.setColorAt(i, entry.color); });
    bractInstances.instanceMatrix.needsUpdate = true;
    if (bractInstances.instanceColor) bractInstances.instanceColor.needsUpdate = true;
    cluster.add(bractInstances);
    if (stigmaTransforms.length) {
      const stigmaInstances = new THREE.InstancedMesh(stigmaGeometry, stigmaMaterial, stigmaTransforms.length);
      stigmaInstances.name = 'StigmaBranches';
      stigmaTransforms.forEach((entry, i) => { stigmaInstances.setMatrixAt(i, entry.matrix); stigmaInstances.setColorAt(i, entry.color); });
      stigmaInstances.instanceMatrix.needsUpdate = true;
      if (stigmaInstances.instanceColor) stigmaInstances.instanceColor.needsUpdate = true;
      cluster.add(stigmaInstances);
    }
    const sugarCount = isTouch ? 9 : 14;
    const sugarInstances = new THREE.InstancedMesh(bladeGeometry(0.6, 0.075, 9), sugarLeafMaterial, sugarCount);
    sugarInstances.name = 'SugarLeaves';
    sugarInstances.castShadow = true;
    for (let i = 0; i < sugarCount; i += 1) {
      const angle = (i / sugarCount) * Math.PI * 2 + 0.28;
      const pos = new THREE.Vector3(Math.cos(angle) * 0.13, 0.1 + (i % 5) * 0.2 + flowerRandom() * 0.05, Math.sin(angle) * 0.13);
      const rot = new THREE.Euler(-1.12 + flowerRandom() * 0.34, angle + (flowerRandom() - 0.5) * 0.3, (i % 2 ? 1 : -1) * (0.08 + flowerRandom() * 0.16));
      const scl = 0.74 + flowerRandom() * 0.3;
      sugarInstances.setMatrixAt(i, new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(rot), new THREE.Vector3(scl, scl, scl)));
      // Anthocyanin hint on some sugar leaves, deeper toward the crown.
      const tint = new THREE.Color(0xffffff);
      if (flowerRandom() > 0.55) tint.lerp(new THREE.Color(0xb08fc0), 0.22 + (i % 5) * 0.06);
      sugarInstances.setColorAt(i, tint);
    }
    sugarInstances.instanceMatrix.needsUpdate = true;
    if (sugarInstances.instanceColor) sugarInstances.instanceColor.needsUpdate = true;
    cluster.add(sugarInstances);
    // Attach each illustrative stalk to an actual bract mesh vertex and orient it
    // along the transformed outward normal (including nonuniform bract scale).
    const trichomes = new THREE.Group();
    trichomes.name = 'VisibleTrichomes';
    const bractPositions = bractGeometry.getAttribute('position');
    const bractNormals = bractGeometry.getAttribute('normal');
    const glandCount = isTouch ? 48 : 96;
    const stalkInstances = new THREE.InstancedMesh(stalkGeometry, trichomeMaterial, glandCount);
    stalkInstances.name = 'TrichomeStalk';
    const headInstances = new THREE.InstancedMesh(headGeometry, trichomeMaterial, glandCount);
    headInstances.name = 'TrichomeHead';
    const instanceMatrix = new THREE.Matrix4();
    const instanceQuat = new THREE.Quaternion();
    const instanceScale = new THREE.Vector3();
    for (let i = 0; i < glandCount; i += 1) {
      const bract = bracts[Math.floor(random() * bracts.length)];
      const ring = 1 + Math.floor(random() * (bractRings - 1));
      const outward = new THREE.Vector3(bract.position.x, 0, bract.position.z).normalize();
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(bract.matrix);
      let best = -Infinity, base, normal;
      for (let sIdx = 0; sIdx < bractSides; sIdx += 1) {
        const vertex = 1 + (ring - 1) * bractSides + sIdx;
        const candidate = new THREE.Vector3().fromBufferAttribute(bractNormals, vertex).applyMatrix3(normalMatrix).normalize();
        const score = candidate.dot(outward);
        if (score > best) {
          best = score;
          normal = candidate;
          base = new THREE.Vector3().fromBufferAttribute(bractPositions, vertex).applyMatrix4(bract.matrix);
        }
      }
      const glandScale = 0.8 + random() * 0.55;
      instanceQuat.setFromUnitVectors(up, normal);
      instanceScale.setScalar(glandScale);
      instanceMatrix.compose(base.clone().addScaledVector(normal, 0.024), instanceQuat, instanceScale);
      stalkInstances.setMatrixAt(i, instanceMatrix);
      instanceMatrix.compose(base.clone().addScaledVector(normal, 0.057 * glandScale), instanceQuat, instanceScale);
      headInstances.setMatrixAt(i, instanceMatrix);
    }
    stalkInstances.instanceMatrix.needsUpdate = true;
    headInstances.instanceMatrix.needsUpdate = true;
    trichomes.add(stalkInstances, headInstances);
    cluster.add(trichomes);
    // Resin glint field: hundreds of sub-pixel sparkles over the bract shell,
    // the frosty catch-light real trichome coverage gives a cola.
    const glintRandom = createSeededRandom(0x6117 + Math.floor(position.y * 977) + Math.floor(scale * 131));
    const glintCount = isTouch ? 220 : 520;
    const glintPositions = new Float32Array(glintCount * 3);
    for (let i = 0; i < glintCount; i += 1) {
      const t = Math.pow(glintRandom(), 0.8);
      const angle = glintRandom() * Math.PI * 2;
      const envelope = 0.225 * (1 - Math.pow(t, 1.7) * 0.66) * (0.9 + glintRandom() * 0.45);
      glintPositions[i * 3] = Math.cos(angle) * envelope;
      glintPositions[i * 3 + 1] = t * 1.04 + (glintRandom() - 0.5) * 0.06;
      glintPositions[i * 3 + 2] = Math.sin(angle) * envelope;
    }
    const glintGeometry = new THREE.BufferGeometry();
    glintGeometry.setAttribute('position', new THREE.BufferAttribute(glintPositions, 3));
    const glints = new THREE.Points(glintGeometry, glintMaterial);
    glints.name = 'TrichomeGlints';
    cluster.add(glints);
    cluster.position.copy(position);
    cluster.scale.setScalar(scale);
    cluster.rotation.set(clusterLean, twist, clusterLean * 0.6);
    return cluster;
  }

  const flowers = new THREE.Group();
  flowers.name = 'Flowers';
  const flowerSpecs = [[new THREE.Vector3(0, 4.8, 0), 1.72, 0]];
  branchEnds.forEach(({ end, side, index, azimuth }) => {
    if (index < 3 && isTouch) return;
    if (index < 2 && !isTouch) return;
    const scale = Math.max(0.56, 0.92 - Math.abs(index - 8) * 0.03);
    const position = end.clone().add(new THREE.Vector3(side * 0.02, 0.05, 0).applyAxisAngle(branchRotationAxis, azimuth));
    flowerSpecs.push([position, scale, azimuth + side * (0.14 + index * 0.025)]);
  });
  flowerSpecs.forEach(([position, scale, twist]) => flowers.add(createFlowerCluster(position, scale, twist)));
  model.add(flowers);



  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
  return model;
}

function normalizeModel(model, targetHeight = 6.4) {
  model.updateMatrixWorld(true);
  const initialBox = new THREE.Box3().setFromObject(model);
  const initialSize = initialBox.getSize(new THREE.Vector3());
  if (!Number.isFinite(initialSize.y) || initialSize.y <= 0) throw new Error('Plant model has invalid bounds.');
  const scale = targetHeight / initialSize.y;
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= box.min.y;
  model.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(model);
}

function normalizedPoint(bounds, value) {
  const size = bounds.getSize(new THREE.Vector3());
  return new THREE.Vector3(
    bounds.min.x + size.x * THREE.MathUtils.clamp(Number(value?.[0]) || 0, 0, 1),
    bounds.min.y + size.y * THREE.MathUtils.clamp(Number(value?.[1]) || 0, 0, 1),
    bounds.min.z + size.z * THREE.MathUtils.clamp(Number(value?.[2]) || 0, 0, 1),
  );
}

function prepareExternalMaterials(model, renderer) {
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const list = Array.isArray(object.material) ? object.material : [object.material];
    list.filter(Boolean).forEach((material) => {
      if (material.map) {
        material.map.colorSpace = THREE.SRGBColorSpace;
        material.map.anisotropy = maxAnisotropy;
      }
      if (material.emissiveMap) material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      if ('side' in material && material.alphaTest > 0) material.side = THREE.DoubleSide;
      material.needsUpdate = true;
    });
  });
}

async function resolveSpecimen({ renderer, isTouch, manifest, status }) {
  const preferred = manifest?.preferredModel || {};
  // External GLB loads only through the validated gates (license, credit,
  // same-origin URL, SHA-256, size/triangle budgets, named human reviewer).
  // Currently every gate is disabled, so the self-made procedural specimen
  // is always used and no GLB is fetched.
  try {
    const loader = new GLTFLoader();
    const result = await loadValidatedGlb({
      manifest,
      parse: (buffer) => loader.parseAsync(buffer, '/atlas/models/'),
    });
    if (result.status === 'loaded') {
      prepareExternalMaterials(result.gltf.scene, renderer);
      return { model: result.gltf.scene, mode: 'external-glb', source: preferred.url, label: preferred.label || 'Photoreal GLB specimen' };
    }
    if (result.status === 'rejected') {
      console.warn('[Plant Atlas V4] GLB rejected by validation gates; using built-in PBR specimen.', result.reasons);
      status('External specimen failed validation · using built-in PBR model', 'fallback');
    }
  } catch (error) {
    console.warn('[Plant Atlas V4] Preferred GLB failed; using built-in PBR specimen.', error);
    status('External specimen unavailable · using built-in PBR model', 'fallback');
  }
  const label = manifest?.fallback?.label || 'Built-in high-detail PBR botanical specimen';
  return { model: buildProceduralSpecimen({ renderer, isTouch }), mode: 'procedural-pbr', source: 'built-in://plant-atlas-v4', label };
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}

export async function bootPhotorealAtlas() {
  const host = document.querySelector('[data-plant-3d]');
  const canvas = document.querySelector('[data-plant-canvas]');
  if (!host || !canvas) return false;
  if (!supportsWebGL()) {
    host.classList.add('no-webgl');
    const fallback = document.querySelector('[data-plant-fallback]');
    if (fallback) fallback.hidden = false;
    return false;
  }

  const fallback = document.querySelector('[data-plant-fallback]');
  const tooltip = document.querySelector('[data-plant-tooltip]');
  const inspector = document.querySelector('[data-plant-inspector]');
  const inspectorKicker = document.querySelector('[data-inspector-kicker]');
  const inspectorTitle = document.querySelector('[data-inspector-title]');
  const inspectorCopy = document.querySelector('[data-inspector-copy]');
  const inspectorLink = document.querySelector('[data-inspector-link]');
  const resetButton = document.querySelector('[data-plant-reset]');
  const focusButtons = [...document.querySelectorAll('[data-plant-focus]')];
  const modelStatus = document.querySelector('[data-plant-model-status]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  const lowMemory = Number(navigator.deviceMemory || 8) <= 4;
  // Software WebGL (SwiftShader/llvmpipe, incl. CI and weak GPUs) cannot
  // carry the desktop specimen: first render would stall for tens of
  // seconds. The performance governor already detects it; honor it here
  // by dropping to the mobile tier (smaller textures/specimen, no shadow
  // pass) so the plant still becomes ready promptly.
  const softwareWebGL = document.documentElement.dataset.plantAtlasSoftwareWebgl === 'true';
  const qualityTier = isTouch || lowMemory || softwareWebGL ? 'mobile' : 'desktop';
  const targetFps = THREE.MathUtils.clamp(Number(document.documentElement.dataset.plantAtlasFrameRate || (qualityTier === 'mobile' ? 24 : 40)), 1, 60);
  const frameInterval = 1000 / targetFps;

  const setStatus = (message, state = 'ready') => {
    if (!modelStatus) return;
    modelStatus.textContent = message;
    modelStatus.dataset.state = state;
  };

  host.dataset.rendererGeneration = 'v4';
  host.dataset.renderState = 'loading';
  host.dataset.controlsReady = 'false';
  host.dataset.qualityTier = qualityTier;
  host.dataset.plantInspection = 'whole';
  host.dataset.rootCutaway = 'resting';
  host.dataset.isolation = 'off';
  host.dataset.venation = 'modeled';
  if (fallback) fallback.hidden = true;
  if (window.getComputedStyle(host).position === 'static') host.style.position = 'relative';

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !softwareWebGL, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityTier === 'mobile' ? 1.2 : 1.7));
  renderer.shadowMap.enabled = qualityTier !== 'mobile';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x07110a, 0.015);
  const pmrem = softwareWebGL ? null : new THREE.PMREMGenerator(renderer);
  // Botanical environment: warm sky above, deep green bounce below, one soft
  // sun disc — reflections read as daylight in foliage, not an indoor room.
  const environment = softwareWebGL ? null : (() => {
    try {
      const envScene = new THREE.Scene();
      const sky = new THREE.Mesh(
        new THREE.SphereGeometry(30, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `varying vec3 vP;
            void main(){
              float h = normalize(vP).y * 0.5 + 0.5;
              vec3 ground = vec3(0.05, 0.11, 0.05);
              vec3 horizon = vec3(0.35, 0.48, 0.30);
              vec3 zenith = vec3(0.85, 0.90, 0.78);
              vec3 c = mix(ground, horizon, smoothstep(0.0, 0.52, h));
              c = mix(c, zenith, smoothstep(0.52, 1.0, h));
              gl_FragColor = vec4(c, 1.0);
            }`,
        }),
      );
      envScene.add(sky);
      const sun = new THREE.Mesh(
        new THREE.CircleGeometry(4.5, 24),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.4, 4.2) }),
      );
      sun.position.set(12, 16, 10);
      sun.lookAt(0, 0, 0);
      envScene.add(sun);
      return pmrem.fromScene(envScene, 0.06).texture;
    } catch {
      return pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    }
  })();
  scene.environment = environment;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.62;

  const [hotspots, manifest] = await Promise.all([loadHotspots(), loadModelManifest()]);
  const specimen = await resolveSpecimen({ renderer, isTouch: qualityTier === 'mobile', manifest, status: setStatus });
  const model = specimen.model;
  scene.add(model);
  const bounds = normalizeModel(model, 6.4);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  host.dataset.modelMode = specimen.mode;
  host.dataset.modelSource = specimen.source;
  if (specimen.mode === 'procedural-pbr') {
    let batches = 0, segments = 0, petioles = 0, branches = 0, maxGap = 0;
    let lateralRoots = 0, fineRoots = 0, thirdOrderRoots = 0;
    const reliefTextures = new Set();
    const azimuthSectors = new Set();
    const leafletCounts = new Map();
    let totalLeaflets = 0;
    model.updateMatrixWorld(true);
    const compareAttachment = (object, localPoint) => {
      const expected = model.localToWorld(new THREE.Vector3().fromArray(object.userData.attachment));
      maxGap = Math.max(maxGap, expected.distanceTo(object.localToWorld(localPoint)));
    };
    model.traverse(object => {
      if (object.name === 'FanLeaf') {
        const count = object.userData.leafletCount;
        totalLeaflets += count;
        leafletCounts.set(count, (leafletCounts.get(count)||0)+1);
      }
      if (object.material?.bumpMap?.name.startsWith('AtlasRelief:')) reliefTextures.add(object.material.bumpMap);
      const mergedCounts = object.userData?.mergedCounts;
      if (mergedCounts) {
        lateralRoots += mergedCounts.LateralRoot || 0;
        fineRoots += mergedCounts.FineRoot || 0;
        thirdOrderRoots += mergedCounts.ThirdOrderRoot || 0;
      }
      if (object.name === 'LateralRoot') lateralRoots += 1;
      if (object.name === 'FineRoot') fineRoots += 1;
      if (object.name === 'ThirdOrderRoot') thirdOrderRoots += 1;
      if (object.name === 'FanLeafPetiole') {
        petioles += 1;
        compareAttachment(object, new THREE.Vector3(0, -object.geometry.parameters.height / 2, 0));
      }
      if (object.name === 'LateralBranch') {
        branches += 1;
        // The first tube ring has a duplicated seam vertex; average only unique vertices.
        const positions = object.geometry.getAttribute('position');
        const radial = object.geometry.parameters.radialSegments;
        const center = new THREE.Vector3();
        for (let i = 0; i < radial; i += 1) center.add(new THREE.Vector3().fromBufferAttribute(positions, i));
        compareAttachment(object, center.divideScalar(radial));
        const axis = object.geometry.parameters.path;
        const delta = axis.getPointAt(1).sub(axis.getPointAt(0));
        const angle = (Math.atan2(delta.z, delta.x) + Math.PI * 2) % (Math.PI * 2);
        azimuthSectors.add(Math.floor(angle / (Math.PI / 4)));
      }
      if (object.name === 'FanLeafVeins' && object.isLineSegments) {
        batches += 1;
        segments += object.geometry.getAttribute('position').count / 2;
      }
    });
    if (!branches && Array.isArray(model.userData.branchDiagnostics)) {
      for (const diag of model.userData.branchDiagnostics) {
        branches += 1;
        const expected = model.localToWorld(new THREE.Vector3().fromArray(diag.attachment));
        maxGap = Math.max(maxGap, expected.distanceTo(model.localToWorld(new THREE.Vector3().fromArray(diag.ringCenter))));
        const angle = (Math.atan2(diag.delta[2], diag.delta[0]) + Math.PI * 2) % (Math.PI * 2);
        azimuthSectors.add(Math.floor(angle / (Math.PI / 4)));
      }
    }
    host.dataset.specimenLeafletCount = String(totalLeaflets);
    host.dataset.specimenLeafletVariety = JSON.stringify([...leafletCounts.keys()].sort((a,b)=>a-b));
    host.dataset.specimenVeinBatches = String(batches);
    host.dataset.specimenVeinSegments = String(segments);
    host.dataset.specimenAttachedPetioles = String(petioles);
    host.dataset.specimenAttachedBranches = String(branches);
    host.dataset.specimenMaxAttachmentGap = String(maxGap);
    host.dataset.specimenAzimuthSectors = String(azimuthSectors.size);
    host.dataset.specimenLateralRoots = String(lateralRoots);
    host.dataset.specimenFineRoots = String(fineRoots);
    host.dataset.specimenThirdOrderRoots = String(thirdOrderRoots);
    host.dataset.specimenRootAttachmentGap = String(model.userData.rootAttachmentGap);
    host.dataset.specimenReliefMaps = String(reliefTextures.size);
    host.dataset.specimenReliefTexels = String([...reliefTextures].reduce((sum, texture) => sum + texture.image.width * texture.image.height, 0));
    host.dataset.specimenReliefLinear = String([...reliefTextures].every(texture => texture.colorSpace === THREE.NoColorSpace));
    let specimenTriangles = 0, specimenMeshes = 0;
    model.traverse(object => {
      if (!object.isMesh) return;
      specimenMeshes += 1;
      const geometry = object.geometry;
      const tris = (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
      specimenTriangles += tris * (object.isInstancedMesh ? object.count : 1);
    });
    host.dataset.specimenTriangles = String(Math.round(specimenTriangles));
    host.dataset.specimenMeshes = String(specimenMeshes);
  }

  const groundTexture = createCanvasTexture((ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(46,84,52,0.95)');
    gradient.addColorStop(0.45, 'rgba(24,48,30,0.85)');
    gradient.addColorStop(0.8, 'rgba(12,26,16,0.45)');
    gradient.addColorStop(1, 'rgba(8,18,11,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, 256, 256);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(3.1, size.x * 0.72), 72),
    new THREE.MeshStandardMaterial({ map: groundTexture, color: 0xbfd4bd, roughness: 0.92, transparent: true, opacity: 0.95, emissive: 0x0d2413, emissiveIntensity: 0.22, depthWrite: false }),
  );
  // Soft contact shadow grounds the specimen even where shadow maps are off (mobile).
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(1.15, size.x * 0.3), 48),
    new THREE.MeshBasicMaterial({ map: createCanvasTexture((ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
      gradient.addColorStop(0.65, 'rgba(0,0,0,0.28)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    }, 256, 256), transparent: true, depthWrite: false }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = bounds.min.y - 0.005;
  contactShadow.renderOrder = 1;
  scene.add(contactShadow);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = bounds.min.y - 0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  scene.add(new THREE.HemisphereLight(0xfff3d9, 0x24402a, 1.6));
  const key = new THREE.DirectionalLight(0xffe9c4, qualityTier === 'mobile' ? 3.3 : 4.25);
  key.position.set(4.8, 8.8, 5.4);
  key.castShadow = qualityTier !== 'mobile';
  key.shadow.mapSize.set(qualityTier === 'mobile' ? 1024 : 2048, qualityTier === 'mobile' ? 1024 : 2048);
  key.shadow.camera.near = 0.1;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -4; key.shadow.camera.right = 4;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -3;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xc9d9b7, 0.95);
  fill.position.set(-5, 4.4, 4.2);
  scene.add(fill);
  const rim = new THREE.PointLight(0xe8d9a0, 9.5, 22, 2);
  rim.position.set(-4.8, 5.8, -4.5);
  scene.add(rim);
  const warm = new THREE.PointLight(0xffdfae, 4.2, 14, 2);
  warm.position.set(4.2, 3.1, 3.2);
  scene.add(warm);
  // Backlight through the canopy: double-sided blades glow from behind the
  // way real leaves transmit light, instead of going flat dark.
  const backlight = new THREE.DirectionalLight(0xe4f5bc, 1.6);
  backlight.position.set(-2.5, 7.5, -6.5);
  scene.add(backlight);

  const camera = new THREE.PerspectiveCamera(31, 1, 0.04, 80);
  const homeTarget = center.clone();
  homeTarget.y = bounds.min.y + size.y * 0.49;
  const homeDirection = new THREE.Vector3(0.38, 0.12, 0.92).normalize();
  const fittedHomeCamera = (aspect) => {
    const safeAspect = Math.max(0.55, Number(aspect) || 1);
    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov * 0.5) * safeAspect);
    const fitHeight = size.y / (2 * Math.tan(verticalFov * 0.5));
    const fitWidth = Math.hypot(size.x, size.z) / (2 * Math.tan(horizontalFov * 0.5));
    const distance = Math.max(fitHeight, fitWidth, sphere.radius * 1.5) * 1.04;
    return homeTarget.clone().add(homeDirection.clone().multiplyScalar(distance));
  };
  const initialRect = host.getBoundingClientRect();
  const initialAspect = initialRect.width / Math.max(1, initialRect.height);
  camera.aspect = Math.max(0.55, initialAspect || 1);
  camera.updateProjectionMatrix();
  const homeCamera = fittedHomeCamera(camera.aspect);
  camera.position.copy(homeCamera);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.085;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = isTouch ? 1.15 : 0.9;
  controls.enablePan = false;
  controls.minDistance = Math.max(0.48, sphere.radius * 0.19);
  controls.maxDistance = homeCamera.distanceTo(homeTarget) * 1.6;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 2.25;
  controls.target.copy(homeTarget);
  controls.autoRotate = !reducedMotion && qualityTier !== 'mobile';
  controls.autoRotateSpeed = 0.2;

  const hud = host.querySelector('.viewer-hud');
  if (hud) {
    hud.innerHTML = isTouch
      ? '<span>Drag to spin</span><span>Pinch to zoom</span><span>Tap a gold ring</span>'
      : '<span>Drag to spin</span><span>Scroll to zoom</span><span>Click a gold ring</span>';
  }
  const anatomyLabel = document.createElement('div');
  anatomyLabel.dataset.plantAnatomyLabel = '';
  anatomyLabel.hidden = true;
  anatomyLabel.setAttribute('aria-live', 'polite');
  anatomyLabel.className = 'plant-anatomy-label';
  host.appendChild(anatomyLabel);

  // Visible tap markers on the six primary systems so visitors can see where
  // to tap; the other structures stay unmarked until selected via focus buttons.
  const PRIMARY_MARKERS = new Set(['root-system', 'stem-vascular', 'nodes-branching', 'leaf-module', 'flower-anatomy', 'trichomes-resin']);
  const markerTexture = createCanvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,20,13,0.72)'; ctx.fill();
    ctx.lineWidth = w * 0.07; ctx.strokeStyle = '#e8c96a'; ctx.stroke();
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = '#f4dc96'; ctx.fill();
  }, 128, 128);
  const markers = [];
  const occlusionRay = new THREE.Raycaster();
  let occlusionFrame = 0;
  const haloMaterial = new THREE.MeshBasicMaterial({ color: 0xa8f2ce, transparent: true, opacity: 0, wireframe: true, depthWrite: false, depthTest: false });
  const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false });
  const semantic = new Map();
  const hitVolumes = [];
  const proceduralAnchors = new Map();
  const contextualAnchors = new Map();
  if (specimen.mode === 'procedural-pbr') {
    const fanLeaves = (model.getObjectByName('FanLeaves')?.children || []).filter(object => object.name === 'FanLeaf');
    const nodeGroup = model.getObjectByName('Nodes');
    const nodes = nodeGroup?.userData.semanticParts || nodeGroup?.children || [];
    const flowers = model.getObjectByName('Flowers')?.children || [];
    const select = (items, count) => Array.from({length: Math.min(items.length, count)}, (_, i) =>
      items[Math.floor(i * items.length / Math.min(items.length, count))]);
    const instancePoint = (mesh, point, index = 0) => {
      if (mesh.isInstancedMesh) { const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix); point.applyMatrix4(matrix); }
      return mesh.localToWorld(point);
    };
    const pointAtCenter = object => instancePoint(object, new THREE.Vector3());
    const centralBlade = fan => { const record = fan.userData.centralBlade; return { mesh: model.getObjectById(record.meshId), index: record.index }; };
    const rootGroup = model.getObjectByName('Roots');
    const rootMeshes = rootGroup?.userData.semanticParts || rootGroup?.children || [];
    const mainRoot = rootMeshes.find(mesh => mesh.name === 'PrimaryRoot');
    const lateralRoots = rootMeshes.filter(mesh => mesh.name === 'LateralRoot');
    const fineRoots = rootMeshes.filter(mesh => mesh.name === 'FineRoot');
    const rootPoint = (mesh, t) => instancePoint(mesh, mesh.geometry.parameters.path.getPointAt(t));
    proceduralAnchors.set('root-system', [rootPoint(mainRoot, 0.52)]);
    proceduralAnchors.set('root-crown', [rootPoint(mainRoot, 0.05)]);
    proceduralAnchors.set('lateral-root', select(lateralRoots, 2).map(mesh => rootPoint(mesh, 0.5)));
    proceduralAnchors.set('root-tip', select(lateralRoots, 2).map(mesh => rootPoint(mesh, 1)));
    proceduralAnchors.set('fine-roots', select(fineRoots, 2).map(mesh => rootPoint(mesh, 0.7)));
    const representativeFans = select(fanLeaves, 4);
    proceduralAnchors.set('nodes-branching', select(nodes, 3).map(pointAtCenter));
    proceduralAnchors.set('leaf-module', representativeFans.map(fan => {
      const {mesh, index} = centralBlade(fan);
      return instancePoint(mesh, new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), 35), index);
    }));
    proceduralAnchors.set('petiole', select(fanLeaves, 2).map(fan =>
      pointAtCenter(fan.getObjectByName('FanLeafPetiole'))));
    proceduralAnchors.set('flower-anatomy', select(flowers, 3).map(flower =>
      new THREE.Box3().setFromObject(flower).getCenter(new THREE.Vector3())));
    // Visible structures have explicit geometry targets; internal or microscopic
    // structures use nearby visible anatomy as a context, not a false mesh claim.
    const stemGroup = model.getObjectByName('StemAndBranches');
    const stemMesh = stemGroup?.userData.semanticParts?.find(part => part.name === 'MainStem') || model.getObjectByName('MainStem');
    const stemPoint = t => rootPoint(stemMesh, t);
    const vertexPoint = (target, index) => { const mesh = target.mesh || target; return instancePoint(mesh, new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), index), target.mesh ? target.index : 0); };
    const centralBlades = representativeFans.map(centralBlade);
    const sampleBlades = select(centralBlades, 2);
    const apicalFlower = flowers[0];
    const parts = name => {
      const found = [];
      apicalFlower.traverse(object => { if (object.name === name) found.push(object); });
      return found;
    };
    const bracts = parts('FloralBracts');
    const sugars = parts('SugarLeaves');
    const stigmas = parts('StigmaBranches');
    const heads = parts('TrichomeHead');
    const stalks = parts('TrichomeStalk');
    proceduralAnchors.set('stem-vascular', [stemPoint(0.35), stemPoint(0.62)]);
    // Internode locations between actual neighboring node heights, using the stem curve.
    const axis = stemMesh.geometry.parameters.path;
    const pointAtHeight = y => {
      let lo = 0, hi = 1;
      for (let i = 0; i < 32; i += 1) {
        const mid = (lo + hi) / 2;
        if (axis.getPoint(mid).y < y) lo = mid;
        else hi = mid;
      }
      return stemMesh.localToWorld(axis.getPoint((lo + hi) / 2));
    };
    const betweenNodes = i => pointAtHeight((nodes[i].position.y + nodes[i + 1].position.y) / 2);
    proceduralAnchors.set('internode', [betweenNodes(3), betweenNodes(9)]);
    proceduralAnchors.set('leaflet', sampleBlades.map(blade => vertexPoint(blade, 35)));
    proceduralAnchors.set('leaf-margin', sampleBlades.map(blade => vertexPoint(blade, 34)));
    proceduralAnchors.set('leaf-blade', sampleBlades.map(blade => vertexPoint(blade, 35).lerp(vertexPoint(blade, 36), 0.45)));
    proceduralAnchors.set('leaf-venation', select(representativeFans, 2).map(fan => vertexPoint(fan.getObjectByName('FanLeafVeins'), 10)));
    proceduralAnchors.set('bract', select(bracts, 2).map(mesh => vertexPoint(mesh, 5)));
    proceduralAnchors.set('sugar-leaf', select(sugars, 2).map(mesh => vertexPoint(mesh, 20)));
    proceduralAnchors.set('stigma', [rootPoint(stigmas[0], 0.7)]);
    proceduralAnchors.set('trichomes-resin', [pointAtCenter(heads[0])]);
    proceduralAnchors.set('capitate-stalked-trichome', [pointAtCenter(stalks[0]).lerp(pointAtCenter(heads[0]), 0.5)]);
    proceduralAnchors.set('trichome-gland-head', [pointAtCenter(heads[0])]);
    proceduralAnchors.set('trichome-stalk', [pointAtCenter(stalks[0])]);
    contextualAnchors.set('apical-meristem', [stemPoint(1)]);
    contextualAnchors.set('axillary-bud', select(nodes, 2).map(pointAtCenter));
    contextualAnchors.set('xylem-pathway', [stemPoint(0.45)]);
    contextualAnchors.set('phloem-pathway', [stemPoint(0.60)]);
    contextualAnchors.set('stomatal-surface', [vertexPoint(sampleBlades[0], 36)]);
    contextualAnchors.set('preflower-site', [pointAtCenter(nodes[10])]);
    contextualAnchors.set('reproductive-biology', [pointAtCenter(bracts[0])]);
    contextualAnchors.set('pistillate-flower', [rootPoint(stigmas[0], 0.2)]);
    contextualAnchors.set('ovary-ovule', [pointAtCenter(bracts[0])]);
    contextualAnchors.set('inflorescence-axis', [pointAtCenter(apicalFlower)]);
    const allAnchors = [...proceduralAnchors.values(), ...contextualAnchors.values()].flat();
    host.dataset.specimenGeometryAnchoredSystems = String(proceduralAnchors.size);
    host.dataset.specimenContextAnchoredSystems = String(contextualAnchors.size);
    host.dataset.specimenAnchorCoordinatesFinite = String(allAnchors.every(point =>
      [point.x, point.y, point.z].every(Number.isFinite) && bounds.containsPoint(point)));
  }
  hotspots.forEach((meta) => {
    const group = new THREE.Group();
    group.userData.meta = meta;
    group.userData.anchors = [];
    const anchors = Array.isArray(meta.anchors) && meta.anchors.length ? meta.anchors : [[0.5, 0.5, 0.5]];
    group.userData.contextOnly = contextualAnchors.has(meta.id);
    const points = proceduralAnchors.get(meta.id) || contextualAnchors.get(meta.id) || anchors.map(anchorValue => normalizedPoint(bounds, anchorValue));
    points.forEach((point) => {
      group.userData.anchors.push(point);
      const radius = Math.max(isTouch ? 0.11 : 0.055, size.y * Number(meta.radius || 0.075));
      const hit = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), hitMaterial.clone());
      hit.position.copy(point);
      hit.userData.semanticGroup = group;
      hit.userData.priority = Number(meta.priority || 0);
      group.add(hit);
      hitVolumes.push(hit);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.03, 12, 8), haloMaterial.clone());
      halo.position.copy(point);
      halo.userData.highlightHalo = true;
      group.add(halo);
      if (PRIMARY_MARKERS.has(meta.id) && group.userData.anchors.length === 1) {
        const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }));
        marker.position.copy(point);
        marker.scale.setScalar(size.y * (isTouch ? 0.042 : 0.032));
        marker.renderOrder = 10;
        marker.userData.markerGroup = group;
        marker.userData.baseScale = size.y * (isTouch ? 0.042 : 0.032);
        group.add(marker);
        markers.push(marker);
      }
    });
    semantic.set(meta.id, group);
    scene.add(group);
  });

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(2, 2);
  let hovered = null;
  let selected = null;
  const taps = createAtlasTapTracker(7);
  let cameraGoal = null;
  let targetGoal = null;
  let active = true;
  let disposed = false;
  let lastRenderAt = -Infinity;
  const conceptHighlightIds = new Set(); // standard-features concept halos

  function setHaloState(group, state) {
    group?.traverse((object) => {
      if (!object.userData.highlightHalo || !object.material) return;
      object.material.opacity = state === 'selected' ? 0.32 : state === 'hover' ? 0.18 : 0;
    });
  }

  function refreshHighlights() {
    semantic.forEach((group, id) => {
      if (group === selected) setHaloState(group, 'selected');
      else if (group === hovered || conceptHighlightIds.has(id)) setHaloState(group, 'hover');
      else setHaloState(group, 'off');
    });
    markers.forEach((marker) => {
      const group = marker.userData.markerGroup;
      const isSelected = group === selected;
      marker.material.color.set(isSelected || conceptHighlightIds.has(group?.userData?.meta?.id) ? 0x9fe870 : 0xffffff);
      marker.userData.baseOpacity = selected && !isSelected ? 0.4 : 0.95;
      marker.material.opacity = marker.userData.baseOpacity;
      marker.userData.stateScale = isSelected ? 1.45 : group === hovered ? 1.25 : 1;
    });
  }

  function updateInspectionState(group) {
    const id = group?.userData?.meta?.id || 'whole';
    host.dataset.plantInspection = id;
    host.dataset.rootCutaway = id.startsWith('root') ? 'active' : 'resting';
    host.dataset.isolation = group ? 'active' : 'off';
    window.dispatchEvent(new CustomEvent('plant-atlas:selection', {detail:{id}}));
  }

  function describe(group, mode = 'hover') {
    const meta = group?.userData?.meta;
    if (!meta) return;
    const contextOnly = group.userData.contextOnly === true;
    if (tooltip) {
      tooltip.innerHTML = `<strong>${escapeHTML(meta.label)}</strong><span>${contextOnly ? 'Location context · detail in module' : mode === 'selected' ? 'Selected · zoomed for inspection' : 'Click to inspect this structure'}</span>`;
      tooltip.hidden = false;
    }
    if (inspector && inspectorKicker && inspectorTitle && inspectorCopy && inspectorLink) {
      inspectorKicker.textContent = mode === 'selected' ? 'Selected structure' : '3D plant structure';
      inspectorTitle.textContent = meta.label;
      inspectorCopy.textContent = meta.copy + (contextOnly ? ' This whole-plant marker shows the anatomical region; the structure itself is not separately modeled. Open the module for detail.' : '');
      inspectorLink.href = meta.route;
      inspectorLink.textContent = `Open ${meta.label} module →`;
      inspector.classList.add('active');
    }
    if (mode === 'selected') {
      anatomyLabel.innerHTML = `<strong>${escapeHTML(meta.label)}</strong><span>${escapeHTML(contextOnly ? 'Location context · detail in module' : meta.detail || 'Living plant anatomy')}</span>`;
      anatomyLabel.hidden = false;
    }
  }

  function labelAnchor(group) {
    const anchors = group?.userData?.anchors || [];
    if (!anchors.length) return center.clone();
    // Focus a representative structure, not the empty space between dispersed organs.
    return (group.userData.activeAnchor || anchors[0]).clone();
  }

  function updateAnatomyLabel() {
    if (!selected || anatomyLabel.hidden) return;
    const anchor = labelAnchor(selected).clone();
    anchor.y += size.y * 0.04;
    anchor.project(camera);
    if (anchor.z < -1 || anchor.z > 1) {
      anatomyLabel.hidden = true;
      return;
    }
    anatomyLabel.hidden = false;
    const rect = canvas.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const labelX = rect.left - hostRect.left + (anchor.x * 0.5 + 0.5) * rect.width;
    const labelY = rect.top - hostRect.top + (-anchor.y * 0.5 + 0.5) * rect.height;
    anatomyLabel.style.left = `${THREE.MathUtils.clamp(labelX, 84, Math.max(84, hostRect.width - 84))}px`;
    anatomyLabel.style.top = `${THREE.MathUtils.clamp(labelY, 44, Math.max(44, hostRect.height - 44))}px`;
  }

  function pointerToCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  function hitTest(event) {
    pointerToCanvas(event);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(hitVolumes, false);
    if (!hits.length) return null;
    hits.sort((a, b) => Number(b.object.userData.priority || 0) - Number(a.object.userData.priority || 0) || a.distance - b.distance);
    return hits[0].object.userData.semanticGroup || null;
  }

  let specimenController = null;
  function focusSystem(id) {
    if (host.dataset.controlsReady !== 'true') return;
    if (id === 'whole') return resetView();
    const group = semantic.get(id);
    if (!group) return;
    selected = group;
    group.userData.activeAnchor = group.userData.anchors.reduce((nearest, point) =>
      point.distanceToSquared(camera.position) < nearest.distanceToSquared(camera.position) ? point : nearest, group.userData.anchors[0]);
    hovered = null;
    controls.autoRotate = false;
    refreshHighlights();
    updateInspectionState(group);
    specimenController?.setActiveStructure(id);
    describe(group, 'selected');
    focusButtons.forEach((button) => button.classList.toggle('active', button.dataset.plantFocus === id));
    const target = labelAnchor(group);
    const focusFactor = THREE.MathUtils.clamp(Number(group.userData.meta?.focus || 0.35), 0.13, 0.7);
    const distance = Math.max(0.52, sphere.radius * focusFactor);
    const direction = camera.position.clone().sub(controls.target).normalize();
    cameraGoal = target.clone().add(direction.multiplyScalar(distance));
    targetGoal = target.clone();
    if (id.startsWith('root')) cameraGoal.y = Math.max(bounds.min.y + size.y * 0.09, target.y + size.y * 0.12);
    if (reducedMotion) {
      camera.position.copy(cameraGoal);
      controls.target.copy(targetGoal);
      cameraGoal = null;
      targetGoal = null;
    }
  }

  function resetView() {
    if (host.dataset.controlsReady !== 'true') return;
    selected = null;
    hovered = null;
    specimenController?.setActiveStructure(null);
    controls.autoRotate = !reducedMotion && qualityTier !== 'mobile';
    updateInspectionState(null);
    refreshHighlights();
    focusButtons.forEach((button) => button.classList.remove('active'));
    if (tooltip) tooltip.hidden = true;
    anatomyLabel.hidden = true;
    inspector?.classList.remove('active');
    if (reducedMotion) {
      camera.position.copy(homeCamera);
      controls.target.copy(homeTarget);
      cameraGoal = null;
      targetGoal = null;
    } else {
      cameraGoal = homeCamera.clone();
      targetGoal = homeTarget.clone();
    }
  }

  function resize() {
    const rect = host.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(420, rect.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    homeCamera.copy(fittedHomeCamera(camera.aspect));
    controls.maxDistance = homeCamera.distanceTo(homeTarget) * 1.6;
    if (host.dataset.plantInspection === 'whole' && !cameraGoal && !taps.active) {
      camera.position.copy(homeCamera);
      controls.target.copy(homeTarget);
    }
  }

  controls.addEventListener('start', () => {
    controls.autoRotate = false;
    cameraGoal = null;
    targetGoal = null;
  });
  // Pinch focal point: OrbitControls dollies toward the orbit target only,
  // so a two-finger drag also pans camera+target together by the midpoint
  // movement. Zoom then happens around where the fingers actually are.
  const pinchPointers = new Map();
  let pinchMidpoint = null;
  const pinchMid = () => {
    const points = [...pinchPointers.values()];
    return points.length === 2 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } : null;
  };
  canvas.addEventListener('pointerdown', (event) => {
    pinchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinchMidpoint = pinchMid();
    if (controls.enabled === false) return;
    taps.down(event);
    canvas.closest?.('.plant-viewport')?.querySelector('.viewer-hud')?.classList.add('hud-dim');
    if (!event.isPrimary || event.button !== 0) return;
    controls.autoRotate = false;
    cameraGoal = null;
    targetGoal = null;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pinchPointers.has(event.pointerId)) {
      pinchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const mid = pinchMid();
      if (mid && pinchMidpoint && controls.enabled !== false) {
        const rect = canvas.getBoundingClientRect();
        const distance = camera.position.distanceTo(controls.target);
        const worldPerPixel = (2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, rect.height);
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        const shift = right.multiplyScalar(-(mid.x - pinchMidpoint.x) * worldPerPixel)
          .add(up.multiplyScalar((mid.y - pinchMidpoint.y) * worldPerPixel));
        // Keep the plant from being panned out of reach.
        const nextTarget = controls.target.clone().add(shift);
        if (nextTarget.distanceTo(homeTarget) < sphere.radius * 1.1) {
          controls.target.copy(nextTarget);
          camera.position.add(shift);
        }
      }
      pinchMidpoint = mid;
    }
    taps.move(event);
    if (isTouch || taps.active || controls.enabled === false) return;
    const next = hitTest(event);
    if (next === hovered) return;
    hovered = next;
    refreshHighlights();
    if (hovered) {
      describe(hovered, selected === hovered ? 'selected' : 'hover');
      canvas.style.cursor = 'pointer';
    } else {
      if (tooltip) tooltip.hidden = true;
      canvas.style.cursor = 'grab';
    }
  });
  canvas.addEventListener('pointerleave', (event) => {
    if (!canvas.hasPointerCapture(event.pointerId)) taps.cancel(event);
    hovered = null;
    refreshHighlights();
    if (tooltip) tooltip.hidden = true;
    canvas.style.cursor = 'grab';
  });
  const releasePinchPointer = (event) => { pinchPointers.delete(event.pointerId); pinchMidpoint = pinchMid(); };
  canvas.addEventListener('pointercancel', (event) => { releasePinchPointer(event); taps.cancel(event); });
  canvas.addEventListener('lostpointercapture', (event) => taps.cancel(event));
  canvas.addEventListener('blur', () => taps.cancel());
  let lastTapAt = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  canvas.addEventListener('pointerup', (event) => {
    releasePinchPointer(event);
    if (!taps.up(event) || controls.enabled === false) return;
    canvas.closest?.('.plant-viewport')?.querySelector('.viewer-hud')?.classList.add('hud-dim');
    const group = hitTest(event);
    const now = event.timeStamp || Date.now();
    const isDoubleTap = now - lastTapAt < 380 && Math.hypot(event.clientX - lastTapX, event.clientY - lastTapY) < 48;
    lastTapAt = isDoubleTap ? 0 : now;
    lastTapX = event.clientX;
    lastTapY = event.clientY;
    if (group) focusSystem(group.userData.meta.id);
    else if (isDoubleTap) resetView();
  });

  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', 'Interactive 3D plant. Drag to spin, pinch or scroll to zoom, tap a gold ring to inspect a part. Arrow keys spin, plus and minus zoom, R resets the view.');
  canvas.addEventListener('keydown', (event) => {
    const orbitStep = 0.12;
    const zoomStep = 0.9;
    if (event.key === 'r' || event.key === 'R' || event.key === 'Home') {
      event.preventDefault();
      resetView();
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', '+', '=', '-', '_'].includes(event.key)) return;
    controls.autoRotate = false;
    cameraGoal = null;
    targetGoal = null;
    const offset = camera.position.clone().sub(controls.target);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), event.key === 'ArrowLeft' ? orbitStep : -orbitStep);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      camera.position.copy(controls.target).add(offset.setLength(Math.max(controls.minDistance, offset.length() * zoomStep)));
      controls.update();
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      camera.position.copy(controls.target).add(offset.setLength(Math.min(controls.maxDistance, offset.length() / zoomStep)));
      controls.update();
    }
  });

  focusButtons.forEach((button) => button.addEventListener('click', () => focusSystem(button.dataset.plantFocus)));
  const PART_ORDER = ['root-system', 'stem-vascular', 'nodes-branching', 'leaf-module', 'flower-anatomy', 'trichomes-resin'];
  const stepPart = (step) => {
    const current = selected ? PART_ORDER.indexOf(selected.userData.meta.id) : -1;
    const next = PART_ORDER[(current + step + PART_ORDER.length) % PART_ORDER.length];
    focusSystem(next);
  };
  focusButtons[0]?.ownerDocument?.querySelector('[data-plant-prev]')?.addEventListener('click', () => stepPart(-1));
  focusButtons[0]?.ownerDocument?.querySelector('[data-plant-next]')?.addEventListener('click', () => stepPart(1));

  const externalFocusHandler = (event) => {
    const id = event?.detail?.id;
    if (typeof id === 'string' && semantic.has(id)) focusSystem(id);
  };
  window.addEventListener('plant-atlas:focus', externalFocusHandler);
  resetButton?.addEventListener('click', resetView);

  // --- Sectioning / specimen controller / annotation / microscopy (v4.4) ---
  // One annotation system: DOM gold-ring markers replace the sprites.
  markers.forEach((marker) => { marker.visible = false; });
  canvas.style.touchAction = 'none'; // orbit/pinch own the gesture; pins use manipulation
  let needsRender = true;
  const requestRender = () => { needsRender = true; };
  controls.addEventListener('change', requestRender);
  // ?perf=1 turns on the calibrated-budget perf monitor + overlay and
  // exposes window.plantAtlasPerf.report() for human device telemetry.
  if (perfRequested(location.search)) {
    window.plantAtlasPerf = createPerfMonitor({ renderer, tier: qualityTier, host });
  }
  const perf = resolvePerfHook(window);
  const materialLibrary = createMaterialLibrary(THREE, { tier: qualityTier, reducedMotion });
  const sectioning = createSectioning(THREE, { renderer, scene, isMobile: qualityTier === 'mobile', requestRender });
  const microscopy = createMicroscopicScene(THREE, { renderer, materialLibrary, requestRender, perf });
  const organGroups = {
    root_system: model.getObjectByName('Roots'),
    stem_anatomy: model.getObjectByName('StemAndBranches'),
    vascular_system: model.getObjectByName('StemAndBranches'),
    branches: model.getObjectByName('StemAndBranches'),
    meristems: model.getObjectByName('Nodes'),
    leaves: model.getObjectByName('FanLeaves'),
    flower_female: model.getObjectByName('Flowers'),
    trichomes: model.getObjectByName('Flowers'),
  };
  // Closed seed proxy: the mature specimen has no seed mesh, so seed and
  // germination stages show this instead of pretending the plant is a seed.
  const seedProxy = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 18), materialLibrary.get('seed_pericarp'));
  seedProxy.name = 'SeedProxy';
  seedProxy.scale.set(0.8, 1.05, 0.62);
  seedProxy.position.copy(center).setY(bounds.min.y + size.y * 0.32);
  seedProxy.visible = false;
  scene.add(seedProxy);
  organGroups.seeds = seedProxy;
  const restPositions = new Map();
  for (const group of new Set(Object.values(organGroups).filter(Boolean))) {
    restPositions.set(group, group.position.clone());
  }
  let explodedAmount = 0;
  const evidenceById = new Map();
  const hashState = decodeHashState(location.hash);
  specimenController = createSpecimenController({
    evidence: [],
    initial: hashState,
    onChange: (state, reason) => applySpecimenState(state, reason),
  });
  const plateLinks = new Map();
  const annotationEngine = createAnnotationEngine(THREE, {
    host, camera, evidenceById, plateLinks,
    onSelect: (id, { mode } = {}) => { focusSystem(id); if (mode) specimenController.setMode(mode); },
    requestRender,
  });
  const specimenUI = buildSpecimenControls(host, {
    controller: specimenController,
    evidenceFor: (id) => specimenController.evidenceFor(id),
    onCutaway: (state, offset) => {
      if (offset !== undefined) sectioning.setOffset(offset);
      else applySectioning(state);
      requestRender();
    },
    onMicroscope: (id, maturation) => {
      if (!id) { microscopy.clear(); host.dataset.plantViewMode = 'macro'; }
      else {
        host.dataset.plantViewMode = 'micro';
        if (maturation) microscopy.setMaturation(maturation);
        else microscopy.show(id);
      }
      specimenUI.sync(specimenController.state);
      requestRender();
    },
  });
  host.dataset.plantViewMode = 'macro';

  function applySectioning(state) {
    if (!state.sectioningActive || !state.sectionOrgan) { sectioning.deactivate(); return; }
    const organ = state.sectionOrgan;
    const group = organGroups[organ];
    const anchor = organ === 'seeds'
      ? seedProxy.position.clone()
      : (selected?.userData?.anchors?.[0]?.clone() || center.clone());
    const normal = organ === 'leaves'
      ? new THREE.Vector3(0.8, 0.25, 0.4).normalize() // perpendicular to the midrib
      : organ === 'flower_female' || organ === 'seeds'
        ? new THREE.Vector3(0, 0, 1)
        : new THREE.Vector3(0, 1, 0);
    sectioning.setActive(organ, {
      anchor, normal, radius: Math.max(0.22, size.y * 0.07), organRoot: group || null,
    });
    host.dataset.sectioningOrgan = organ;
    host.dataset.sectioningEligibility = sectioning.eligibility(organ) || '';
  }

  function applySpecimenState(state, reason) {
    const stage = state.stage;
    const showSeed = stage === 'seed' || stage === 'germination';
    seedProxy.visible = showSeed;
    const visibility = {
      root_system: stage !== 'seed',
      stem_anatomy: !showSeed,
      branches: ['vegetative', 'pre_flower', 'flowering', 'senescence'].includes(stage),
      meristems: !showSeed,
      leaves: !showSeed,
      flower_female: ['pre_flower', 'flowering', 'senescence'].includes(stage),
      trichomes: ['pre_flower', 'flowering', 'senescence'].includes(stage),
    };
    for (const [id, group] of Object.entries(organGroups)) {
      if (!group || id === 'seeds' || id === 'vascular_system') continue;
      group.visible = visibility[id] !== false;
    }
    if (state.mode === 'isolated' && state.activeStructureId) {
      const keep = organGroups[evidenceIdForHotspot(state.activeStructureId)];
      for (const group of new Set(Object.values(organGroups).filter(Boolean))) {
        if (group !== keep && group !== seedProxy) group.visible = false;
      }
      if (keep) keep.visible = true;
    }
    materialLibrary.applyStage(stage);
    annotationEngine.syncWithSpecimenState(state);
    specimenUI.sync(state);
    if (['sectioning', 'stage', 'mode', 'selection'].includes(reason)) applySectioning(state);
    host.dataset.specimenStage = stage;
    host.dataset.specimenMode = state.mode;
    try { history.replaceState(null, '', encodeHashState(state)); } catch { /* hash is best-effort */ }
    applyStandardState(); // timelapse/morphotype/sex transforms survive stage+mode changes
    if (reason === 'stage') window.dispatchEvent(new CustomEvent('plant-atlas:stage', { detail: { stage } }));
    requestRender();
  }

  // --- Standard features (timelapse / morphotype / sex / concepts) ---
  // Driven by atlas-standard-features-v1.mjs via window events. All factors
  // are unitless illustrative proportions, not measurements. Organ groups
  // share the crown origin, so scaling grows the shoot up / roots down.
  const maleProxy = (() => {
    // Illustrative pollen-sac clusters hanging at node heights; marker-level
    // proxy geometry, not separately modelled male anatomy.
    const group = new THREE.Group();
    group.name = 'MaleInflorescenceProxy';
    const rand = createSeededRandom(0x9a1e);
    const sacGeo = new THREE.SphereGeometry(0.055, 10, 8);
    const stalkGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.16, 5);
    const sacMat = materialLibrary.get('bract_female');
    const stalkMat = materialLibrary.get('stem_green');
    for (let node = 0; node < 7; node += 1) {
      const y = center.y + size.y * (0.02 + node * 0.065);
      const count = 5 + node;
      for (let i = 0; i < count; i += 1) {
        const angle = rand() * Math.PI * 2;
        const r = 0.14 + rand() * 0.3;
        const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
        const stalk = new THREE.Mesh(stalkGeo, stalkMat);
        stalk.position.set(x, y - 0.06, z);
        stalk.rotation.z = Math.cos(angle) * 0.5;
        stalk.rotation.x = -Math.sin(angle) * 0.5;
        const sac = new THREE.Mesh(sacGeo, sacMat);
        sac.name = 'PollenSacProxy';
        sac.scale.set(0.75, 1.35, 0.75); // hanging teardrop sac
        sac.position.set(x * 1.15, y - 0.16 - rand() * 0.08, z * 1.15);
        group.add(stalk, sac);
      }
    }
    group.visible = false;
    scene.add(group);
    return group;
  })();
  let standardDetail = null;
  function applyStandardState() {
    if (!standardDetail) return;
    const p = standardDetail.params;
    const height = Math.max(0.001, p.shoot * Math.sqrt(p.stature * p.internode));
    const shootGroups = [organGroups.stem_anatomy, organGroups.meristems].filter(Boolean);
    for (const g of new Set(shootGroups)) g.scale.set(p.spread, height, p.spread);
    if (organGroups.leaves) {
      organGroups.leaves.scale.set(
        Math.max(0.001, p.spread * p.leaf * p.leafletWidth), height,
        Math.max(0.001, p.spread * p.leaf * p.leafletWidth));
    }
    const flowerScale = Math.max(0.001, p.flower);
    if (organGroups.flower_female) {
      organGroups.flower_female.scale.set(p.spread * flowerScale, height * flowerScale, p.spread * flowerScale);
    }
    maleProxy.scale.set(p.spread * flowerScale, height * flowerScale, p.spread * flowerScale);
    if (organGroups.root_system) organGroups.root_system.scale.setScalar(Math.max(0.001, p.root));
    seedProxy.scale.set(0.8 * Math.max(0.001, p.seed), 1.05 * Math.max(0.001, p.seed), 0.62 * Math.max(0.001, p.seed));
    materialLibrary.setSenescenceFactor(p.senescence);
    const isolated = specimenController?.state.mode === 'isolated';
    if (!isolated) {
      seedProxy.visible = p.seed > 0.02;
      if (organGroups.root_system) organGroups.root_system.visible = p.root > 0.02;
      for (const g of new Set([...shootGroups, organGroups.leaves].filter(Boolean))) g.visible = p.shoot > 0.02;
      if (organGroups.flower_female) organGroups.flower_female.visible = p.flower > 0.02 && standardDetail.sex === 'female';
      maleProxy.visible = p.flower > 0.02 && standardDetail.sex === 'male';
    } else if (organGroups.flower_female?.visible || maleProxy.visible) {
      // Isolated flower view follows the sex toggle.
      if (organGroups.flower_female) organGroups.flower_female.visible = standardDetail.sex === 'female';
      maleProxy.visible = standardDetail.sex === 'male';
    }
    host.dataset.standardStage = standardDetail.stage;
    host.dataset.standardSex = standardDetail.sex;
    host.dataset.standardMorphotype = standardDetail.morphotype;
    requestRender();
  }
  const standardHandler = (event) => {
    if (!event?.detail?.params) return;
    standardDetail = event.detail;
    if (specimenController && specimenController.state.stage !== standardDetail.stage) {
      specimenController.setStage(standardDetail.stage); // re-enters applySpecimenState -> applyStandardState
    } else applyStandardState();
  };
  const highlightHandler = (event) => {
    conceptHighlightIds.clear();
    for (const id of event?.detail?.ids ?? []) if (semantic.has(id)) conceptHighlightIds.add(id);
    host.dataset.conceptHighlight = [...conceptHighlightIds].join(',');
    refreshHighlights();
    requestRender();
  };
  window.addEventListener('plant-atlas:standard', standardHandler);
  window.addEventListener('plant-atlas:highlight', highlightHandler);

  loadJSON('/atlas/data/evidence-registry-v1.json', { structures: [] }).then((doc) => {
    const entries = Array.isArray(doc?.structures) ? doc.structures : [];
    for (const entry of entries) evidenceById.set(entry.structureId, entry);
    loadJSON('/atlas/assets/atlas-visual-manifest-v1.json', { slots: [] }).then((manifest) => {
      for (const slot of manifest.slots || []) {
        if (slot.approvalStatus !== 'approved' || slot.enabled !== true) continue;
        for (const id of slot.structureIds || []) if (!plateLinks.has(id)) plateLinks.set(id, `#plate-${slot.slotId.toLowerCase()}`);
      }
    }).catch(() => {});
    specimenController.setEvidence(entries);
    host.dataset.evidenceEntries = String(entries.length);
    host.dataset.evidenceUnreviewed = String(entries.filter((e) => e.reviewStatus === 'unreviewed').length);
    annotationEngine.setAnnotations(
      [...semantic.entries()]
        .filter(([id]) => PRIMARY_MARKERS.has(id))
        .map(([id, group]) => ({
          structureId: id,
          label: group.userData.meta?.label,
          anchor: group.userData.anchors[0],
        })),
    );
    specimenUI.sync(specimenController.state);
    requestRender();
  });
  applySpecimenState(specimenController.state, 'init');
  if (hashState.activeStructureId && semantic.has(hashState.activeStructureId)) {
    focusSystem(hashState.activeStructureId);
  }
  if (hashState.sectioningActive) specimenController.setSectioning(true);
  if (hashState.microscope) {
    host.dataset.plantViewMode = 'micro';
    microscopy.show(hashState.microscope);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();
  const visibilityObserver = new IntersectionObserver(([entry]) => { active = Boolean(entry?.isIntersecting); }, { rootMargin: '180px' });
  visibilityObserver.observe(host);

  controls.update();
  renderer.render(scene, camera);
  host.dataset.controlsReady = 'true';
  host.dataset.renderState = 'ready';
  setStatus(`${specimen.label} · ${qualityTier} quality`, 'ready');
  const requestedFocus = new URLSearchParams(location.search).get('focus');
  if (requestedFocus && semantic.has(requestedFocus)) focusSystem(requestedFocus);

  let contextLost = false;
  const contextRecovery = attachContextRecovery({
    canvas, renderer, scene, host, requestRender,
    renderFrame: () => (host.dataset.plantViewMode === 'micro'
      ? microscopy.render() : renderer.render(scene, camera)),
    stopLoop: () => {},
    startLoop: () => {},
    onLost: () => {
      contextLost = true;
      taps.cancel();
      cameraGoal = null;
      targetGoal = null;
      controls.enabled = false;
      host.dataset.controlsReady = 'false';
      if (fallback) fallback.hidden = false;
      setStatus('3D graphics interrupted · anatomy reference remains available', 'error');
    },
    onRestored: () => {
      if (disposed) return;
      contextLost = false;
      controls.enabled = true;
      if (fallback) fallback.hidden = true;
      host.dataset.controlsReady = 'true';
      setStatus(`${specimen.label} · restored`, 'ready');
      requestRender();
    },
  });

  renderer.setAnimationLoop((time) => {
    if (!active || disposed || contextLost) return;
    if (time - lastRenderAt < frameInterval) return;
    const microActive = host.dataset.plantViewMode === 'micro';
    const explodedTarget = specimenController.state.mode === 'exploded' ? 1 : 0;
    const animating = Boolean(cameraGoal) || Math.abs(explodedTarget - explodedAmount) > 0.002
      || materialLibrary.tick(1 / 60);
    // Zero-idle on mobile: no frame unless something asked for one.
    if (qualityTier === 'mobile' && !needsRender && !animating && !microActive) return;
    needsRender = false;
    lastRenderAt = time;
    if (Math.abs(explodedTarget - explodedAmount) > 0.002) {
      explodedAmount += (explodedTarget - explodedAmount) * (reducedMotion ? 1 : 0.09);
      for (const [id, group] of Object.entries(organGroups)) {
        if (!group || !restPositions.has(group)) continue;
        const [x, y, z] = explodedOffset(id, explodedAmount, size.y * 0.09);
        group.position.copy(restPositions.get(group)).add(new THREE.Vector3(x, y, z));
      }
    }
    if (cameraGoal && targetGoal) {
      camera.position.lerp(cameraGoal, 0.075);
      controls.target.lerp(targetGoal, 0.09);
      if (camera.position.distanceTo(cameraGoal) < 0.018 && controls.target.distanceTo(targetGoal) < 0.014) {
        cameraGoal = null;
        targetGoal = null;
      }
    }
    controls.update();
    if (!reducedMotion && !document.hidden) {
      // Lifelike motion: wind sway/flutter via shared shader uniform,
      // trichome glint shimmer, and a barely-there sunlight breathing.
      if (model.userData.windTime) model.userData.windTime.value = time * 0.001;
      if (model.userData.glintMaterial) model.userData.glintMaterial.opacity = 0.42 + Math.sin(time * 0.0016) * 0.14 + Math.sin(time * 0.0047) * 0.06;
      key.intensity = (qualityTier === 'mobile' ? 3.3 : 4.25) * (1 + Math.sin(time * 0.00035) * 0.035);
    }
    if (markers.length) {
      const pulse = reducedMotion ? 1 : 1 + Math.sin(time * 0.0024) * 0.09;
      // Raycast occlusion, throttled: a marker behind the stem/root mass dims
      // even when its horizontal facing looks front. Non-instanced meshes
      // only (merged tubes make this cheap); instanced foliage is skipped.
      occlusionFrame = (occlusionFrame + 1) % 8;
      if (occlusionFrame === 0) {
        for (const marker of markers) {
          const world = marker.getWorldPosition(new THREE.Vector3());
          const toMarker = world.clone().sub(camera.position);
          const markerDistance = toMarker.length();
          occlusionRay.set(camera.position, toMarker.normalize());
          occlusionRay.far = markerDistance - 0.18;
          const blocked = occlusionRay.intersectObject(model, true)
            .some((hit) => hit.object.isMesh && !hit.object.isInstancedMesh && hit.object.visible);
          marker.userData.occluded = blocked;
        }
      }
      // Dim markers on the far side of the specimen so depth reads clearly;
      // selected marker stays fully visible. Cheap dot product, no raycast.
      // Horizontal facing only, so the low root marker is not dimmed by height.
      const toCamera = camera.position.clone().sub(center).setY(0).normalize();
      markers.forEach((marker) => {
        marker.scale.setScalar(marker.userData.baseScale * (marker.userData.stateScale || 1) * pulse);
        const facing = marker.position.clone().sub(center).setY(0).normalize().dot(toCamera);
        const depthFade = marker.userData.markerGroup === selected ? 1 : THREE.MathUtils.clamp(0.45 + facing * 0.55, 0.22, 1) * (marker.userData.occluded ? 0.3 : 1);
        marker.material.opacity = (marker.userData.baseOpacity ?? 0.95) * depthFade;
      });
    }
    updateAnatomyLabel();
    if (microActive) {
      microscopy.camera.aspect = camera.aspect;
      microscopy.camera.updateProjectionMatrix();
      microscopy.render();
      specimenUI.setScaleBar(microscopy.scaleBar(host.getBoundingClientRect().height));
    } else {
      perf.tick('macro');
      sectioning.render(camera);
      annotationEngine.update();
    }
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    controls.dispose();
    contextRecovery.dispose();
    annotationEngine.dispose();
    specimenUI.dispose();
    sectioning.dispose();
    microscopy.dispose();
    materialLibrary.dispose();
    window.removeEventListener('plant-atlas:focus', externalFocusHandler);
    window.removeEventListener('plant-atlas:standard', standardHandler);
    window.removeEventListener('plant-atlas:highlight', highlightHandler);
    anatomyLabel.remove();
    environment?.dispose();
    pmrem?.dispose();
    const disposedGeometry = new Set();
    const disposedMaterial = new Set();
    const disposedTexture = new Set();
    scene.traverse((object) => {
      if (object.geometry && !disposedGeometry.has(object.geometry)) {
        disposedGeometry.add(object.geometry);
        object.geometry.dispose?.();
      }
      const list = Array.isArray(object.material) ? object.material : [object.material];
      list.filter(Boolean).forEach((material) => {
        if (disposedMaterial.has(material)) return;
        disposedMaterial.add(material);
        for (const value of Object.values(material)) {
          if (value?.isTexture && !disposedTexture.has(value)) {
            disposedTexture.add(value);
            value.dispose?.();
          }
        }
        material.dispose?.();
      });
    });
    renderer.dispose();
  }

  window.addEventListener('pagehide', dispose, { once: true });
  return true;
}

export const bootPlantAtlasV4 = bootPhotorealAtlas;
