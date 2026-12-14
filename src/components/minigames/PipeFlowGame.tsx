import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, RotateCcw, Wrench } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

// Directions: 0 = N, 1 = E, 2 = S, 3 = W
type Dir = 0 | 1 | 2 | 3;
type PipeShape = 'straight' | 'elbow' | 'tee';

interface PipeTile {
  shape: PipeShape;
  rotation: number; // 0..3 (clockwise 90° steps)
}

const GRID_SIZE = 4;
const DR: Record<Dir, number> = { 0: -1, 1: 0, 2: 1, 3: 0 };
const DC: Record<Dir, number> = { 0: 0, 1: 1, 2: 0, 3: -1 };
const OPPOSITE: Record<Dir, Dir> = { 0: 2, 1: 3, 2: 0, 3: 1 };

const BASE_OPENINGS: Record<PipeShape, Dir[]> = {
  straight: [0, 2], // N-S
  elbow: [0, 1], // N-E
  tee: [0, 1, 2], // N-E-S
};

function getOpenings(tile: PipeTile): Dir[] {
  const rot = ((tile.rotation % 4) + 4) % 4;
  return BASE_OPENINGS[tile.shape].map((d) => ((d + rot) % 4) as Dir);
}

function tileForTwoDirs(d1: Dir, d2: Dir): PipeTile {
  // Opposite directions -> straight
  if ((d1 + 2) % 4 === d2) {
    return { shape: 'straight', rotation: d1 === 0 || d1 === 2 ? 0 : 1 };
  }
  // Perpendicular -> elbow
  for (let rot = 0; rot < 4; rot++) {
    const ops = getOpenings({ shape: 'elbow', rotation: rot });
    if (ops.includes(d1) && ops.includes(d2)) {
      return { shape: 'elbow', rotation: rot };
    }
  }
  return { shape: 'elbow', rotation: 0 };
}

function generateRandomPath(): Array<[number, number]> {
  // Randomized DFS from (0,0) to (3,3) preferring interesting paths (>= 7 cells)
  const tryFind = (minLen: number): Array<[number, number]> | null => {
    const visited = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(false));
    const path: Array<[number, number]> = [];

    const dfs = (r: number, c: number): boolean => {
      visited[r][c] = true;
      path.push([r, c]);
      if (r === GRID_SIZE - 1 && c === GRID_SIZE - 1) {
        if (path.length >= minLen) return true;
        path.pop();
        visited[r][c] = false;
        return false;
      }
      const dirs: Dir[] = [0, 1, 2, 3];
      for (let i = dirs.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
      }
      for (const d of dirs) {
        const nr = r + DR[d];
        const nc = c + DC[d];
        if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE && !visited[nr][nc]) {
          if (dfs(nr, nc)) return true;
        }
      }
      path.pop();
      visited[r][c] = false;
      return false;
    };

    return dfs(0, 0) ? path : null;
  };

  return (
    tryFind(8) ||
    tryFind(7) || [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
      [2, 2],
      [2, 3],
      [3, 3],
    ]
  );
}

function computeEnergized(grid: PipeTile[][]): { energized: Set<string>; solved: boolean } {
  const energized = new Set<string>();
  const startOps = getOpenings(grid[0][0]);
  if (!startOps.includes(3)) {
    return { energized, solved: false };
  }

  const queue: Array<[number, number]> = [[0, 0]];
  energized.add('0,0');

  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    const ops = getOpenings(grid[r][c]);
    for (const d of ops) {
      const nr = r + DR[d];
      const nc = c + DC[d];
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
      const key = `${nr},${nc}`;
      if (energized.has(key)) continue;
      const nOps = getOpenings(grid[nr][nc]);
      if (nOps.includes(OPPOSITE[d])) {
        energized.add(key);
        queue.push([nr, nc]);
      }
    }
  }

  const exitKey = `${GRID_SIZE - 1},${GRID_SIZE - 1}`;
  const solved = energized.has(exitKey) && getOpenings(grid[GRID_SIZE - 1][GRID_SIZE - 1]).includes(1);
  return { energized, solved };
}

