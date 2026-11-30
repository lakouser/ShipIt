import { AUTOMATION, BOSS_KINDS, CHALLENGE, CHALLENGES, COMPANY_PERKS, CORP, EFFECTS, FORKS, FOUNDER, FOUNDER_TRAITS, FOUNDER_TREE, FUNDING, INDUSTRIES, MONEY, INFRA, ISSUES, LANGUAGES, MARKET, PATTERNS, PERKS, PLAN, PLANS, PROJECTS, PULLS, PULLS_DEFS, RFCS, RIVALS, ROLE_IDS, SEGMENT_IDS, SERVICES, REP, SHIP, SKILLS, STACKS, STREAK, TEAM, TERMS, TESTS, TRAIT_IDS, WORKFLOWS, type ChallengeId, type EffectId, type ForkId, type FounderNodeId, type FounderTraitId, type FundingOfferId, type IndustryId, type IssueKind, type LanguageId, type PatternId, type PlanId, type ProjectId, type PullId, type RfcId, type SegmentId, type ServiceId, type TermId, type WorkflowId } from './content';
import { mailDef } from './mail';
import { MAN_PAGES } from './man';
import { HISTORY } from './market';
import { D, isFiniteDecimal, type Decimal } from './num';
import { isAction, isTrigger } from './rules';
import { shippedForStars } from './ship';
import {
  defaultSettings,
  TABS,
  newCorp,
  newFounder,
  newGame,
  newInfra,
  newIssues,
  newMarket,
  newRfc,
  newRoadmap,
  newStats,
  type ActiveSprint,
  type CorpState,
  type Developer,
  type FounderState,
  type IndustryRecord,
  type Library,
  type GameState,
  type Headline,
  type Incident,
  type InfraState,
  type IssueState,
  type MailItem,
  type MarketState,
  type Milestone,
  type PullsState,
  type QuarterReport,
  type Quest,
  type QuestReward,
  type ReleaseEntry,
  type RfcState,
  type RoadmapState,
  type Rule,
  type Settings,
  type SprintResult,
  type Stats,
  type Ticket,
} from './state';

export const SAVE_VERSION = 9;
export const SAVE_KEY = 'shipit.save';
/** Prefix for exported save strings, so pasted text is recognisable. */
export const EXPORT_PREFIX = 'SHIPIT:';

type Raw = Record<string, unknown>;

/**
 * Upgrades older saves one version at a time. When the save format changes,
 * bump SAVE_VERSION and add an entry here: MIGRATIONS[n] turns a vN save into vN+1.
 */
