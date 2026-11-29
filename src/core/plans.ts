import { PLAN, PLANS, type PlanDef, type PlanId } from './content';
import type { GameState } from './state';

/*
 * The plan for the quarter (after the IPO). One per quarter, picked any time before it closes and not taken back:
 * raise prices to make the number now at the users' expense, pay for a marketing push to grow, or buy back shares so
 * the next rival costs less. Kept apart from corp.ts so the market can read the plan without a circular import (what
 * a plan costs, and picking one, live in corp.ts: the price reads the run rate).
 */

export const findPlan = (id: PlanId): PlanDef | undefined => PLANS.find((p) => p.id === id);

/** The plan in force this quarter, if any. */
export const planOf = (s: GameState): PlanId | null => (s.corp.ipoAt > 0 ? s.corp.plan : null);

/** Revenue per user under this quarter's plan. */
export const planRevenue = (s: GameState): number => (planOf(s) === 'pricing' ? PLAN.pricingRevenue : 1);

/** How fast users drift under this quarter's plan. */
export const planChurn = (s: GameState): number => (planOf(s) === 'pricing' ? PLAN.pricingChurn : 1);

/** New users a release brings under this quarter's plan. */
export const planUsers = (s: GameState): number => (planOf(s) === 'pricing' ? PLAN.pricingUsers : planOf(s) === 'marketing' ? PLAN.marketingUsers : 1);

/** The share of cash (and, at least, of a quarter's revenue) a plan costs: none for a price rise. */
export const planShare = (id: PlanId): number => (id === 'marketing' ? PLAN.marketingCash : id === 'buyback' ? PLAN.buybackCash : 0);

/** True while a plan can still be picked for this quarter. */
export const canPlan = (s: GameState): boolean => s.corp.ipoAt > 0 && s.corp.plan === null;
