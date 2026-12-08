import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRID_SIZE, cellCenter, type Game } from './game';
import fontData from './clue-font.json';

const CELL_COUNT = GRID_SIZE * GRID_SIZE;
const FLOAT_HEIGHT = 0.29;
const RISE_TIME = 0.24;
const FLOOR_HEIGHT = 0.014;
const MINE = 9;
const STRUCK_MINE = 10;
const colors = [0x73edac, 0x68e8ff, 0xffe365, 0xff7965, 0xffa4ac, 0xebb6ff, 0xe9a9ff, 0xf5cde5, 0xffffff];

function shadedGeometry(geometry: THREE.BufferGeometry, color: number) {
  const count = geometry.getAttribute('position').count;
  const colors = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const front = new THREE.Color(color);
  const side = front.clone().multiplyScalar(0.55);
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < count; i++) {
    const tint = normals.getZ(i) > 0.82 ? front : side;
    colors.setXYZ(i, tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', colors);
  return geometry;
}

function clueGeometries() {
  const font = new FontLoader().parse(fontData);
  const numbers = colors.map((color, number) => shadedGeometry(
    new THREE.ExtrudeGeometry(font.generateShapes(String(number), number === 0 ? 0.211 : 0.249), {
      depth: 0.023, curveSegments: 3, steps: 1, bevelEnabled: false,
    }).center(),
    color,
  ));
  const marker = shadedGeometry(new THREE.OctahedronGeometry(0.069), 0xff8a91);
  const crossed = [-1, 1].map((sign) => shadedGeometry(
    new THREE.BoxGeometry(0.15, 0.033, 0.023).toNonIndexed().rotateZ(sign * Math.PI / 4),
    0xffa2a3,
  ));
  const strike = mergeGeometries(crossed)!;
  for (const piece of crossed) piece.dispose();
  return [...numbers, marker, strike];
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.InstancedMesh(geometry, material, CELL_COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  // The board is room-sized, and live instances can move or turn in any direction.
  mesh.frustumCulled = false;
  return mesh;
}

export class Clues {
  private readonly batches: THREE.InstancedMesh[];
  private readonly glyphBases: number[];
  private readonly stems: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;
  private readonly cells = Array.from({ length: CELL_COUNT }, (_, index) => ({
    ...cellCenter(index), kind: -1, revealedAt: 0,
  }));
  private readonly counts: number[];
  private readonly position = new THREE.Vector3();
  private readonly ground = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();
  private readonly orientation = new THREE.Quaternion();
  private readonly stemOrientation = new THREE.Quaternion();
  private readonly upright = new THREE.Vector3(0, 1, 0);
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly stemScale = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private readonly accent = new THREE.Color();
  private readonly lastViewer = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly lastUp = new THREE.Vector3();
  private dirty = true;
  private riseUntil = 0;

  constructor(board: THREE.Group) {
    const material = new THREE.MeshBasicMaterial({ vertexColors: true });
    const geometries = clueGeometries();
    this.glyphBases = geometries.map((geometry) => {
      geometry.computeBoundingBox();
      return geometry.boundingBox!.min.y + 0.003;
    });
    this.batches = geometries.map((geometry) => instanced(geometry, material));
    this.counts = this.batches.map(() => 0);

    const locators = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.stems = instanced(new THREE.CylinderGeometry(0.0025, 0.0025, 1, 5).translate(0, 0.5, 0), locators);
    this.rings = instanced(new THREE.RingGeometry(0.019, 0.023, 16).rotateX(-Math.PI / 2), locators);
    board.add(...this.batches, this.stems, this.rings);
  }

  update(game: Game, seconds: number) {
    for (const cell of game.cells) {
      const marker = this.cells[cell.index];
      const kind = cell.revealed ? cell.adjacent :
        game.phase === 'lost' && cell.mine ? cell.index === game.struckMine ? STRUCK_MINE : MINE : -1;
      if (kind === marker.kind) continue;
      marker.kind = kind;
      marker.revealedAt = seconds;
      this.dirty = true;
      if (kind >= 0 && kind < MINE) this.riseUntil = seconds + RISE_TIME;
    }
  }

  faceViewer(viewer: THREE.Vector3, up: THREE.Vector3, seconds: number) {
    const rising = this.riseUntil > 0;
    if (!this.dirty && !rising && viewer.distanceToSquared(this.lastViewer) < 0.000001 &&
        up.distanceToSquared(this.lastUp) < 0.000001) return;
    if (seconds >= this.riseUntil) this.riseUntil = 0;
    this.lastViewer.copy(viewer);
    this.lastUp.copy(up);
    const layoutChanged = this.dirty;
    this.dirty = false;
    this.counts.fill(0);
    let locator = 0;
    for (const cell of this.cells) {
      if (cell.kind < 0) continue;
      const number = cell.kind < MINE;
      const progress = Math.min(1, Math.max(0, (seconds - cell.revealedAt) / RISE_TIME));
      const height = number ? FLOAT_HEIGHT - 0.145 * (1 - progress) ** 3 : 0.093;
      this.position.set(cell.x, height, cell.z);
      if (number || cell.kind === STRUCK_MINE) {
        this.matrix.lookAt(viewer, this.position, up);
        this.orientation.setFromRotationMatrix(this.matrix);
      } else {
        this.orientation.identity();
      }
      this.matrix.compose(this.position, this.orientation, this.scale);
      this.batches[cell.kind].setMatrixAt(this.counts[cell.kind]++, this.matrix);

      if (!number) continue;
      this.ground.set(cell.x, FLOOR_HEIGHT, cell.z);
      if (layoutChanged) {
        this.rings.setMatrixAt(locator, this.matrix.makeTranslation(cell.x, FLOOR_HEIGHT, cell.z));
        this.accent.setHex(colors[cell.kind]).multiplyScalar(0.67);
        this.rings.setColorAt(locator, this.accent);
        this.stems.setColorAt(locator, this.accent);
      }
      this.delta.set(0, this.glyphBases[cell.kind], 0).applyQuaternion(this.orientation)
        .add(this.position).sub(this.ground);
      const length = this.delta.length();
      this.delta.multiplyScalar(1 / Math.max(length, 0.001));
      this.stemOrientation.setFromUnitVectors(this.upright, this.delta);
      this.stemScale.set(1, length, 1);
      this.matrix.compose(this.ground, this.stemOrientation, this.stemScale);
      this.stems.setMatrixAt(locator++, this.matrix);
    }
    for (let i = 0; i < this.batches.length; i++) {
      const batch = this.batches[i];
      batch.count = this.counts[i];
      if (batch.count > 0) batch.instanceMatrix.needsUpdate = true;
    }
    this.stems.count = this.rings.count = locator;
    if (locator > 0) {
      this.stems.instanceMatrix.needsUpdate = true;
      if (layoutChanged) {
        this.stems.instanceColor!.needsUpdate = true;
        this.rings.instanceMatrix.needsUpdate = true;
        this.rings.instanceColor!.needsUpdate = true;
      }
    }
  }
}