const MIGRATIONS: Record<number, (save: Raw) => Raw> = {
  // v1 → v2: counters moved into `stats`, the sprint boost became scripts/effects.
  1: (save) => {
    const { bugsSquashed, sprintsMerged, boost: _boost, ...rest } = save;
    return { ...rest, v: 2, stats: { bugs: bugsSquashed ?? 0, sprints: sprintsMerged ?? 0 } };
  },
  // v2 → v3: every 25 copies used to double a package; those doublings become major-rewrite forks.
  2: (save) => {
    const forks: Record<string, ForkId[]> = {};
    if (isObj(save.owned))
      for (const [id, count] of Object.entries(save.owned)) {
        const n = Math.floor(int(count) / 25);
        if (n > 0) forks[id] = Array<ForkId>(Math.min(n, 400)).fill('major');
      }
    return { ...save, v: 3, forks };
  },
  // v3 → v4: stars now come from every line shipped this run, and versions read v{major}.{minor}.
  // Start the star curve where the player's stars already are, so nobody loses a star and the next ones come at the
  // same pace as for anyone else holding that many. The release in progress began before releases were timed.
  3: (save) => {
    const stars = Math.max(0, int(save.stars));
    const shipped = Math.max(0, int(save.release, 1) - 1);
    const stats = { ...(isObj(save.stats) ? save.stats : {}), starsEarned: stars, ships: shipped };
    return { ...save, v: 4, shipped: shippedForStars(stars).toString(), releaseStartedAt: -1, major: 0, minor: shipped, stats };
  },
  // v4 → v5: the language became a stack with rules. Keep the language the player was looking at (the old rotation by
  // round); challenges cleared count as cleared once; the game began on the earliest day played.
  4: (save) => {
    const stack = LANGUAGES[Math.max(0, int(save.round)) % LANGUAGES.length];
    const done = Array.isArray(save.challengesDone) ? save.challengesDone.filter((id): id is string => typeof id === 'string') : [];
    const days = isObj(save.streak) && isObj(save.streak.activity) ? Object.keys(save.streak.activity).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort() : [];
    const first = days.length ? new Date(`${days[0]}T00:00:00`).getTime() : NaN;
    return { ...save, v: 5, stack, stacksUsed: [stack], challengeLevels: Object.fromEntries(done.map((id) => [id, 1])), createdAt: Number.isFinite(first) ? first : num(save.savedAt) };
  },
  // v5 → v6: the architecture board, the roadmap, RFCs, pull requests, rules and the founder arrive, all empty. The
  // users chart starts from where the app stands now.
  5: (save) => {
    const m = isObj(save.market) ? save.market : null;
    const history = m && num(m.startedAt) > 0 ? [{ at: num(save.savedAt), users: Math.max(0, num(m.users)) }] : [];
    // A save that had already bought every rival owns the chart: that is the true ending now, shown on the next load.
    const acquired = m && Array.isArray(m.acquired) ? m.acquired : [];
    const corp = isObj(save.corp) && RIVALS.every((r) => acquired.includes(r.id)) ? { ...save.corp, monopolyAt: Math.max(1, num(save.savedAt)) } : save.corp;
    return { ...save, v: 6, market: m ? { ...m, history } : save.market, corp };
  },
  // v6 → v7: the build, a reserve for deps.yml, plans for the quarter, stack mastery, a team that grows, industries and
  // the critics. Mastery starts from what the save can show: the releases of this run count for the stack it is in.
  // Mail and the team now wait for the first ship; a save that already had them keeps them. Developers already on the
  // team start as seniors, which is what they were worth before promotions existed (a new hire now starts below that).
  6: (save) => {
    const stack = typeof save.stack === 'string' ? save.stack : 'ts';
    const here = Math.max(0, int(save.release, 1) - 1);
    const tenure = TEAM.levelMinutes[1] * 60;
    const team = Array.isArray(save.team) ? save.team.map((d) => (isObj(d) ? { ...d, xp: tenure } : d)) : save.team;
    return { ...save, v: 7, team, mastery: here > 0 ? { [stack]: here } : {} };
  },
  // v7 → v8: the long game. Each company sold used to double all output at the next; reputation (REP.outputPer of
  // output a point) replaces it, so a founder who had sold companies gets the reputation that matches what they had,
  // to spend on the founder tree as well.
  7: (save) => {
    const f = isObj(save.founder) ? save.founder : null;
    const exits = f ? Math.max(0, Math.min(20, int(f.exits))) : 0;
    const rep = exits > 0 ? Math.round((FOUNDER.exitMul ** exits - 1) / REP.outputPer) : 0;
    return { ...save, v: 8, founder: f ? { ...f, rep, repSpent: 0 } : save.founder };
  },
  // v8 → v9: money. Equity becomes cash: the company perks already bought stay bought, and equity not yet spent is
  // banked at what a perk unit costs at the round the company is in, on top of the public company's cash. Rounds
  // already raised count as standard term sheets (x3 each, as before), each selling a fifth of the company. The team
  // starts paid up.
  8: (save) => {
    const round = Math.max(0, Math.min(FUNDING.maxRounds, int(save.round)));
    const unspent = Math.max(0, int(save.equity) - int(save.equitySpent));
    const corp = isObj(save.corp) ? save.corp : null;
    const cash = Math.max(0, num(corp?.cash)) + unspent * MONEY.stage[round] + (round === 0 && !corp?.ipoAt ? MONEY.startCash : 0);
    const { equity: _equity, equitySpent: _spent, ...rest } = save;
    const standard = FUNDING.offers.find((o) => o.id === 'standard')!;
    return { ...rest, v: 9, cash, ownership: (1 - standard.share) ** round, raises: Array<FundingOfferId>(round).fill('standard'), payroll: { accrued: 0, arrears: 0 } };
  },
};

export function serialize(s: GameState, now: number): string {
  // Decimals serialise themselves as strings via toJSON.
  return JSON.stringify({ v: SAVE_VERSION, ...s, savedAt: now });
}

/** A save as a single copyable line (base64 of the JSON). */
export function exportSave(s: GameState, now: number): string {
  const json = serialize(s, now);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return EXPORT_PREFIX + btoa(binary);
}

/** Reads an exported save string (or raw JSON). Returns null if it can't be read. */
export function importSave(text: string, now: number): GameState | null {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return deserialize(trimmed, now);
  if (!trimmed.startsWith(EXPORT_PREFIX)) return null;
  try {
    const binary = atob(trimmed.slice(EXPORT_PREFIX.length));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return deserialize(new TextDecoder().decode(bytes), now);
  } catch {
    return null;
  }
}

const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

function dec(x: unknown, fallback: Decimal): Decimal {
  if (typeof x !== 'string' && typeof x !== 'number') return fallback;
  try {
    const d = D(x);
    return isFiniteDecimal(d) ? d : fallback;
  } catch {
    return fallback; // the library throws on unparseable strings
  }
}

