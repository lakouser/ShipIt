import { PAYROLL } from './content';
import { revenueRate } from './corp';
import { devLevel } from './team';
import type { Developer, GameState } from './state';

/*
 * Payroll. Every developer earns a salary for each minute of play, set by their level and the round the company is in
 * (time away pays nobody: the team's away work comes in at the offline rate like everything else). What builds up is
 * paid on release day: every ship, major version and challenge release settles it, so holding a release back saves
 * nothing. Cash never goes below zero: whatever a payday can't cover is owed as back pay, paid the moment cash comes
 * in, and while any is owed the team works at PAYROLL.unpaidStrength.
 */

/** A developer's salary per minute of play at the round the company is in (a co-founder works for equity). */
export function salary(s: GameState, d: Developer): number {
  if (d.cofounder) return 0;
  const base = PAYROLL.perMinute[Math.min(Math.max(0, s.round), PAYROLL.perMinute.length - 1)];
  return base * (1 + PAYROLL.levelStep * devLevel(d)) * (d.trait === 'tenx' ? PAYROLL.tenxMul : 1);
}

/** The whole team's salaries per minute of play. */
export const payrollPerMinute = (s: GameState): number => s.team.reduce((sum, d) => sum + salary(s, d), 0);

/** What hiring someone costs up front: PAYROLL.signingMinutes of their salary. */
export const signingBonus = (s: GameState, d: Developer): number => salary(s, d) * PAYROLL.signingMinutes;

/** Salary builds up over `seconds` of play. */
export function accruePayroll(s: GameState, seconds: number): void {
  if (seconds <= 0 || s.team.length === 0) return;
  s.payroll.accrued += (payrollPerMinute(s) * seconds) / 60;
}

export interface Payday {
  /** What was paid, and what is still owed as back pay. */
  paid: number;
  owed: number;
}

/** Release day: pays what has built up since the last one, and any back pay, as far as the cash goes. */
export function payday(s: GameState): Payday {
  const p = s.payroll;
  const due = p.accrued + p.arrears;
  const paid = Math.min(Math.max(0, s.cash), due);
  s.cash -= paid;
  p.arrears = due - paid < 0.005 ? 0 : due - paid;
  p.accrued = 0;
  return { paid, owed: p.arrears };
}

/** Pays back pay as soon as there is cash for it. Returns true when the last of it was just paid. */
export function payArrears(s: GameState): boolean {
  const p = s.payroll;
  if (p.arrears <= 0 || s.cash <= 0) return false;
  const paid = Math.min(s.cash, p.arrears);
  s.cash -= paid;
  p.arrears -= paid;
  if (p.arrears < 0.005) {
    p.arrears = 0;
    return true;
  }
  return false;
}

/** True while the team is owed back pay (and works at PAYROLL.unpaidStrength). */
export const unpaid = (s: GameState): boolean => s.payroll.arrears > 0;

/** What the team does while unpaid, as a multiplier on its work. */
export const payMorale = (s: GameState): number => (unpaid(s) ? PAYROLL.unpaidStrength : 1);

/** Revenue per minute of play right now. */
export const revenuePerMinute = (s: GameState): number => revenueRate(s) * 60;

/** Minutes of play the cash lasts at the current payroll and revenue (Infinity while revenue covers payroll). */
export function runwayMinutes(s: GameState): number {
  const burn = payrollPerMinute(s) - revenuePerMinute(s);
  if (burn <= 0) return Infinity;
  return Math.max(0, s.cash - s.payroll.accrued - s.payroll.arrears) / burn;
}
