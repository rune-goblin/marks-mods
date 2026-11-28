import type { ActorPF2e, ChatMessagePF2e, ItemSourcePF2e, SpellPF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { DEGREE, asDegree, type Degree } from '@/counteract/rules';
import {
  appliedBefore,
  applicableRows,
  conditionUuid,
  damageFormula,
  degreeFromOutcome,
  degreeKey,
  isApplied,
  needsApply,
  readMarker,
  rowMarker,
  unrolledRows,
  type CardFlag,
  type CardRow,
  type EffectSpec,
  type Outcome,
  type RollSpec,
} from './hazardRules';
import { spellAt } from './regions';

export interface RowView {
  label: string;
  /** A CSS colour for the row's swatch. */
  color: string;
  roll: RollSpec | null;
  outcome(degree: Degree | null): Outcome;
}

/** A spell whose effects reach creatures through this card: Prismatic Wall, or a spell wall. */
export interface HazardSource<F extends CardFlag = CardFlag> {
  /** The message flag that holds this source's cards. */
  flag: string;
  read(value: unknown): F | null;
  row(flag: F, check: string): RowView | null;
  /** The source's own text: its `effect.<key>` and `outcome.<key>` entries. */
  localize(key: string, data?: Record<string, string | number>): string;
  spellName(flag: F): string;
  img(flag: F): string;
  /** The rank the spell was cast at, as the level of the effects it leaves. */
  rank(flag: F): number;
  rollLabel(flag: F, view: RowView): string;
  effectDescription(flag: F, check: string, spec: EffectSpec): string;
}

const CHANNEL = `module.${MODULE_ID}`;
const ROWS = `${MODULE_ID}-hazard-rows`;
/** Cards from before the save card was shared. */
const LEGACY_ROWS = `${MODULE_ID}-prismatic-rows`;

type ApplyRequest = { type: 'hazard-apply'; messageId: string; rows: number[] };

const sources: HazardSource[] = [];

export function registerHazardSource<F extends CardFlag>(source: HazardSource<F>): void {
  sources.push(source as unknown as HazardSource);
}

function t(key: string, data?: Record<string, string | number>): string {
  const path = `${MODULE_ID}.hazard.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
}

function warn(key: string, data?: Record<string, string | number>): void {
  ui.notifications.warn(t(`warn.${key}`, data));
}

interface Card {
  source: HazardSource;
  flag: CardFlag;
}

function cardOf(message: ChatMessagePF2e | undefined): Card | null {
  if (!message) return null;
  for (const source of sources) {
    const flag = source.read(message.flags[MODULE_ID]?.[source.flag]);
    if (flag) return { source, flag };
  }
  return null;
}

function actorAt(uuid: string | null): ActorPF2e | null {
  const actor = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  return actor instanceof CONFIG.Actor.documentClass ? (actor as ActorPF2e) : null;
}

function tokenAt(uuid: string): TokenDocumentPF2e | null {
  const token = fromUuidSync(uuid, { strict: false });
  return token instanceof CONFIG.Token.documentClass ? (token as TokenDocumentPF2e) : null;
}

function spellOf(flag: CardFlag): SpellPF2e<ActorPF2e> | null {
  return spellAt(flag.spell ?? undefined);
}

function escape(text: string): string {
  return foundry.utils.escapeHTML(text);
}

function resultOf(card: Card, row: CardRow): Outcome | null {
  const view = card.source.row(card.flag, row.check);
  if (!view) return null;
  if (!view.roll) return view.outcome(null);
  return row.degree === null ? null : view.outcome(row.degree);
}

function rolls(card: Card) {
  return (row: CardRow) => !!card.source.row(card.flag, row.check)?.roll;
}

export interface SendOptions<F extends CardFlag> {
  /** Everything on the card but the creature and its rows. */
  base: Omit<F, 'key' | 'token' | 'actor' | 'rows'>;
  title: string;
  prompt(name: string): string;
  speaker: object;
}

/** One card per creature, with a row for each check it faces. */
export async function sendCards<F extends CardFlag>(
  source: HazardSource<F>,
  tokens: TokenDocumentPF2e[],
  checks: string[],
  options: SendOptions<F>,
): Promise<void> {
  for (const token of tokens) {
    const actor = token.actor;
    if (!actor) continue;
    const flag = {
      ...options.base,
      key: foundry.utils.randomID().toLowerCase(),
      token: token.uuid,
      actor: actor.uuid,
      rows: checks.map((check) => ({ check, degree: null, roll: null, rerolled: false, applied: null, appliedRoll: null })),
    } as unknown as F;
    const dc = flag.dc ? `<p class="dc" data-visibility="gm">${t('card.dc', { dc: flag.dc })}</p>` : '';
    const content = `
      <div class="pf2e chat-card ${MODULE_ID} ${MODULE_ID}-hazard-card">
        <header class="card-header flexrow">
          <img src="${escape(source.img(flag))}" alt="" />
          <h3>${escape(options.title)}</h3>
        </header>
        <div class="card-content">
          <p class="prompt">${options.prompt(escape(token.name))}</p>
          ${dc}
          <div class="${ROWS}"></div>
        </div>
      </div>`;
    await ChatMessage.create({ speaker: options.speaker, content, flags: { [MODULE_ID]: { [source.flag]: flag } } });
  }
}

export function rollText(roll: RollSpec | null): string {
  if (!roll) return t('roll.none');
  if (roll.kind === 'attack') return t('roll.attack');
  return t(roll.basic ? 'roll.basic' : 'roll.plain', { save: t(`save.${roll.save}`) });
}

function effectLabel(source: Pick<HazardSource, 'localize'>, effect: EffectSpec): string {
  return source.localize(`effect.${effect.key}.label`);
}

export function damageText(result: Outcome): string | null {
  if (!result.damage?.length || result.multiplier <= 0) return null;
  const parts = result.damage.map(({ formula, type }) => `${formula} ${t(`damage.${type}`)}`).join(t('damage.and'));
  const damage = t('outcome.damage', { damage: parts });
  if (result.multiplier === 0.5) return t('outcome.half', { damage });
  if (result.multiplier === 2) return t('outcome.double', { damage });
  return damage;
}

export function outcomeText(source: Pick<HazardSource, 'localize'>, result: Outcome): string {
  const parts = [
    damageText(result),
    ...result.conditions.map(({ slug, value }) =>
      t(value === null ? 'outcome.condition' : 'outcome.conditionValue', {
        condition: t(`condition.${slug}`),
        value: value ?? 0,
      }),
    ),
    ...result.effects.map((effect) => effectLabel(source, effect)),
    result.manual ? source.localize(`outcome.${result.manual}`) : null,
  ].filter((part): part is string => !!part);
  return parts.length ? parts.join(' · ') : t('outcome.none');
}

function degreeLabel(degree: Degree, attack: boolean): string {
  return game.i18n.localize(`PF2E.Check.Result.Degree.${attack ? 'Attack' : 'Check'}.${degreeKey(degree)}`);
}

function icon(name: string, tooltip?: string): HTMLElement {
  const glyph = document.createElement('i');
  glyph.className = `fa-solid ${name}`;
  if (tooltip) {
    glyph.dataset.tooltip = tooltip;
    glyph.setAttribute('aria-label', tooltip);
  } else {
    glyph.inert = true;
  }
  return glyph;
}

function button(
  label: string,
  glyph: string,
  className: string,
  onClick: (event: MouseEvent) => Promise<void>,
): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.append(icon(glyph), label);
  element.addEventListener('click', async (event) => {
    element.disabled = true;
    try {
      await onClick(event);
    } finally {
      element.disabled = false;
    }
  });
  return element;
}

/** Who rolls a row: the creature's owner saves, and the caster's owner attacks. */
function roller(card: Card, view: RowView): ActorPF2e | null {
  return view.roll?.kind === 'attack' ? actorAt(card.flag.caster) : actorAt(card.flag.actor);
}

function mayRoll(card: Card, view: RowView): boolean {
  if (view.roll?.kind === 'attack') return game.user.isGM || !!roller(card, view)?.isOwner;
  return !!actorAt(card.flag.actor)?.isOwner;
}

/** The creature's owner applies what it suffers, and the caster's owner what their attack dealt. */
function mayApply(card: Card, view: RowView | null, userId = game.user.id): boolean {
  return owns(userId, actorAt(card.flag.actor)) || (view?.roll?.kind === 'attack' && owns(userId, actorAt(card.flag.caster)));
}

function rowElement(message: ChatMessagePF2e, card: Card, index: number): HTMLElement | null {
  const { source, flag } = card;
  const row = flag.rows[index];
  const view = source.row(flag, row.check);
  if (!view) return null;
  const attack = view.roll?.kind === 'attack';
  const element = document.createElement('div');
  element.className = 'row';
  element.style.setProperty('--layer', view.color);

  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  const text = document.createElement('div');
  text.className = 'text';
  const name = document.createElement('strong');
  name.textContent = view.label;
  const save = document.createElement('span');
  save.className = 'save';
  save.textContent = rollText(view.roll);
  const heading = document.createElement('div');
  heading.className = 'heading';
  heading.append(name, save);
  text.append(heading);

  const result = resultOf(card, row);
  if (result) {
    const line = document.createElement('div');
    line.className = row.degree === null ? 'result' : `result degree-${row.degree}`;
    if (row.degree !== null) {
      const degree = document.createElement('span');
      degree.className = 'degree';
      degree.textContent = degreeLabel(row.degree, attack);
      if (row.rerolled) degree.prepend(icon('fa-rotate', t('card.rerolled')));
      line.append(degree, ' ');
    }
    line.append(outcomeText(source, result));
    text.append(line);
    const before = appliedBefore(row);
    if (before !== null) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = t('card.appliedBefore', { degree: degreeLabel(before, attack) });
      text.append(note);
    }
  }
  element.append(swatch, text);

  if (!result) {
    if (mayRoll(card, view)) {
      const label = attack ? t('card.attack') : t('card.roll');
      element.append(button(label, 'fa-dice-d20', 'roll', (event) => rollRows(message.id, [index], event)));
    }
  } else if (isApplied(row)) {
    const done = button(t('card.applied'), 'fa-check', 'apply done', async () => {});
    done.disabled = true;
    element.append(done);
  } else if (mayApply(card, view) && needsApply(row, result)) {
    element.append(button(t('card.apply'), 'fa-wand-magic-sparkles', 'apply', () => requestApply(message.id, [index])));
  }
  return element;
}

function onRender(message: ChatMessagePF2e, html: HTMLElement): void {
  const card = cardOf(message);
  const container = html.querySelector(`.${ROWS}, .${LEGACY_ROWS}`);
  if (!card || !container) return;
  container.replaceChildren(...card.flag.rows.flatMap((_row, index) => rowElement(message, card, index) ?? []));

  const unrolled = unrolledRows(card.flag.rows, rolls(card)).filter((index) => {
    const view = card.source.row(card.flag, card.flag.rows[index].check);
    return !!view && mayRoll(card, view);
  });
  const applicable = applicableRows(card.flag.rows, (row) => resultOf(card, row)).filter((index) =>
    mayApply(card, card.source.row(card.flag, card.flag.rows[index].check)),
  );
  if (card.flag.rows.length < 2 || (unrolled.length < 2 && applicable.length < 2)) return;
  const actions = document.createElement('div');
  actions.className = 'actions';
  if (unrolled.length > 1) {
    actions.append(button(t('card.rollAll'), 'fa-dice', 'roll', (event) => rollRows(message.id, unrolled, event)));
  }
  if (applicable.length > 1) {
    actions.append(button(t('card.applyAll'), 'fa-wand-magic-sparkles', 'apply', () => requestApply(message.id, applicable)));
  }
  container.append(actions);
}

/** The caster's spell attack: the spell's own spellcasting, or the caster's first with a statistic. */
function attackStatistic(flag: CardFlag): { roll(args: object): Promise<unknown> } | null {
  const spell = spellOf(flag);
  const own = spell?.spellcasting?.statistic?.check;
  if (own) return own as never;
  const caster = actorAt(flag.caster) as
    (ActorPF2e & { spellcasting?: Iterable<{ statistic?: { check: unknown } | null }> }) | null;
  for (const entry of caster?.spellcasting ?? []) if (entry.statistic) return entry.statistic.check as never;
  return null;
}

/** Each roll is its own PF2e roll and message; the active GM records the result on the card. */
async function rollRows(messageId: string, rows: number[], event: MouseEvent): Promise<void> {
  if (!game.users.activeGM) {
    warn('noGM');
    return;
  }
  const card = cardOf(game.messages.get(messageId));
  const target = card ? actorAt(card.flag.actor) : null;
  if (!card || !target) {
    warn('targetGone');
    return;
  }
  const { source, flag } = card;
  const token = tokenAt(flag.token);
  const caster = actorAt(flag.caster);
  const spell = spellOf(flag);
  const many = rows.length > 1;
  for (const index of rows) {
    const row = flag.rows[index];
    const view = row ? source.row(flag, row.check) : null;
    if (!row || !view?.roll || row.degree !== null) continue;
    const common = {
      // PF2e reads the click's modifier keys from `event`, which the parameter type leaves out.
      ...({ event: many ? undefined : event } as object),
      label: source.rollLabel(flag, view),
      item: spell,
      extraRollOptions: [rowMarker(flag.key, index)],
      skipDialog: many,
    };
    let rolled: unknown;
    if (view.roll.kind === 'attack') {
      const statistic = attackStatistic(flag);
      if (!statistic) {
        warn('noAttack');
        return;
      }
      rolled = await statistic.roll({ ...common, target, dc: { slug: 'ac' } });
    } else {
      if (flag.dc === null) {
        warn('noDC');
        return;
      }
      const statistic = target.getStatistic(view.roll.save);
      if (!statistic) {
        warn('noSave', { name: target.name });
        return;
      }
      const penalty = view.roll.penalty
        ? [
            new game.pf2e.Modifier({
              slug: `${MODULE_ID}-penalty`,
              label: source.spellName(flag),
              modifier: view.roll.penalty,
              type: 'circumstance',
            }),
          ]
        : [];
      rolled = await statistic.roll({
        ...common,
        dc: { value: flag.dc },
        token,
        origin: caster,
        modifiers: penalty,
        traits: spell ? undefined : ['magical'],
      });
    }
    if (!rolled) return;
  }
}

function findCard(key: string): ChatMessagePF2e | null {
  const messages = game.messages.contents as ChatMessagePF2e[];
  for (let index = messages.length - 1; index >= 0; index--) {
    if (cardOf(messages[index])?.flag.key === key) return messages[index];
  }
  return null;
}

// Rolls and applies land close together; each card's writes run one at a time so none overwrite another.
const queues = new Map<string, Promise<void>>();

function serialize(messageId: string, task: () => Promise<void>): Promise<void> {
  const next = (queues.get(messageId) ?? Promise.resolve()).then(task, task);
  queues.set(messageId, next);
  void next.finally(() => {
    if (queues.get(messageId) === next) queues.delete(messageId);
  });
  return next;
}

function owns(userId: string, actor: ActorPF2e | null): boolean {
  const user = game.users.get(userId);
  return !!user && (user.isGM || (!!actor && actor.testUserPermission(user, 'OWNER')));
}

function updateRows(message: ChatMessagePF2e, card: Card, rows: CardRow[]): Promise<unknown> {
  return message.update({ flags: { [MODULE_ID]: { [card.source.flag]: { rows } } } });
}

function onRollMessage(message: ChatMessagePF2e): void {
  if (!game.users.activeGM?.isSelf) return;
  const context = message.flags.pf2e?.context;
  const marker = readMarker(context && 'options' in context ? context.options : null);
  if (!marker) return;
  const found = findCard(marker.key);
  if (!found) return;

  const roll = message.rolls[0] as { degreeOfSuccess?: unknown } | undefined;
  const outcome = context && 'outcome' in context ? context.outcome : null;
  const rerolled = !!context && 'isReroll' in context && context.isReroll === true;
  const degree = asDegree(roll?.degreeOfSuccess) ?? degreeFromOutcome(outcome);
  if (degree === null) return;

  void serialize(found.id, async () => {
    const card = cardOf(found);
    const row = card?.flag.rows[marker.row];
    const view = card && row ? card.source.row(card.flag, row.check) : null;
    const expected = card && view ? roller(card, view) : null;
    if (!card || !view || !expected || message.actor?.uuid !== expected.uuid || !owns(message.author?.id ?? '', expected)) return;
    const rows = card.flag.rows.map((existing, index) =>
      index === marker.row ? { ...existing, degree, roll: message.id, rerolled: existing.rerolled || rerolled } : existing,
    );
    await updateRows(found, card, rows);
  });
}

function damageRollClass(): (new (formula: string) => Roll) | null {
  const found = CONFIG.Dice.rolls.find((roll) => roll.name === 'DamageRoll');
  return (found as unknown as new (formula: string) => Roll) ?? null;
}

function effectSource(card: Card, check: string, spec: EffectSpec, actor: ActorPF2e): ItemSourcePF2e {
  const { source, flag } = card;
  const { condition, duration } = spec;
  const grant = condition
    ? {
        key: 'GrantItem',
        uuid: conditionUuid(condition.slug),
        ...(condition.value === null
          ? {}
          : { alterations: [{ mode: 'override', property: 'badge-value', value: condition.value }] }),
      }
    : null;
  const context = flag.caster
    ? {
        origin: { actor: flag.caster, token: null, item: flag.spell, spellcasting: null, rollOptions: [] },
        target: { actor: actor.uuid, token: flag.token },
        roll: null,
      }
    : null;
  return {
    type: 'effect',
    name: source.localize(`effect.${spec.key}.name`, { spell: source.spellName(flag) }),
    img: condition ? `systems/pf2e/icons/conditions/${condition.slug}.webp` : source.img(flag),
    system: {
      description: { value: `<p>${source.effectDescription(flag, check, spec)}</p>` },
      duration: { ...duration, sustained: false },
      level: { value: source.rank(flag) },
      tokenIcon: { show: true },
      rules: grant ? [grant] : [],
      context,
      fromSpell: true,
    },
    flags: { [MODULE_ID]: { hazardEffect: check } },
  } as unknown as ItemSourcePF2e;
}

async function applyOutcome(card: Card, row: CardRow, result: Outcome, actor: ActorPF2e): Promise<void> {
  const token = tokenAt(card.flag.token);
  if (result.damage?.length && result.multiplier > 0 && token) {
    const DamageRoll = damageRollClass();
    if (!DamageRoll) throw new Error(`${MODULE_ID} | PF2e's DamageRoll is missing from CONFIG.Dice.rolls`);
    const rolled = (await new DamageRoll(damageFormula(result.damage)).evaluate()) as Roll & {
      alter(multiplier: number, addend: number): Roll;
    };
    // PF2e's own half and double damage buttons alter the roll the same way.
    const damage = result.multiplier === 1 ? rolled : rolled.alter(result.multiplier, 0);
    await actor.applyDamage({
      damage: damage as never,
      token,
      item: spellOf(card.flag),
      outcome: row.degree === null ? null : degreeKey(row.degree),
    });
  }
  const effects: ItemSourcePF2e[] = result.effects.map((spec) => effectSource(card, row.check, spec, actor));
  for (const { slug, value } of result.conditions) {
    const condition = game.pf2e.ConditionManager.getCondition(slug).toObject();
    if (value !== null) condition.system.value.value = value;
    effects.push(condition);
  }
  if (effects.length) await actor.createEmbeddedDocuments('Item', effects);
}

