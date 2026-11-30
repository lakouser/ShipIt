import {
  FOUNDER_TRAITS,
  FOUNDER_TREE,
  FOUNDER_VALUES,
  INDUSTRIES,
  MARKET,
  OSS,
  REP,
  TEAM,
  TERMS,
  type FounderNodeDef,
  type FounderNodeId,
  type FounderTraitDef,
  type FounderTraitId,
  type IndustryDef,
  type IndustryId,
  type Mods,
  type TermDef,
  type TermId,
} from './content';
import { newGame, type Developer, type GameState, type Library } from './state';

/*
 * The true ending and what comes after. Buying the last rival (past an antitrust hearing) leaves the chart a list of
 * one: a monopoly. From there the founder can sell up and start a new company, keeping what they are (trophies, the
 * RFCs they adopted, their record) and picking a trait; everything the company was starts over.
 *
 * That is the long game. Each company can be founded under term sheets, optional conditions that make it harder (its
 * heat). Selling it pays reputation, more for more heat, which adds to all output for good and buys the founder tree:
 * head starts, better deals, new industries and tougher terms. Every company sold is also open-sourced as a library
 * that gathers GitHub stars on the real clock, for weeks, adding a little for each level it reaches.
 */

export const findTrait = (id: FounderTraitId): FounderTraitDef | undefined => FOUNDER_TRAITS.find((t) => t.id === id);

export const findIndustry = (id: IndustryId): IndustryDef => INDUSTRIES.find((i) => i.id === id) ?? INDUSTRIES[0];

/** What this company makes. */
export const industryOf = (s: GameState): IndustryDef => findIndustry(s.founder.industry);

/** A new company can be founded once this one owns the chart. */
export const canFound = (s: GameState): boolean => s.corp.monopolyAt > 0;

/** True once the long game is on: the first true ending reached, or a company already sold. */
export const founderUnlocked = (s: GameState): boolean => s.founder.exits > 0 || canFound(s);

/* ---------- the founder tree ---------- */

export const findNode = (id: FounderNodeId): FounderNodeDef | undefined => FOUNDER_TREE.find((n) => n.id === id);

export const treeLevel = (s: GameState, id: FounderNodeId): number => s.founder.tree[id] ?? 0;

/** Reputation that can still be spent. */
export const repAvailable = (s: GameState): number => Math.max(0, s.founder.rep - s.founder.repSpent);

/** Reputation the next level of a node costs. */
export const nodeCost = (s: GameState, n: FounderNodeDef): number => Math.round(n.baseCost * n.costGrowth ** treeLevel(s, n.id));

export type NodeStatus = 'maxed' | 'affordable' | 'expensive';

export function nodeStatus(s: GameState, n: FounderNodeDef): NodeStatus {
  if (treeLevel(s, n.id) >= n.maxLevel) return 'maxed';
  return repAvailable(s) >= nodeCost(s, n) ? 'affordable' : 'expensive';
}

/** Buys the next level of a node. Returns the new level, or 0 if it can't be bought. */
export function buyNode(s: GameState, id: FounderNodeId, now: number): number {
  const n = findNode(id);
  if (!n || nodeStatus(s, n) !== 'affordable') return 0;
  // Faster libraries from now on: what they gathered so far stays as it was.
  if (id === 'maintainer') for (const lib of s.founder.libraries) bankStars(s, lib, now);
  s.founder.repSpent += nodeCost(s, n);
  s.founder.tree[id] = treeLevel(s, id) + 1;
  return s.founder.tree[id]!;
}

/** Industries the next company can be in: the five from the start, and those the tree has opened. */
export const industriesOpen = (s: GameState): IndustryDef[] => INDUSTRIES.filter((i) => !i.unlock || treeLevel(s, i.unlock) > 0);

/** Traits picked at each founding: one, or two with the `cotrait` node. */
export const traitsPerFounding = (s: GameState): number => (treeLevel(s, 'cotrait') > 0 ? 2 : 1);

/* ---------- term sheets and heat ---------- */

