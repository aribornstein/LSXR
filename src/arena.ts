import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOARD_SIZE, CELL_SIZE, GRID_SIZE, cellCenter, type Game } from './game';

export const graphite = new THREE.MeshStandardMaterial({ color: 0x14252c, roughness: 0.4, metalness: 0.54 });
export const alloy = new THREE.MeshStandardMaterial({ color: 0x45646d, roughness: 0.35, metalness: 0.34 });
export const diode = new THREE.MeshBasicMaterial({ color: 0x75edff });
const deepTeal = new THREE.MeshStandardMaterial({ color: 0x163c44, roughness: 0.52 });

export function housing(width: number, height: number, depth: number, bevel: number, material: THREE.Material) {
  return new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 1, bevel), material);
}

export function paintSurface(width: number, height: number, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d')!;
  context.scale(scale, scale);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { context, texture };
}

const floorVertex = /* glsl */ `
  varying vec2 floorUV;
  void main() {
    floorUV = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const floorFragment = /* glsl */ `
  varying vec2 floorUV;
  uniform vec4 tiles[${GRID_SIZE * GRID_SIZE}];
  uniform float seconds;
  uniform float player;
  uniform float hover;
  uniform float steppedAt;
  uniform float finishedAt;
  uniform float outcome;
  uniform vec2 impact;
  uniform float preview;
  uniform float optical;

  float stroke(float distance, float width, float feather) {
    return 1.0 - smoothstep(width, width + feather, abs(distance));
  }

  void main() {
    vec2 p = (floorUV - 0.5) * 3.34;
    float edge = max(abs(p.x), abs(p.y)) - 1.5;
    float bevel = (abs(p.x) + abs(p.y) - 2.94) * 0.7071;
    float rim = max(edge, bevel);
    float footprint = 1.0 - smoothstep(-0.004, 0.005, rim);
    float gap = max(fwidth(p.x), fwidth(p.y));
    float seam = stroke(rim, 0.0035, max(0.002, gap));
    float glow = 1.0 - smoothstep(0.0, 0.165, abs(rim));
    float halo = glow * glow * glow * 0.72;
    vec3 cyan = vec3(0.018, 0.69, 0.96);
    vec3 color = mix(cyan, vec3(0.64, 0.97, 1.0), seam * 0.86);
    float opacity = max(halo, seam * 0.98);

    if (footprint > 0.0) {
      vec2 grid = clamp((p + 1.5) / ${CELL_SIZE.toFixed(2)}, 0.0, ${(GRID_SIZE - 0.001).toFixed(3)});
      vec2 key = floor(grid);
      int index = int(key.y) * ${GRID_SIZE} + int(key.x);
      float tileIndex = float(index);
      vec2 f = fract(grid);
      float line = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.5;
      float gridLine = stroke(line, 0.0018, max(0.002, gap));
      vec2 vertex = min(f, 1.0 - f);
      float gridDot = 1.0 - smoothstep(0.019, 0.03, length(vertex));
      vec4 tile = tiles[index];

      vec3 tint = vec3(0.008, 0.14, 0.25);
      float shade = 0.51;
      if (tile.x == 1.0) {
        tint = vec3(0.025, 0.24, 0.29);
        shade = 0.54;
      }
      if (tile.x == 2.0 || tile.x == 3.0) {
        tint = vec3(0.21, 0.035, 0.064);
        shade = tile.x == 2.0 ? 0.53 : 0.68;
      }

      float age = seconds - tile.y;
      float reveal = 0.0;
      if (tile.x == 1.0 && age >= 0.0 && age < 0.46) {
        float head = age / 0.46;
        reveal = exp(-abs(f.y - head) * 17.0) * (1.0 - head);
      }
      float gridLight = gridLine * 0.53 + gridDot * 0.33;
      float insideEdge = stroke(line - 0.012, 0.003, max(0.003, gap));
      if (tileIndex == player) {
        float stepPulse = exp(-max(0.0, seconds - steppedAt) * 6.0);
        vec3 mint = vec3(0.028, 0.87, 0.52);
        float strength = max(insideEdge * 0.96, (0.54 + stepPulse * 0.29) * exp(-line * 15.0));
        tint = mix(tint, mint, strength);
        shade = max(shade, strength * 0.96);
      }
      if (tileIndex == hover && tileIndex != player) {
        tint = mix(tint, cyan, insideEdge * 0.63 + 0.15);
        shade = max(shade, insideEdge * 0.76);
      }

      float endAge = seconds - finishedAt;
      if (outcome != 0.0 && endAge < 1.05) {
        float distanceFromImpact = distance(p, impact);
        float pulse = exp(-abs(distanceFromImpact - endAge * 3.7) * 15.0) *
          (1.0 - smoothstep(0.55, 1.05, endAge));
        vec3 effect = outcome > 0.0 ? vec3(0.03, 0.94, 0.59) : vec3(1.0, 0.125, 0.074);
        tint = mix(tint, effect, pulse * 0.86);
        shade = max(shade, pulse * 0.9);
      }

      tint = mix(tint, cyan, min(0.95, gridLight + reveal * 0.84));
      if (optical > 0.5) shade *= 0.34;
      if (preview > 0.5) shade = 0.17 + gridLight * 0.72;
      tint = mix(tint, color, max(seam, halo * 0.71));
      color = mix(color, tint, footprint);
      opacity = max(opacity, max(shade, gridLight * 0.89) * footprint);
    }

    gl_FragColor = vec4(color, opacity);
    #include <colorspace_fragment>
  }