async function applyRows(messageId: string, indexes: number[], userId: string): Promise<void> {
  const message = game.messages.get(messageId) as ChatMessagePF2e | undefined;
  const card = cardOf(message);
  const actor = card ? actorAt(card.flag.actor) : null;
  if (!message || !card) return;
  if (!actor) {
    warn('targetGone');
    return;
  }
  const rows = [...card.flag.rows];
  for (const index of indexes) {
    const row = rows[index];
    const result = row ? resultOf(card, row) : null;
    if (!row || !result || !needsApply(row, result) || !mayApply(card, card.source.row(card.flag, row.check), userId)) continue;
    await applyOutcome(card, row, result, actor);
    rows[index] = { ...row, applied: row.degree ?? DEGREE.failure, appliedRoll: row.roll };
    // Recording each row as it lands keeps a failure partway from reapplying the earlier rows.
    await updateRows(message, card, rows);
  }
}

async function requestApply(messageId: string, rows: number[]): Promise<void> {
  if (game.user.isGM) {
    await serialize(messageId, () => applyRows(messageId, rows, game.user.id));
    return;
  }
  const gm = game.users.activeGM;
  if (!gm) {
    warn('noGM');
    return;
  }
  const request: ApplyRequest = { type: 'hazard-apply', messageId, rows };
  game.socket.emit(CHANNEL, request, { recipients: [gm.id] });
}

function onSocket(message: { type?: string } & Partial<ApplyRequest>, senderId: string): void {
  if (message.type !== 'hazard-apply' || !game.users.activeGM?.isSelf) return;
  const { messageId, rows } = message;
  if (typeof messageId !== 'string' || !Array.isArray(rows)) return;
  const indexes = rows.filter((row): row is number => Number.isInteger(row));
  void serialize(messageId, () => applyRows(messageId, indexes, senderId));
}

let registered = false;

export function registerHazardCards(): void {
  if (registered) return;
  registered = true;
  Hooks.on('renderChatMessageHTML', onRender);
  Hooks.on('createChatMessage', onRollMessage);
  Hooks.once('ready', () => {
    game.socket.on(CHANNEL, onSocket);
  });
}
