import type {
  ActorPF2e,
  ChatMessagePF2e,
  HazardPF2e,
  ItemPF2e,
  SpellPF2e,
  SpellcastingEntryPF2e,
} from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import {
  DEGREE,
  anyCounteractCard,
  cardCounteractLevel,
  casterSpellDC,
  counteractReach,
  counteracts,
  effectCounteractDC,
  effectCounteractRank,
  hazardCounteract,
  isCounteractSource,
  isEffectLevelClear,
  isSpellEffect,
  levelBasedDC,
  levelForRank,
  linkedUuids,
  rankForLevel,
  readCounteractCard,
  skillCounteractRank,
  storedCounteractTarget,
  type CardSpeaker,
  type CounteractCard,
  type CounteractFlag,
  type Degree,
  type SourceRef,
  type SpellcastingDC,
} from './rules';

export const FLAG = 'counteract';
export const STORED_TARGET_FLAG = 'counteractTarget';
const NOTE_SELECTOR = 'counteract-check';

export interface SpellSource {
  kind: 'spell';
  key: string;
  entry: SpellcastingEntryPF2e<ActorPF2e>;
  spell: SpellPF2e<ActorPF2e>;
  castRank: number;
  slotId?: number;
  slots: number;
  modifier: number;
  /** Every slot or use is gone, so counteracting with it spends nothing. */
  spent: boolean;
  flagged: boolean;
  counteracts: boolean;
}

export interface SkillSource {
  kind: 'skill' | 'save';
  key: string;
  slug: string;
  label: string;
  modifier: number;
}

/** An item or ability whose text counteracts, or links a spell that does. */
export interface AbilitySource {
  kind: 'ability';
  key: string;
  item: ItemPF2e<ActorPF2e>;
  rank: number;
  /** The counteracting spell the description links, if any. */
  spellName: string | null;
}

export type CounteractSource = SpellSource | SkillSource | AbilitySource;

/** What the roller counteracts with: a listed source, or none for a manual entry, with its rank and modifier. */
export interface Choice {
  source: CounteractSource | null;
  name: string;
  rank: number;
  modifier: number;
}

export interface PickerSession {
  actor: ActorPF2e;
  cardId: string;
  card: CounteractCard;
  targetName: string;
  skillRank: number;
  spells: SpellSource[];
  skills: SkillSource[];
  saves: SkillSource[];
  abilities: AbilitySource[];
}

export interface CounteractRequest {
  requestId: string;
  userId: string;
  cardId: string;
  actorUuid: string;
  source: SourceRef;
  sourceRank: number;
  modifier: number;
}

export interface Approval {
  targetName: string;
  targetRank: number;
  sourceRank: number;
  dc: number;
}

export type Reply = { type: 'approve'; approval: Approval } | { type: 'refuse' } | { type: 'cancel' };

/** The GM's starting values; a null rank or DC leaves the field blank for the GM to fill. */
export interface TargetSuggestion {
  name: string;
  img: string | null;
  /** The card or its effect is gone, so the GM can only refuse. */
  gone: boolean;
  rank: number | null;
  rankBasis: string;
  dc: number | null;
  dcBasis: string;
}

