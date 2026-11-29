import { ASSUMED_TAPS_PER_SECOND, DEV_LEVELS, DEV_NAMES, ROLE_IDS, TEAM, TRAIT_IDS, type RoleId } from './content';
import { teamSlots, typicalOutput } from './economy';
import { hireTenure } from './founder';
import { Decimal } from './num';
import type { Rng } from './rng';
import type { Developer, GameState } from './state';

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

/** A new applicant with a name not on the team yet, a random trait and face. Everyone starts on features, junior unless the founder's network says otherwise. */
function makeApplicant(s: GameState, rng: Rng): Developer {
  const taken = new Set(s.team.map((d) => d.name));
  const free = DEV_NAMES.filter((n) => !taken.has(n));
  return { id: s.nextDevId++, name: pick(free.length ? free : DEV_NAMES, rng), trait: pick(TRAIT_IDS, rng), role: 'features', face: Math.floor(rng() * 8), xp: hireTenure(s) };
}

/** Brings in the next applicant when one is due. */
export function updateApplicant(s: GameState, now: number, rng: Rng): Developer | null {
  if (!s.unlocked.team || s.applicant || now < s.nextApplicantAt) return null;
  s.applicant = makeApplicant(s, rng);
  return s.applicant;
}

/** Seconds of typical output (at least TEAM.minHire), more for each developer already hired. */
export function hireCost(s: GameState, now: number): Decimal {
  return Decimal.max(TEAM.minHire, typicalOutput(s, now, TEAM.hireSeconds, ASSUMED_TAPS_PER_SECOND))
    .mul(1 + TEAM.hireStep * s.team.length)
    .ceil();
}

export const teamFull = (s: GameState): boolean => s.team.length >= teamSlots(s);

export function hire(s: GameState, now: number): { dev: Developer; cost: Decimal } | null {
  const dev = s.applicant;
  if (!dev || teamFull(s)) return null;
  const cost = hireCost(s, now);
  if (s.lines.lt(cost)) return null;
  s.lines = s.lines.sub(cost);
  s.team.push(dev);
  s.applicant = null;
  s.nextApplicantAt = now + TEAM.applicantGapS * 1000;
  s.stats.hires++;
  return { dev, cost };
}

/** Turns the applicant down; the next one comes later. */
export function passApplicant(s: GameState, now: number): boolean {
  if (!s.applicant) return false;
  s.applicant = null;
  s.nextApplicantAt = now + TEAM.applicantGapS * 1000;
  return true;
}

export function assignRole(s: GameState, id: number, role: RoleId): Developer | null {
  const dev = s.team.find((d) => d.id === id);
  if (!dev || !ROLE_IDS.includes(role) || dev.role === role) return null;
  dev.role = role;
  return dev;
}

export function letGo(s: GameState, id: number): Developer | null {
  const i = s.team.findIndex((d) => d.id === id);
  return i < 0 ? null : s.team.splice(i, 1)[0];
}

/* ---------- growing: tenure and promotions ---------- */

/** A developer's level (0 = junior), from their time on the team. */
export const devLevel = (d: Developer): number => TEAM.levelMinutes.filter((m) => d.xp >= m * 60).length;

export const devTitle = (d: Developer): string => DEV_LEVELS[Math.min(devLevel(d), DEV_LEVELS.length - 1)];

/** What a developer's level does to their work in any role. */
export const levelMultiplier = (d: Developer): number => 1 + TEAM.levelBonus * devLevel(d);

/** How far a developer is toward their next promotion (0–1) and the seconds of tenure still to go; null at the top. */
export function promotionProgress(d: Developer): { progress: number; left: number; next: string } | null {
  const level = devLevel(d);
  const at = TEAM.levelMinutes[level];
  if (at === undefined) return null;
  const from = level > 0 ? TEAM.levelMinutes[level - 1] * 60 : 0;
  return { progress: Math.max(0, Math.min(1, (d.xp - from) / (at * 60 - from))), left: Math.max(0, at * 60 - d.xp), next: DEV_LEVELS[level + 1] };
}

export interface Promotion {
  dev: Developer;
  /** The new level, and its title. */
  level: number;
  title: string;
}

/** Adds `seconds` of tenure to everyone on the team. Returns whoever was promoted (once each, at their new level). */
export function growTeam(s: GameState, seconds: number): Promotion[] {
  if (seconds <= 0 || s.team.length === 0) return [];
  const promoted: Promotion[] = [];
  for (const d of s.team) {
    const before = devLevel(d);
    d.xp += seconds;
    const after = devLevel(d);
    if (after > before) {
      s.stats.promotions += after - before;
      promoted.push({ dev: d, level: after, title: devTitle(d) });
    }
  }
  return promoted;
}