function buildScrambledBoard(): PipeTile[][] {
  const path = generateRandomPath();
  const pathIndex = new Map<string, number>();
  path.forEach(([r, c], idx) => pathIndex.set(`${r},${c}`, idx));

  const solvedGrid: PipeTile[][] = Array.from({ length: GRID_SIZE }, (_, r) =>
    Array.from({ length: GRID_SIZE }, (_, c) => {
      const idx = pathIndex.get(`${r},${c}`);
      if (idx !== undefined) {
        let dirIn: Dir = 3; // Entry from W at (0,0)
        if (idx > 0) {
          const [pr, pc] = path[idx - 1];
          if (pr < r) dirIn = 0;
          else if (pc > c) dirIn = 1;
          else if (pr > r) dirIn = 2;
          else dirIn = 3;
        }
        let dirOut: Dir = 1; // Exit to E at (3,3)
        if (idx < path.length - 1) {
          const [nr, nc] = path[idx + 1];
          if (nr < r) dirOut = 0;
          else if (nc > c) dirOut = 1;
          else if (nr > r) dirOut = 2;
          else dirOut = 3;
        }
        return tileForTwoDirs(dirIn, dirOut);
      }
      const shapes: PipeShape[] = ['straight', 'elbow', 'tee'];
      return {
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        rotation: Math.floor(Math.random() * 4),
      };
    })
  );

  // Scramble rotations randomly, ensuring the puzzle does NOT start solved
  const grid = solvedGrid.map((row) =>
    row.map((tile) => ({
      ...tile,
      rotation: (tile.rotation + Math.floor(Math.random() * 4)) % 4,
    }))
  );

  if (computeEnergized(grid).solved) {
    // Rotate (0,0) and (3,3) by 1 so it definitely doesn't start solved
    grid[0][0] = { ...grid[0][0], rotation: (grid[0][0].rotation + 1) % 4 };
    grid[GRID_SIZE - 1][GRID_SIZE - 1] = {
      ...grid[GRID_SIZE - 1][GRID_SIZE - 1],
      rotation: (grid[GRID_SIZE - 1][GRID_SIZE - 1].rotation + 1) % 4,
    };
  }

  return grid;
}

