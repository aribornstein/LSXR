// Grid rules adapted from the original LensSweeper StepSweeper scripts.
export const GRID_SIZE = 6;
export const CELL_SIZE = 0.5;
export const MINE_COUNT = 6;
export const SAFE_COUNT = GRID_SIZE * GRID_SIZE - MINE_COUNT;
export const BOARD_SIZE = GRID_SIZE * CELL_SIZE;

export type Phase = 'intro' | 'placing' | 'ready' | 'playing' | 'won' | 'lost';

export interface Cell {
  index: number;
  row: number;
  column: number;
  mine: boolean;
  adjacent: number;
  revealed: boolean;
  flagged: boolean;
}

export function cellCenter(index: number) {
  const row = Math.floor(index / GRID_SIZE);
  const column = index % GRID_SIZE;
  return {
    x: (column - (GRID_SIZE - 1) / 2) * CELL_SIZE,
    z: ((GRID_SIZE - 1) / 2 - row) * CELL_SIZE,
  };
}

export function cellAt(x: number, z: number) {
  const column = Math.floor(x / CELL_SIZE + GRID_SIZE / 2);
  const row = Math.floor(GRID_SIZE / 2 - z / CELL_SIZE);
  if (column < 0 || column >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return -1;
  return row * GRID_SIZE + column;
}

export class Game {
  readonly cells: Cell[] = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => ({
    index, row: Math.floor(index / GRID_SIZE), column: index % GRID_SIZE,
    mine: false, adjacent: 0, revealed: false, flagged: false,
  }));
  phase: Phase = 'intro';
  steps = 0;
  remaining = SAFE_COUNT;
  struckMine = -1;
  private lastCell = -1;
  private minesPlaced = false;
  private generation = 0;

  reset(phase: Phase) {
    this.phase = phase;
    this.steps = 0;
    this.remaining = SAFE_COUNT;
    this.struckMine = -1;
    this.lastCell = -1;
    this.minesPlaced = false;
    for (const cell of this.cells) {
      cell.mine = cell.revealed = cell.flagged = false;
      cell.adjacent = 0;
    }
  }

  start() {
    this.generation++;
    this.reset('playing');
  }

  enter(index: number) {
    if (this.phase !== 'playing' || index === this.lastCell) return false;
    this.lastCell = index;
    const cell = this.cells[index];
    if (!cell) return false;

    this.steps++;
    if (!this.minesPlaced) this.placeMines(cell);
    if (cell.flagged || cell.revealed) return true;
    if (cell.mine) {
      this.struckMine = index;
      this.phase = 'lost';
      return true;
    }

    this.reveal(cell);
    if (this.remaining === 0) this.phase = 'won';
    return true;
  }

  toggleFlag(index: number) {
    const cell = this.cells[index];
    if (this.phase !== 'playing' || !cell || cell.revealed) return false;
    cell.flagged = !cell.flagged;
    return true;
  }

  private neighbors(cell: Cell) {
    return this.cells.filter((other) => other !== cell &&
      Math.abs(other.row - cell.row) <= 1 && Math.abs(other.column - cell.column) <= 1);
  }

  private placeMines(first: Cell) {
    const protectedCells = new Set([first, ...this.neighbors(first)]);
    const eligible = this.cells.filter((cell) => !protectedCells.has(cell));
    let seed = 0x51e9 + this.generation * 7919;
    for (let index = eligible.length - 1; index > 0; index--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const swap = Math.floor(seed / 4294967296 * (index + 1));
      [eligible[index], eligible[swap]] = [eligible[swap], eligible[index]];
    }
    for (const cell of eligible.slice(0, MINE_COUNT)) cell.mine = true;
    for (const cell of this.cells) {
      cell.adjacent = this.neighbors(cell).filter((neighbor) => neighbor.mine).length;
    }
    this.minesPlaced = true;
  }

  private reveal(start: Cell) {
    const queue = [start];
    const seen = new Set(queue);
    for (const cell of queue) {
      if (!cell.revealed) {
        cell.revealed = true;
        this.remaining--;
      }
      if (cell.adjacent !== 0) continue;
      for (const neighbor of this.neighbors(cell)) {
        if (neighbor.mine || neighbor.flagged || seen.has(neighbor)) continue;
        seen.add(neighbor);
        queue.push(neighbor);
      }
    }
  }
}
