import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { generateAiGameChallenge } from '../lib/aiClient';
import { OPTION_LETTERS, prepareQuizAttempt } from '../lib/shuffle';
import { QuizQuestion, ViewportMode } from '../types/study';

type GameTab = '2048' | 'arena' | 'sudoku' | 'tangram' | 'trigram' | 'leaderboard';

// ==========================================
// 2048 GAME ENGINE (Reusable in Focus Mode & Brain Games)
// ==========================================
type Grid2048 = number[][];

function createEmptyGrid(): Grid2048 {
  return Array.from({ length: 4 }, () => [0, 0, 0, 0]);
}

function addRandomTile(grid: Grid2048): Grid2048 {
  const empty: [number, number][] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return grid;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  const next = grid.map((row) => [...row]);
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function init2048(): Grid2048 {
  return addRandomTile(addRandomTile(createEmptyGrid()));
}

function slideRowLeft(row: number[]): { row: number[]; gained: number; moved: boolean } {
  const nonZero = row.filter((v) => v !== 0);
  const merged: number[] = [];
  let gained = 0;
  for (let i = 0; i < nonZero.length; i++) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const val = nonZero[i] * 2;
      merged.push(val);
      gained += val;
      i++;
    } else {
      merged.push(nonZero[i]);
    }
  }
  while (merged.length < 4) merged.push(0);
  const moved = merged.some((v, idx) => v !== row[idx]);
  return { row: merged, gained, moved };
}

function rotateClockwise(g: Grid2048): Grid2048 {
  const res = createEmptyGrid();
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      res[c][3 - r] = g[r][c];
    }
  }
  return res;
}

function move2048(
  grid: Grid2048,
  dir: 'left' | 'right' | 'up' | 'down',
): { grid: Grid2048; gained: number; moved: boolean } {
  let work = grid.map((r) => [...r]);
  const rotations = dir === 'left' ? 0 : dir === 'down' ? 1 : dir === 'right' ? 2 : 3;
  for (let i = 0; i < rotations; i++) work = rotateClockwise(work);

  let totalGained = 0;
  let anyMoved = false;
  const shifted = work.map((r) => {
    const { row, gained, moved } = slideRowLeft(r);
    totalGained += gained;
    if (moved) anyMoved = true;
    return row;
  });

  let restored = shifted;
  for (let i = 0; i < (4 - rotations) % 4; i++) restored = rotateClockwise(restored);
  return { grid: restored, gained: totalGained, moved: anyMoved };
}

function hasMovesLeft(grid: Grid2048): boolean {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) return true;
      if (c < 3 && grid[r][c] === grid[r][c + 1]) return true;
      if (r < 3 && grid[r][c] === grid[r + 1][c]) return true;
    }
  }
  return false;
}

function tileClasses(val: number): string {
  switch (val) {
    case 0:
      return 'bg-[var(--bg-canvas)] text-transparent border-[var(--border-hairline)]';
    case 2:
      return 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)]';
    case 4:
      return 'bg-[#181818] text-[var(--text-primary)] border-[#292929]';
    case 8:
      return 'bg-[#222222] text-[var(--text-primary)] border-[#808080]';
    case 16:
      return 'bg-[#303030] text-white border-[#808080]';
    case 32:
      return 'bg-[#303030] text-white border-[#FFFFFF]';
    case 64:
      return 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]';
    case 128:
      return 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]';
    case 256:
      return 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]';
    case 512:
      return 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]';
    default:
      return 'bg-[#FFFFFF] text-[#000000] border-white shadow-md';
  }
}

