import { COMPANY_PERKS, FUNDING, ROUNDS, type CompanyPerkDef, type FundingOffer, type FundingOfferId, type LanguageId } from './content';
import { goPublic, quarterRunRate } from './corp';
import { spend, stageScale } from './money';
import { companyLevel } from './economy';
import type { Rng } from './rng';
import { resetRelease, resetRun } from './ship';
import { pickStack, useStack } from './stacks';
import type { GameState } from './state';

/* ---------- funding rounds: trade every star and perk for cash, a share of the company and a permanent multiplier ---------- */

export const starsForNextRound = (s: GameState): number => FUNDING.starsPerRound[Math.min(s.round, FUNDING.starsPerRound.length - 1)];

export const canRaise = (s: GameState): boolean => s.round < FUNDING.maxRounds && s.stars >= starsForNextRound(s);

export const roundName = (round: number): string => ROUNDS[Math.min(round, ROUNDS.length - 1)];

export const findOffer = (id: FundingOfferId): FundingOffer => FUNDING.offers.find((o) => o.id === id) ?? FUNDING.offers[1];

/**
 * What investors value the company at for the next round: FUNDING.valuationQuarters of revenue at its current run rate,
 * never less than the round's floor. Revenue grows with users, so waiting (more stars, more users) raises more.
 */
export function valuation(s: GameState): number {
  const floor = FUNDING.valuationFloor[Math.min(s.round, FUNDING.valuationFloor.length - 1)];
  return Math.max(floor, quarterRunRate(s) * FUNDING.valuationQuarters);
}

/** The cheque a term sheet brings: its share of the company's valuation. */
export const offerAmount = (s: GameState, id: FundingOfferId): number => valuation(s) * findOffer(id).share;

export interface RaiseResult {
  round: number;
  name: string;
  /** The term sheet taken, the cash it brought and the share of the company it sold. */
  offer: FundingOffer;
  amount: number;
  /** The founder's share of the company after the round. */
  ownership: number;
  starsBefore: number;
  /** The language the next run is written in. */
  stack: LanguageId;
  /** True for the IPO: the company goes public and quarters begin. */
  ipo: boolean;
}

/**
 * Raises the next round on a term sheet (standard if not given): stars, dotfiles, releases, packages, forks and debt
 * start over; cash, the company perks and the round multiplier stay. The cheque goes in the bank and the founder's share
 * of the company shrinks by the share sold. The next run is written in `stack` (the current one if not given or not
 * open). The IPO starts the quarters.
 */
export function raiseRound(s: GameState, now: number, rng: Rng, stack?: LanguageId, offerId: FundingOfferId = 'standard'): RaiseResult | null {
  if (!canRaise(s)) return null;
  const next = pickStack(s, stack);
  const offer = findOffer(offerId);
  const amount = offerAmount(s, offer.id);
  const result: RaiseResult = { round: s.round + 1, name: roundName(s.round + 1), offer, amount, ownership: s.ownership * (1 - offer.share), starsBefore: s.stars, stack: next, ipo: s.round + 1 >= FUNDING.maxRounds };
  s.round++;
  s.raises = [...s.raises.slice(0, s.round - 1), offer.id];
  s.cash += amount;
  s.ownership = result.ownership;
  s.stars = 0;
  s.starsSpent = 0;
  s.perks = {};
  s.release = 1;
  s.project = 'webapp';
  s.boss = null;
  useStack(s, next);
  resetRun(s);
  resetRelease(s, now, rng);
  s.owned = {};
  if (result.ipo) goPublic(s, now);
  return result;
}

/* ---------- company perks, bought with cash from the Seed round on ---------- */

/** Company perks open with the first round: a company that has raised money has things to spend it on. */
export const companyPerksOpen = (s: GameState): boolean => s.round > 0;

export const findCompanyPerk = (id: string): CompanyPerkDef | undefined => COMPANY_PERKS.find((p) => p.id === id);

/** What the next level of a perk costs, in dollars: its units × the dollar scale of the round the company is in. */
export const companyPerkCost = (s: GameState, p: CompanyPerkDef, level: number): number => (p.baseCost + p.costStep * level) * stageScale(s);

export function companyPerkStatus(s: GameState, p: CompanyPerkDef): 'maxed' | 'affordable' | 'expensive' | 'locked' {
  const level = companyLevel(s, p.id);
  if (level >= p.maxLevel) return 'maxed';
  if (!companyPerksOpen(s)) return 'locked';
  return s.cash >= companyPerkCost(s, p, level) ? 'affordable' : 'expensive';
}

export function buyCompanyPerk(s: GameState, id: string): { perk: CompanyPerkDef; level: number; cost: number } | null {
  const p = findCompanyPerk(id);
  if (!p || companyPerkStatus(s, p) !== 'affordable') return null;
  const level = companyLevel(s, id);
  const cost = companyPerkCost(s, p, level);
  if (!spend(s, cost)) return null;
  s.company[id] = level + 1;
  return { perk: p, level: level + 1, cost };
}
