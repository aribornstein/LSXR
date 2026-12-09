import * as THREE from 'three';
import { alloy, diode, graphite, housing, paintSurface } from './arena';
import { batchStaticMeshes } from './batching';
import { MINE_COUNT, SAFE_COUNT, type Game, type Phase } from './game';

const panelWidth = 1.06;
const panelHeight = 0.57;
const accent = '#83eaff';
const white = '#edfbff';
const subdued = '#abd0da';

function cutCorners(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, cut: number) {
  context.beginPath();
  context.moveTo(x + cut, y);
  context.lineTo(x + width - cut, y);
  context.lineTo(x + width, y + cut);
  context.lineTo(x + width, y + height - cut);
  context.lineTo(x + width - cut, y + height);
  context.lineTo(x + cut, y + height);
  context.lineTo(x, y + height - cut);
  context.lineTo(x, y + cut);
  context.closePath();
}

function frame(context: CanvasRenderingContext2D, width: number, height: number, color = accent) {
  context.clearRect(0, 0, width, height);
  const corners = height < 240 ? 26 : 38;
  cutCorners(context, 9, 9, width - 18, height - 18, corners);
  const gradient = context.createLinearGradient(0, 0, width * 0.28, height);
  gradient.addColorStop(0, '#133b48');
  gradient.addColorStop(0.39, '#09212b');
  gradient.addColorStop(1, '#07171e');
  context.fillStyle = gradient;
  context.fill();
  context.strokeStyle = '#234752';
  context.lineWidth = 10;
  context.stroke();
  context.save();
  context.clip();
  // Subtle scanlines give the dark screens texture without fighting the labels.
  context.fillStyle = 'rgba(125,215,227,.029)';
  for (let y = 8; y < height; y += 6) context.fillRect(0, y, width, 1);
  context.restore();

  cutCorners(context, 18, 18, width - 36, height - 36, corners - 5);
  context.strokeStyle = color;
  context.lineWidth = 3.4;
  context.shadowColor = color;
  context.shadowBlur = 17;
  context.stroke();
  context.shadowBlur = 0;
  context.globalAlpha = 0.58;
  for (const x of [42, width - 59]) {
    context.fillStyle = color;
    context.fillRect(x, 30, 17, 3.5);
    context.fillRect(x, height - 33.5, 17, 3.5);
  }
  context.globalAlpha = 1;
}

function text(context: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color = white, weight = 700) {
  context.font = `${weight} ${size}px system-ui, sans-serif`;
  context.fillStyle = color;
  context.textBaseline = 'middle';
  context.fillText(value, x, y);
}

type Icon = 'objective' | 'flag' | 'grid' | 'play' | 'replay';

function icon(context: CanvasRenderingContext2D, name: Icon, x: number, y: number, size: number, color = accent) {
  context.save();
  context.translate(x, y);
  context.scale(size / 32, size / 32);
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = 2.4;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  switch (name) {
    case 'objective':
      context.arc(16, 16, 10, 0, Math.PI * 2);
      context.moveTo(16, 2);
      context.lineTo(16, 9);
      context.moveTo(16, 23);
      context.lineTo(16, 30);
      context.moveTo(2, 16);
      context.lineTo(9, 16);
      context.moveTo(23, 16);
      context.lineTo(30, 16);
      context.stroke();
      break;
    case 'flag':
      context.moveTo(6, 28);
      context.lineTo(6, 5);
      context.quadraticCurveTo(13, 1, 21, 6);
      context.lineTo(28, 4);
      context.lineTo(27, 16);
      context.quadraticCurveTo(20, 20, 15, 16);
      context.lineTo(6, 18);
      context.stroke();
      break;
    case 'grid':
      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 3; column++) {
          context.fillRect(3 + 9 * column, 3 + 9 * row, 7, 7);
        }
      }
      break;
    case 'play':
      context.moveTo(10, 4);
      context.lineTo(27, 16);
      context.lineTo(10, 28);
      context.closePath();
      context.fill();
      break;
    case 'replay':
      context.arc(16, 16, 10, Math.PI * 1.15, Math.PI * 2.85);
      context.moveTo(5, 5);
      context.lineTo(5, 13);
      context.lineTo(13, 13);
      context.stroke();
      break;
  }
  context.restore();
}