export const findTerm = (id: TermId): TermDef | undefined => TERMS.find((t) => t.id === id);

/** Term sheets on offer when founding: the tougher ones once the tree's `terms` node is bought. */
export const termsOpen = (s: GameState): TermDef[] => TERMS.filter((t) => !t.tough || treeLevel(s, 'terms') > 0);

/** The heat of a set of terms: their heat, summed (unknown ids count for nothing). */
export const heatOf = (terms: readonly TermId[]): number => terms.reduce((sum, id) => sum + (findTerm(id)?.heat ?? 0), 0);

/** The heat this company was founded at. */
export const companyHeat = (s: GameState): number => heatOf(s.founder.terms);

/** The highest heat the terms on offer add up to. */
export const maxHeat = (s: GameState): number => heatOf(termsOpen(s).map((t) => t.id));

/* ---------- reputation ---------- */

export interface ExitValue {
  heat: number;
  /** The first company sold in its industry pays REP.firstIndustry times as much. */
  first: boolean;
  /** The founder's share of the company: the sale pays REP.ownershipBase + it. */
  ownership: number;
  rep: number;
}

/** What reputation is worth at this company's heat: everything it earns is multiplied by this. */
export const heatMultiplier = (s: GameState): number => 1 + REP.perHeat * companyHeat(s);

/** What selling this company would pay in reputation: more for its heat, the first in an industry, and more of it still owned. */
export function exitValue(s: GameState): ExitValue {
  const first = !s.founder.records[s.founder.industry];
  const ownership = s.ownership;
  return { heat: companyHeat(s), first, ownership, rep: Math.round(REP.base * heatMultiplier(s) * (first ? REP.firstIndustry : 1) * (REP.ownershipBase + ownership)) };
}

/** Why reputation came in during a company. */
export type RepReason = 'round' | 'ipo' | 'rival' | 'beat';

/** What a deal pays before heat: the nth rival bought pays REP.perRival × n. */
const repFor = (s: GameState, reason: RepReason): number =>
  reason === 'round' ? REP.perRound : reason === 'ipo' ? REP.ipo : reason === 'rival' ? REP.perRival * s.market.acquired.length : REP.perBeat;

/**
 * Reputation for a deal while the company runs (a round, the IPO, a rival bought, a quarter beaten), at the company's heat.
 * Only from the second company on: the first is the campaign, and its sale is what makes the founder's name.
 */
export function earnRep(s: GameState, reason: RepReason): number {
  if (s.founder.exits === 0) return 0;
  if (reason === 'beat' && s.corp.beats > REP.beatCap) return 0;
  const amount = repFor(s, reason) * heatMultiplier(s);
  s.founder.rep += amount;
  return amount;
}

/** How long the company took from its founding to the monopoly, in minutes (time away included). */
export const companyMinutes = (s: GameState): number => Math.max(0, ((s.corp.monopolyAt || s.savedAt) - s.createdAt) / 60_000);

/* ---------- open source ---------- */

/** Stars an hour a library gathers right now. */
export const libraryRate = (s: GameState, lib: Library): number =>
  OSS.starsPerHour * (1 + OSS.perHeat * lib.heat) * (1 + FOUNDER_VALUES.maintainerSpeed * treeLevel(s, 'maintainer'));

/** A library's stars at `now`. */
export const libraryStars = (s: GameState, lib: Library, now: number): number => lib.stars + (libraryRate(s, lib) * Math.max(0, now - lib.since)) / 3_600_000;

function bankStars(s: GameState, lib: Library, now: number): void {
  lib.stars = libraryStars(s, lib, now);
  lib.since = Math.max(lib.since, now);
}

/** Stars a library needs for a level (level 1: OSS.firstLevel, then OSS.levelStep times the last). */
export const starsForLevel = (level: number): number => (level <= 0 ? 0 : OSS.firstLevel * OSS.levelStep ** (level - 1));

/** The level this many stars comes to. */
export function libraryLevelFor(stars: number): number {
  let level = 0;
  while (level < 60 && stars >= starsForLevel(level + 1)) level++;
  return level;
}

