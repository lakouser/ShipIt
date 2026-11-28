import { MASTERY, MASTERY_PERKS, STACKS, type LanguageId, type MasteryPerk, type Mods } from './content';
import type { GameState } from './state';

/*
 * Stack mastery: what a language teaches you. Every release shipped in a stack counts toward its mastery level, over
 * the whole game and every company. A level in any stack adds a little to all output for good, and each level costs
 * more releases than the last, so learning a new language pays better than a seventh month of the old one. A stack
 * also teaches three things of its own (at levels 1, 3 and 5) that only apply to runs written in it.
 */

/** Releases shipped in a stack. */
export const masteryReleases = (s: GameState, id: LanguageId): number => s.mastery[id] ?? 0;

/** The mastery level this many releases comes to (0 to MASTERY.levels.length). */
export const levelFor = (releases: number): number => MASTERY.levels.filter((n) => releases >= n).length;

export const masteryLevel = (s: GameState, id: LanguageId): number => levelFor(masteryReleases(s, id));

/** Mastery levels over every stack. */
export const masteryTotal = (s: GameState): number => STACKS.reduce((sum, st) => sum + masteryLevel(s, st.id), 0);

/** Releases in a stack still to ship for its next level, or null at the top. */
export function masteryNext(s: GameState, id: LanguageId): { at: number; left: number } | null {
  const at = MASTERY.levels[masteryLevel(s, id)];
  return at === undefined ? null : { at, left: Math.max(0, at - masteryReleases(s, id)) };
}

/** What a stack has taught so far. */
export const masteryPerks = (s: GameState, id: LanguageId): MasteryPerk[] => MASTERY_PERKS[id].filter((p) => p.level <= masteryLevel(s, id));

/** The next thing a stack teaches, or null once it has taught everything. */
export const nextMasteryPerk = (s: GameState, id: LanguageId): MasteryPerk | null => MASTERY_PERKS[id].find((p) => p.level > masteryLevel(s, id)) ?? null;

/** Everything mastery changes: the bonus for every level learned, and what the stack of this run has taught. */
export function masteryParts(s: GameState): Partial<Mods>[] {
  const parts: Partial<Mods>[] = masteryPerks(s, s.stack).map((p) => p.mods);
  const total = masteryTotal(s);
  if (total > 0) parts.push({ allMul: 1 + MASTERY.bonusPerLevel * total });
  return parts;
}

/** A number that changes whenever any stack's level does (for the mods memo). */
export const masterySignature = (s: GameState): number => STACKS.reduce((sig, st) => sig * (MASTERY.levels.length + 1) + masteryLevel(s, st.id), 0);