export default function PipeFlowGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const assist = isAdaptiveAssistActive(failsCount);
  const timeLimitSec = (difficulty === 'easy' ? 46 : difficulty === 'hard' ? 28 : 36) + (assist ? 10 : 0);

  const [grid, setGrid] = useState<PipeTile[][]>(() => buildScrambledBoard());
  const [secondsLeft, setSecondsLeft] = useState(timeLimitSec);
  const [status, setStatus] = useState<'playing' | 'lost' | 'won'>('playing');

  const startedAtRef = useRef(Date.now());
  const onFailRef = useRef(onFail);
  onFailRef.current = onFail;

  const { energized } = useMemo(() => computeEnergized(grid), [grid]);

  useEffect(() => {
    if (status !== 'playing') return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          setStatus('lost');
          escapeSound.playError();
          onFailRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  const reset = () => {
    setGrid(buildScrambledBoard());
    setSecondsLeft(timeLimitSec);
    setStatus('playing');
    startedAtRef.current = Date.now();
  };

  const rotateTile = (r: number, c: number) => {
    if (status !== 'playing') return;
    escapeSound.playClick();
    const nextGrid = grid.map((row, ri) =>
      row.map((tile, ci) =>
        ri === r && ci === c ? { ...tile, rotation: (tile.rotation + 1) % 4 } : tile
      )
    );
    setGrid(nextGrid);
    const check = computeEnergized(nextGrid);
    if (check.solved) {
      setStatus('won');
      escapeSound.playUnlock();
      onWin({ elapsed_ms: Math.max(5200, Date.now() - startedAtRef.current) });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="w-3.5 h-3.5 text-cyan-400" />
          <span>{t('minigame.pipe.controls')}</span>
        </span>
        <span
          className={`font-mono font-black inline-flex items-center gap-1 ${
            secondsLeft <= 7 ? 'text-rose-400' : 'text-amber-300'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          {secondsLeft}s
        </span>
      </div>

      <div className="relative rounded-2xl bg-slate-950 border border-white/15 p-3 sm:p-4">
        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider mb-2">
          <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300">
            {t('minigame.pipe.input')}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full border ${
              status === 'won'
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
            }`}
          >
            {t('minigame.pipe.output')}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 sm:gap-2 max-w-[300px] mx-auto">
          {grid.map((row, r) =>
            row.map((tile, c) => {
              const key = `${r},${c}`;
              const isLit = energized.has(key);
              const ops = getOpenings(tile);
              const isStart = r === 0 && c === 0;
              const isEnd = r === GRID_SIZE - 1 && c === GRID_SIZE - 1;
              const strokeColor = isLit ? '#22d3ee' : '#475569';
              const coreColor = isLit ? '#a7f3d0' : '#64748b';

              return (
                <button
                  key={key}
                  type="button"
                  disabled={status !== 'playing'}
                  onClick={() => rotateTile(r, c)}
                  className={`relative aspect-square rounded-xl border-2 transition cursor-pointer overflow-hidden flex items-center justify-center ${
                    isLit
                      ? 'bg-cyan-950/60 border-cyan-400/70 shadow-[0_0_12px_rgba(34,211,238,0.3)]'
                      : isStart
                      ? 'bg-slate-900 border-cyan-500/40 hover:border-cyan-400'
                      : isEnd
                      ? 'bg-slate-900 border-amber-500/40 hover:border-amber-400'
                      : 'bg-slate-900/90 border-white/10 hover:border-white/30'
                  }`}
                >
                  <svg viewBox="0 0 100 100" className="w-full h-full">
                    {/* Center hub */}
                    <circle cx="50" cy="50" r="14" fill={strokeColor} />
                    {/* Pipe arms */}
                    {ops.includes(0) && (
                      <line x1="50" y1="50" x2="50" y2="0" stroke={strokeColor} strokeWidth="24" strokeLinecap="butt" />
                    )}
                    {ops.includes(1) && (
                      <line x1="50" y1="50" x2="100" y2="50" stroke={strokeColor} strokeWidth="24" strokeLinecap="butt" />
                    )}
                    {ops.includes(2) && (
                      <line x1="50" y1="50" x2="50" y2="100" stroke={strokeColor} strokeWidth="24" strokeLinecap="butt" />
                    )}
                    {ops.includes(3) && (
                      <line x1="50" y1="50" x2="0" y2="50" stroke={strokeColor} strokeWidth="24" strokeLinecap="butt" />
                    )}

                    {/* Inner energy core */}
                    <circle cx="50" cy="50" r="5" fill={coreColor} />
                    {ops.includes(0) && (
                      <line x1="50" y1="50" x2="50" y2="0" stroke={coreColor} strokeWidth="6" />
                    )}
                    {ops.includes(1) && (
                      <line x1="50" y1="50" x2="100" y2="50" stroke={coreColor} strokeWidth="6" />
                    )}
                    {ops.includes(2) && (
                      <line x1="50" y1="50" x2="50" y2="100" stroke={coreColor} strokeWidth="6" />
                    )}
                    {ops.includes(3) && (
                      <line x1="50" y1="50" x2="0" y2="50" stroke={coreColor} strokeWidth="6" />
                    )}
                  </svg>

                  {isStart && (
                    <span className="absolute top-0.5 left-1 text-[10px] leading-none pointer-events-none">⚡</span>
                  )}
                  {isEnd && (
                    <span className="absolute bottom-0.5 right-1 text-[10px] leading-none pointer-events-none">🔋</span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {status === 'lost' && (
          <div className="absolute inset-0 z-20 bg-rose-950/90 rounded-2xl flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-lg font-black text-rose-200">🔧 {t('minigame.timeUp')}</div>
            <button
              type="button"
              onClick={reset}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t('minigame.retry')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