export function Game2048({ onMilestoneXp }: { onMilestoneXp?: (xp: number, won?: boolean) => void }) {
  const [grid, setGrid] = useState<Grid2048>(() => init2048());
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('scarvex_2048_best') || 0);
    } catch {
      return 0;
    }
  });
  const [gameOver, setGameOver] = useState(false);
  const [won2048, setWon2048] = useState(false);
  const rewardedRef = useRef<Set<number>>(new Set());
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const gridRef = useRef<Grid2048>(grid);
  const scoreRef = useRef<number>(score);
  const bestRef = useRef<number>(bestScore);

  gridRef.current = grid;
  scoreRef.current = score;
  bestRef.current = bestScore;

  const performMove = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down') => {
      const res = move2048(gridRef.current, dir);
      if (!res.moved) return;
      const withNew = addRandomTile(res.grid);
      const nextScore = scoreRef.current + res.gained;
      gridRef.current = withNew;
      scoreRef.current = nextScore;
      setGrid(withNew);
      setScore(nextScore);

      if (nextScore > bestRef.current) {
        bestRef.current = nextScore;
        setBestScore(nextScore);
        try {
          localStorage.setItem('scarvex_2048_best', String(nextScore));
        } catch {
          // ignore
        }
      }
      const maxTile = Math.max(...withNew.flat());
      if (maxTile >= 256 && !rewardedRef.current.has(256)) {
        rewardedRef.current.add(256);
        onMilestoneXp?.(20, false);
      }
      if (maxTile >= 2048 && !rewardedRef.current.has(2048)) {
        rewardedRef.current.add(2048);
        setWon2048(true);
        onMilestoneXp?.(80, true);
      }
      if (!hasMovesLeft(withNew)) {
        setGameOver(true);
      }
    },
    [onMilestoneXp],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        if (e.key === 'ArrowLeft') performMove('left');
        if (e.key === 'ArrowRight') performMove('right');
        if (e.key === 'ArrowUp') performMove('up');
        if (e.key === 'ArrowDown') performMove('down');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [performMove]);

  const restart = () => {
    const fresh = init2048();
    gridRef.current = fresh;
    scoreRef.current = 0;
    setGrid(fresh);
    setScore(0);
    setGameOver(false);
    setWon2048(false);
    rewardedRef.current.clear();
  };

  return (
    <section className="max-w-md mx-auto p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">2048 Focus</h3>
          <p className="text-xs text-[var(--text-muted)]">Swipe or use arrow keys to combine tiles</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-center">
            <p className="text-[10px] text-[var(--text-muted)] uppercase">Score</p>
            <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {score}
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] text-center">
            <p className="text-[10px] text-[#D0D0D0] uppercase">Best</p>
            <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {bestScore}
            </p>
          </div>
        </div>
      </div>

      {/* 4x4 Interactive Swipe Board */}
      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - touchStartRef.current.x;
          const dy = t.clientY - touchStartRef.current.y;
          touchStartRef.current = null;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            performMove(dx > 0 ? 'right' : 'left');
          } else {
            performMove(dy > 0 ? 'down' : 'up');
          }
        }}
        className="grid grid-cols-4 gap-2 p-2.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] select-none touch-none"
      >
        {grid.flat().map((val, idx) => (
          <div
            key={idx}
            className={`aspect-square rounded-xl border flex items-center justify-center font-mono font-bold text-lg sm:text-xl tabular-nums transition-all duration-100 ${tileClasses(
              val,
            )}`}
          >
            {val > 0 ? val : ''}
          </div>
        ))}
      </div>

      {/* Touch & Click Direction Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Move left"
            onClick={() => performMove('left')}
            className="w-11 h-11 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Move up"
            onClick={() => performMove('up')}
            className="w-11 h-11 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Move down"
            onClick={() => performMove('down')}
            className="w-11 h-11 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Move right"
            onClick={() => performMove('right')}
            className="w-11 h-11 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={restart}
          className="min-h-[44px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          New Game
        </button>
      </div>

      {won2048 && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[var(--text-primary)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#D0D0D0]" />
          You reached 2048! +80 XP earned. Keep going for a higher score.
        </div>
      )}
      {gameOver && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0] flex items-center justify-between">
          <span>No moves remaining. Final score: {score}</span>
          <button type="button" onClick={restart} className="underline font-medium">
            Play Again
          </button>
        </div>
      )}
    </section>
  );
}

// ==========================================
// TANGRAM PUZZLE (Reusable in Focus Mode & Brain Games)
// ==========================================
interface TangramPiece {
  id: string;
  label: string;
  points: string;
  targetRot: number;
  x: number;
  y: number;
}

const TANGRAM_PIECES: TangramPiece[] = [
  { id: 't1', label: 'Large Tri A', points: '0,0 120,0 60,60', targetRot: 0, x: 40, y: 30 },
  { id: 't2', label: 'Large Tri B', points: '0,0 0,120 60,60', targetRot: 0, x: 40, y: 30 },
  { id: 't3', label: 'Medium Tri', points: '60,120 120,120 120,60', targetRot: 0, x: 40, y: 30 },
  { id: 't4', label: 'Square', points: '60,60 90,30 120,60 90,90', targetRot: 0, x: 40, y: 30 },
  { id: 't5', label: 'Small Tri A', points: '60,60 90,90 30,90', targetRot: 0, x: 40, y: 30 },
  { id: 't6', label: 'Small Tri B', points: '90,30 120,0 120,60', targetRot: 0, x: 40, y: 30 },
  { id: 't7', label: 'Parallelogram', points: '0,120 30,90 90,90 60,120', targetRot: 0, x: 40, y: 30 },
];

export function TangramPuzzle({
  viewport,
  onSolved,
}: {
  viewport: ViewportMode;
  onSolved?: () => void;
}) {
  const [rotations, setRotations] = useState<Record<string, number>>({
    t1: 90,
    t2: 180,
    t3: 270,
    t4: 90,
    t5: 180,
    t6: 90,
    t7: 180,
  });
  const [tangramWon, setTangramWon] = useState(false);

  const rotateTangram = (id: string) => {
    const next = { ...rotations, [id]: ((rotations[id] ?? 0) + 90) % 360 };
    setRotations(next);
    const solved = TANGRAM_PIECES.every((p) => (next[p.id] ?? 0) % 360 === p.targetRot);
    if (solved && !tangramWon) {
      setTangramWon(true);
      onSolved?.();
    }
  };

  return (
    <section className="max-w-2xl mx-auto p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Geometric Tangram Assembly
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Tap any piece to rotate 90° until all 7 lock into the 0° square.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setRotations({ t1: 90, t2: 180, t3: 270, t4: 90, t5: 180, t6: 90, t7: 180 });
            setTangramWon(false);
          }}
          className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
        >
          Scramble
        </button>
      </div>

      <div className={`grid gap-4 ${viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-12'}`}>
        <div className="col-span-7 flex items-center justify-center p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
          <svg viewBox="0 0 200 180" className="w-full max-w-[280px] h-auto">
            <rect
              x="40"
              y="30"
              width="120"
              height="120"
              fill="none"
              stroke="var(--text-primary)"
              strokeOpacity="0.4"
              strokeDasharray="4 4"
            />
            {TANGRAM_PIECES.map((p, idx) => {
              const angle = rotations[p.id] ?? 0;
              const aligned = angle % 360 === p.targetRot;
              return (
                <g
                  key={p.id}
                  onClick={() => rotateTangram(p.id)}
                  className="cursor-pointer transition-transform duration-200"
                  style={{
                    transformOrigin: '100px 90px',
                    transform: `translate(${p.x}px, ${p.y}px) rotate(${angle}deg)`,
                  }}
                >
                  <polygon
                    points={p.points}
                    fill={aligned ? 'var(--text-primary)' : idx % 2 === 0 ? '#303030' : '#808080'}
                    stroke="var(--bg-canvas)"
                    strokeWidth="1.5"
                  />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="col-span-5 space-y-2">
          {TANGRAM_PIECES.map((p) => {
            const deg = rotations[p.id] ?? 0;
            const aligned = deg % 360 === p.targetRot;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => rotateTangram(p.id)}
                className={`w-full min-h-[42px] px-3 rounded-xl border text-xs flex items-center justify-between transition-colors ${
                  aligned
                    ? 'bg-[#181818] border-[#808080] text-[var(--text-primary)] font-medium'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{p.label}</span>
                <span className="font-mono tabular-nums">
                  {aligned ? 'Locked 0°' : `${deg}° (Rotate)`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {tangramWon && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[var(--text-primary)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#D0D0D0]" />
          All 7 tans aligned into the square! +40 XP earned.
        </div>
      )}
    </section>
  );
}

// ==========================================
// ARENA, SUDOKU, TRIGRAM DATA
// ==========================================
const ARENA_BANK: QuizQuestion[] = [
  {
    prompt: 'A sequence begins 2, 6, 12, 20, 30, ... What is the next number?',
    options: ['42', '40', '38', '44'],
    correctIndex: 0,
    explanation: 'Differences increase by 2 each step (+4, +6, +8, +10, +12 → 30 + 12 = 42), matching n(n+1).',
  },
  {
    prompt: 'Which data structure guarantees O(1) amortized push/pop on a LIFO basis?',
    options: ['Stack', 'Binary Search Tree', 'Min-Heap', 'Adjacency Matrix'],
    correctIndex: 0,
    explanation: 'A Stack operates Last-In, First-Out with constant-time top insertion and removal.',
  },
  {
    prompt: 'If a fair coin is flipped 3 times, what is the probability of getting at least one Head?',
    options: ['7/8', '1/2', '3/4', '5/8'],
    correctIndex: 0,
    explanation: 'Complement of all tails: 1 - (1/2)^3 = 1 - 1/8 = 7/8.',
  },
  {
    prompt: 'Which scientist formulated the uncertainty principle linking position and momentum?',
    options: ['Werner Heisenberg', 'Niels Bohr', 'Max Planck', 'Paul Dirac'],
    correctIndex: 0,
    explanation: 'Werner Heisenberg published the uncertainty relation Δx·Δp >= ħ/2 in 1927.',
  },
  {
    prompt: 'What is the interior angle sum of a regular hexagon?',
    options: ['720°', '540°', '900°', '600°'],
    correctIndex: 0,
    explanation: 'Formula (n - 2) × 180° for n = 6 gives 4 × 180° = 720°.',
  },
  {
    prompt: 'Which organelle synthesizes ATP through oxidative phosphorylation?',
    options: ['Mitochondrion', 'Golgi apparatus', 'Lysosome', 'Ribosome'],
    correctIndex: 0,
    explanation: 'Mitochondria house the electron transport chain and ATP synthase.',
  },
];

const SUDOKU_PUZZLE: number[][] = [
  [5, 3, 0, 0, 7, 0, 0, 0, 0],
  [6, 0, 0, 1, 9, 5, 0, 0, 0],
  [0, 9, 8, 0, 0, 0, 0, 6, 0],
  [8, 0, 0, 0, 6, 0, 0, 0, 3],
  [4, 0, 0, 8, 0, 3, 0, 0, 1],
  [7, 0, 0, 0, 2, 0, 0, 0, 6],
  [0, 6, 0, 0, 0, 0, 2, 8, 0],
  [0, 0, 0, 4, 1, 9, 0, 0, 5],
  [0, 0, 0, 0, 8, 0, 0, 7, 9],
];

const SUDOKU_SOLUTION: number[][] = [
  [5, 3, 4, 6, 7, 8, 9, 1, 2],
  [6, 7, 2, 1, 9, 5, 3, 4, 8],
  [1, 9, 8, 3, 4, 2, 5, 6, 7],
  [8, 5, 9, 7, 6, 1, 4, 2, 3],
  [4, 2, 6, 8, 5, 3, 7, 9, 1],
  [7, 1, 3, 9, 2, 4, 8, 5, 6],
  [9, 6, 1, 5, 3, 7, 2, 8, 4],
  [2, 8, 7, 4, 1, 9, 6, 3, 5],
  [3, 4, 5, 2, 8, 6, 1, 7, 9],
];

const TRIGRAM_ROUNDS = [
  {
    core: 'STR',
    clue: 'Build 4 English words containing the trigram STR (e.g. structure, strategy, abstract, stream)',
  },
  {
    core: 'LOG',
    clue: 'Build 4 English words containing the trigram LOG (e.g. logic, biology, dialogue, algorithm)',
  },
  {
    core: 'GRA',
    clue: 'Build 4 English words containing the trigram GRA (e.g. graph, gravity, program, integral)',
  },
];

interface BrainGamesViewProps {
  viewport: ViewportMode;
}

export function BrainGamesView({ viewport }: BrainGamesViewProps) {
  const { leaderboard, profile, offlineMode, awardXp } = useStudy();
  const [tab, setTab] = useState<GameTab>('2048');

  // 1. Puzzle Quiz Arena (freshly balanced A/B/C/D every attempt & AI custom generator)
  const [arenaQuestions, setArenaQuestions] = useState<QuizQuestion[]>(() =>
    prepareQuizAttempt(ARENA_BANK, true),
  );
  const [arenaIdx, setArenaIdx] = useState(0);
  const [arenaPicked, setArenaPicked] = useState<number | null>(null);
  const [arenaScore, setArenaScore] = useState(0);
  const [arenaDone, setArenaDone] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiArenaBusy, setAiArenaBusy] = useState(false);
  const [aiArenaError, setAiArenaError] = useState<string | null>(null);

  // 2. Sudoku
  const [board, setBoard] = useState<number[][]>(() => SUDOKU_PUZZLE.map((r) => [...r]));
  const [selectedCell, setSelectedCell] = useState<[number, number] | null>(null);
  const [sudokuMsg, setSudokuMsg] = useState<string | null>(null);

  // 3. Trigram
  const [triRoundIdx, setTriRoundIdx] = useState(0);
  const [triInput, setTriInput] = useState('');
  const [triWords, setTriWords] = useState<string[]>([]);
  const [triMsg, setTriMsg] = useState<string | null>(null);

  const restartArena = () => {
    setArenaQuestions(prepareQuizAttempt(ARENA_BANK, true));
    setArenaIdx(0);
    setArenaPicked(null);
    setArenaScore(0);
    setArenaDone(false);
  };

  const handleArenaPick = async (optIdx: number) => {
    if (arenaPicked !== null) return;
    setArenaPicked(optIdx);
    const q = arenaQuestions[arenaIdx];
    const isRight = optIdx === q.correctIndex;
    const nextScore = arenaScore + (isRight ? 1 : 0);
    setArenaScore(nextScore);
    if (arenaIdx === arenaQuestions.length - 1) {
      setArenaDone(true);
      await awardXp(nextScore * 15, {
        gameWon: nextScore >= 4,
        badge: nextScore === arenaQuestions.length ? 'Arena Perfectionist' : undefined,
      });
    }
  };

  const handleSudokuInput = (num: number) => {
    if (!selectedCell) return;
    const [r, c] = selectedCell;
    if (SUDOKU_PUZZLE[r][c] !== 0) return;
    const next = board.map((row) => [...row]);
    next[r][c] = num;
    setBoard(next);
    setSudokuMsg(null);
  };

  const checkSudoku = async () => {
    let filled = 0;
    let errors = 0;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] !== 0) {
          filled++;
          if (board[r][c] !== SUDOKU_SOLUTION[r][c]) errors++;
        }
      }
    }
    if (errors === 0 && filled === 81) {
      setSudokuMsg('Board solved with zero conflicts! +50 XP awarded.');
      await awardXp(50, { gameWon: true, badge: 'Sudoku Strategist' });
    } else if (errors === 0) {
      setSudokuMsg(`Clean progress so far — ${81 - filled} cells remaining.`);
    } else {
      setSudokuMsg(`${errors} cell(s) conflict with the valid solution.`);
    }
  };

  const handleSudokuHint = () => {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] !== SUDOKU_SOLUTION[r][c]) {
          const next = board.map((row) => [...row]);
          next[r][c] = SUDOKU_SOLUTION[r][c];
          setBoard(next);
          setSelectedCell([r, c]);
          return;
        }
      }
    }
  };

  const currentTri = TRIGRAM_ROUNDS[triRoundIdx % TRIGRAM_ROUNDS.length];

  const handleTrigramSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = triInput.trim().toLowerCase();
    setTriMsg(null);
    if (w.length < 4 || !/^[a-z]+$/.test(w)) {
      setTriMsg('Enter a single alphabetic word of at least 4 letters.');
      return;
    }
    if (!w.includes(currentTri.core.toLowerCase())) {
      setTriMsg(`Word must contain the trigram "${currentTri.core}".`);
      return;
    }
    if (triWords.includes(w)) {
      setTriMsg('You already submitted that word.');
      return;
    }
    const next = [...triWords, w];
    setTriWords(next);
    setTriInput('');
    if (next.length === 4) {
      setTriMsg('Round complete! +35 XP earned.');
      await awardXp(35, { gameWon: true });
    }
  };

  const activeArenaQ = arenaQuestions[arenaIdx];

  const sortedLeaderboard = useMemo(() => {
    if (leaderboard.length > 0) return leaderboard;
    if (!profile) return [];
    return [
      {
        userId: profile.userId,
        displayName: profile.displayName,
        xp: profile.xp,
        streakDays: profile.streakDays,
        gamesWon: profile.gamesWon,
        bestQuizScore: profile.bestQuizScore,
      },
    ];
  }, [leaderboard, profile]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Brain Games Arena
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            2048, Tangram, Trigram, Sudoku, and randomized Puzzle Arena earning XP
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1">
          {(
            [
              ['2048', '2048'],
              ['tangram', 'Tangram'],
              ['trigram', 'Trigram'],
              ['sudoku', 'Sudoku'],
              ['arena', 'Puzzle Arena'],
              ['leaderboard', 'Leaderboard'],
            ] as [GameTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs border whitespace-nowrap transition-colors ${
                tab === id
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] font-medium'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 2048 */}
      {tab === '2048' && (
        <Game2048
          onMilestoneXp={(xp, won) => {
            awardXp(xp, { gameWon: won, badge: won ? '2048 Master' : undefined });
          }}
        />
      )}

      {/* PUZZLE QUIZ ARENA */}
      {tab === 'arena' && activeArenaQ && (
        <section className="max-w-2xl mx-auto p-5 sm:p-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5">
          {/* AI Custom Brain Challenge Bar */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAiArenaError(null);
              setAiArenaBusy(true);
              try {
                const res = await generateAiGameChallenge({
                  topic: aiTopic.trim() || 'Logic, Math, Coding & Science',
                  count: 5,
                  offlineMode,
                });
                if (res.questions.length > 0) {
                  setArenaQuestions(prepareQuizAttempt(res.questions, false));
                  setArenaIdx(0);
                  setArenaPicked(null);
                  setArenaScore(0);
                  setArenaDone(false);
                }
              } catch (err) {
                setAiArenaError(
                  err instanceof Error ? err.message : 'Unable to generate AI challenge.',
                );
              } finally {
                setAiArenaBusy(false);
              }
            }}
            className="flex flex-col sm:flex-row gap-2 pb-4 border-b border-[var(--border-hairline)]"
          >
            <input
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="Custom AI Arena topic (e.g. Space Physics, Algorithms, History)..."
              className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              disabled={aiArenaBusy}
              className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              {aiArenaBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {aiArenaBusy ? 'Generating...' : 'AI Puzzle Round'}
            </button>
          </form>

          {aiArenaError && (
            <p className="text-xs text-[#D0D0D0]">{aiArenaError}</p>
          )}

          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-mono tabular-nums">
              Challenge {arenaIdx + 1} / {arenaQuestions.length} · Score {arenaScore}
            </span>
            <button
              type="button"
              onClick={restartArena}
              className="inline-flex items-center gap-1 text-[#D0D0D0] hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Shuffled Run
            </button>
          </div>

          <h3 className="font-display text-lg sm:text-xl font-medium text-[var(--text-primary)] leading-snug">
            {activeArenaQ.prompt}
          </h3>

          <div className="space-y-2.5">
            {activeArenaQ.options.map((opt, idx) => {
              const chosen = arenaPicked === idx;
              const isCorrect = idx === activeArenaQ.correctIndex;
              let cls =
                'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#52525B]';
              if (arenaPicked !== null) {
                if (isCorrect) cls = 'bg-[#222222] border-[#808080] text-[var(--text-primary)] font-medium';
                else if (chosen) cls = 'bg-[#181818] border-[#292929] text-[#D0D0D0] line-through';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={arenaPicked !== null}
                  onClick={() => handleArenaPick(idx)}
                  className={`w-full min-h-[46px] px-4 py-3 rounded-xl border text-left text-sm transition-colors flex items-center gap-3 ${cls}`}
                >
                  <span className="font-mono text-xs font-semibold text-[#D0D0D0] w-5 shrink-0">
                    {OPTION_LETTERS[idx] ?? String.fromCharCode(65 + idx)}.
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          {arenaPicked !== null && (
            <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">{activeArenaQ.explanation}</p>
              {arenaDone ? (
                <button
                  type="button"
                  onClick={restartArena}
                  className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-medium whitespace-nowrap"
                >
                  Play Again ({arenaScore}/{arenaQuestions.length})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setArenaIdx((i) => i + 1);
                    setArenaPicked(null);
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-medium whitespace-nowrap"
                >
                  Next Puzzle →
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* SUDOKU */}
      {tab === 'sudoku' && (
        <section className="max-w-xl mx-auto p-4 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              SCARVEX Sudoku
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSudokuHint}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              >
                Fill 1 Hint
              </button>
              <button
                type="button"
                onClick={checkSudoku}
                className="min-h-[38px] px-3 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-medium"
              >
                Verify Board
              </button>
              <button
                type="button"
                onClick={() => {
                  setBoard(SUDOKU_PUZZLE.map((r) => [...r]));
                  setSudokuMsg(null);
                }}
                className="min-h-[38px] px-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-9 border border-[var(--border-strong)] rounded-xl overflow-hidden bg-[var(--bg-canvas)] aspect-square max-w-[420px] mx-auto">
            {board.map((row, r) =>
              row.map((val, c) => {
                const fixed = SUDOKU_PUZZLE[r][c] !== 0;
                const selected = selectedCell?.[0] === r && selectedCell?.[1] === c;
                const borderR =
                  (c + 1) % 3 === 0 && c !== 8
                    ? 'border-r-2 border-r-[var(--border-strong)]'
                    : 'border-r border-r-[var(--border-hairline)]';
                const borderB =
                  (r + 1) % 3 === 0 && r !== 8
                    ? 'border-b-2 border-b-[var(--border-strong)]'
                    : 'border-b border-b-[var(--border-hairline)]';
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    onClick={() => setSelectedCell([r, c])}
                    className={`flex items-center justify-center font-mono text-sm sm:text-base tabular-nums transition-colors ${borderR} ${borderB} ${
                      selected
                        ? 'bg-[#FFFFFF] text-[#000000]'
                        : fixed
                          ? 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-semibold'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {val === 0 ? '' : val}
                  </button>
                );
              }),
            )}
          </div>

          <div className="grid grid-cols-10 gap-1.5 max-w-[420px] mx-auto">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleSudokuInput(n)}
                className="min-h-[44px] rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] font-mono text-xs text-[var(--text-primary)]"
              >
                {n === 0 ? '×' : n}
              </button>
            ))}
          </div>

          {sudokuMsg && <p className="text-xs text-center text-[#D0D0D0] font-medium">{sudokuMsg}</p>}
        </section>
      )}

      {/* TANGRAM */}
      {tab === 'tangram' && (
        <TangramPuzzle
          viewport={viewport}
          onSolved={() => awardXp(40, { gameWon: true, badge: 'Tangram Architect' })}
        />
      )}

      {/* TRIGRAM */}
      {tab === 'trigram' && (
        <section className="max-w-xl mx-auto p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-[var(--text-muted)]">Lexical Trigram Forge</p>
              <h3 className="font-display text-2xl font-semibold font-mono tracking-widest text-[#D0D0D0] mt-1">
                {currentTri.core}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setTriRoundIdx((i) => i + 1);
                setTriWords([]);
                setTriMsg(null);
              }}
              className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              Next Trigram →
            </button>
          </div>

          <p className="text-xs text-[var(--text-secondary)]">{currentTri.clue}</p>

          <form onSubmit={handleTrigramSubmit} className="flex gap-2">
            <input
              value={triInput}
              onChange={(e) => setTriInput(e.target.value)}
              placeholder={`Type a word containing "${currentTri.core}"...`}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
            >
              Submit
            </button>
          </form>

          {triMsg && <p className="text-xs text-[#D0D0D0] font-medium">{triMsg}</p>}

          <div className="space-y-2">
            <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
              Forged Words ({triWords.length} / 4)
            </p>
            <div className="grid grid-cols-2 gap-2">
              {triWords.map((w) => (
                <div
                  key={w}
                  className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[#292929] font-mono text-xs text-[var(--text-primary)]"
                >
                  {w}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* LEADERBOARD */}
      {tab === 'leaderboard' && (
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#D0D0D0]" />
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Global Scholars Leaderboard
              </h3>
            </div>
            <span className="text-xs text-[var(--text-muted)]">Synced via Firestore</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                  <th className="py-3 px-4 font-medium">Rank</th>
                  <th className="py-3 px-4 font-medium">Scholar</th>
                  <th className="py-3 px-4 font-medium text-right">XP</th>
                  <th className="py-3 px-4 font-medium text-right">Games Won</th>
                  <th className="py-3 px-4 font-medium text-right">Best Quiz</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
                {sortedLeaderboard.map((entry, idx) => (
                  <tr
                    key={entry.userId}
                    className={
                      entry.userId === profile?.userId
                        ? 'bg-[#181818]'
                        : 'hover:bg-[var(--bg-elevated)]/60'
                    }
                  >
                    <td className="py-3 px-4 font-mono text-xs text-[#D0D0D0] tabular-nums font-semibold">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4 font-medium text-[var(--text-primary)]">
                      {entry.displayName}
                      {entry.userId === profile?.userId ? ' (You)' : ''}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-right text-[var(--text-primary)] tabular-nums">
                      {entry.xp}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-right text-[var(--text-secondary)] tabular-nums">
                      {entry.gamesWon}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-right text-[var(--text-secondary)] tabular-nums">
                      {entry.bestQuizScore}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