export interface LibraryLevel {
  library: Library;
  level: number;
  rep: number;
}

/** Pays out every level a library has reached since the last look: reputation, and its industry's bonus from then on. */
export function updateLibraries(s: GameState, now: number): LibraryLevel[] {
  const out: LibraryLevel[] = [];
  for (const lib of s.founder.libraries) {
    const level = libraryLevelFor(libraryStars(s, lib, now));
    while (lib.level < level) {
      lib.level++;
      const rep = OSS.repPerLevel * lib.level;
      s.founder.rep += rep;
      out.push({ library: lib, level: lib.level, rep });
    }
  }
  return out;
}

/** A multiplier part raised to a power: what `n` levels of a library add (its industry's oss mods are all multipliers). */
function powParts(part: Partial<Mods>, n: number): Partial<Mods> {
  const out: Partial<Mods> = {};
  for (const [k, v] of Object.entries(part) as [keyof Mods, number][]) if (typeof v === 'number') (out as Record<string, number>)[k] = v ** n;
  return out;
}

/* ---------- what the founder brings ---------- */

/**
 * Everything the founder changes: each trait picked so far, the reputation earned (REP.outputPer of all output a
 * point), the tree's dealmaking and instinct nodes, the libraries' levels, this company's term sheets and its industry.
 */
export function founderParts(s: GameState): Partial<Mods>[] {
  const f = s.founder;
  const parts: Partial<Mods>[] = [];
  for (const id of f.traits) {
    const t = findTrait(id);
    if (t) parts.push(t.mods);
  }
  if (f.rep > 0) parts.push({ allMul: 1 + REP.outputPer * f.rep });
  const instinct = treeLevel(s, 'instinct');
  if (instinct > 0) parts.push({ allMul: FOUNDER_VALUES.instinctMul ** instinct });
  const acquirer = treeLevel(s, 'acquirer');
  const analysts = treeLevel(s, 'analysts');
  const ir = treeLevel(s, 'ir');
  if (acquirer + analysts + ir > 0)
    parts.push({ acquireMul: Math.max(0.1, 1 - FOUNDER_VALUES.acquirerCut * acquirer), guidanceMul: (1 - FOUNDER_VALUES.analystsCut) ** analysts, quarterMul: (1 - FOUNDER_VALUES.irCut) ** ir });
  for (const lib of f.libraries) if (lib.level > 0) parts.push(powParts(findIndustry(lib.industry).oss.mods, lib.level));
  for (const id of f.terms) {
    const t = findTerm(id);
    if (t) parts.push(t.mods);
  }
  parts.push(industryOf(s).mods);
  return parts;
}

const NODE_WEIGHT: Record<string, number> = Object.fromEntries(FOUNDER_TREE.map((n, i) => [n.id, (i + 2) * 131]));
const TERM_WEIGHT: Record<string, number> = Object.fromEntries(TERMS.map((t, i) => [t.id, (i + 1) * 7919]));

/** A number that changes whenever anything founderParts reads does (for the mods memo). Every part of it only grows. */
export function founderSignature(s: GameState): number {
  const f = s.founder;
  let sig = f.rep * 7 + f.exits * 1_000_003 + f.traits.length * 101;
  for (const id in f.tree) sig += (f.tree[id as FounderNodeId] ?? 0) * (NODE_WEIGHT[id] ?? 0);
  for (let i = 0; i < f.libraries.length; i++) sig += f.libraries[i].level * 977;
  for (let i = 0; i < f.terms.length; i++) sig += TERM_WEIGHT[f.terms[i]] ?? 0;
  return sig;
}

/* ---------- selling up ---------- */

export interface FoundPlan {
  /** Term sheets to sign: each one on offer, at most once. */
  terms?: readonly TermId[];
  /** A second trait (with the `cotrait` node). */
  second?: FounderTraitId;
}

export interface FoundResult {
  trait: FounderTraitDef;
  second: FounderTraitDef | null;
  /** What the sale paid. */
  exit: ExitValue;
  library: Library;
  /** The developer who came along (the `cofounder` node), if any. */
  cofounder: Developer | null;
  /** Set when this sale beat the industry's record heat (or set the first). */
  record: boolean;
}