const int = (x: unknown, fallback = 0): number => (typeof x === 'number' && Number.isFinite(x) ? Math.floor(x) : fallback);
const num = (x: unknown, fallback = 0): number => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
const str = (x: unknown, fallback = ''): string => (typeof x === 'string' ? x : fallback);
const decStr = (x: unknown, fallback = '0'): string => dec(x, D(fallback)).toString();
const oneOf = <T extends string | number>(x: unknown, options: readonly T[], fallback: T): T => (options.includes(x as T) ? (x as T) : fallback);
const isEffect = (x: unknown): x is EffectId => typeof x === 'string' && x in EFFECTS;

function counts(x: unknown, valid?: (k: string) => boolean): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObj(x)) for (const [k, v] of Object.entries(x)) if ((!valid || valid(k)) && int(v) > 0) out[k] = int(v);
  return out;
}

function ticket(x: unknown): Ticket | null {
  if (!isObj(x)) return null;
  return { tier: int(x.tier), id: str(x.id, 'TKT-000'), title: str(x.title, 'Untitled ticket'), durationS: int(x.durationS, 20), target: dec(x.target, D(50)), reward: dec(x.reward, D(0)), readyAt: num(x.readyAt) };
}

function activeSprint(x: unknown): ActiveSprint | null {
  const t = ticket(x);
  if (!t || !isObj(x)) return null;
  return { ...t, slot: int(x.slot), endsAt: num(x.endsAt), progress: dec(x.progress, D(0)) };
}

function sprintResult(x: unknown): SprintResult | null {
  if (!isObj(x)) return null;
  return { ok: x.ok === true, ticketId: str(x.ticketId), title: str(x.title), progress: dec(x.progress, D(0)), target: dec(x.target, D(0)), reward: dec(x.reward, D(0)), secondsLeft: num(x.secondsLeft), script: isEffect(x.script) ? x.script : null };
}

function questReward(x: unknown): QuestReward {
  if (isObj(x) && x.kind === 'script' && isEffect(x.script)) return { kind: 'script', script: x.script };
  if (isObj(x) && (x.kind === 'tap' || x.kind === 'auto' || x.kind === 'bug' || x.kind === 'sprint')) return { kind: x.kind, amount: num(x.amount) };
  return { kind: 'tap', amount: 0.02 };
}

function quest(x: unknown): Quest | null {
  if (!isObj(x) || typeof x.template !== 'string') return null;
  return { template: x.template, target: decStr(x.target, '1'), baseline: decStr(x.baseline), subject: typeof x.subject === 'string' ? x.subject : undefined, reward: questReward(x.reward) };
}

function milestone(x: unknown): Milestone | null {
  if (!isObj(x) || !Array.isArray(x.tasks)) return null;
  const tasks = x.tasks
    .filter(isObj)
    .map((t) => ({ kind: oneOf(t.kind, ['lines', 'owned', 'sprints'] as const, 'lines'), target: decStr(t.target, '1'), baseline: decStr(t.baseline) }));
  return { release: Math.max(1, int(x.release, 1)), stars: Math.max(0, int(x.stars)), done: x.done === true, tasks };
}

function releaseEntry(x: unknown): ReleaseEntry | null {
  if (!isObj(x)) return null;
  const entry: ReleaseEntry = { version: str(x.version, '0.0'), lines: dec(x.lines, D(0)), stars: Math.max(0, int(x.stars)), seconds: typeof x.seconds === 'number' && Number.isFinite(x.seconds) ? Math.max(0, x.seconds) : null, at: num(x.at) };
  if (typeof x.xp === 'number' && x.xp > 0) entry.xp = int(x.xp);
  if (typeof x.coverage === 'number' && Number.isFinite(x.coverage)) entry.coverage = Math.max(0, Math.min(1, x.coverage));
  return entry;
}

const CHALLENGE_IDS = CHALLENGES.map((c) => c.id);

function challenge(x: unknown): { id: ChallengeId; goal: Decimal } | null {
  if (!isObj(x) || !CHALLENGE_IDS.includes(x.id as ChallengeId)) return null;
  return { id: x.id as ChallengeId, goal: dec(x.goal, D(SHIP.minRelease)) };
}

function workflowFlags(x: unknown): Partial<Record<WorkflowId, boolean>> {
  const out: Partial<Record<WorkflowId, boolean>> = {};
  if (isObj(x)) for (const w of WORKFLOWS) if (typeof x[w.id] === 'boolean') out[w.id] = x[w.id] as boolean;
  return out;
}

