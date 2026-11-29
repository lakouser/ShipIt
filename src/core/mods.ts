import { CHALLENGE, CHALLENGES, COST_GROWTH, MAJOR, RFC, SKILL_VALUES, STACKS, type ChallengeId, type Mods, type StackDef } from './content';
import { founderParts, founderSignature } from './founder';
import { infraParts } from './infra';
import { masteryParts } from './mastery';
import { rfcDone } from './rfcs';
import { roadmapMods } from './roadmap';
import type { GameState } from './state';

const neutral = (): Mods => ({
  tapMul: 1, autoMul: 1, allMul: 1, costGrowth: COST_GROWTH, costMul: 1, critAdd: 0,
  sprintReward: 1, bugReward: 1, starGain: 1, maxTier: Infinity, dotfiles: true,
  debtMul: 1, coverageMul: 1, churnMul: 1, usersMul: 1, revenueMul: 1,
  roundMul: 1, guidanceMul: 1, acquireMul: 1, buildMul: 1, teamCap: Infinity, reviewAdd: 0, stockMul: 1, beatMul: 1, quarterMul: 1,
});

function apply(m: Mods, part: Partial<Mods>): void {
  m.tapMul *= part.tapMul ?? 1;
  m.autoMul *= part.autoMul ?? 1;
  m.allMul *= part.allMul ?? 1;
  m.costMul *= part.costMul ?? 1;
  m.critAdd += part.critAdd ?? 0;
  m.sprintReward *= part.sprintReward ?? 1;
  m.bugReward *= part.bugReward ?? 1;
  m.starGain *= part.starGain ?? 1;
  m.debtMul *= part.debtMul ?? 1;
  m.coverageMul *= part.coverageMul ?? 1;
  m.churnMul *= part.churnMul ?? 1;
  m.usersMul *= part.usersMul ?? 1;
  m.revenueMul *= part.revenueMul ?? 1;
  m.roundMul *= part.roundMul ?? 1;
  m.guidanceMul *= part.guidanceMul ?? 1;
  m.acquireMul *= part.acquireMul ?? 1;
  m.buildMul *= part.buildMul ?? 1;
  m.reviewAdd += part.reviewAdd ?? 0;
  m.stockMul *= part.stockMul ?? 1;
  m.beatMul *= part.beatMul ?? 1;
  m.quarterMul *= part.quarterMul ?? 1;
  if (part.teamCap !== undefined) m.teamCap = Math.min(m.teamCap, part.teamCap);
  if (part.costGrowth !== undefined) m.costGrowth = part.costGrowth;
  if (part.maxTier !== undefined) m.maxTier = Math.min(m.maxTier, part.maxTier);
  if (part.dotfiles === false) m.dotfiles = false;
}

/** A multiplier's effect at this strength: x1.5 at strength 2 is x2, 0.9 (10% off) is 0.8. */
const scaled = (x: number | undefined, strength: number): number | undefined => (x === undefined ? undefined : 1 + (x - 1) * strength);

/**
 * A challenge's reward at a level: the first clear's reward, plus CHALLENGE.repeatStrength of it for each clear after,
 * up to CHALLENGE.maxLevel; then CHALLENGE.beyondStrength for each clear past it (open once a company has been sold).
 * Only multipliers scale; anything else is the first clear's.
 */
export function challengeReward(c: (typeof CHALLENGES)[number], level: number): Partial<Mods> {
  const strength = 1 + CHALLENGE.repeatStrength * Math.max(0, Math.min(CHALLENGE.maxLevel, level) - 1) + CHALLENGE.beyondStrength * Math.max(0, level - CHALLENGE.maxLevel);
  const r = c.rewardMods;
  return {
    ...r,
    tapMul: scaled(r.tapMul, strength),
    autoMul: scaled(r.autoMul, strength),
    costMul: scaled(r.costMul, strength),
    sprintReward: scaled(r.sprintReward, strength),
    bugReward: scaled(r.bugReward, strength),
    starGain: scaled(r.starGain, strength),
  };
}

export const skillLevel = (s: GameState, id: string): number => s.skills[id] ?? 0;

/** How many times a challenge can be cleared: CHALLENGE.maxLevel, or far more once the founder has sold a company. */
export const challengeCap = (s: GameState): number => (s.founder.exits > 0 ? CHALLENGE.founderMaxLevel : CHALLENGE.maxLevel);

