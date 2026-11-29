import { CRITICS, INDUSTRY, ISSUES, MARKET, OUTLETS, PROJECTS, REPUTATION, RFC, RIVALS, ROADMAP, TESTS, type CriticDef, type ProjectId, type ReputationTier, type ReviewBand, type RivalDef } from './content';
import { coverage } from './coverage';
import { grantScript, randomScript } from './effects';
import { mods } from './mods';
import type { Decimal } from './num';
import { planChurn, planUsers } from './plans';
import { rfcDone } from './rfcs';
import type { Rng } from './rng';
import { headlineMultiplier, roadmapOnShip, type Headline as Feature } from './roadmap';
import type { GameState, Headline, ReleaseCounters } from './state';

/*
 * The app in the market. Every release is reviewed; reviews bring users; users drift to rival
 * companies when the app goes quiet. Rivals are fictional and grow on their own, and the chart
 * position pays an output bonus. Nothing here resets with a release or a major version.
 */

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];
const clamp = (lo: number, hi: number, x: number) => Math.min(hi, Math.max(lo, x));

/* ---------- reviews ---------- */

const incidentsResolved = (s: GameState): number => s.stats.coffees + s.stats.outagesFixed + s.stats.conflictsResolved;

export const releaseCounters = (s: GameState): ReleaseCounters => ({ sprints: s.stats.sprints, bugs: s.stats.bugs, escaped: s.stats.bugsEscaped, incidents: incidentsResolved(s) });

/** Starts counting what happens during a new release, for its review. */
export function startReleaseCounters(s: GameState): void {
  s.market.base = releaseCounters(s);
}

/** What the test suite and closed feature requests add to this release's review. */
export const qualityBonus = (s: GameState): number =>
  (s.unlocked.tests ? TESTS.reviewBonus * coverage(s) : 0) + Math.min(ISSUES.featureCap, s.issues.reviewBoost);

/** Fintech: a release short of the coverage compliance asks for loses a star in its review. */
export const compliancePenalty = (s: GameState): number =>
  s.founder.industry === 'fintech' && s.unlocked.tests && coverage(s) < INDUSTRY.complianceCoverage ? INDUSTRY.compliancePenalty : 0;

/**
 * A release's review, 1–5 stars: 2.5, plus up to 1.5 for size (a release that grows stars by 100% or more
 * gets it all), plus up to ±1 for polish (sprints merged, bugs squashed or escaped, incidents handled), plus
 * test coverage and feature requests closed.
 */
export function reviewScore(s: GameState, gain: number): number {
  const b = s.market.base;
  const sprints = s.stats.sprints - b.sprints;
  const bugs = s.stats.bugs - b.bugs;
  const escaped = s.stats.bugsEscaped - b.escaped;
  const incidents = incidentsResolved(s) - b.incidents;
  const size = 1.5 * Math.min(1, Number.isFinite(gain) ? gain : 1);
  const polish = clamp(-1, 1, Math.min(0.9, 0.3 * sprints) + Math.min(0.5, 0.1 * bugs) - Math.min(1, 0.2 * escaped) + Math.min(0.5, 0.25 * incidents));
  return Math.round(clamp(1, 5, 2.5 + size + polish + qualityBonus(s) - compliancePenalty(s) + mods(s).reviewAdd) * 10) / 10;
}

/** Average of the last few reviews, or null before the first. */
export const rating = (s: GameState): number | null =>
  s.market.reviews.length ? Math.round((s.market.reviews.reduce((a, b) => a + b, 0) / s.market.reviews.length) * 10) / 10 : null;

/** New users a release brings: usersPerCubeRootLine × cbrt(lines) × (review / 3)². */
export const usersFromRelease = (lines: Decimal, review: number): number =>
  Math.floor(MARKET.usersPerCubeRootLine * lines.cbrt().toNumber() * (review / 3) ** 2);

/* ---------- churn ---------- */

/** Wall-clock minutes since the last update (ship or major version), for display. */
export const minutesSinceUpdate = (s: GameState, now: number): number => (s.market.lastUpdateAt ? Math.max(0, (now - s.market.lastUpdateAt) / 60_000) : 0);

/** Quiet minutes before users start drifting (twice as long with zero-downtime deploys). */
export const graceMinutes = (s: GameState): number => MARKET.graceMinutes * (rfcDone(s, 'zerodowntime') ? RFC.graceMul : 1);

/** Minutes of drift (at the base rate) at which churn reaches this share. */
const driftFor = (share: number): number => Math.log(1 - share) / Math.log(1 - MARKET.churnPerMinute);

