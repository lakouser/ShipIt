import { BUILD } from '../src/core/content';
import { Game } from '../src/core/game';
import { seededRng } from '../src/core/rng';
import { newGame, type GameState } from '../src/core/state';

const REAL_BUILD = { ...BUILD };

/** Whether releases have to wait for their build (the real rules) or pass it at once. */
export function setBuilds(real: boolean): void {
  Object.assign(BUILD, real ? REAL_BUILD : { baseS: 0, perMajorS: 0, maxS: 0 });
}

/**
 * A game with a controllable clock and a deterministic random source. Unit tests ship the moment a release pays, so
 * builds pass at once here unless a test asks for the real thing with `builds`.
 */
export function testGame(setup: (s: GameState) => void = () => {}, rng = seededRng(1), { builds = false } = {}) {
  setBuilds(builds);
  let now = 1_000_000;
  const state = newGame(now);
  setup(state);
  const game = new Game(state, { clock: () => now, rng });
  return {
    game,
    state,
    advance(ms: number) {
      now += ms;
    },
    get now() {
      return now;
    },
  };
}

/** Always returns the same number: pins random outcomes (crits, spawns) in tests. */
export const fixedRng = (value: number) => () => value;