`;

function floorMaterial(tiles: THREE.Vector4[], preview: number) {
  return new THREE.ShaderMaterial({
    vertexShader: floorVertex, fragmentShader: floorFragment,
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: {
      tiles: { value: tiles }, preview: { value: preview }, optical: { value: 0 },
      seconds: { value: 0 }, player: { value: -1 }, hover: { value: -1 },
      steppedAt: { value: 0 }, finishedAt: { value: 0 },
      outcome: { value: 0 }, impact: { value: new THREE.Vector2() },
    },
  });
}

function cornerAnchor() {
  const group = new THREE.Group();
  const base = housing(0.19, 0.032, 0.19, 0.025, graphite);
  base.position.y = 0.016;
  const foot = housing(0.145, 0.025, 0.145, 0.016, alloy);
  foot.position.y = 0.041;
  const body = housing(0.093, 0.19, 0.093, 0.011, graphite);
  body.position.y = 0.138;
  const collar = housing(0.107, 0.032, 0.107, 0.014, deepTeal);
  collar.position.y = 0.23;
  const lamp = housing(0.090, 0.013, 0.09, 0.013, diode);
  lamp.position.y = 0.25;
  group.add(base, foot, body, collar, lamp);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: 0x33dfff, transparent: true, opacity: 0.62, depthWrite: false,
  }));
  halo.position.y = 0.254;
  halo.scale.set(0.24, 0.24, 1);
  group.add(halo);
  return group;
}

const glowTexture = (() => {
  const { context, texture } = paintSurface(96, 96);
  const gradient = context.createRadialGradient(48, 48, 3, 48, 48, 48);
  gradient.addColorStop(0, 'rgba(255,255,255,0.64)');
  gradient.addColorStop(0.33, 'rgba(255,255,255,0.23)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 96, 96);
  texture.needsUpdate = true;
  return texture;
})();

const FLAG_TIME = 0.25;

function coloredPart(geometry: THREE.BufferGeometry, color: number) {
  const part = geometry.index ? geometry.toNonIndexed() : geometry;
  if (part !== geometry) geometry.dispose();
  const tint = new THREE.Color(color);
  const position = part.getAttribute('position');
  const colors = new THREE.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
  part.setAttribute('color', colors);
  return part;
}

function flagBody() {
  const pieces = [
    coloredPart(new THREE.CylinderGeometry(0.012, 0.016, 0.31, 8).translate(0, 0.17, 0), 0x5d8791),
    coloredPart(new THREE.CylinderGeometry(0.052, 0.071, 0.03, 8).translate(0, 0.015, 0), 0x263e48),
    coloredPart(new THREE.SphereGeometry(0.021, 8, 6).translate(0, 0.326, 0), 0xff9a8b),
  ];
  const body = mergeGeometries(pieces)!;
  pieces.forEach((piece) => piece.dispose());
  return body;
}

class Flags {
  private readonly body: THREE.InstancedMesh;
  private readonly cloth: THREE.InstancedMesh;
  private readonly waveTime = { value: 0 };
  private readonly states = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => ({
    ...cellCenter(index), from: 0, target: 0, changedAt: 0,
  }));
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private updateUntil = 0;

  constructor(ground: THREE.Group) {
    const fabric = new THREE.MeshBasicMaterial({
      color: 0xf7535e, side: THREE.DoubleSide, forceSinglePass: true,
    });
    fabric.onBeforeCompile = (shader) => {
      shader.uniforms.waveTime = this.waveTime;
      shader.vertexShader = 'uniform float waveTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = instanceMatrix[3].x * 2.5;
        transformed.z += sin(waveTime * 9.0 - position.x * 28.0 + phase) * position.x * 0.19;`,
      );
    };
    this.body = new THREE.InstancedMesh(
      flagBody(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.24 }),
      this.states.length,
    );
    this.cloth = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.21, 0.125, 10, 4).translate(0.105, 0.244, 0), fabric, this.states.length,
    );
    for (const mesh of [this.body, this.cloth]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      ground.add(mesh);
    }
  }

  update(game: Game, seconds: number) {
    for (const cell of game.cells) {
      const state = this.states[cell.index];
      const target = cell.flagged && !(cell.mine && game.phase === 'lost') ? 1 : 0;
      if (state.target === target) continue;
      state.from = this.height(state, seconds);
      if (target === 0 && game.phase !== 'playing') state.from = 0;
      state.target = target;
      state.changedAt = seconds;
      this.updateUntil = seconds + FLAG_TIME;
    }
  }

  animate(seconds: number) {
    this.waveTime.value = seconds;
    if (this.updateUntil === 0) return;
    if (seconds >= this.updateUntil) this.updateUntil = 0;
    let count = 0;
    for (const state of this.states) {
      const height = this.height(state, seconds);
      if (height <= 0.001) continue;
      this.position.set(state.x - 0.045, 0.012, state.z);
      this.scale.set(1, height, 1);
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.body.setMatrixAt(count, this.matrix);
      this.cloth.setMatrixAt(count++, this.matrix);
    }
    for (const mesh of [this.body, this.cloth]) {
      mesh.count = count;
      if (count > 0) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private height(state: { from: number; target: number; changedAt: number }, seconds: number) {
    const progress = Math.min(1, Math.max(0, (seconds - state.changedAt) / FLAG_TIME));
    return THREE.MathUtils.lerp(state.from, state.target, 1 - (1 - progress) ** 3);
  }
}

export class Arena {
  readonly preview: THREE.Mesh;
  private readonly tileState = Array.from({ length: GRID_SIZE * GRID_SIZE }, () => new THREE.Vector4());
  private readonly material = floorMaterial(this.tileState, 0);
  private readonly guide = floorMaterial(this.tileState.map(() => new THREE.Vector4()), 1);
  private readonly flags: Flags;
  private now = 0;
  private player = -1;
  private phase = 'intro';

  constructor(ground: THREE.Group) {
    const floorGeometry = new THREE.PlaneGeometry(3.34, 3.34).rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(floorGeometry, this.material);
    floor.position.y = 0.007;
    ground.add(floor);
    this.preview = new THREE.Mesh(floorGeometry, this.guide);
    this.preview.position.y = 0.007;

    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const anchor = cornerAnchor();
        anchor.position.set(x * (BOARD_SIZE / 2 + 0.003), 0, z * (BOARD_SIZE / 2 + 0.003));
        ground.add(anchor);
      }
    }

    this.flags = new Flags(ground);
  }

  update(game: Game) {
    const outcome = game.phase === 'won' ? 1 : game.phase === 'lost' ? -1 : 0;
    if (game.phase !== this.phase) {
      this.phase = game.phase;
      this.material.uniforms.outcome.value = outcome;
      this.material.uniforms.finishedAt.value = this.now;
      const point = cellCenter(game.struckMine >= 0 ? game.struckMine : Math.max(0, this.player));
      this.material.uniforms.impact.value.set(point.x, -point.z);
    }
    const source = this.player >= 0 ? cellCenter(this.player) : { x: 0, z: 0 };
    for (const cell of game.cells) {
      const tile = this.tileState[cell.index];
      const mine = cell.mine && game.phase === 'lost';
      const next = mine ? 3 : cell.revealed ? 1 : cell.flagged ? 2 : 0;
      if (tile.x !== next) {
        const center = cellCenter(cell.index);
        tile.set(next, this.now + Math.hypot(center.x - source.x, center.z - source.z) * 0.07, 0, 0);
      }
    }
    this.flags.update(game, this.now);
  }

  setOpticalDisplay(optical: boolean) {
    this.material.uniforms.optical.value = optical ? 1 : 0;
  }

  setPlayer(index: number) {
    if (index === this.player) return;
    this.player = index;
    this.material.uniforms.player.value = index;
    this.material.uniforms.steppedAt.value = this.now;
  }

  setHover(index: number) {
    this.material.uniforms.hover.value = index;
  }

  animate(seconds: number) {
    this.now = seconds;
    this.material.uniforms.seconds.value = seconds;
    this.flags.animate(seconds);
  }
}
