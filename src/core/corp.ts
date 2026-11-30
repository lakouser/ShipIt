import { CORP, FUNDING, MARKET, PLAN, RIVALS, type PlanDef, type PlanId, type RivalDef } from './content';
import { addUsers, rivalUsers, usersNow } from './market';
import { mods } from './mods';
import { canPlan, findPlan, planRevenue, planShare } from './plans';
import { mixIn, revenueMultiplier } from './roadmap';
import { newCorp, type GameState, type QuarterReport } from './state';

/*
 * Users pay from the first release: CORP.revenuePerUser a quarter each, on the play clock, into the company's bank
 * (s.cash). After the IPO the company also reports every quarter (CORP.quarterMinutes of play): the board sets guidance;
 * beating it lifts the stock and adds a permanent output bonus, missing it only costs the stock. Cash buys rival
 * companies: their users join yours and they leave the chart. Nothing here ever resets.
 */

/** Seconds of play in a quarter (shorter with the founder tree's investor relations). */
export const quarterSeconds = (s: GameState): number => CORP.quarterMinutes * 60 * mods(s).quarterMul;
const clamp = (lo: number, hi: number, x: number) => Math.min(hi, Math.max(lo, x));

export const isPublic = (s: GameState): boolean => s.round >= FUNDING.maxRounds;

/** True once quarters have started (at the IPO). */
export const quartersStarted = (s: GameState): boolean => s.corp.ipoAt > 0;

/** Revenue per second of play: users × CORP.revenuePerUser over a quarter. */
export const revenueRate = (s: GameState): number => quarterRunRate(s) / quarterSeconds(s);

/** What the users right now would bring in over a whole quarter (with this quarter's plan and the industry's prices). */
export const quarterRunRate = (s: GameState): number => usersNow(s) * CORP.revenuePerUser * revenueMultiplier(s) * mods(s).revenueMul * planRevenue(s);

/** The same without the plan: what the board compares quarters by (a price rise is not growth). */
const baseRunRate = (s: GameState): number => quarterRunRate(s) / planRevenue(s);

/**
 * Cash a plan costs to pick right now: its share of the cash held, but never less than that share of a quarter's
 * revenue (without the plan), so a plan is never free right after the cash went on a rival.
 */
export const planCost = (s: GameState, id: PlanId): number => planShare(id) * Math.max(s.cash, baseRunRate(s));

/** Picks the plan for the quarter in progress, if the cash is there. */
export function pickPlan(s: GameState, id: PlanId): PlanDef | null {
  const def = findPlan(id);
  if (!def || !canPlan(s)) return null;
  const c = s.corp;
  const cost = planCost(s, id);
  if (cost > s.cash) return null;
  s.cash -= cost;
  if (id === 'buyback') c.stock *= PLAN.buybackStock;
  c.plan = id;
  s.stats.plans++;
  return def;
}

/** How many times over the users grew in the last quarter's worth of play before `now`, from the market's samples (at least 1). */
function recentGrowth(s: GameState, now: number): number {
  const from = now - quarterSeconds(s) * 1000;
  const sample = s.market.history.find((h) => h.at >= from) ?? s.market.history[0];
  return sample && sample.users > 0 ? Math.max(1, usersNow(s) / sample.users) : 1;
}

/** Seconds of play left in the quarter. */
export const quarterLeft = (s: GameState): number => Math.max(0, quarterSeconds(s) - s.corp.elapsed);

/** Revenue this quarter would end on at the current rate. */
export const quarterProjection = (s: GameState): number => s.corp.revenue + revenueRate(s) * quarterLeft(s);

/** Starts the public company and its first quarter. Called at the IPO, or on loading a save that is already public. */
export function goPublic(s: GameState, now: number): boolean {
  if (s.corp.ipoAt > 0 || !isPublic(s)) return false;
  // The first guidance reads the trend too: a company that has been doubling every few minutes is expected to keep some of it up.
  const rate = quarterRunRate(s);
  s.corp = { ...newCorp(), ipoAt: now, endingSeen: s.corp.endingSeen, quarter: 1, startRate: rate, guidance: Math.max(1, rate * CORP.firstGuidance * trendRevenue(recentGrowth(s, now)) * mods(s).guidanceMul) };
  return true;
}

/**
 * What a quarter brings in, as a multiple of the run rate it starts on, if the run rate grew `growth`-fold over the
 * last quarter and CORP.trendWeight of that growth carries on, steadily, through this one (CORP.trendCap at most).
 */
export function trendRevenue(growth: number): number {
  const g = 1 + CORP.trendWeight * (Math.max(1, growth) - 1);
  return g - 1 < 1e-9 ? 1 : Math.min(CORP.trendCap, (g - 1) / Math.log(g));
}

/**
 * The board's guidance after a quarter: growth on the better of that quarter and the run rate, more for every beat in a
 * row; or, if it comes to more, what the trend would bring in (see trendRevenue). `rate` is the run rate at the close,
 * before the next quarter's plan.
 */
function nextGuidance(s: GameState, rate: number): number {
  // The quarter's revenue without a price rise: making the number by charging more is not growth.
  const usual = Math.max(s.corp.baseRevenue, rate) * (CORP.growth + Math.min(CORP.streakCap, CORP.streakStep * s.corp.streak));
  const trend = s.corp.startRate > 0 ? rate * trendRevenue(rate / s.corp.startRate) : 0;
  return Math.max(1, usual, trend) * mods(s).guidanceMul;
}