function market(x: unknown, savedAt: number): MarketState {
  const d = newMarket();
  if (!isObj(x)) return d;
  const base = isObj(x.base) ? x.base : {};
  const lastUpdateAt = num(x.lastUpdateAt);
  // Saves from before quiet minutes were tracked: count the time from the last update to the save as played.
  const quiet = typeof x.quietMinutes === 'number' && Number.isFinite(x.quietMinutes) ? x.quietMinutes : lastUpdateAt && savedAt > lastUpdateAt ? (savedAt - lastUpdateAt) / 60_000 : 0;
  const absorbed: Record<string, number> = {};
  if (isObj(x.absorbed)) for (const r of RIVALS) if (num(x.absorbed[r.id]) > 0) absorbed[r.id] = num(x.absorbed[r.id]);
  const l = isObj(x.launch) ? x.launch : null;
  const launch = l && RIVALS.some((r) => r.id === l.rival) ? { rival: str(l.rival), endsAt: num(l.endsAt) } : null;
  return {
    appName: str(x.appName, d.appName).slice(0, 24) || d.appName,
    users: Math.max(0, num(x.users)),
    quietMinutes: Math.max(0, quiet),
    // Saves from before drift was counted on its own: the quiet minutes past the usual grace period, at the base rate.
    driftMinutes: typeof x.driftMinutes === 'number' && Number.isFinite(x.driftMinutes) ? Math.max(0, x.driftMinutes) : Math.max(0, quiet - MARKET.graceMinutes),
    padding: Math.max(0, num(x.padding)),
    peak: Math.max(0, num(x.peak)),
    lastUpdateAt,
    startedAt: num(x.startedAt),
    reviews: Array.isArray(x.reviews) ? x.reviews.filter((r): r is number => typeof r === 'number' && r >= 1 && r <= 5).slice(0, MARKET.reviewsKept) : [],
    absorbed,
    passed: Array.isArray(x.passed) ? RIVALS.map((r) => r.id).filter((id) => (x.passed as unknown[]).includes(id)) : [],
    rank: Math.max(0, int(x.rank)),
    staleNoticed: x.staleNoticed === true,
    launch,
    nextLaunchAt: num(x.nextLaunchAt),
    press: Array.isArray(x.press) ? x.press.filter(isObj).map((h): Headline => ({ at: num(h.at), outlet: str(h.outlet), text: str(h.text) })).slice(0, MARKET.pressKept) : [],
    base: { sprints: Math.max(0, int(base.sprints)), bugs: Math.max(0, int(base.bugs)), escaped: Math.max(0, int(base.escaped)), incidents: Math.max(0, int(base.incidents)) },
    acquired: Array.isArray(x.acquired) ? RIVALS.map((r) => r.id).filter((id) => (x.acquired as unknown[]).includes(id)) : [],
    history: Array.isArray(x.history)
      ? x.history
          .filter(isObj)
          .map((h) => ({ at: num(h.at), users: Math.max(0, num(h.users)) }))
          .slice(-HISTORY.kept)
      : [],
    rep: reputation(x.rep),
    awards: PROJECT_IDS.filter((id) => Array.isArray(x.awards) && x.awards.includes(id)),
  };
}

const PROJECT_IDS: readonly ProjectId[] = PROJECTS.map((p) => p.id);

/** Each kind of project's name with its critics: reviews counted, and a score between 1 and 5. */
function reputation(x: unknown): MarketState['rep'] {
  const out: MarketState['rep'] = {};
  if (!isObj(x)) return out;
  for (const id of PROJECT_IDS) {
    const r = x[id];
    if (isObj(r) && int(r.n) > 0) out[id] = { n: int(r.n), score: Math.max(1, Math.min(5, num(r.score, 3))) };
  }
  return out;
}

/** Releases shipped in each stack. */
function masteryCounts(x: unknown): Partial<Record<LanguageId, number>> {
  const out: Partial<Record<LanguageId, number>> = {};
  if (isObj(x)) for (const id of STACK_IDS) if (int(x[id]) > 0) out[id] = int(x[id]);
  return out;
}

function quarterReport(x: unknown): QuarterReport | null {
  if (!isObj(x)) return null;
  return { quarter: Math.max(1, int(x.quarter, 1)), revenue: Math.max(0, num(x.revenue)), guidance: Math.max(0, num(x.guidance)), beat: x.beat === true, stock: Math.max(1, num(x.stock, 100)), at: num(x.at) };
}