/** A library's name: the app's, or (if it was never named) one made from the industry and the company's number. */
function libraryName(s: GameState): string {
  const name = s.market.appName;
  return name && name !== MARKET.defaultName ? name : `${s.founder.industry}-${s.founder.exits + 1}`;
}

/**
 * Sells the company and starts again from an empty editor. Kept: trophies, the stats behind them (so workflows earned
 * by shipping stay earned), adopted RFCs and the one under discussion, stack mastery, the story already read, the
 * streak, settings and everything the founder is (traits, reputation, the tree, records and libraries). The sale pays
 * reputation for the company's heat and publishes it as a library. Everything else is a new game, in the industry
 * picked for it, under the term sheets signed for it.
 */
export function foundStartup(s: GameState, trait: FounderTraitId, now: number, industry: IndustryId = 'devtools', plan: FoundPlan = {}): FoundResult | null {
  const def = findTrait(trait);
  const second = plan.second ? findTrait(plan.second) : undefined;
  const terms = [...new Set(plan.terms ?? [])];
  if (!def || !canFound(s) || !industriesOpen(s).some((i) => i.id === industry)) return null;
  if (plan.second && (!second || traitsPerFounding(s) < 2)) return null;
  if (terms.some((id) => !termsOpen(s).some((t) => t.id === id))) return null;

  const f = s.founder;
  const exit = exitValue(s);
  const old = f.records[f.industry];
  const minutes = Math.round(companyMinutes(s) * 10) / 10;
  const record = !old || exit.heat > old.heat;
  const records = { ...f.records, [f.industry]: { heat: Math.max(exit.heat, old?.heat ?? 0), minutes: Math.min(minutes, old?.minutes ?? Infinity) } };
  const library: Library = { name: libraryName(s), industry: f.industry, heat: exit.heat, stars: 0, since: now, level: 0 };
  const libraries = [...f.libraries, library].slice(-OSS.maxLibraries);
  const senior = treeLevel(s, 'cofounder') > 0 ? ([...s.team].sort((a, b) => b.xp - a.xp)[0] ?? null) : null;

  const kept: Partial<GameState> = {
    achievements: s.achievements,
    flags: s.flags,
    stats: s.stats,
    rfc: s.rfc,
    mastery: s.mastery,
    mailSeen: s.mailSeen,
    manRead: s.manRead,
    streak: s.streak,
    settings: { ...s.settings, tab: 'upgrades' },
    founder: {
      exits: f.exits + 1,
      traits: [...f.traits, trait, ...(second ? [second.id] : [])],
      industry,
      played: f.played.includes(industry) ? f.played : [...f.played, industry],
      terms,
      rep: f.rep + exit.rep,
      repSpent: f.repSpent,
      tree: { ...f.tree },
      records,
      libraries,
    },
  };
  const fresh = newGame(now);
  for (const key of Object.keys(s) as (keyof GameState)[]) delete s[key];
  Object.assign(s, fresh, kept);
  // The stats carry over, so the first release's review has to count from where they stand now.
  const st = s.stats;
  s.market.base = { sprints: st.sprints, bugs: st.bugs, escaped: st.bugsEscaped, incidents: st.coffees + st.outagesFixed + st.conflictsResolved };
  // Head starts from the tree.
  s.stars = FOUNDER_VALUES.introsStars * treeLevel(s, 'intros');
  const cofounder = senior ? { ...senior, id: s.nextDevId++, cofounder: true } : null;
  if (cofounder) s.team.push(cofounder);
  return { trait: def, second: second ?? null, exit, library: s.founder.libraries[s.founder.libraries.length - 1], cofounder, record };
}

/** Tenure a new hire starts with: one promotion per level of the `network` node. */
export function hireTenure(s: GameState): number {
  const level = Math.min(treeLevel(s, 'network'), TEAM.levelMinutes.length);
  return level > 0 ? TEAM.levelMinutes[level - 1] * 60 : 0;
}
