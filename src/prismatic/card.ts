import type { TokenDocumentPF2e } from 'foundry-pf2e';
import { registerHazardCards, registerHazardSource, sendCards, type HazardSource } from '@/shared/hazardCard';
import { NOTHING } from '@/shared/hazardRules';
import { CHECKS, KINDS, isCheckId, outcomeOf, readCardFlag, type CardFlag, type CheckId } from './rules';
import { casterOf, localize, spellImg, spellName, spellOf, warn, wallName, type Wall } from './wall';

export const CARD_FLAG = 'prismaticCard';

const source: HazardSource<CardFlag> = {
  flag: CARD_FLAG,
  read: readCardFlag,
  row(_flag, check) {
    if (!isCheckId(check)) return null;
    const { save, basic, color } = CHECKS[check];
    return {
      label: localize(`layer.${check}`),
      color,
      roll: { kind: 'save', save, basic },
      outcome: (degree) => (degree === null ? NOTHING : outcomeOf(check, degree)),
    };
  },
  localize,
  spellName: (flag) => spellName(flag.kind),
  img: (flag) => spellImg(flag),
  rank: (flag) => KINDS[flag.kind].rank,
  rollLabel: (flag, view) =>
    localize('rollLabel', {
      spell: spellName(flag.kind),
      layer: view.label,
      save: view.roll?.kind === 'save' ? localize(`save.${view.roll.save}`) : '',
    }),
  effectDescription: (flag, check, spec) =>
    localize(`effect.${spec.key}.description`, {
      source: localize(`source.${flag.kind}`),
      layer: localize(`layer.${check}`),
      dc: flag.dc,
    }),
};

export async function sendSaves(wall: Wall, tokens: TokenDocumentPF2e[], checks: CheckId[]): Promise<void> {
  if (wall.dc === null) {
    warn('noDC');
    return;
  }
  const caster = casterOf(wall);
  const spell = spellOf(wall);
  const spellTitle = spellName(wall.kind);
  const light = checks.length === 1 && checks[0] === 'light';
  await sendCards(source, tokens, checks, {
    base: { kind: wall.kind, wall: wall.region.uuid, caster: caster?.uuid ?? null, spell: spell?.uuid ?? null, dc: wall.dc },
    title: light ? localize('card.lightTitle', { spell: spellTitle }) : spellTitle,
    prompt: (name) => localize(`card.${light ? 'lightPrompt' : 'prompt'}.${wall.kind}`, { name }),
    speaker: caster ? ChatMessage.getSpeaker({ actor: caster }) : ChatMessage.getSpeaker({ alias: wallName(wall) }),
  });
}

export function registerCard(): void {
  registerHazardSource(source);
  registerHazardCards();
}