/**
 * Counts time without an update: in full while playing, at MARKET.awayChurnRate while away. Past the grace period
 * it adds drift at the rate in force while it passes (the stack, the industry, the board, the quarter's plan), so a
 * plan picked now changes only the drift from now on. Time away alone can't push churn past MARKET.awayMaxChurn (or
 * past where it already was), however fast users drift.
 */
export function addQuietTime(s: GameState, seconds: number, away: boolean): void {
  const m = s.market;
  if (!m.lastUpdateAt || seconds <= 0) return;
  const before = m.quietMinutes;
  m.quietMinutes += (seconds / 60) * (away ? MARKET.awayChurnRate : 1);
  const past = m.quietMinutes - Math.max(before, graceMinutes(s));
  if (past <= 0) return;
  const drift = past * mods(s).churnMul * planChurn(s);
  m.driftMinutes = away ? Math.min(Math.max(m.driftMinutes, driftFor(MARKET.awayMaxChurn)), m.driftMinutes + drift) : m.driftMinutes + drift;
}

/** Quiet minutes left before users start drifting. */
export const graceLeft = (s: GameState): number => Math.max(0, graceMinutes(s) - s.market.quietMinutes);

/** Share of the users at the last update who have drifted to rivals since. */
export function churnShare(s: GameState): number {
  const m = s.market;
  if (!m.lastUpdateAt || m.users <= 0 || m.driftMinutes <= 0) return 0;
  return Math.min(MARKET.maxChurn, 1 - (1 - MARKET.churnPerMinute) ** m.driftMinutes);
}

export const usersNow = (s: GameState): number => s.market.users * (1 - churnShare(s));
/** Users who really drifted to a rival this quiet spell (not the padding addUsers puts on users who joined during it). */
const usersLost = (s: GameState): number => Math.max(0, s.market.users * churnShare(s) - s.market.padding);

/**
 * Users who join between updates (a rival bought, support questions answered, a docs pull request): they count in
 * full now, and drift only from here on, not by the share this quiet spell has already taken.
 */
export function addUsers(s: GameState, users: number): void {
  if (users <= 0) return;
  const m = s.market;
  const share = churnShare(s);
  const padded = users / (1 - share);
  m.users += padded;
  m.padding += padded - users;
  m.peak = Math.max(m.peak, usersNow(s));
}

/* ---------- rivals and the chart ---------- */

/** A rival's users: its starting base growing each day since the player's first ship, plus users it took from the player. */
export function rivalUsers(s: GameState, r: RivalDef, now: number): number {
  const m = s.market;
  const days = m.startedAt ? Math.max(0, (now - m.startedAt) / 86_400_000) : 0;
  return r.users * (1 + r.growthPerDay * days) + (m.absorbed[r.id] ?? 0);
}

/** Rivals still in the chart (not acquired). */
const rivalsInChart = (s: GameState): RivalDef[] => RIVALS.filter((r) => !s.market.acquired.includes(r.id));

/** Where drifting users go: the nearest rival above the player, or the nearest below for a chart leader; null once all are bought. */
function churnTarget(s: GameState, now: number, you: number): RivalDef | null {
  const sized = rivalsInChart(s).map((r) => ({ r, users: rivalUsers(s, r, now) }));
  const above = sized.filter((x) => x.users > you).sort((a, b) => a.users - b.users)[0];
  if (above) return above.r;
  return sized.sort((a, b) => b.users - a.users)[0]?.r ?? null;
}

export interface ChartRow {
  id: string;
  name: string;
  app: string;
  users: number;
  you: boolean;
}

/** Everyone in the chart, most users first, with users drifting right now shown at the rival taking them. */
export function chart(s: GameState, now: number): ChartRow[] {
  const you = usersNow(s);
  const lost = usersLost(s);
  const target = lost > 0 ? churnTarget(s, now, you) : null;
  const rows: ChartRow[] = rivalsInChart(s).map((r) => ({ id: r.id, name: r.name, app: r.app, users: rivalUsers(s, r, now) + (r === target ? lost : 0), you: false }));
  rows.push({ id: 'you', name: s.market.appName, app: s.market.appName, users: you, you: true });
  return rows.sort((a, b) => b.users - a.users || (a.you ? -1 : 1));
}

/** Chart position (1 = top) and how many rivals are behind the player. */
export function standing(s: GameState, now: number): { rank: number; behind: number } {
  const rows = chart(s, now);
  const i = rows.findIndex((r) => r.you);
  return { rank: i + 1, behind: rows.length - 1 - i };
}

