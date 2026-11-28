import type { TokenDocumentPF2e } from 'foundry-pf2e';
import {
  outcomeText,
  registerHazardCards,
  registerHazardSource,
  rollText,
  sendCards,
  type HazardSource,
} from '@/shared/hazardCard';
import { DEGREE } from '@/counteract/rules';
import { readCardBase, type CardFlag } from '@/shared/hazardRules';
import { spellAt } from '@/shared/regions';
import type { Hazard, HazardState } from './hazards';
import { CHROMATIC_COLORS, CHROMATIC_HEX, rankOf, specFor, type ChromaticColor } from './specs';
import { casterOfWall, hazardState, hex, localize, spellName, spellOf, type SpellWall } from './wall';

const CARD_FLAG = 'spellWallCard';

/** The card keeps the wall's state as it was sent, so it reads the same after the wall is gone. */
interface WallCard extends CardFlag, HazardState {
  slug: string;
  wall: string | null;
}

function readWallCard(value: unknown): WallCard | null {
  const base = readCardBase(value, () => true);
  const flag = value as Partial<WallCard> | null;
  const spec = specFor(flag?.slug);
  if (!base || !flag || !spec) return null;
  const text = (field: unknown) => (typeof field === 'string' ? field : null);
  return {
    ...base,
    slug: spec.slug,
    wall: text(flag.wall),
    rank: rankOf(spec, flag.rank),
    color: CHROMATIC_COLORS.includes(flag.color as ChromaticColor) ? (flag.color as ChromaticColor) : null,
    penalty: flag.penalty === true,
    choice: text(flag.choice),
    remains: flag.remains === true,
  };
}

function hazardOf(flag: WallCard, check: string): Hazard | null {
  return (
    specFor(flag.slug)
      ?.hazards?.(flag)
      .find((hazard) => hazard.id === check) ?? null
  );
}

export function hazardLabel(hazard: Hazard, color: ChromaticColor | null): string {
  return hazard.text === 'pass' && color ? localize(`colors.${color}`) : localize(`hazard.${hazard.text}.label`);
}

function swatch(slug: string, color: ChromaticColor | null): string {
  return hex(color ? CHROMATIC_HEX[color] : (specFor(slug)?.style.color ?? 0xffffff));
}

function nameOf(flag: { slug: string }): string {
  const spec = specFor(flag.slug);
  return spec ? spellName(spec) : '';
}

const source: HazardSource<WallCard> = {
  flag: CARD_FLAG,
  read: readWallCard,
  row(flag, check) {
    const hazard = hazardOf(flag, check);
    if (!hazard) return null;
    return {
      label: hazardLabel(hazard, flag.color),
      color: swatch(flag.slug, flag.color),
      roll: hazard.roll,
      outcome: hazard.outcome,
    };
  },
  localize,
  spellName: nameOf,
  img: (flag) => specFor(flag.slug)?.img ?? spellAt(flag.spell ?? undefined)?.img ?? 'icons/svg/wall.svg',
  rank: (flag) => flag.rank,
  rollLabel: (flag, view) => localize('hazard.rollLabel', { spell: nameOf(flag), hazard: view.label }),
  effectDescription: (flag, _check, spec) =>
    localize(`effect.${spec.key}.description`, { spell: nameOf(flag), dc: flag.dc ?? '—' }),
};

/** What the creature rolls, and what it takes when that goes against it: a failed save, or a hit. */
export function hazardSummary(hazard: Hazard): { roll: string; result: string } {
  const degree = !hazard.roll ? null : hazard.roll.kind === 'attack' ? DEGREE.success : DEGREE.failure;
  return { roll: rollText(hazard.roll), result: outcomeText(source, hazard.outcome(degree)) };
}

/** One card per target, for the creatures that met this hazard of the wall. */
export async function sendHazard(wall: SpellWall, hazard: Hazard, tokens: TokenDocumentPF2e[]): Promise<void> {
  const caster = casterOfWall(wall);
  const spell = spellOf(wall);
  const name = spellName(wall.spec);
  await sendCards(source, tokens, [hazard.id], {
    base: {
      ...hazardState(wall),
      slug: wall.spec.slug,
      wall: wall.region.uuid ?? null,
      caster: caster?.uuid ?? null,
      spell: spell?.uuid ?? null,
      dc: wall.flag.dc,
    },
    title: name,
    prompt: (target) => localize(`hazard.${hazard.text}.prompt`, { name: target, spell: name }),
    speaker: caster ? ChatMessage.getSpeaker({ actor: caster }) : ChatMessage.getSpeaker({ alias: name }),
  });
}

export function registerWallCards(): void {
  registerHazardSource(source);
  registerHazardCards();
}
