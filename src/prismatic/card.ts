import type { ActorPF2e, ChatMessagePF2e, ItemSourcePF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { asDegree, type Degree } from '@/counteract/rules';
import {
  CHECKS,
  KINDS,
  applicableRows,
  conditionUuid,
  degreeFromOutcome,
  degreeKey,
  appliedBefore,
  isApplied,
  needsApply,
  outcomeOf,
  readCardFlag,
  readMarker,
  saveMarker,
  unrolledRows,
  type CardFlag,
  type CheckId,
  type EffectSpec,
  type Outcome,
} from './rules';
import { casterOf, localize, spellImg, spellName, spellOf, warn, wallName, type Wall } from './wall';

export const CARD_FLAG = 'prismaticCard';
const CHANNEL = `module.${MODULE_ID}`;

type ApplyRequest = { type: 'prismatic-apply'; messageId: string; rows: number[] };

function cardOf(message: ChatMessagePF2e | undefined): CardFlag | null {
  return message ? readCardFlag(message.flags[MODULE_ID]?.[CARD_FLAG]) : null;
}

function actorAt(uuid: string): ActorPF2e | null {
  const actor = fromUuidSync(uuid, { strict: false });
  return actor instanceof CONFIG.Actor.documentClass ? (actor as ActorPF2e) : null;
}

function tokenAt(uuid: string): TokenDocumentPF2e | null {
  const token = fromUuidSync(uuid, { strict: false });
  return token instanceof CONFIG.Token.documentClass ? (token as TokenDocumentPF2e) : null;
}

function escape(text: string): string {
  return foundry.utils.escapeHTML(text);
}

export async function sendSaves(wall: Wall, tokens: TokenDocumentPF2e[], checks: CheckId[]): Promise<void> {
  if (wall.dc === null) {
    warn('noDC');
    return;
  }
  const caster = casterOf(wall);
  const spell = spellOf(wall);
  const spellTitle = spellName(wall.kind);
  const light = checks.length === 1 && checks[0] === 'light';
  const title = light ? localize('card.lightTitle', { spell: spellTitle }) : spellTitle;
  for (const token of tokens) {
    const actor = token.actor;
    if (!actor) continue;
    const name = escape(token.name);
    const flag: CardFlag = {
      key: foundry.utils.randomID().toLowerCase(),
      kind: wall.kind,
      wall: wall.region.uuid,
      caster: caster?.uuid ?? null,
      spell: spell?.uuid ?? null,
      token: token.uuid,
      actor: actor.uuid,
      dc: wall.dc,
      rows: checks.map((check) => ({ check, degree: null, roll: null, rerolled: false, applied: null, appliedRoll: null })),
    };
    const prompt = localize(`card.${light ? 'lightPrompt' : 'prompt'}.${wall.kind}`, { name });
    const content = `
      <div class="pf2e chat-card ${MODULE_ID} ${MODULE_ID}-prismatic-card">
        <header class="card-header flexrow">
          <img src="${escape(spellImg(wall))}" alt="" />
          <h3>${escape(title)}</h3>
        </header>
        <div class="card-content">
          <p class="prompt">${prompt}</p>
          <p class="dc" data-visibility="gm">${localize('card.dc', { dc: wall.dc })}</p>
          <div class="${MODULE_ID}-prismatic-rows"></div>
        </div>
      </div>`;
    await ChatMessage.create({
      speaker: caster ? ChatMessage.getSpeaker({ actor: caster }) : ChatMessage.getSpeaker({ alias: wallName(wall) }),
      content,
      flags: { [MODULE_ID]: { [CARD_FLAG]: flag } },
    });
  }
}

function saveLabel(check: CheckId): string {
  const { save, basic } = CHECKS[check];
  return localize(basic ? 'save.basic' : 'save.plain', { save: localize(`save.${save}`) });
}

function effectLabel(effect: EffectSpec): string {
  return localize(`effect.${effect.key}.label`);
}

export function outcomeText(check: CheckId, degree: Degree): string {
  const result = outcomeOf(check, degree);
  const parts = [
    result.damage ? localize('outcome.damage', { amount: result.damage.amount, type: localize(`damage.${result.damage.type}`) }) : null,
    ...result.conditions.map(({ slug, value }) =>
      localize(value === null ? 'outcome.condition' : 'outcome.conditionValue', {
        condition: localize(`condition.${slug}`),
        value: value ?? 0,
      }),
    ),
    ...result.effects.map(effectLabel),
    result.manual ? localize('outcome.planeShift') : null,
  ].filter((part): part is string => !!part);
  return parts.length ? parts.join(' · ') : localize('outcome.none');
}

function degreeLabel(degree: Degree): string {
  return game.i18n.localize(`PF2E.Check.Result.Degree.Check.${degreeKey(degree)}`);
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

function button(label: string, glyph: string, className: string, onClick: (event: MouseEvent) => Promise<void>): HTMLButtonElement {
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

function rowElement(message: ChatMessagePF2e, flag: CardFlag, index: number, canAct: boolean): HTMLElement {
  const row = flag.rows[index];
  const check = CHECKS[row.check];
  const element = document.createElement('div');
  element.className = 'row';
  element.style.setProperty('--layer', check.color);

  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  const text = document.createElement('div');
  text.className = 'text';
  const name = document.createElement('strong');
  name.textContent = localize(`layer.${row.check}`);
  const save = document.createElement('span');
  save.className = 'save';
  save.textContent = saveLabel(row.check);
  const heading = document.createElement('div');
  heading.className = 'heading';
  heading.append(name, save);
  text.append(heading);

  if (row.degree !== null) {
    const result = document.createElement('div');
    result.className = `result degree-${row.degree}`;
    const degree = document.createElement('span');
    degree.className = 'degree';
    degree.textContent = degreeLabel(row.degree);
    if (row.rerolled) degree.prepend(icon('fa-rotate', localize('card.rerolled')));
    result.append(degree, ` ${outcomeText(row.check, row.degree)}`);
    text.append(result);
    const before = appliedBefore(row);
    if (before !== null) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = localize('card.appliedBefore', { degree: degreeLabel(before) });
      text.append(note);
    }
  }
  element.append(swatch, text);

  if (row.degree === null) {
    if (canAct) element.append(button(localize('card.roll'), 'fa-dice-d20', 'roll', (event) => rollSaves(message.id, [index], event)));
  } else if (isApplied(row)) {
    const done = button(localize('card.applied'), 'fa-check', 'apply done', async () => {});
    done.disabled = true;
    element.append(done);
  } else if (canAct && needsApply(row)) {
    element.append(button(localize('card.apply'), 'fa-wand-magic-sparkles', 'apply', () => requestApply(message.id, [index])));
  }
  return element;
}

function onRender(message: ChatMessagePF2e, html: HTMLElement): void {
  const flag = cardOf(message);
  const container = html.querySelector(`.${MODULE_ID}-prismatic-rows`);
  if (!flag || !container) return;
  const actor = actorAt(flag.actor);
  const canAct = !!actor?.isOwner;
  container.replaceChildren(...flag.rows.map((_row, index) => rowElement(message, flag, index, canAct)));

  const unrolled = unrolledRows(flag.rows);
  const applicable = applicableRows(flag.rows);
  if (!canAct || flag.rows.length < 2 || (unrolled.length < 2 && applicable.length < 2)) return;
  const actions = document.createElement('div');
  actions.className = 'actions';
  if (unrolled.length > 1) {
    actions.append(button(localize('card.rollAll'), 'fa-dice', 'roll', (event) => rollSaves(message.id, unrolled, event)));
  }
  if (applicable.length > 1) {
    actions.append(button(localize('card.applyAll'), 'fa-wand-magic-sparkles', 'apply', () => requestApply(message.id, applicable)));
  }
  container.append(actions);
}

/** Each save is its own PF2e roll and message; the active GM records the result on the card. */
async function rollSaves(messageId: string, rows: number[], event: MouseEvent): Promise<void> {
  if (!game.users.activeGM) {
    warn('noGM');
    return;
  }
  const flag = cardOf(game.messages.get(messageId));
  const actor = flag ? actorAt(flag.actor) : null;
  if (!flag || !actor) {
    warn('targetGone');
    return;
  }
  const token = tokenAt(flag.token);
  const caster = flag.caster ? actorAt(flag.caster) : null;
  const spell = spellOf(flag);
  const many = rows.length > 1;
  for (const index of rows) {
    const row = flag.rows[index];
    if (!row || row.degree !== null) continue;
    const check = CHECKS[row.check];
    const statistic = actor.getStatistic(check.save);
    if (!statistic) {
      warn('noSave', { name: actor.name });
      return;
    }
    const rolled = await statistic.roll({
      // PF2e reads the click's modifier keys from `event`, which the parameter type leaves out.
      ...({ event: many ? undefined : event } as object),
      dc: { value: flag.dc },
      label: localize('rollLabel', {
        spell: spellName(flag.kind),
        layer: localize(`layer.${row.check}`),
        save: localize(`save.${check.save}`),
      }),
      token,
      origin: caster,
      item: spell,
      traits: spell ? undefined : ['magical'],
      extraRollOptions: [saveMarker(flag.key, index)],
      skipDialog: many,
    });
    if (!rolled) return;
  }
}

function findCard(key: string): ChatMessagePF2e | null {
  const messages = game.messages.contents as ChatMessagePF2e[];
  for (let index = messages.length - 1; index >= 0; index--) {
    if (cardOf(messages[index])?.key === key) return messages[index];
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

function owns(userId: string, actor: ActorPF2e): boolean {
  const user = game.users.get(userId);
  return !!user && (user.isGM || actor.testUserPermission(user, 'OWNER'));
}

function onSaveMessage(message: ChatMessagePF2e): void {
  if (!game.users.activeGM?.isSelf) return;
  const context = message.flags.pf2e?.context;
  const marker = readMarker(context && 'options' in context ? context.options : null);
  if (!marker) return;
  const card = findCard(marker.key);
  if (!card) return;

  const roll = message.rolls[0] as { degreeOfSuccess?: unknown } | undefined;
  const outcome = context && 'outcome' in context ? context.outcome : null;
  const rerolled = !!context && 'isReroll' in context && context.isReroll === true;
  const degree = asDegree(roll?.degreeOfSuccess) ?? degreeFromOutcome(outcome);
  if (degree === null) return;

  void serialize(card.id, async () => {
    const flag = cardOf(card);
    const actor = flag ? actorAt(flag.actor) : null;
    if (!flag || !actor || message.actor?.uuid !== actor.uuid || !owns(message.author?.id ?? '', actor)) return;
    const rows = flag.rows.map((row, index) =>
      index === marker.row ? { ...row, degree, roll: message.id, rerolled: row.rerolled || rerolled } : row,
    );
    await card.update({ flags: { [MODULE_ID]: { [CARD_FLAG]: { rows } } } });
  });
}

function damageRollClass(): (new (formula: string) => Roll) | null {
  const found = CONFIG.Dice.rolls.find((roll) => roll.name === 'DamageRoll');
  return (found as unknown as new (formula: string) => Roll) ?? null;
}

function effectSource(spec: EffectSpec, check: CheckId, flag: CardFlag, actor: ActorPF2e): ItemSourcePF2e {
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
  const name = localize(`effect.${spec.key}.name`, { spell: spellName(flag.kind) });
  const description = localize(`effect.${spec.key}.description`, {
    source: localize(`source.${flag.kind}`),
    layer: localize(`layer.${check}`),
    dc: flag.dc,
  });
  return {
    type: 'effect',
    name,
    img: condition ? `systems/pf2e/icons/conditions/${condition.slug}.webp` : spellImg(flag),
    system: {
      description: { value: `<p>${description}</p>` },
      duration: { ...duration, sustained: false },
      level: { value: KINDS[flag.kind].rank },
      tokenIcon: { show: true },
      rules: grant ? [grant] : [],
      context,
      fromSpell: true,
    },
    flags: { [MODULE_ID]: { prismaticEffect: check } },
  } as unknown as ItemSourcePF2e;
}

async function applyOutcome(result: Outcome, check: CheckId, flag: CardFlag, actor: ActorPF2e): Promise<void> {
  const token = tokenAt(flag.token);
  if (result.damage && token) {
    const DamageRoll = damageRollClass();
    if (!DamageRoll) throw new Error(`${MODULE_ID} | PF2e's DamageRoll is missing from CONFIG.Dice.rolls`);
    const roll = await new DamageRoll(`${result.damage.amount}[${result.damage.type}]`).evaluate();
    await actor.applyDamage({ damage: roll as never, token, item: spellOf(flag) });
  }
  const sources: ItemSourcePF2e[] = result.effects.map((spec) => effectSource(spec, check, flag, actor));
  for (const { slug, value } of result.conditions) {
    const source = game.pf2e.ConditionManager.getCondition(slug).toObject();
    if (value !== null) source.system.value.value = value;
    sources.push(source);
  }
  if (sources.length) await actor.createEmbeddedDocuments('Item', sources);
}

async function applyRows(messageId: string, indexes: number[], userId: string): Promise<void> {
  const message = game.messages.get(messageId) as ChatMessagePF2e | undefined;
  const flag = cardOf(message);
  const actor = flag ? actorAt(flag.actor) : null;
  if (!message || !flag) return;
  if (!actor) {
    warn('targetGone');
    return;
  }
  if (!owns(userId, actor)) return;

  const rows = [...flag.rows];
  for (const index of indexes) {
    const row = rows[index];
    if (!row || !needsApply(row) || row.degree === null) continue;
    await applyOutcome(outcomeOf(row.check, row.degree), row.check, flag, actor);
    rows[index] = { ...row, applied: row.degree, appliedRoll: row.roll };
    // Recording each row as it lands keeps a failure partway from reapplying the earlier rows.
    await message.update({ flags: { [MODULE_ID]: { [CARD_FLAG]: { rows } } } });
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
  const request: ApplyRequest = { type: 'prismatic-apply', messageId, rows };
  game.socket.emit(CHANNEL, request, { recipients: [gm.id] });
}

function onSocket(message: { type?: string } & Partial<ApplyRequest>, senderId: string): void {
  if (message.type !== 'prismatic-apply' || !game.users.activeGM?.isSelf) return;
  const { messageId, rows } = message;
  if (typeof messageId !== 'string' || !Array.isArray(rows)) return;
  const indexes = rows.filter((row): row is number => Number.isInteger(row));
  void serialize(messageId, () => applyRows(messageId, indexes, senderId));
}

export function registerCard(): void {
  Hooks.on('renderChatMessageHTML', onRender);
  Hooks.on('createChatMessage', onSaveMessage);
  Hooks.once('ready', () => {
    game.socket.on(CHANNEL, onSocket);
  });
}