function corp(x: unknown): CorpState {
  const d = newCorp();
  if (!isObj(x)) return d;
  return {
    ipoAt: Math.max(0, num(x.ipoAt)),
    endingSeen: x.endingSeen === true,
    quarter: Math.max(0, int(x.quarter)),
    elapsed: Math.max(0, Math.min(CORP.quarterMinutes * 60, num(x.elapsed))),
    revenue: Math.max(0, num(x.revenue)),
    // Saves from before it was kept apart: a price rise this quarter is taken out of what was earned so far.
    baseRevenue: typeof x.baseRevenue === 'number' && Number.isFinite(x.baseRevenue) ? Math.max(0, x.baseRevenue) : Math.max(0, num(x.revenue)) / (x.plan === 'pricing' ? PLAN.pricingRevenue : 1),
    guidance: Math.max(0, num(x.guidance)),
    stock: Math.max(1, num(x.stock, 100)),
    beats: Math.max(0, int(x.beats)),
    streak: Math.max(0, int(x.streak)),
    reports: Array.isArray(x.reports) ? x.reports.map(quarterReport).filter((r): r is QuarterReport => r !== null).slice(0, CORP.reportsKept) : [],
    // A hearing saved mid-fight has no fight to come back to (bosses don't survive a reload).
    hearing: null,
    hearingRetryAt: Math.max(0, num(x.hearingRetryAt)),
    monopolyAt: Math.max(0, num(x.monopolyAt)),
    monopolySeen: x.monopolySeen === true,
    plan: PLANS.some((p) => p.id === x.plan) ? (x.plan as PlanId) : null,
    startRate: Math.max(0, num(x.startRate)),
  };
}

const SERVICE_IDS: readonly ServiceId[] = SERVICES.map((x) => x.id);

/** A board: INFRA.maxSlots slots, each a known service or empty, no service twice. */
function board(x: unknown): (ServiceId | null)[] {
  const seen = new Set<string>();
  return Array.from({ length: INFRA.maxSlots }, (_, i) => {
    const id = Array.isArray(x) ? x[i] : null;
    if (typeof id !== 'string' || !SERVICE_IDS.includes(id as ServiceId) || seen.has(id)) return null;
    seen.add(id);
    return id as ServiceId;
  });
}

function infra(x: unknown): InfraState {
  if (!isObj(x)) return newInfra();
  return { live: board(x.live), draft: board(x.draft), canDeploy: x.canDeploy !== false, found: uniqueStrings<PatternId>(x.found, (id) => PATTERNS.some((p) => p.id === id)) };
}

function roadmap(x: unknown): RoadmapState {
  const d = newRoadmap();
  if (!isObj(x)) return d;
  const shares = isObj(x.shares) ? x.shares : {};
  const shipped = isObj(x.shipped) ? x.shipped : {};
  for (const id of SEGMENT_IDS) {
    d.shares[id] = Math.max(0, Math.min(1, num(shares[id])));
    d.shipped[id] = Math.max(0, int(shipped[id]));
  }
  // Shares are parts of a whole.
  const total = SEGMENT_IDS.reduce((sum, id) => sum + d.shares[id], 0);
  if (total > 1) for (const id of SEGMENT_IDS) d.shares[id] /= total;
  d.focus = SEGMENT_IDS.includes(x.focus as SegmentId) ? (x.focus as SegmentId) : null;
  return d;
}

function rfc(x: unknown): RfcState {
  if (!isObj(x)) return newRfc();
  const isRfc = (id: unknown): id is RfcId => RFCS.some((r) => r.id === id);
  const done = uniqueStrings<RfcId>(x.done, isRfc);
  // An RFC with no end time is not under discussion (it would otherwise be adopted on the spot).
  const a = isObj(x.active) && isRfc(x.active.id) && !done.includes(x.active.id) && num(x.active.endsAt) > 0 ? { id: x.active.id, startedAt: num(x.active.startedAt), endsAt: num(x.active.endsAt) } : null;
  return { active: a, done };
}

function pulls(x: unknown): PullsState | null {
  if (!isObj(x) || !Array.isArray(x.options)) return null;
  const options = x.options.filter((id): id is PullId => PULLS_DEFS.some((p) => p.id === id)).slice(0, PULLS.options + 1);
  return options.length ? { options, tier: Math.max(1, Math.min(3, int(x.tier, 1))) } : null;
}

function rules(x: unknown): Rule[] {
  if (!Array.isArray(x)) return [];
  return x
    .filter(isObj)
    .filter((r) => isTrigger(r.when) && isAction(r.then))
    .map((r) => ({ when: r.when, then: r.then, on: r.on !== false }) as Rule)
    .slice(0, 8);
}

const isIndustry = (id: unknown): id is IndustryId => INDUSTRIES.some((i) => i.id === id);

function library(x: unknown): Library | null {
  if (!isObj(x) || !isIndustry(x.industry)) return null;
  return {
    name: str(x.name, x.industry).slice(0, 24) || x.industry,
    industry: x.industry,
    heat: Math.max(0, Math.min(99, int(x.heat))),
    stars: Math.max(0, num(x.stars)),
    since: Math.max(0, num(x.since)),
    level: Math.max(0, Math.min(60, int(x.level))),
  };
}