/** Output multiplier from the chart: +MARKET.rankBonus for each rival behind the player (acquired ones count as behind). */
export const chartMultiplier = (s: GameState, now: number): number =>
  s.market.startedAt ? 1 + MARKET.rankBonus * (standing(s, now).behind + s.market.acquired.length) : 1;

/* ---------- the press ---------- */

export function headline(s: GameState, now: number, rng: Rng, text: string): Headline {
  const h: Headline = { at: now, outlet: pick(OUTLETS, rng), text };
  s.market.press = [h, ...s.market.press].slice(0, MARKET.pressKept);
  return h;
}

/** A headline from a named outlet (the critics have their own). */
function pressFrom(s: GameState, now: number, outlet: string, text: string): Headline {
  const h: Headline = { at: now, outlet, text };
  s.market.press = [h, ...s.market.press].slice(0, MARKET.pressKept);
  return h;
}

/* ---------- the critics: every kind of app has its own press, and earns its own name ---------- */

export const criticOf = (project: ProjectId): CriticDef => CRITICS[project] ?? CRITICS.webapp;

/** How a review score reads. */
export const reviewBand = (review: number): ReviewBand => (review >= 4.5 ? 'rave' : review >= 3.5 ? 'good' : review >= 2.5 ? 'mixed' : 'pan');

/** What a kind of app's critics wrote about a release. */
function criticLine(app: string, version: string, project: ProjectId, review: number, rng: Rng): string {
  return pick(criticOf(project).lines[reviewBand(review)], rng).replace('{app}', app).replace('{v}', `v${version}`);
}

export interface Reputation {
  /** Releases of this kind reviewed so far. */
  n: number;
  /** The standing score, 1–5 (0 before the first review). */
  score: number;
  tier: ReputationTier;
}

const tierFor = (n: number, score: number): ReputationTier =>
  n < REPUTATION.minReviews ? 'unknown' : score >= REPUTATION.acclaimedAt ? 'acclaimed' : score >= REPUTATION.respectedAt ? 'respected' : score < REPUTATION.pannedBelow ? 'panned' : 'mixed';

/** The app's name for one kind of project, from the reviews its releases of that kind have had. */
export function reputationOf(s: GameState, project: ProjectId): Reputation {
  const r = s.market.rep[project];
  return r ? { n: r.n, score: r.score, tier: tierFor(r.n, r.score) } : { n: 0, score: 0, tier: 'unknown' };
}

/** What that name does to the new users a release of this kind brings. */
export const reputationUsers = (s: GameState, project: ProjectId): number => REPUTATION.users[reputationOf(s, project).tier];

/** Product-market fit: the roadmap points at the people this kind of app is for. */
export function fitsRoadmap(s: GameState, project: ProjectId): boolean {
  const audience = PROJECTS.find((p) => p.id === project)?.audience;
  return s.unlocked.roadmap && !!s.roadmap.focus && s.roadmap.focus === audience;
}

/** A release's new users, times this for fit. */
export const fitUsers = (s: GameState, project: ProjectId): number => (fitsRoadmap(s, project) ? ROADMAP.fitUsers : 1);

/** Counts a review toward the name of that kind of project: the first sets the score, later ones move it part of the way. */
function recordReview(s: GameState, project: ProjectId, review: number): void {
  const r = s.market.rep[project];
  s.market.rep[project] = r ? { n: r.n + 1, score: r.score + (review - r.score) * REPUTATION.weight } : { n: 1, score: review };
}

function reviewHeadline(app: string, version: string, tiny: boolean, rng: Rng): string | null {
  const v = `${app} v${version}`;
  return tiny ? pick([`Another tiny patch from ${app}`, `${v} changes almost nothing`, `${app} ships v${version}; nobody notices`], rng) : null;
}

/* ---------- what happens when the player ships ---------- */

export interface ShipNews {
  review: number;
  newUsers: number;
  /** Users who came back for a well-reviewed release, and users lost since the last update. */
  regained: number;
  lost: number;
  stole: RivalDef | null;
  overtook: RivalDef[];
  headlines: Headline[];
  /** The headline feature the release shipped, once the roadmap is pointed at a segment. */
  feature: Feature | null;
  /** The kind of app that shipped, and what its own critics said. */
  project: ProjectId;
  critic: Headline;
  /** The app's name for that kind of project after this review, and the tier before it. */
  reputation: Reputation;
  was: ReputationTier;
  /** The release suited the people the roadmap points at. */
  fit: boolean;
  /** The critics' prize, the first time the app's name for this kind of project reaches acclaimed. */
  award: string | null;
}