export function localize(key: string, data?: Record<string, string | number>): string {
  const path = `${MODULE_ID}.counteract.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
}

export function warn(key: string, data?: Record<string, string | number>): void {
  ui.notifications.warn(localize(`warn.${key}`, data));
}

/** A GM counteracts as the selected token; a player always as their own character. */
export function rollerActor(): ActorPF2e | null {
  if (!game.user.isGM) return game.user.character ?? null;
  return canvas.tokens?.controlled[0]?.actor ?? game.user.character ?? null;
}

// fromUuidSync hands back a bare index entry for a compendium actor.
function actorAt(uuid: string): ActorPF2e | null {
  const actor = fromUuidSync(uuid, { strict: false });
  return actor instanceof CONFIG.Actor.documentClass ? actor : null;
}

function cardSpeaker(message: ChatMessagePF2e): CardSpeaker | null {
  const originActor = message.flags.pf2e.origin?.actor;
  const actors = [message.actor, originActor ? actorAt(originActor) : null];
  const actor = actors.find((candidate) => candidate?.isOfType('hazard')) ?? message.actor;
  return actor ? { uuid: actor.uuid, type: actor.type } : null;
}

export function readCard(message: ChatMessagePF2e): CounteractCard | null {
  return readCounteractCard(message.flags.pf2e, cardSpeaker(message));
}

/** Any card counteracts: the module reads what it can, and the rest falls back to defaults. */
export function counteractCard(message: ChatMessagePF2e): CounteractCard {
  return readCard(message) ?? anyCounteractCard({ itemUuid: message.item?.uuid, actorUuid: message.actor?.uuid, messageUuid: message.uuid });
}

/** The roller's view of the target: its name only, since the GM sets the rank and DC. */
export function cardTargetName(message: ChatMessagePF2e, card: CounteractCard): string {
  const name =
    card.kind === 'spell' || card.kind === 'card'
      ? (message.item?.name ?? message.actor?.name)
      : fromUuidSync(card.originUuid, { strict: false })?.name;
  return name ?? localize('unknownTarget');
}

// Scroll, wand and trick-magic casts name an entry the actor's list may lack; casterSpellDC
// then falls back to the highest DC.
function spellcastingDCs(actor: ActorPF2e): SpellcastingDC[] {
  return (actor.spellcasting?.contents ?? []).flatMap((entry) =>
    entry.statistic ? [{ id: entry.id, tradition: entry.tradition, dc: entry.statistic.dc.value }] : [],
  );
}

function goneTarget(): TargetSuggestion {
  return { name: localize('unknownTarget'), img: null, gone: true, rank: null, rankBasis: '', dc: null, dcBasis: '' };
}

function spellTarget(message: ChatMessagePF2e, card: Extract<CounteractCard, { kind: 'spell' }>): TargetSuggestion {
  const caster = fromUuidSync<ActorPF2e>(card.actorUuid);
  const dc = caster ? casterSpellDC(spellcastingDCs(caster), { id: card.entryId }) : null;
  const spell = message.item;
  const name = spell?.name ?? localize('unknownSpell');
  return {
    name,
    img: spell?.img ?? null,
    gone: false,
    rank: card.castRank,
    rankBasis: localize('basis.cast', { name, rank: card.castRank }),
    dc,
    dcBasis: localize(dc === null ? 'basis.noCaster' : 'basis.casterDC'),
  };
}

function effectRankBasis({
  level,
  clear,
  fromSpell,
  creatureLevel,
}: {
  level: number | null;
  clear: boolean;
  fromSpell: boolean;
  creatureLevel: number | null;
}): string {
  if (level === null) return localize('basis.creatureLevel', { level: creatureLevel ?? 0 });
  if (!clear) return localize('basis.defaultLevel', { level });
  return localize(fromSpell ? 'basis.spellEffect' : 'basis.effectLevel', { level });
}

type TargetValues = Pick<TargetSuggestion, 'rank' | 'rankBasis' | 'dc' | 'dcBasis'>;

function hazardValues(hazard: HazardPF2e): TargetValues {
  const { level } = hazard;
  const { rank, dc, rankFromText, dcFromText } = hazardCounteract({ disable: hazard.system.details.disable, level });
  const fromText = localize('basis.hazardText');
  return {
    rank,
    rankBasis: rankFromText ? fromText : localize('basis.hazardLevel', { level }),
    dc,
    dcBasis: dcFromText ? fromText : localize('basis.levelDC', { level }),
  };
}

function hazardTarget(message: ChatMessagePF2e, card: Extract<CounteractCard, { kind: 'hazard' }>): TargetSuggestion {
  const hazard = actorAt(card.originUuid);
  if (!hazard?.isOfType('hazard')) return goneTarget();
  const target = { name: hazard.name, img: hazard.img, gone: false };
  const stored = storedCounteractTarget(message.flags[MODULE_ID]?.[STORED_TARGET_FLAG]);
  if (!stored) return { ...target, ...hazardValues(hazard) };
  const basis = localize('basis.cardValues');
  return { ...target, rank: stored.rank, rankBasis: basis, dc: stored.dc, dcBasis: basis };
}

function effectTarget(card: Extract<CounteractCard, { kind: 'effect' }>): TargetSuggestion {
  const effect = fromUuidSync<ItemPF2e>(card.originUuid, { strict: false });
  if (!effect?.isOfType('effect')) return goneTarget();

  const origin = effect.system.context?.origin;
  // `effect.origin` alone falls back to the holder when the context names no actor.
  const originActor = origin?.actor ? effect.origin : null;
  const target = { name: effect.name, img: effect.img, gone: false };
  if (originActor?.isOfType('hazard')) return { ...target, ...hazardValues(originActor) };

  const effectLevel = effect.system.level.value;
  const originItem = origin?.item ? fromUuidSync<ItemPF2e>(origin.item, { strict: false }) : null;
  const originItemType = originItem?.type ?? null;
  const fromSpell =
    effect.system.fromSpell || isSpellEffect({ spellcasting: origin?.spellcasting, originItemType });
  const creature = originActor?.isOfType('creature') ? originActor : null;
  const clear = isEffectLevelClear({ level: effectLevel, fromSpell, originItemType });
  const level = clear || !creature ? effectLevel : null;
  const creatureLevel = creature?.level ?? null;
  const casterDC = originActor
    ? casterSpellDC(spellcastingDCs(originActor), { tradition: origin?.spellcasting?.tradition })
    : null;

  const usesCasterDC = fromSpell && casterDC !== null;
  return {
    ...target,
    rank: effectCounteractRank({ level, fromSpell, creatureLevel }),
    rankBasis: effectRankBasis({ level, clear, fromSpell, creatureLevel }),
    dc: effectCounteractDC({ level, fromSpell, creatureLevel, casterDC }),
    dcBasis: usesCasterDC
      ? localize('basis.casterDC')
      : localize('basis.levelDC', { level: level ?? creatureLevel ?? 0 }),
  };
}

function anyCardTarget(message: ChatMessagePF2e, rollerLevel: number): TargetSuggestion {
  const { item, actor } = message;
  const name = item?.name ?? actor?.name ?? localize('unknownTarget');
  const img = item?.img ?? actor?.img ?? null;

  if (item?.isOfType('spell')) {
    const rank = message.flags.pf2e.origin?.castRank ?? item.rank;
    const casterDC = actor ? casterSpellDC(spellcastingDCs(actor), { id: message.flags.pf2e.casting?.id }) : null;
    const level = levelForRank(rank);
    return {
      name,
      img,
      gone: false,
      rank,
      rankBasis: localize('basis.spellRank', { name, rank }),
      dc: casterDC ?? levelBasedDC(level),
      dcBasis: casterDC === null ? localize('basis.levelDC', { level }) : localize('basis.casterDC'),
    };
  }

  const { level, basis } = cardCounteractLevel({
    itemLevel: item?.isOfType('physical') ? item.level : null,
    creatureLevel: actor?.isOfType('creature') ? actor.level : null,
    fallbackLevel: rollerLevel,
  });
  return {
    name,
    img,
    gone: false,
    rank: rankForLevel(level),
    rankBasis: localize(`basis.${basis}Level`, { level }),
    dc: levelBasedDC(level),
    dcBasis: localize('basis.levelDC', { level }),
  };
}

/** `rollerLevel` stands in for the target's level when the card names no level at all. */
export function suggestTarget(cardId: string, rollerLevel: number): TargetSuggestion {
  const message = game.messages.get(cardId);
  const card = message ? counteractCard(message) : null;
  if (!message || !card) return goneTarget();
  switch (card.kind) {
    case 'spell':
      return spellTarget(message, card);
    case 'effect':
      return effectTarget(card);
    case 'hazard':
      return hazardTarget(message, card);
    case 'card':
      return anyCardTarget(message, rollerLevel);
  }
}

function bySpell(a: SpellSource, b: SpellSource): number {
  return (
    Number(b.flagged) - Number(a.flagged) ||
    Number(b.counteracts) - Number(a.counteracts) ||
    Number(a.spent) - Number(b.spent) ||
    a.spell.name.localeCompare(b.spell.name, game.i18n.lang) ||
    b.castRank - a.castRank
  );
}

/**
 * One source per (entry, spell, rank); prepared copies of it collapse into `slots`. A spell with
 * no slot or use left stays listed as spent: a caster who already cast it can still counteract with it.
 */
export async function spellSources(actor: ActorPF2e): Promise<SpellSource[]> {
  if (!actor.isOfType('character', 'npc')) return [];
  const sources = new Map<string, SpellSource>();
  for (const entry of actor.spellcasting.regular) {
    const { groups } = await entry.getSheetData();
    for (const group of groups) {
      // A spent focus pool or flexible rank marks no slot expended, only the group's uses.
      const exhausted = group.uses?.value === 0;
      group.active.forEach((slot, index) => {
        if (!slot) return;
        const spent = (slot.expended || exhausted) && !slot.spell.atWill;
        const { spell } = slot;
        const castRank = slot.castRank ?? spell.rank;
        const key = `${entry.id}.${spell.id}.${castRank}`;
        const slotId = entry.isPrepared ? index : undefined;
        const known = sources.get(key);
        if (known) {
          if (spent) return;
          if (known.spent) Object.assign(known, { spent: false, slotId, slots: 0 });
          known.slots++;
          return;
        }
        const { counteraction } = spell.system;
        sources.set(key, {
          kind: 'spell',
          key,
          entry,
          spell,
          castRank,
          slotId,
          slots: spent ? 0 : 1,
          modifier: entry.counteraction.check.mod,
          spent,
          flagged: counteraction,
          counteracts: isCounteractSource({ counteraction, description: spell.system.description.value }),
        });
      });
    }
  }
  return [...sources.values()].sort(bySpell);
}

export function skillSources(actor: ActorPF2e): SkillSource[] {
  if (!actor.isOfType('creature')) return [];
  return Object.entries(actor.skills)
    .map(([slug, skill]): SkillSource => ({
      kind: 'skill',
      key: `skill.${slug}`,
      slug,
      label: skill.label,
      modifier: skill.check.mod,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
}

export function saveSources(actor: ActorPF2e): SkillSource[] {
  if (!actor.isOfType('creature')) return [];
  return Object.entries(actor.saves).map(([slug, save]): SkillSource => ({
    kind: 'save',
    key: `save.${slug}`,
    slug,
    label: save.label,
    modifier: save.check.mod,
  }));
}

async function counteractingSpell(uuids: string[]): Promise<SpellPF2e | null> {
  for (const uuid of uuids) {
    const linked = await fromUuid(uuid).catch(() => null);
    if (linked instanceof CONFIG.Item.documentClass && linked.isOfType('spell') && linked.system.counteraction) return linked;
  }
  return null;
}

/** Items and abilities whose description counteracts, or links a counteracting spell such as Truesight. */
export async function abilitySources(actor: ActorPF2e): Promise<AbilitySource[]> {
  const creatureLevel = actor.isOfType('creature') ? actor.level : null;
  const candidates = actor.items.filter((item) => !item.isOfType('spell', 'spellcastingEntry', 'effect', 'condition'));
  const sources = await Promise.all(
    candidates.map(async (item): Promise<AbilitySource | null> => {
      const description = item.system.description.value;
      const spell = await counteractingSpell(linkedUuids(description));
      if (!spell && !isCounteractSource({ description })) return null;
      const { level } = cardCounteractLevel({
        itemLevel: item.isOfType('physical', 'feat') ? item.level : null,
        creatureLevel,
        fallbackLevel: actor.level,
      });
      return { kind: 'ability', key: `ability.${item.id}`, item, rank: rankForLevel(level), spellName: spell?.name ?? null };
    }),
  );
  return sources
    .filter((source) => source !== null)
    .sort((a, b) => a.item.name.localeCompare(b.item.name, game.i18n.lang));
}

export function sourceName(source: CounteractSource): string {
  if (source.kind === 'spell') return source.spell.name;
  if (source.kind === 'ability') return source.item.name;
  return source.label;
}

/** A source's own rank and modifier; an ability states no modifier, so the roller enters one. */
export function sourceDefaults(session: PickerSession, source: CounteractSource): { rank: number; modifier: number | null } {
  switch (source.kind) {
    case 'spell':
      return { rank: source.castRank, modifier: source.modifier };
    case 'ability':
      return { rank: source.rank, modifier: null };
    default:
      return { rank: session.skillRank, modifier: source.modifier };
  }
}

export function sourceRef({ source, name }: Choice): SourceRef {
  if (!source) return { kind: 'manual', name };
  switch (source.kind) {
    case 'spell': {
      const { entry, spell, castRank, slotId, spent } = source;
      return { kind: 'spell', name, entryId: entry.id, spellId: spell.id, castRank, slotId, spent };
    }
    case 'ability':
      return { kind: 'ability', name, itemId: source.item.id };
    default:
      return { kind: source.kind, name, slug: source.slug };
  }
}

export function skillRank(actor: ActorPF2e): number {
  return skillCounteractRank(actor.level);
}

function reachTable(sourceRank: number, rolled: Degree): string {
  const mark = (degree: Degree) => (degree === rolled ? ' class="rolled"' : '');
  const reach = counteractReach(sourceRank);
  const heads = reach.map(({ degree }) => `<th${mark(degree)}>${localize(`reach.${degree}`)}</th>`).join('');
  const cells = reach.map(({ degree, rank }) => `<td${mark(degree)}>${rank ?? '—'}</td>`).join('');
  return (
    `<table class="${MODULE_ID} ${MODULE_ID}-counteract-reach">` +
    `<thead><tr><th>${localize('reach.rank')}</th>${heads}</tr></thead>` +
    `<tbody><tr><td>${sourceRank}</td>${cells}</tr></tbody></table>`
  );
}

// PF2e shows only the note whose outcome matches the rolled degree.
function rollNotes({ sourceRank, targetName, targetRank }: Approval) {
  const target = { target: foundry.utils.escapeHTML(targetName), rank: targetRank };
  const visibility = game.pf2e.settings.metagame.results ? null : ('gm' as const);
  const outcomes = Object.entries(DEGREE) as [keyof typeof DEGREE, Degree][];
  return outcomes.map(([outcome, degree]) => {
    const key = counteracts(degree, sourceRank, targetRank) ? 'note.counteracted' : 'note.notCounteracted';
    return {
      selector: NOTE_SELECTOR,
      text: `<p class="${MODULE_ID}-counteract-result">${localize(key, target)}</p>${reachTable(sourceRank, degree)}`,
      outcome: [outcome],
      visibility,
    };
  });
}

function adjustment(entered: number, own: number) {
  if (entered === own) return [];
  return [
    new game.pf2e.Modifier({
      slug: `${MODULE_ID}-counteract-adjustment`,
      label: localize('adjustment'),
      modifier: entered - own,
      type: 'untyped',
    }),
  ];
}

export async function rollCounteract(session: PickerSession, choice: Choice, approval: Approval): Promise<void> {
  const { actor } = session;
  const { source, modifier } = choice;
  const ref = sourceRef(choice);
  const name = foundry.utils.escapeHTML(approval.targetName);
  const targets = [...game.user.targets].map((token) => token.document.uuid);
  const notes = rollNotes(approval);
  const dc = { value: approval.dc, label: localize('dcLabel', { target: name }) };
  const label = localize('rollLabel', { target: name });
  const callback = async (rolled: { degreeOfSuccess: Degree | null }, _outcome: unknown, message: ChatMessagePF2e) => {
    const degree = rolled.degreeOfSuccess;
    const flag: CounteractFlag = {
      card: session.cardId,
      kind: session.card.kind,
      originUuid: session.card.originUuid,
      source: ref,
      targetRank: approval.targetRank,
      sourceRank: approval.sourceRank,
      dc: approval.dc,
      degree,
      counteracted: degree !== null && counteracts(degree, approval.sourceRank, approval.targetRank),
      targets,
      applied: false,
      undo: [],
    };
    // PF2e stores only the rolled outcome's note, and a reroll shows the stored note matching
    // its new outcome: with all four kept, a reroll that changes the degree still states the result.
    await message.update({ flags: { [MODULE_ID]: { [FLAG]: flag }, pf2e: { context: { notes } } } });
  };
  const common = { dc, label, extraRollNotes: notes, callback };

  if (!source || source.kind === 'ability') {
    const base = new game.pf2e.Modifier({ slug: 'counteract', label: choice.name, modifier, type: 'untyped' });
    const check = new game.pf2e.CheckModifier(label, { modifiers: [base] });
    const item = source?.item ?? null;
    await game.pf2e.Check.roll(
      check,
      { actor, item, type: 'check', title: label, dc, notes, options: new Set(['action:counteract']) },
      null,
      callback,
    );
    return;
  }

  if (source.kind !== 'spell') {
    await actor.getStatistic(source.slug)?.check.roll({
      ...common,
      modifiers: adjustment(modifier, source.modifier),
      extraRollOptions: ['action:counteract'],
    });
    return;
  }

  const { entry, spell, castRank, slotId } = source;
  const pays = !spell.atWill && !source.spent;
  if (pays && !(await entry.consume(spell, castRank, slotId))) return;
  const cast = spell.loadVariant({ castRank }) ?? spell;
  const traits = new Set<string>(cast.system.traits.value);
  if (entry.tradition) traits.add(entry.tradition);
  const roll = await entry.counteraction.check.roll({
    ...common,
    modifiers: adjustment(modifier, source.modifier),
    traits: [...traits],
    extraRollOptions: cast.getRollOptions('item').filter((option) => option.startsWith('item:')),
  });
  if (!roll && pays) warn('paidNoRoll', { spell: spell.name });
}