function industryRecords(x: unknown): Partial<Record<IndustryId, IndustryRecord>> {
  const out: Partial<Record<IndustryId, IndustryRecord>> = {};
  if (isObj(x)) for (const i of INDUSTRIES) {
    const r = x[i.id];
    if (isObj(r)) out[i.id] = { heat: Math.max(0, Math.min(99, int(r.heat))), minutes: Math.max(0, num(r.minutes)) };
  }
  return out;
}

function founder(x: unknown): FounderState {
  if (!isObj(x)) return newFounder();
  const traits = Array.isArray(x.traits) ? x.traits.filter((id): id is FounderTraitId => FOUNDER_TRAITS.some((t) => t.id === id)).slice(0, 199) : [];
  const industry = isIndustry(x.industry) ? x.industry : 'devtools';
  const played = uniqueStrings<IndustryId>(x.played, isIndustry);
  if (!played.includes(industry)) played.push(industry);
  const tree = counts(x.tree, (id) => FOUNDER_TREE.some((n) => n.id === id)) as Partial<Record<FounderNodeId, number>>;
  for (const n of FOUNDER_TREE) if ((tree[n.id] ?? 0) > n.maxLevel) tree[n.id] = n.maxLevel;
  const rep = Math.max(0, num(x.rep));
  return {
    exits: Math.max(0, Math.min(999, int(x.exits))),
    traits,
    industry,
    played,
    terms: uniqueStrings<TermId>(x.terms, (id) => TERMS.some((t) => t.id === id)),
    rep,
    repSpent: Math.max(0, Math.min(rep, num(x.repSpent))),
    tree,
    records: industryRecords(x.records),
    libraries: Array.isArray(x.libraries) ? x.libraries.map(library).filter((l): l is Library => l !== null).slice(-40) : [],
  };
}

function payroll(x: unknown): GameState['payroll'] {
  if (!isObj(x)) return { accrued: 0, arrears: 0 };
  return { accrued: Math.max(0, num(x.accrued)), arrears: Math.max(0, num(x.arrears)) };
}

const ISSUE_KINDS: readonly IssueKind[] = ['bug', 'feature', 'support'];

function issues(x: unknown): IssueState {
  const d = newIssues();
  if (!isObj(x)) return d;
  return {
    open: Array.isArray(x.open) ? x.open.filter((k): k is IssueKind => ISSUE_KINDS.includes(k as IssueKind)).slice(0, ISSUES.max) : [],
    nextAt: num(x.nextAt),
    reviewBoost: Math.max(0, Math.min(ISSUES.featureCap, num(x.reviewBoost))),
  };
}

const STACK_IDS: readonly LanguageId[] = STACKS.map((x) => x.id);

/** Per-challenge numbers within [lo, hi]. */
function perChallenge(x: unknown, lo: number, hi: number): Partial<Record<ChallengeId, number>> {
  const out: Partial<Record<ChallengeId, number>> = {};
  if (isObj(x)) for (const id of CHALLENGE_IDS) if (typeof x[id] === 'number' && Number.isFinite(x[id])) out[id] = Math.max(lo, Math.min(hi, Math.floor(x[id] as number)));
  return out;
}

function stats(x: unknown): Stats {
  const base = newStats();
  if (!isObj(x)) return base;
  for (const key of Object.keys(base) as (keyof Stats)[]) base[key] = Math.max(0, int(x[key]));
  return base;
}

function settings(x: unknown): Settings {
  const d = defaultSettings();
  if (!isObj(x)) return d;
  return {
    sound: x.sound === true,
    haptics: x.haptics !== false,
    reduceMotion: x.reduceMotion === true,
    notation: oneOf(x.notation, ['suffix', 'sci'] as const, d.notation),
    skin: oneOf(x.skin, ['pine', 'phosphor', 'amber', 'paper'] as const, d.skin),
    welcome: x.welcome !== false,
    screensaver: x.screensaver !== false,
    scanlines: x.scanlines === true,
    stackTint: x.stackTint !== false,
    buyAmount: oneOf(x.buyAmount, [1, 10, 'max'] as const, 1),
    tab: oneOf(x.tab, TABS, 'upgrades'),
    dev: x.dev === true,
  };
}

/** True for a save written by a newer version of the game than this one: it must never be overwritten. */
export function isNewerSave(text: string): boolean {
  try {
    const data: unknown = JSON.parse(text);
    return isObj(data) && typeof data.v === 'number' && data.v > SAVE_VERSION;
  } catch {
    return false;
  }
}

function forks(x: unknown): Record<string, ForkId[]> {
  const out: Record<string, ForkId[]> = {};
  if (!isObj(x)) return out;
  for (const [id, list] of Object.entries(x)) if (Array.isArray(list)) out[id] = list.filter((f): f is ForkId => typeof f === 'string' && f in FORKS).slice(0, 400);
  return out;
}

