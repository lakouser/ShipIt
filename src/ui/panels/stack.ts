import { MASTERY, STACKS, type LanguageId } from '../../core/content';
import { masteryLevel, masteryNext, masteryPerks, masteryTotal, nextMasteryPerk } from '../../core/mastery';
import type { GameState } from '../../core/state';
import { stackUnlocked } from '../../core/stacks';
import { esc } from '../dom';
import { hl } from '../hl';

/** The stack the picker shows as chosen: the one asked for if it's open, otherwise this run's. */
export function pickedStack(s: GameState, want: LanguageId | null): LanguageId {
  const st = STACKS.find((x) => x.id === want);
  return st && stackUnlocked(s, st) ? st.id : s.stack;
}

/**
 * Chips for the language of the next run (a funding round or a major version), with the picked one's rules below.
 * Locked stacks show dashed, with how they unlock.
 */
export function stackPicker(s: GameState, want: LanguageId | null, label: string): string {
  const picked = pickedStack(s, want);
  const def = STACKS.find((x) => x.id === picked)!;
  const chips = STACKS.map((st) => {
    const open = stackUnlocked(s, st);
    if (!open && !s.stacksUsed.includes(st.id) && st.id === 'cob' && !s.corp.ipoAt) return ''; // COBOL stays a secret until the IPO
    const level = masteryLevel(s, st.id);
    return `<button class="pj${open ? '' : ' lk'}" role="radio" data-stack="${st.id}" aria-checked="${st.id === picked}"${open ? '' : ` disabled title="${esc(st.hint ?? '')}"`}>${esc(st.name.toLowerCase())}${level ? ` <small class="ml">${'▮'.repeat(level)}</small>` : ''}${st.id === s.stack ? ' <small>now</small>' : ''}</button>`;
  }).join('');
  const locked = STACKS.filter((st) => !stackUnlocked(s, st) && st.hint && (st.id !== 'cob' || s.corp.ipoAt));
  return `<div class="proj" role="radiogroup" aria-label="${esc(label)}">
    <div class="cm">${esc(label)}</div>
    <div class="pjs">${chips}</div>
    <small>${hl(`${def.blurb.toLowerCase()} · ${def.rules.join(' · ')}`)}</small>
    <small class="cm">${hl(masteryLine(s, picked))}</small>
    ${locked.length ? `<small class="cm">${locked.map((st) => `${esc(st.name.toLowerCase())}: ${esc(st.hint!)}`).join(' · ')}</small>` : ''}
  </div>`;
}

/** What the player knows of a stack, and what it teaches next: "mastery 2/5 · strict mode: x1.1 all output · next in 4 releases: type inference". */
export function masteryLine(s: GameState, id: LanguageId): string {
  const level = masteryLevel(s, id);
  const learned = masteryPerks(s, id).map((p) => `${p.name}: ${p.rule}`);
  const next = masteryNext(s, id);
  const perk = nextMasteryPerk(s, id);
  const coming = next ? `level ${level + 1} in ${next.left} release${next.left === 1 ? '' : 's'}${perk && perk.level === level + 1 ? `: ${perk.name} (${perk.rule})` : ''}` : 'nothing left to learn';
  return [`mastery ${level}/${MASTERY.levels.length}`, ...learned, coming].join(' · ');
}

/** Every stack's mastery in one block, for more/stats: a line per stack the player has shipped in. */
export function masteryHtml(s: GameState): string {
  const known = STACKS.filter((st) => (s.mastery[st.id] ?? 0) > 0);
  if (!known.length) return '';
  const total = masteryTotal(s);
  const rows = known
    .map((st) => {
      const level = masteryLevel(s, st.id);
      const next = masteryNext(s, st.id);
      return `<div class="chk"><span>${esc(st.name.toLowerCase())} <span class="ml">${'▮'.repeat(level)}${'▯'.repeat(MASTERY.levels.length - level)}</span></span><b>${next ? `${s.mastery[st.id]}/${next.at} releases` : 'mastered'}</b></div>`;
    })
    .join('');
  return `<div class="cmd gap"><span><span class="ps">$</span> ls ~/.mastery</span><span class="aside">${hl(`+${Math.round(MASTERY.bonusPerLevel * total * 100)}% output`)}</span></div>${rows}<p class="caveat">${hl(`# every release teaches a little of the language it is written in. each level, in any stack, adds ${Math.round(MASTERY.bonusPerLevel * 100)}% to all output for good, and every level takes more releases than the last. a stack also teaches three things of its own, which apply to runs written in it.`)}</p>`;
}