function screen(width: number, height: number, depth: number, texture: THREE.CanvasTexture) {
  const panel = new THREE.Group();
  panel.add(housing(width, height, depth, 0.025, graphite));
  const lip = housing(width * 0.985, height * 0.97, depth * 0.42, 0.018, alloy);
  lip.position.z = depth * 0.37;
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.968, height * 0.934),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: true }),
  );
  display.position.z = depth * 0.59;
  panel.add(lip, display);
  return panel;
}

function stand() {
  const group = new THREE.Group();
  const base = housing(0.46, 0.055, 0.31, 0.027, graphite);
  base.position.y = 0.0275;
  const foot = housing(0.36, 0.028, 0.24, 0.014, alloy);
  foot.position.y = 0.066;
  const trunk = housing(0.16, 0.40, 0.13, 0.021, graphite);
  trunk.position.y = 0.285;
  const trim = housing(0.024, 0.21, 0.014, 0.006, diode);
  trim.position.set(0, 0.29, 0.073);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(0.57, 0.43).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, opacity: 0.43 }),
  );
  contact.position.y = 0.006;
  group.add(contact, base, foot, trunk, trim);
  return group;
}

const shadow = (() => {
  const { context, texture } = paintSurface(96, 96);
  const fade = context.createRadialGradient(48, 48, 15, 48, 48, 48);
  fade.addColorStop(0, '#040d12');
  fade.addColorStop(0.6, 'rgba(4,13,18,0.65)');
  fade.addColorStop(1, 'rgba(4,13,18,0)');
  context.fillStyle = fade;
  context.fillRect(0, 0, 96, 96);
  texture.needsUpdate = true;
  return texture;
})();

export class Consoles {
  readonly action: THREE.Mesh;
  readonly wings = new THREE.Group();
  private readonly objective = paintSurface(768, 480, 0.75);
  private readonly control = paintSurface(768, 480, 0.75);
  private readonly flags = paintSurface(720, 192, 0.75);
  private readonly safe = paintSurface(720, 192, 0.75);
  private phase: Phase = 'intro';
  private visiblePhase: Phase = 'intro';
  private showResultAt = 0;
  private aboutRound = { remaining: SAFE_COUNT, flags: 0, steps: 0 };
  private hover = false;
  private optical = false;
  private now = 0;
  private lastCounters = '';
  private lastControl = '';
  private readonly sideBases: [THREE.Group, THREE.Group];

  constructor(board: THREE.Group) {
    const left = this.makeSide(this.objective.texture);
    const right = this.makeSide(this.control.texture);
    this.sideBases = [left.base, right.base];
    this.setOpticalDisplay(false);
    this.action = new THREE.Mesh(
      new THREE.PlaneGeometry(0.94, 0.21),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
    );
    this.action.position.set(0, -0.126, 0.053);
    right.screen.add(this.action);
    this.wings.add(left.base, right.base);
    this.drawObjective();

    for (const [x, texture] of [[-0.69, this.flags.texture], [0.69, this.safe.texture]] as const) {
      const meter = screen(1.21, 0.26, 0.051, texture);
      meter.position.set(x, 0.105, 1.76);
      meter.rotation.x = -Math.PI / 4.2;
      const mount = housing(0.93, 0.029, 0.17, 0.014, graphite);
      mount.position.set(x, 0.024, 1.76);
      board.add(meter, mount);
    }
    this.drawStatus();
  }

  setOpticalDisplay(optical: boolean) {
    // Keep the action nearer the center of the narrower optical view.
    const width = optical ? 1.04 : 1.78;
    const depth = optical ? -1.68 : -0.62;
    const yaw = optical ? 0.12 : 0.26;
    this.sideBases[0].position.set(-width, 0, depth);
    this.sideBases[1].position.set(width, 0, depth);
    this.sideBases[0].rotation.y = yaw;
    this.sideBases[1].rotation.y = -yaw;
    if (this.optical !== optical) {
      this.optical = optical;
      this.drawObjective();
      this.drawControl();
    }
  }

  update(game: Game) {
    this.aboutRound = {
      remaining: game.remaining,
      flags: game.cells.filter((cell) => cell.flagged).length,
      steps: game.steps,
    };
    if (game.phase !== this.phase) {
      this.phase = game.phase;
      this.hover = false;
      const finished = game.phase === 'won' || game.phase === 'lost';
      this.showResultAt = finished ? this.now + 0.52 : 0;
      this.visiblePhase = finished ? 'playing' : game.phase;
    }
    this.drawStatus();
  }