function developer(x: unknown): Developer | null {
  if (!isObj(x) || typeof x.name !== 'string') return null;
  const d: Developer = { id: int(x.id), name: x.name.slice(0, 16), trait: oneOf(x.trait, TRAIT_IDS, 'generalist'), role: oneOf(x.role, ROLE_IDS, 'features'), face: Math.max(0, int(x.face)), xp: Math.max(0, num(x.xp)) };
  if (x.cofounder === true) d.cofounder = true;
  return d;
}

function mailItem(x: unknown): MailItem | null {
  if (!isObj(x) || typeof x.id !== 'string' || !mailDef(x.id)) return null;
  const choice = x.choice === 0 || x.choice === 1 ? x.choice : null;
  return { key: str(x.key, `${x.id}@${num(x.at)}`), id: x.id, at: num(x.at), read: x.read === true, choice };
}

/** Taps per day, for the most recent days only. */
function activity(x: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObj(x)) return out;
  for (const [day, n] of Object.entries(x).slice(-STREAK.daysKept * 2)) if (/^\d{4}-\d\d-\d\d$/.test(day) && int(n) > 0) out[day] = int(n);
  return out;
}

/** Distinct strings that pass `valid`. */
const uniqueStrings = <T extends string>(x: unknown, valid: (s: string) => boolean): T[] =>
  Array.isArray(x) ? [...new Set(x.filter((s): s is T => typeof s === 'string' && valid(s)))] : [];

