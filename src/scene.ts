import * as THREE from 'three';
import { alloy, Arena, diode, graphite } from './arena';
import { batchStaticMeshes } from './batching';
import { Clues } from './clues';
import { Consoles } from './consoles';
import type { Game } from './game';

export class BoardScene {
  readonly scene = new THREE.Scene();
  readonly board = new THREE.Group();
  readonly placement = new THREE.Group();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.04, 100);
  readonly renderer: THREE.WebGLRenderer;
  readonly action: THREE.Mesh;
  private readonly backdrop = new THREE.Group();
  private readonly arena = new Arena(this.board);
  private readonly consoles = new Consoles(this.board);
  private readonly clues = new Clues(this.board);
  private readonly rays;
  private readonly gazeCursor = new THREE.Mesh(
    new THREE.RingGeometry(0.0045, 0.0065, 24),
    new THREE.MeshBasicMaterial({ color: 0xe9f9ff, depthTest: false, depthWrite: false }),
  );
  private readonly gazeNormal = new THREE.Vector3();
  private readonly cursorForward = new THREE.Vector3(0, 0, 1);
  private readonly viewerUp = new THREE.Vector3();
  private readonly viewerRotation = new THREE.Quaternion();
  private readonly inverseBoardRotation = new THREE.Quaternion();
  private now = 0;

  constructor(viewport: HTMLElement, game: Game) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local-floor');
    this.renderer.domElement.classList.add('lenssweeper-canvas');
    viewport.append(this.renderer.domElement);
    this.camera.position.set(3.2, 3.65, 4.65);
    this.camera.lookAt(0, 0.16, 0);

    const ambient = new THREE.HemisphereLight(0xe4f8ff, 0x657879, 1.65);
    const key = new THREE.DirectionalLight(0xfff4e4, 2.45);
    key.position.set(-2.2, 5, 3.2);
    const fill = new THREE.DirectionalLight(0x88cff6, 0.8);
    fill.position.set(2, 1.8, -2.6);
    this.scene.add(this.board, this.backdrop, this.placement, ambient, key, fill);
    batchStaticMeshes(this.board, new Set([alloy, diode, graphite]));
    this.board.add(this.consoles.wings);

    const grid = new THREE.GridHelper(16, 32, 0x2d5553, 0x223638);
    grid.position.y = -0.035;
    this.backdrop.add(grid);

    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.055, 0.067, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xc3f9ff, side: THREE.DoubleSide }),
    );
    reticle.position.y = 0.015;
    this.placement.add(this.arena.preview, reticle);
    this.placement.visible = false;
    this.action = this.consoles.action;
    this.gazeCursor.visible = false;
    this.gazeCursor.renderOrder = 20;
    this.scene.add(this.gazeCursor);

    const pointerHead = new THREE.SphereGeometry(0.012, 8, 6);
    const pointerColor = new THREE.MeshBasicMaterial({ color: 0xd7fdff });
    this.rays = [0, 1].map(() => {
      const beam = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color: 0xb7f7ff, transparent: true, opacity: 0.72 }),
      );
      const tip = new THREE.Mesh(pointerHead, pointerColor);
      beam.frustumCulled = false;
      beam.visible = tip.visible = false;
      this.scene.add(beam, tip);
      return { beam, tip };
    });

    const resize = () => {
      if (this.renderer.xr.isPresenting) return;
      const { clientWidth: width, clientHeight: height } = viewport;
      this.camera.aspect = width / Math.max(height, 1);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
    };
    new ResizeObserver(resize).observe(viewport);
    this.renderer.xr.addEventListener('sessionend', resize);
    this.update(game);
    resize();
  }

  setImmersive(active: boolean) {
    this.backdrop.visible = !active;
    this.board.visible = !active;
    this.placement.visible = false;
    this.board.position.set(0, 0, 0);
    this.board.rotation.set(0, 0, 0);
    this.setPlayer(-1);
    this.hideGazeCursor();
    if (!active) {
      this.arena.setOpticalDisplay(false);
      this.consoles.setOpticalDisplay(false);
      this.hideRays();
    }
  }

  configureXR(session: XRSession, emulated: boolean) {
    const optical = session.environmentBlendMode === 'additive';
    this.arena.setOpticalDisplay(optical);
    this.consoles.setOpticalDisplay(optical);
    // Video passthrough headsets can trade peripheral resolution for GPU headroom.
    this.renderer.xr.setFramebufferScaleFactor(emulated || optical ? 1 : 0.85);
  }

  setPlayer(index: number) {
    this.arena.setPlayer(index);
  }

  setHover(index: number, action = false) {
    this.arena.setHover(index);
    this.consoles.setHover(action);
  }

  drawRay(index: number, ray: THREE.Ray, distance: number, hit: boolean) {
    const { beam, tip } = this.rays[index];
    beam.visible = true;
    beam.material.opacity = hit ? 0.78 : 0.20;
    tip.visible = hit;
    ray.at(distance, tip.position);
    const position = beam.geometry.getAttribute('position');
    position.setXYZ(0, ray.origin.x, ray.origin.y, ray.origin.z);
    position.setXYZ(1, tip.position.x, tip.position.y, tip.position.z);
    position.needsUpdate = true;
  }

  hideRays(from = 0) {
    for (let index = from; index < this.rays.length; index++) {
      const { beam, tip } = this.rays[index];
      beam.visible = tip.visible = false;
    }
  }

  drawGazeCursor(ray: THREE.Ray, distance: number, hit: boolean) {
    this.gazeCursor.visible = true;
    const depth = Math.max(0.08, distance - 0.01);
    ray.at(depth, this.gazeCursor.position);
    this.gazeCursor.quaternion.setFromUnitVectors(this.cursorForward, this.gazeNormal.copy(ray.direction).negate());
    this.gazeCursor.scale.setScalar(depth);
    this.gazeCursor.material.color.setHex(hit ? 0x7dffd5 : 0xe9f9ff);
  }

  hideGazeCursor() {
    this.gazeCursor.visible = false;
  }

  faceViewer(position: THREE.Vector3, rotation: Readonly<{ x: number; y: number; z: number; w: number }>) {
    this.viewerRotation.set(rotation.x, rotation.y, rotation.z, rotation.w);
    this.inverseBoardRotation.copy(this.board.quaternion).invert();
    this.viewerUp.set(0, 1, 0).applyQuaternion(this.viewerRotation).applyQuaternion(this.inverseBoardRotation);
    this.clues.faceViewer(position, this.viewerUp, this.now);
  }

  update(game: Game) {
    this.arena.update(game);
    this.consoles.update(game);
    this.clues.update(game, this.now);
  }

  animate(seconds: number) {
    this.now = seconds;
    this.arena.animate(seconds);
    this.consoles.animate(seconds);
    if (!this.renderer.xr.isPresenting) this.faceViewer(this.camera.position, this.camera.quaternion);
  }
}