/** Closes the quarter: beat or miss, the stock moves, the board sets the next guidance. */
function closeQuarter(s: GameState, now: number): QuarterReport {
  const c = s.corp;
  const beat = c.revenue >= c.guidance;
  const surprise = c.guidance > 0 ? c.revenue / c.guidance - 1 : 0;
  c.stock = Math.max(1, c.stock * (1 + mods(s).stockMul * clamp(CORP.stockFloor, CORP.stockCap, surprise)));
  const report: QuarterReport = { quarter: c.quarter, revenue: c.revenue, guidance: c.guidance, beat, stock: c.stock, at: now };
  c.reports = [report, ...c.reports].slice(0, CORP.reportsKept);
  if (beat) {
    c.beats++;
    c.streak++;
  } else c.streak = 0;
  // The plan ends with the quarter; the board sets the next target from the business without it.
  const rate = baseRunRate(s);
  c.guidance = nextGuidance(s, rate);
  c.plan = null;
  c.startRate = rate;
  c.quarter++;
  c.elapsed = 0;
  c.revenue = 0;
  c.baseRevenue = 0;
  return report;
}

/** Revenue over `seconds` of play into the quarter in progress. */
function earn(s: GameState, seconds: number): void {
  const c = s.corp;
  const earned = revenueRate(s) * seconds;
  c.revenue += earned;
  c.baseRevenue += earned / planRevenue(s);
  s.cash += earned;
  c.elapsed += seconds;
}

/**
 * Revenue over `seconds` of play, and after the IPO the quarter clock. Returns the report when a quarter ends (the rest
 * of the time goes to the next). Before the IPO users still pay; there is just no board to report to.
 */
export function tickCorp(s: GameState, now: number, seconds: number): QuarterReport | null {
  const c = s.corp;
  if (seconds <= 0) return null;
  if (!c.ipoAt) {
    s.cash += revenueRate(s) * seconds;
    return null;
  }
  const step = Math.min(seconds, quarterLeft(s));
  earn(s, step);
  if (c.elapsed < quarterSeconds(s)) return null;
  const report = closeQuarter(s, now);
  const rest = Math.min(seconds - step, quarterSeconds(s) / 2);
  if (rest > 0) earn(s, rest);
  return report;
}

/** Revenue while away comes in at the offline rate; the quarter clock waits. Returns the cash earned. */
export function creditCorpAway(s: GameState, seconds: number, rate: number): number {
  if (seconds <= 0) return 0;
  const cash = revenueRate(s) * seconds * rate;
  s.cash += cash;
  return cash;
}

/** Output from the public company: quarters beaten and rivals acquired. */
export const corpMultiplier = (s: GameState): number => 1 + CORP.beatBonus * mods(s).beatMul * s.corp.beats + CORP.acquireBonus * s.market.acquired.length;

/* ---------- acquisitions ---------- */

export const rivalsLeft = (s: GameState): RivalDef[] => RIVALS.filter((r) => !s.market.acquired.includes(r.id));

/**
 * A rival's price: its users × CORP.pricePerUser, more for every rival bought before, paid partly in stock (cheaper as
 * it rises). Never less than a company CORP.minTargetShare your own size would cost, bought first: a tiny rival is
 * still a deal with lawyers in it.
 */
export const acquirePrice = (s: GameState, r: RivalDef, now: number): number =>
  (Math.max(rivalUsers(s, r, now) * CORP.acquireGrowth ** s.market.acquired.length, usersNow(s) * CORP.minTargetShare) * CORP.pricePerUser * mods(s).acquireMul) / (s.corp.stock / 100);

export interface Acquisition {
  rival: RivalDef;
  price: number;
  users: number;
}

/** True for the last rival left: buying it has to get past the antitrust committee first. */
export const hearingNeeded = (s: GameState, id: string): boolean => !s.corp.monopolyAt && rivalsLeft(s).length === 1 && rivalsLeft(s)[0].id === id;

/** True while the antitrust hearing is being fought (a hearing whose fight was cut short by something else is over). */
export const hearingOn = (s: GameState): boolean => !!s.corp.hearing && s.boss?.kind === 'antitrust';

/** True when the purchase of `r` could go ahead (or go to a hearing) right now. */
export const canAcquire = (s: GameState, r: RivalDef, now: number): boolean =>
  quartersStarted(s) && !s.market.acquired.includes(r.id) && s.cash >= acquirePrice(s, r, now) && !(hearingNeeded(s, r.id) && (now < s.corp.hearingRetryAt || hearingOn(s)));

/**
 * Buys a rival: its users (CORP.keepUsers of them) join yours and it leaves the chart for good. The last one needs
 * `cleared` (the hearing was won): it then costs what the cash covers, and the chart is a list of one.
 */
export function acquire(s: GameState, id: string, now: number, cleared = false): Acquisition | null {
  const r = RIVALS.find((x) => x.id === id);
  if (!quartersStarted(s) || !r || s.market.acquired.includes(id)) return null;
  const last = hearingNeeded(s, id);
  if (last && !cleared) return null;
  const price = cleared ? Math.min(s.cash, acquirePrice(s, r, now)) : acquirePrice(s, r, now);
  if (s.cash < price) return null;
  const m = s.market;
  const users = rivalUsers(s, r, now) * CORP.keepUsers;
  s.cash -= price;
  // The users who come with a company are nobody in particular: every segment's share thins out.
  mixIn(s, usersNow(s), users, null);
  if (last) {
    s.corp.monopolyAt = now;
    s.corp.hearing = null;
  }
  // They join in full, even late in a quiet spell: the users who drifted before they came were never theirs.
  addUsers(s, users);
  m.acquired.push(id);
  if (!m.passed.includes(id)) m.passed.push(id);
  delete m.absorbed[id];
  if (m.launch?.rival === id) {
    m.launch = null;
    m.nextLaunchAt = now + MARKET.launch.minGapMs;
  }
  s.stats.acquisitions++;
  return { rival: r, price, users };
}
