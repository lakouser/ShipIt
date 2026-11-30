import { MONEY } from './content';
import type { GameState } from './state';

/*
 * The company's money. Every company starts with the founder's savings (MONEY.startCash); users pay from the first
 * release (see corp.ts), investors at every round (funding.ts), and cash goes on company perks, hires, payroll
 * (payroll.ts), and after the IPO on plans and rivals. What things cost grows with the company: MONEY.stage is the
 * dollar scale for the round it is in.
 */

/** The dollar scale for the round the company is in: perks are priced in it. */
export const stageScale = (s: GameState): number => MONEY.stage[Math.min(Math.max(0, s.round), MONEY.stage.length - 1)];

/** Takes `amount` from the bank if it is there. */
export function spend(s: GameState, amount: number): boolean {
  if (!(amount >= 0) || s.cash < amount) return false;
  s.cash -= amount;
  return true;
}