const nextLaunch = (now: number, rng: Rng): number => now + MARKET.launch.minGapMs + rng() * MARKET.launch.extraGapMs;

/** Locks in users lost since the last update: they now belong to the rival they went to. */
function settleChurn(s: GameState, now: number, regainShare: number): { lost: number; regained: number } {
  const m = s.market;
  const lost = usersLost(s);
  // The padding on users who joined during the spell was never anyone's: it just goes.
  const you = usersNow(s);
  m.padding = 0;
  m.driftMinutes = 0;
  if (lost <= 0) {
    m.users = you;
    return { lost: 0, regained: 0 };
  }
  const target = churnTarget(s, now, you);
  const regained = lost * regainShare;
  // With every rival bought, drifting users just leave.
  if (target) m.absorbed[target.id] = (m.absorbed[target.id] ?? 0) + lost - regained;
  m.users = you + regained;
  return { lost, regained };
}

/** A release shipped: review it, count its users, settle churn, check the chart and write it up. */
export function marketOnShip(s: GameState, now: number, rng: Rng, review: number, lines: Decimal, version: string, tiny: boolean, project: ProjectId = 'webapp'): ShipNews {
  const m = s.market;
  if (!m.startedAt) {
    m.startedAt = now;
    m.nextLaunchAt = now + MARKET.launch.firstDelayMs;
  }
  const { lost, regained } = settleChurn(s, now, review >= MARKET.winBackAt ? MARKET.winBack : 0);
  const stole = m.launch && now < m.launch.endsAt ? (RIVALS.find((r) => r.id === m.launch!.rival) ?? null) : null;
  if (stole) {
    m.launch = null;
    m.nextLaunchAt = nextLaunch(now, rng);
    s.stats.steals++;
  }
  // The name this kind of app had going in counts; this review changes it for the next one.
  const was = reputationOf(s, project).tier;
  const fit = fitsRoadmap(s, project);
  const newUsers = Math.floor(usersFromRelease(lines, review) * (stole ? MARKET.launch.stealMul : 1) * mods(s).usersMul * headlineMultiplier(s) * planUsers(s) * reputationUsers(s, project) * fitUsers(s, project));
  if (fit) s.stats.fits++;
  recordReview(s, project, review);
  const reputation = reputationOf(s, project);
  const critic = criticOf(project);
  const award = reputation.tier === 'acclaimed' && !m.awards.includes(project) ? critic.award : null;
  if (award) m.awards.push(project);
  const feature = roadmapOnShip(s, m.users, newUsers);
  m.users += newUsers;
  m.peak = Math.max(m.peak, m.users);
  m.lastUpdateAt = now;
  m.quietMinutes = 0;
  m.staleNoticed = false;
  m.reviews = [review, ...m.reviews].slice(0, MARKET.reviewsKept);
  if (review >= 5) s.stats.fiveStars++;

  // The critics who cover this kind of app write it up; a patch too small to review gets the usual shrug.
  const shrug = reviewHeadline(m.appName, version, tiny, rng);
  const verdict = shrug ? headline(s, now, rng, shrug) : pressFrom(s, now, critic.outlet, criticLine(m.appName, version, project, review, rng));
  const headlines = [verdict];
  if (award) headlines.push(pressFrom(s, now, critic.outlet, `${m.appName} wins ${award}`));
  else if (reputation.tier !== was && reputation.tier === 'respected' && !tiny) headlines.push(pressFrom(s, now, critic.outlet, `${m.appName} has made a name with ${critic.readers}`));
  if (feature && !tiny) headlines.push(headline(s, now, rng, pick([`${m.appName} v${version} adds ${feature.feature}`, `${feature.feature} lands in ${m.appName}; ${feature.segment.name} notice`, `${m.appName} ships ${feature.feature}, at last`], rng)));
  if (stole) headlines.push(headline(s, now, rng, `${m.appName} beats ${stole.name} to launch, stealing the headline`));
  const overtook = rivalsInChart(s).filter((r) => !m.passed.includes(r.id) && rivalUsers(s, r, now) < m.users);
  for (const r of overtook) {
    m.passed.push(r.id);
    for (let i = 0; i < MARKET.overtakeScripts; i++) grantScript(s, randomScript(rng));
  }
  const top = overtook.at(-1);
  if (top) headlines.push(headline(s, now, rng, `${m.appName} overtakes ${top.name}'s ${top.app} in the charts`));
  m.rank = standing(s, now).rank;
  return { review, newUsers, regained, lost, stole, overtook, headlines, feature, project, critic: verdict, reputation, was, fit, award };
}