/** Parses a save, migrating old versions. Returns null for anything unreadable or from a newer version. */
export function deserialize(text: string, now: number): GameState | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(data) || typeof data.v !== 'number' || data.v > SAVE_VERSION) return null;
  let raw: Raw = data;
  for (let v = data.v; v < SAVE_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) return null;
    raw = migrate(raw);
  }

  const base = newGame(now);
  const lifetime = dec(raw.lifetime, base.lifetime);
  const flags = isObj(raw.flags) ? raw.flags : {};
  const qb = isObj(raw.questBonus) ? raw.questBonus : {};
  const streak = isObj(raw.streak) ? raw.streak : {};
  const unlocked = isObj(raw.unlocked) ? raw.unlocked : {};
  const effects: Partial<Record<EffectId, number>> = {};
  if (isObj(raw.effects)) for (const [k, v] of Object.entries(raw.effects)) if (isEffect(k) && num(v) > 0) effects[k] = num(v);

  return {
    ...base,
    lines: dec(raw.lines, base.lines),
    lifetime,
    thisRelease: dec(raw.thisRelease, base.thisRelease),
    shipped: dec(raw.shipped, base.shipped),
    lastReleaseLines: dec(raw.lastReleaseLines, base.lastReleaseLines),
    releaseStartedAt: Math.max(-1, num(raw.releaseStartedAt, now)),
    releasePeak: Math.max(0, num(raw.releasePeak)),
    releaseLog: Array.isArray(raw.releaseLog) ? raw.releaseLog.map(releaseEntry).filter((r): r is ReleaseEntry => r !== null).slice(0, SHIP.logSize) : [],
    owned: counts(raw.owned),
    stars: Math.max(0, int(raw.stars)),
    starsSpent: Math.max(0, int(raw.starsSpent)),
    perks: counts(raw.perks, (k) => PERKS.some((p) => p.id === k)),
    release: Math.max(1, int(raw.release, 1)),
    major: Math.max(0, int(raw.major)),
    minor: Math.max(0, int(raw.minor)),
    xp: Math.max(0, int(raw.xp)),
    xpSpent: Math.max(0, int(raw.xpSpent)),
    banked: Math.max(0, num(raw.banked)),
    skills: counts(raw.skills, (k) => SKILLS.some((x) => x.id === k)),
    challenge: challenge(raw.challenge),
    challengesDone: Array.isArray(raw.challengesDone) ? CHALLENGE_IDS.filter((id) => (raw.challengesDone as unknown[]).includes(id)) : [],
    challengeLevels: perChallenge(raw.challengeLevels, 1, CHALLENGE.founderMaxLevel),
    challengeBest: perChallenge(raw.challengeBest, 0, Number.MAX_SAFE_INTEGER),
    workflows: workflowFlags(raw.workflows),
    autoShipAt: oneOf(raw.autoShipAt, AUTOMATION.shipAtOptions, AUTOMATION.shipAtDefault),
    forkPolicy: oneOf(raw.forkPolicy, ['major', 'alt'] as const, 'alt'),
    reserveS: oneOf(raw.reserveS, AUTOMATION.reserveOptions, 0),
    preferredProject: PROJECTS.some((p) => p.id === raw.preferredProject) ? (raw.preferredProject as GameState['project']) : null,
    stack: oneOf(raw.stack, STACK_IDS, 'ts'),
    stacksUsed: uniqueStrings(raw.stacksUsed, (id) => (STACK_IDS as string[]).includes(id)),
    mastery: masteryCounts(raw.mastery),
    testBudget: oneOf(raw.testBudget, TESTS.budgets, 0),
    tests: dec(raw.tests, base.tests),
    written: dec(raw.written, base.written),
    issues: issues(raw.issues),
    corp: corp(raw.corp),
    infra: infra(raw.infra),
    roadmap: roadmap(raw.roadmap),
    rfc: rfc(raw.rfc),
    pulls: pulls(raw.pulls),
    contribBonus: Math.max(0, Math.min(PULLS.coreCap, num(raw.contribBonus))),
    rules: rules(raw.rules),
    founder: founder(raw.founder),
    createdAt: num(raw.createdAt, num(raw.savedAt, now)),
    market: market(raw.market, num(raw.savedAt, now)),
    achievements: Array.isArray(raw.achievements) ? raw.achievements.filter((a): a is string => typeof a === 'string') : [],
    flags: { crunch: flags.crunch === true, sudo: flags.sudo === true, rmrf: flags.rmrf === true, nightOwl: flags.nightOwl === true, exported: flags.exported === true, touchGrass: flags.touchGrass === true, bankrupt: flags.bankrupt === true },
    editorLine: Math.max(1, int(raw.editorLine, 1)),
    scripts: isObj(raw.scripts) ? counts(raw.scripts, isEffect) : base.scripts,
    effects,
    questBonus: { tap: num(qb.tap), auto: num(qb.auto), bug: num(qb.bug), sprint: num(qb.sprint) },
    quests: Array.isArray(raw.quests) ? raw.quests.map(quest).filter((q): q is Quest => q !== null) : [],
    nextQuestAt: num(raw.nextQuestAt),
    milestone: milestone(raw.milestone),
    stats: stats(raw.stats),
    sprint: activeSprint(raw.sprint),
    backlog: Array.isArray(raw.backlog) ? raw.backlog.map(ticket).filter((t): t is Ticket => t !== null) : [],
    lastSprint: sprintResult(raw.lastSprint),
    incident: null as Incident | null,
    streak: { lastDay: str(streak.lastDay), count: Math.max(0, int(streak.count)), days: Array.isArray(streak.days) ? streak.days.filter((d): d is string => typeof d === 'string') : [], activity: activity(streak.activity) },
    unlocked: {
      sprints: unlocked.sprints === true,
      todo: unlocked.todo === true,
      ship: unlocked.ship === true,
      team: unlocked.team === true,
      mail: unlocked.mail === true,
      major: unlocked.major === true,
      market: unlocked.market === true,
      tests: unlocked.tests === true,
      issues: unlocked.issues === true,
      infra: unlocked.infra === true,
      roadmap: unlocked.roadmap === true,
      rfcs: unlocked.rfcs === true,
    },
    debt: Math.max(0, Math.min(100, num(raw.debt))),
    project: oneOf(raw.project, PROJECTS.map((p) => p.id), 'webapp'),
    projectsShipped: uniqueStrings(raw.projectsShipped, (id) => PROJECTS.some((p) => p.id === id)),
    forks: forks(raw.forks),
    team: Array.isArray(raw.team) ? raw.team.map(developer).filter((d): d is Developer => d !== null).slice(0, 12) : [],
    applicant: developer(raw.applicant),
    nextApplicantAt: num(raw.nextApplicantAt),
    nextDevId: Math.max(1, int(raw.nextDevId, 1)),
    boss: null,
    nextBossAt: num(raw.nextBossAt),
    bossKinds: uniqueStrings(raw.bossKinds, (k) => (BOSS_KINDS as string[]).includes(k)),
    round: Math.max(0, Math.min(FUNDING.maxRounds, int(raw.round))),
    raises: Array.isArray(raw.raises) ? raw.raises.slice(0, FUNDING.maxRounds).map((id) => oneOf(id, FUNDING.offers.map((o) => o.id), 'standard')) : [],
    cash: Math.max(0, num(raw.cash)),
    ownership: Math.max(0.01, Math.min(1, num(raw.ownership, 1))),
    payroll: payroll(raw.payroll),
    company: counts(raw.company, (id) => COMPANY_PERKS.some((p) => p.id === id)),
    mail: Array.isArray(raw.mail) ? raw.mail.map(mailItem).filter((m): m is MailItem => m !== null) : [],
    nextMailAt: num(raw.nextMailAt),
    mailSeen: uniqueStrings(raw.mailSeen, (id) => !!mailDef(id)),
    manRead: uniqueStrings(raw.manRead, (id) => MAN_PAGES.some((p) => p.id === id)),
    settings: settings(raw.settings),
    savedAt: num(raw.savedAt, now),
  };
}
