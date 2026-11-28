import { PLAN, PLANS, type PlanDef, type PlanId } from './content';
import type { GameState } from './state';

/*
 * The plan for the quarter (after the IPO). One per quarter, picked any time before it closes and not taken back:
 * raise prices to make the number now at the users' expense, pay for a marketing push to grow, or buy back shares so
 * the next rival costs less. Kept apart from corp.ts so the market can read the plan without a circular import.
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

/** Cash a plan costs to pick right now. */
export const planCost = (s: GameState, id: PlanId): number => (id === 'marketing' ? s.corp.cash * PLAN.marketingCash : id === 'buyback' ? s.corp.cash * PLAN.buybackCash : 0);

/** True while a plan can still be picked for this quarter. */
export const canPlan = (s: GameState): boolean => s.corp.ipoAt > 0 && s.corp.plan === null;

/** Picks the plan for the quarter in progress. */
export function pickPlan(s: GameState, id: PlanId): PlanDef | null {
  const def = findPlan(id);
  if (!def || !canPlan(s)) return null;
  const c = s.corp;
  c.cash = Math.max(0, c.cash - planCost(s, id));
  if (id === 'buyback') c.stock *= PLAN.buybackStock;
  c.plan = id;
  s.stats.plans++;
  return def;
}