/** A major version counts as an update: churn is settled and the press covers the rewrite. */
export function marketOnMajor(s: GameState, now: number, rng: Rng, version: string): Headline | null {
  const m = s.market;
  if (!m.startedAt) return null;
  settleChurn(s, now, 0);
  m.lastUpdateAt = now;
  m.quietMinutes = 0;
  m.staleNoticed = false;
  m.rank = standing(s, now).rank;
  return headline(s, now, rng, pick([`${m.appName} ${version} arrives, rewritten from scratch`, `${m.appName} ${version}: a whole new app, the same users`, `Hands-on with ${m.appName} ${version}`], rng));
}

/** A funding round makes the news (once the app is on the market). */
export function marketOnRaise(s: GameState, now: number, rng: Rng, round: string): Headline | null {
  if (!s.market.startedAt) return null;
  return headline(s, now, rng, pick([`${s.market.appName} raises its ${round}`, `Investors pile into ${s.market.appName}'s ${round}`, `${s.market.appName} closes ${round}, promises to ship faster`], rng));
}

/* ---------- what happens over time ---------- */

export type MarketNews =
  | { kind: 'stale'; headline: Headline }
  | { kind: 'overtaken'; headline: Headline; rival: string; rank: number }
  | { kind: 'launch'; headline: Headline; rival: RivalDef; endsAt: number }
  | { kind: 'launched'; headline: Headline; rival: RivalDef };

/** Quiet spells, rival launches and rivals passing the player. Call every tick. */
export function updateMarket(s: GameState, now: number, rng: Rng, canSpawn: boolean): MarketNews[] {
  const m = s.market;
  if (!m.startedAt) return [];
  const news: MarketNews[] = [];

  if (!m.staleNoticed && churnShare(s) > 0) {
    m.staleNoticed = true;
    news.push({ kind: 'stale', headline: headline(s, now, rng, pick([`Is ${m.appName} still maintained? Users start to wonder`, `${m.appName} goes quiet as rivals ship`, `Users drift away from ${m.appName} after months without an update`], rng)) });
  }

  if (m.launch && now >= m.launch.endsAt) {
    const r = RIVALS.find((x) => x.id === m.launch!.rival);
    m.launch = null;
    m.nextLaunchAt = nextLaunch(now, rng);
    if (r) {
      m.absorbed[r.id] = (m.absorbed[r.id] ?? 0) + MARKET.launch.rivalGain * rivalUsers(s, r, now);
      news.push({ kind: 'launched', rival: r, headline: headline(s, now, rng, `${r.name} launches a new ${r.app} to strong reviews`) });
    }
  } else if (!m.launch && canSpawn && now >= m.nextLaunchAt) {
    const r = churnTarget(s, now, usersNow(s));
    if (r) {
      m.launch = { rival: r.id, endsAt: now + MARKET.launch.warningMs };
      news.push({ kind: 'launch', rival: r, endsAt: m.launch.endsAt, headline: headline(s, now, rng, `${r.name} teases a big ${r.app} launch`) });
    } else m.nextLaunchAt = nextLaunch(now, rng);
  }

  recordHistory(s, now);
  const rows = chart(s, now);
  const rank = rows.findIndex((r) => r.you) + 1;
  if (m.rank && rank > m.rank && rows[rank - 2]) {
    const passer = rows[rank - 2];
    news.push({ kind: 'overtaken', rival: passer.name, rank, headline: headline(s, now, rng, `${passer.name} passes ${m.appName} in the charts`) });
  }
  m.rank = rank;
  return news;
}

/** Samples kept for the users chart, and the least time between two of them. */
export const HISTORY = { kept: 96, everyMs: 60_000 };

/**
 * Keeps the users-over-time samples for the chart in co/market: one a minute at most, and when the list is full the
 * older half is thinned to every other sample, so it always spans the whole game at a falling resolution.
 */
export function recordHistory(s: GameState, now: number, force = false): void {
  const h = s.market.history;
  const last = h[h.length - 1];
  if (!force && last && now - last.at < HISTORY.everyMs) return;
  h.push({ at: now, users: usersNow(s) });
  if (h.length > HISTORY.kept) s.market.history = h.filter((_, i) => i >= h.length / 2 || i % 2 === 0);
}

/** Renames the app: letters, digits, spaces, dots, dashes and underscores, up to 24 characters. */
export function renameApp(s: GameState, name: string): string {
  const clean = name.replace(/[^\w .-]/g, '').trim().slice(0, 24);
  s.market.appName = clean || MARKET.defaultName;
  return s.market.appName;
}
