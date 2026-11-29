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

/** Releases for a mastery level: MASTERY.levels, then MASTERY.beyondStep times the last for each level past them. */
export function releasesForLevel(level: number): number {
  const top = MASTERY.levels.length;
  if (level <= 0) return 0;
  if (level <= top) return MASTERY.levels[level - 1];
  return MASTERY.levels[top - 1] * MASTERY.beyondStep ** (level - top);
}

/** The mastery level this many releases comes to: 0 to MASTERY.levels.length, then one more each time the releases double. */
export function levelFor(releases: number): number {
  let level = MASTERY.levels.filter((n) => releases >= n).length;
  if (level < MASTERY.levels.length) return level;
  while (level < 60 && releases >= releasesForLevel(level + 1)) level++;
  return level;
}

/** A level as shown: "3/5" on the way, then just "7" past the top. */
export const masteryLabel = (level: number): string => (level <= MASTERY.levels.length ? `${level}/${MASTERY.levels.length}` : `${level}`);

/** True once a stack has taught everything it teaches (MASTERY.levels.length): levels past it only add output. */
export const mastered = (s: GameState, id: LanguageId): boolean => masteryLevel(s, id) >= MASTERY.levels.length;

export const masteryLevel = (s: GameState, id: LanguageId): number => levelFor(masteryReleases(s, id));

/** Mastery levels over every stack. */
export const masteryTotal = (s: GameState): number => STACKS.reduce((sum, st) => sum + masteryLevel(s, st.id), 0);

/** Releases in a stack still to ship for its next level (there is always a next one, past the top further and further away). */
export function masteryNext(s: GameState, id: LanguageId): { at: number; left: number } {
  const at = releasesForLevel(masteryLevel(s, id) + 1);
  return { at, left: Math.max(0, at - masteryReleases(s, id)) };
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

