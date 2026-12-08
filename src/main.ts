import * as THREE from 'three';
import { BoardScene } from './scene';
import { Game, SAFE_COUNT, cellAt } from './game';
import './style.css';

const viewport = document.querySelector<HTMLElement>('#viewport')!;
const xrButton = document.querySelector<HTMLButtonElement>('#xr')!;
const emulationLink = document.querySelector<HTMLAnchorElement>('#emulate')!;
const phase = document.querySelector<HTMLElement>('#phase')!;
const status = document.querySelector<HTMLElement>('#status')!;
const controls = document.querySelector<HTMLElement>('#round-controls')!;
const roundAction = document.querySelector<HTMLButtonElement>('#round-action')!;
const replace = document.querySelector<HTMLButtonElement>('#replace')!;
const remaining = document.querySelector<HTMLElement>('#remaining')!;
const flags = document.querySelector<HTMLElement>('#flags')!;
const steps = document.querySelector<HTMLElement>('#steps')!;
const map = document.querySelector<HTMLOListElement>('#map')!;
const emulating = import.meta.env.DEV && new URLSearchParams(location.search).has('emulate');

async function main() {
  if (emulating) {
    status.textContent = 'Loading the IWER room…';
    await (await import('./emulator')).installEmulator();
  }

  const game = new Game();
  const view = new BoardScene(viewport, game);
  const mapCells = game.cells.map(() => {
    const element = document.createElement('li');
    map.append(element);
    return element;
  });
  let session: XRSession | null = null;
  let hitSource: XRHitTestSource | null = null;
  let validPlacement = false;
  const localPlayer = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const orientation = new THREE.Quaternion();
  const ray = new THREE.Ray();
  const raycaster = new THREE.Raycaster();
  const actionHits: THREE.Intersection[] = [];
  const floor = new THREE.Plane();
  const contact = new THREE.Vector3();

  const refresh = () => {
    view.update(game);
    map.dataset.phase = game.phase;
    remaining.textContent = String(game.remaining);
    flags.textContent = String(game.cells.filter((cell) => cell.flagged).length);
    steps.textContent = String(game.steps);
    for (const cell of game.cells) {
      const state = cell.mine && game.phase === 'lost' ? 'mine' :
        cell.flagged ? 'flagged' : cell.revealed ? 'revealed' : 'covered';
      const marker = state === 'mine' ? (cell.index === game.struckMine ? '×' : '•') :
        state === 'flagged' ? '⚑' : cell.revealed && cell.adjacent ? String(cell.adjacent) : '';
      const element = mapCells[cell.index];
      element.dataset.state = state;
      element.textContent = marker;
      element.setAttribute('aria-label', `Row ${cell.row + 1}, column ${cell.column + 1}, ${state}${marker ? ` ${marker}` : ''}`);
    }

    controls.hidden = game.phase === 'intro';
    replace.hidden = game.phase === 'placing' || game.phase === 'intro';
    roundAction.hidden = game.phase === 'playing';
    roundAction.disabled = game.phase === 'placing' && !validPlacement;
    roundAction.textContent = game.phase === 'placing' ? 'Place board' : game.phase === 'ready' ? 'Start' : 'Replay';
    phase.textContent = {
      intro: 'Enter AR', placing: 'Place the board', ready: 'Ready to sweep',
      playing: 'Clear the floor', won: 'Room cleared', lost: 'Mine hit',
    }[game.phase];
    if (game.phase === 'placing') {
      status.textContent = validPlacement
        ? hitSource ? 'Floor found. Select to place the board.' : 'Floor-level guide. Select to place the board.'
        : 'Look a few steps ahead at an open area of floor.';
    }
    if (game.phase === 'ready') status.textContent = 'Select Start, then step onto the board.';
    if (game.phase === 'playing') status.textContent = 'Reveal every safe tile to clear the room.';
    if (game.phase === 'won') status.textContent = `You cleared all ${SAFE_COUNT} safe tiles.`;
    if (game.phase === 'lost') status.textContent = `You cleared ${SAFE_COUNT - game.remaining} of ${SAFE_COUNT} safe tiles.`;
  };

  function beginPlacement() {
    validPlacement = false;
    view.board.visible = false;
    view.placement.visible = false;
    view.setHover(-1);
    view.setPlayer(-1);
    game.reset('placing');
    refresh();
  }

  function advance() {
    if (game.phase === 'placing' && validPlacement) {
      view.board.position.copy(view.placement.position);
      view.board.quaternion.copy(view.placement.quaternion);
      view.board.updateMatrixWorld(true);
      view.board.visible = true;
      view.placement.visible = false;
      game.reset('ready');
    } else if (game.phase === 'ready' || game.phase === 'playing' || game.phase === 'won' || game.phase === 'lost') {
      game.start();
    } else {
      return;
    }
    refresh();
  }

  function actionDistance() {
    if (!view.board.visible || !view.action.visible) return null;
    raycaster.ray.copy(ray);
    actionHits.length = 0;
    raycaster.intersectObject(view.action, false, actionHits);
    return actionHits[0]?.distance ?? null;
  }

  function aimAtBoard() {
    floor.set(up, 0).applyMatrix4(view.board.matrixWorld);
    if (!ray.intersectPlane(floor, contact)) return -1;
    view.board.worldToLocal(contact);
    return cellAt(contact.x, contact.z);
  }

  function setRay(pose: XRPose) {
    const { position, orientation: rotation } = pose.transform;
    ray.origin.set(position.x, position.y, position.z);
    orientation.set(rotation.x, rotation.y, rotation.z, rotation.w);
    ray.direction.set(0, 0, -1).applyQuaternion(orientation);
  }

  function select(event: XRInputSourceEvent) {
    const space = view.renderer.xr.getReferenceSpace();
    if (!space) return;
    const pose = event.frame.getPose(event.inputSource.targetRaySpace, space);
    if (!pose) return;
    if (game.phase === 'placing') {
      advance();
      return;
    }
    setRay(pose);
    if (actionDistance() !== null) advance();
    else if (game.phase === 'playing' && game.toggleFlag(aimAtBoard())) refresh();
  }

  function updatePlacement(frame: XRFrame, space: XRReferenceSpace, viewer: XRViewerPose) {
    let found = false;
    for (const hit of hitSource ? frame.getHitTestResults(hitSource) : []) {
      const pose = hit.getPose(space);
      if (!pose) continue;
      const { position, orientation: rotation } = pose.transform;
      orientation.set(rotation.x, rotation.y, rotation.z, rotation.w);
      heading.set(0, 1, 0).applyQuaternion(orientation);
      // A horizontal hit can also be a table. Use the floor-relative height too.
      if (heading.dot(up) < 0.9 || Math.abs(position.y) > 0.22) continue;
      view.placement.position.set(position.x, position.y + 0.012, position.z);
      found = true;
      break;
    }
    const look = viewer.transform.orientation;
    orientation.set(look.x, look.y, look.z, look.w);
    heading.set(0, 0, -1).applyQuaternion(orientation);
    if (!hitSource && heading.y < -0.12) {
      const head = viewer.transform.position;
      const distance = -head.y / heading.y;
      const floorDistance = distance * Math.hypot(heading.x, heading.z);
      if (floorDistance >= 1.65 && floorDistance <= 4.5) {
        view.placement.position.set(head.x + heading.x * distance, 0.012, head.z + heading.z * distance);
        found = true;
      }
    }
    if (found) view.placement.rotation.y = Math.atan2(-heading.x, -heading.z);
    view.placement.visible = found;
    if (validPlacement !== found) {
      validPlacement = found;
      refresh();
    }
  }

  view.renderer.setAnimationLoop((_time, frame) => {
    view.animate(performance.now() * 0.001);
    const space = view.renderer.xr.getReferenceSpace();
    if (frame && space && session) {
      const viewer = frame.getViewerPose(space);
      if (viewer && game.phase === 'placing') updatePlacement(frame, space, viewer);
      if (viewer && view.board.visible) {
        const { position } = viewer.transform;
        localPlayer.set(position.x, position.y, position.z);
        view.board.worldToLocal(localPlayer);
        if (game.phase === 'playing') {
          const index = cellAt(localPlayer.x, localPlayer.z);
          view.setPlayer(index);
          if (game.enter(index)) refresh();
        }
        view.faceViewer(localPlayer, viewer.transform.orientation);
      }

      let hovered = -1;
      let actionHovered = false;
      let rayCount = 0;
      for (const source of session.inputSources) {
        if (source.targetRayMode !== 'tracked-pointer') continue;
        const pose = frame.getPose(source.targetRaySpace, space);
        if (!pose) continue;
        setRay(pose);
        const distance = actionDistance();
        let length = distance ?? 0.42;
        let hit = distance !== null;
        if (hit) actionHovered = true;
        else if (view.board.visible && game.phase === 'playing') {
          const index = aimAtBoard();
          if (index >= 0) {
            hovered = index;
            hit = true;
            length = ray.origin.distanceTo(view.board.localToWorld(contact));
          }
        }
        view.drawRay(rayCount++, ray, length, hit);
        if (rayCount === 2) break;
      }
      view.setHover(hovered, actionHovered);
      view.hideRays(rayCount);
    }
    view.renderer.render(view.scene, view.camera);
  });

  roundAction.addEventListener('click', advance);
  replace.addEventListener('click', beginPlacement);
  xrButton.addEventListener('click', async () => {
    xrButton.disabled = true;
    let starting: XRSession | null = null;
    try {
      if (session) {
        await session.end();
        return;
      }
      starting = await navigator.xr!.requestSession('immersive-ar', {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['hit-test', 'hand-tracking', 'layers'],
      });
      session = starting;
      starting.addEventListener('end', () => {
        // Ending a session also retires its hit-test sources.
        hitSource = null;
        session = null;
        view.setImmersive(false);
        view.setHover(-1);
        game.reset('intro');
        refresh();
        status.textContent = 'Enter AR to find and place the floor board.';
        xrButton.textContent = 'Enter AR';
        xrButton.disabled = false;
      }, { once: true });

      const viewerSpace = await starting.requestReferenceSpace('viewer');
      const request = starting.requestHitTestSource?.({ space: viewerSpace });
      hitSource = await request?.catch(() => null) ?? null;
      view.configureXR(starting, emulating);
      await view.renderer.xr.setSession(starting);
      view.renderer.xr.getReferenceSpace()?.addEventListener('reset', beginPlacement);
      starting.addEventListener('select', select);
      view.setImmersive(true);
      beginPlacement();
      xrButton.textContent = 'Exit AR';
    } catch (error) {
      if (starting && session === starting) await starting.end().catch(() => undefined);
      status.textContent = error instanceof Error ? error.message : 'Could not start the AR session.';
    } finally {
      xrButton.disabled = false;
    }
  });

  refresh();
  const supported = await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false);
  xrButton.disabled = !supported;
  status.textContent = supported
    ? 'Look at the floor and select to place your board.'
    : 'Open on a WebXR AR device to place the board.';
  if (import.meta.env.DEV && !emulating) emulationLink.hidden = false;
}

main().catch((error: unknown) => {
  status.textContent = error instanceof Error ? error.message : 'Could not start LensSweeper.';
  if (import.meta.env.DEV && !emulating) emulationLink.hidden = false;
});