  setHover(hover: boolean) {
    if (this.hover === hover) return;
    this.hover = hover;
    this.drawControl();
  }

  animate(seconds: number) {
    this.now = seconds;
    if (this.showResultAt === 0 || seconds < this.showResultAt) return;
    this.showResultAt = 0;
    this.visiblePhase = this.phase;
    this.drawControl();
  }

  private makeSide(texture: THREE.CanvasTexture) {
    const base = stand();
    const face = screen(panelWidth, panelHeight, 0.078, texture);
    face.position.set(0, 0.76, 0.015);
    face.rotation.x = -Math.PI / 22;
    base.add(face);
    batchStaticMeshes(base, new Set([alloy, graphite]));
    return { base, screen: face };
  }

  private drawObjective() {
    const { context, texture } = this.objective;
    frame(context, 768, 480);
    icon(context, 'objective', 56, 49, 51);
    text(context, 'OBJECTIVE', 127, 76, 43, accent, 770);
    text(context, 'Clear all', 62, 181, 81, white, 760);
    text(context, 'safe tiles', 62, 268, 81, white, 760);
    context.strokeStyle = '#37616d';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(62, 340);
    context.lineTo(702, 340);
    context.stroke();
    text(context, 'Step to reveal', 62, 381, 35, subdued, 600);
    text(context, this.optical ? 'Look and pinch to flag' : 'Aim and select to flag', 62, 425, 35, subdued, 600);
    texture.needsUpdate = true;
  }

  private drawControl() {
    const mode = this.visiblePhase;
    const { remaining, steps } = this.aboutRound;
    const key = `${mode}|${remaining}|${steps}|${this.hover}|${this.showResultAt !== 0}|${this.optical}`;
    if (key === this.lastControl) return;
    this.lastControl = key;
    const win = mode === 'won';
    const loss = mode === 'lost';
    const ready = mode === 'ready' || mode === 'intro';
    this.action.visible = mode !== 'intro' && mode !== 'placing' && this.showResultAt === 0;
    const color = win ? '#93ffc4' : loss ? '#ff9c99' : accent;
    const title = win ? 'Room cleared' : loss ? 'Mine hit' : ready ? 'Ready to sweep' : 'Round in progress';
    const detail = win || loss ? `${SAFE_COUNT - remaining} safe tiles cleared · ${steps} steps` :
      ready ? (this.optical ? 'Look at Start and pinch' : `Standard · ${MINE_COUNT} mines`) :
      `${steps} ${steps === 1 ? 'step' : 'steps'}`;
    const { context, texture } = this.control;
    frame(context, 768, 480, color);
    text(context, title, 58, 110, title.length > 16 ? 60 : 74, white, 760);
    text(context, detail, 62, 201, 39, subdued, 570);
    if (this.showResultAt === 0) {
      cutCorners(context, 51, 271, 666, 141, 20);
      context.fillStyle = this.hover ? '#c1f7ff' : ready || win || loss ? color : '#163943';
      context.fill();
      context.lineWidth = 4;
      context.strokeStyle = this.hover ? '#eaffff' : color;
      context.stroke();
      const highContrast = this.hover || ready || win || loss;
      const foreground = highContrast ? '#112932' : accent;
      icon(context, ready ? 'play' : 'replay', 83, 308, 65, foreground);
      text(context, ready ? 'Start' : win || loss ? 'Replay' : 'Restart', 173, 343, 64, foreground, 780);
    }
    texture.needsUpdate = true;
  }

  private drawStatus() {
    this.drawControl();
    const { flags, remaining } = this.aboutRound;
    const key = `${flags}|${remaining}`;
    if (key === this.lastCounters) return;
    this.lastCounters = key;
    const gauges = [
      { surface: this.flags, label: 'FLAGS', value: flags, iconName: 'flag' as const },
      { surface: this.safe, label: 'SAFE TILES LEFT', value: remaining, iconName: 'grid' as const },
    ];
    for (const { surface: { context, texture }, label, value, iconName } of gauges) {
      frame(context, 720, 192);
      icon(context, iconName, 62, 61, 65);
      text(context, label, 166, 96, 46, accent, 760);
      context.textAlign = 'right';
      text(context, String(value), 644, 99, 73, white, 760);
      context.textAlign = 'left';
      texture.needsUpdate = true;
    }
  }
}