/** Times a challenge has been cleared (0 if never). */
export const challengeLevel = (s: GameState, id: ChallengeId): number => s.challengeLevels[id] ?? (s.challengesDone.includes(id) ? 1 : 0);

/** The stack this run is written in. */
export const stackOf = (s: GameState): StackDef => STACKS.find((x) => x.id === s.stack) ?? STACKS[0];

/* mods() is asked for on every output and price calculation, so its answer is kept until something it reads changes. */
const SIG = 26;
let memoState: GameState | null = null;
let memoBoard: unknown = null;
let memoSig = new Float64Array(SIG);
let nextSig = new Float64Array(SIG);
let memoMods: Mods = neutral();

/** Two letters of an id as a number: enough to tell every stack, challenge and industry apart. */
const code = (id: string): number => id.charCodeAt(0) * 256 + (id.charCodeAt(1) || 0);

/**
 * Everything mods() reads from the state, as numbers (the board's parts are compared by identity, separately). It runs
 * on every call, so it reads fields directly rather than looping through definitions.
 */
function signature(s: GameState, out: Float64Array): void {
  const lv = s.challengeLevels;
  const sh = s.roadmap.shares;
  const m = s.mastery;
  out[0] = lv.legacy ?? 0;
  out[1] = lv.cidown ?? 0;
  out[2] = lv.keyboard ?? 0;
  out[3] = lv.solo ?? 0;
  out[4] = lv.clean ?? 0;
  out[5] = s.challengesDone.length;
  out[6] = s.challenge ? code(s.challenge.id) : 0;
  out[7] = code(s.stack);
  out[8] = s.unlocked.roadmap ? 1 : 0;
  out[9] = sh.dev;
  out[10] = sh.biz;
  out[11] = sh.fun;
  out[12] = s.contribBonus;
  out[13] = s.skills.tenx ?? 0;
  out[14] = s.skills.pairing ?? 0;
  out[15] = s.xp;
  out[16] = s.rfc.done.length;
  out[17] = m.ts ?? 0;
  out[18] = m.py ?? 0;
  out[19] = m.go ?? 0;
  out[20] = m.rs ?? 0;
  out[21] = m.hs ?? 0;
  out[22] = m.cob ?? 0;
  out[23] = s.founder.played.length;
  out[24] = code(s.founder.industry);
  out[25] = founderSignature(s);
}

/**
 * The rule changes that come from major versions and the stack, combined: finished challenge rewards, the challenge in
 * progress, skills, XP and the language of this run (and what it has taught), plus the architecture board, the roadmap's
 * segments, adopted RFCs, contributors' rewrites, the founder's traits and the company's industry. (Projects, funding and the company apply their own bonuses in economy.ts.)
 * The result is shared between calls: read it, never change it.
 */
export function mods(s: GameState): Readonly<Mods> {
  const board = infraParts(s);
  signature(s, nextSig);
  let same = s === memoState && board === memoBoard;
  for (let i = 0; same && i < SIG; i++) same = nextSig[i] === memoSig[i];
  if (same) return memoMods;
  memoState = s;
  memoBoard = board;
  [memoSig, nextSig] = [nextSig, memoSig];
  return (memoMods = compute(s, board));
}

function compute(s: GameState, board: Partial<Mods>[]): Mods {
  const m = neutral();
  if (rfcDone(s, 'monorepo')) m.costGrowth = RFC.monorepoGrowth;
  for (const c of CHALLENGES) {
    const level = challengeLevel(s, c.id);
    if (level > 0) apply(m, challengeReward(c, level));
  }
  if (s.challenge) {
    const c = CHALLENGES.find((x) => x.id === s.challenge!.id);
    if (c) apply(m, c.mods);
  }
  apply(m, stackOf(s).mods);
  for (const part of board) apply(m, part);
  if (s.unlocked.roadmap) apply(m, roadmapMods(s));
  for (const part of founderParts(s)) apply(m, part);
  for (const part of masteryParts(s)) apply(m, part);
  m.allMul *= 1 + s.contribBonus;
  m.allMul *= SKILL_VALUES.tenxMul ** skillLevel(s, 'tenx');
  m.starGain *= (1 + SKILL_VALUES.pairingGain * skillLevel(s, 'pairing')) * (1 + MAJOR.starGainPerXp * s.xp);
  return m;
}
