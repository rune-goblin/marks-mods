import type { ActorPF2e } from 'foundry-pf2e';
import { t } from './i18n';
import {
  checkLabel,
  crossedThresholds,
  DEGREES,
  gainedBefore,
  inlineCheck,
  nextSkills,
  rolledCheck,
  scoreRoll,
  withGained,
  type CheckGroup,
  type CreatureSummary,
  type Degree,
  type InfluenceEncounter,
  type InfluenceCheck,
  sharesRound,
  type PlayedEncounter,
  type SkillChoice,
} from './model';
import { readEncounters, writeReset, writeState } from './store';

const byLabel = (a: SkillChoice, b: SkillChoice) => a.label.localeCompare(b.label);

export function standardSkills(): SkillChoice[] {
  return [
    { slug: 'perception', label: game.i18n.localize('PF2E.PerceptionLabel') },
    ...Object.entries(CONFIG.PF2E.skills).map(([slug, skill]) => ({ slug, label: game.i18n.localize(skill.label) })),
  ].sort(byLabel);
}

/** Every lore the players' own characters have, each once. */
export function partyLores(): SkillChoice[] {
  const lores = game.users
    .filter((user) => !user.isGM && !!user.character)
    .flatMap((user) => Object.values((user.character as { skills?: Record<string, SkillChoice & { lore?: boolean }> }).skills ?? {}))
    .filter((skill) => skill.lore)
    .map(({ slug, label }): [string, SkillChoice] => [slug, { slug, label }]);
  return [...new Map(lores).values()].sort(byLabel);
}

export const withoutLevel = (): boolean => game.pf2e.settings.variants.pwol.enabled;

/** The creatures on a scene that no player owns, each actor once. */
export function sceneCreatures(scene: Scene): CreatureSummary[] {
  const found = new Map<string, CreatureSummary>();
  for (const token of scene.tokens) {
    const actor = token.actor as ActorPF2e | null;
    if (!actor?.isOfType('creature') || actor.hasPlayerOwner || found.has(actor.uuid)) continue;
    const { uuid: id, img, level, perception, saves } = actor;
    found.set(id, { id, name: token.name, img, level, perception: perception.mod, will: saves.will.mod });
  }
  return [...found.values()];
}

export function pickImage(current: string): Promise<string | null> {
  return new Promise((resolve) => {
    const picker = new foundry.applications.apps.FilePicker.implementation({ type: 'image', current, callback: (path: string) => resolve(path) });
    picker.addEventListener('close', () => resolve(null), { once: true });
    void picker.render({ force: true });
  });
}

// Each client enriches the @Check source as it renders the message, so players get their own roll buttons.
export async function postCheck({ id, name }: InfluenceEncounter, group: CheckGroup, check: InfluenceCheck): Promise<void> {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: name }),
    flavor: foundry.utils.escapeHTML(t(`prompt.${group}`)),
    content: `<p>${inlineCheck(check, group, id)}</p>`,
  });
}

export async function resetEncounter(scene: Scene, { id, name }: InfluenceEncounter): Promise<void> {
  const reset = await foundry.applications.api.DialogV2.confirm({
    window: { title: t('resetTitle') },
    content: `<p>${foundry.utils.escapeHTML(t(sharesRound(readEncounters(scene), id) ? 'resetLinkedPrompt' : 'resetPrompt', { name }))}</p>`,
  });
  if (reset) await writeReset(scene, id);
}

function findEncounter(id: string): (PlayedEncounter & { scene: Scene }) | undefined {
  // A duplicated scene carries the same encounter ids, so the scene in view comes first.
  return [canvas.scene, ...game.scenes]
    .flatMap((scene) => (scene ? readEncounters(scene).map((played) => ({ ...played, scene })) : []))
    .find((played) => played.encounter.id === id);
}

interface RolledContext {
  options?: unknown;
  outcome?: unknown;
  isReroll?: unknown;
}

async function applyInfluence(message: ChatMessage, options: string[], outcome: Degree, scene: Scene, id: string): Promise<{ from: number; to: number }> {
  let from = 0;
  let scored = { to: 0, gained: 0 };
  await writeState(scene, id, ({ points }) => {
    from = points;
    scored = scoreRoll(points, outcome, gainedBefore(options));
    return { points: scored.to };
  });
  const marked = withGained(options, scored.gained);
  if (marked.join() !== options.join()) await message.update({ 'flags.pf2e.context.options': marked });
  return { from, to: scored.to };
}

/** A roll to Influence changes the total; the GMs get a whisper with what any roll of a posted check does. */
async function resolveRoll(message: ChatMessage): Promise<void> {
  if (!game.users.activeGM?.isSelf) return;
  const context = (message.flags as { pf2e?: { context?: RolledContext } }).pf2e?.context;
  const options = Array.isArray(context?.options) ? (context.options as string[]) : [];
  const rolled = rolledCheck(options);
  const outcome = DEGREES.find((degree) => degree === context?.outcome);
  const played = rolled && findEncounter(rolled.encounterId);
  if (!played || !outcome) return;

  const { encounter, scene } = played;
  const words = { actor: message.alias, name: encounter.name };
  const lines = [t(`guide.${rolled.group}.${outcome}`, words)];
  if (rolled.group === 'discovery' && (outcome === 'success' || outcome === 'criticalSuccess')) {
    const labels = standardSkills();
    const skills = nextSkills(played, outcome === 'criticalSuccess' ? 2 : 1).map((check) => `${t('dc')} ${check.dc} ${checkLabel(check, labels)}`);
    if (skills.length) lines.push(t('guide.nextSkills', { skills: skills.join(t('guide.then')) }));
  }
  if (rolled.group === 'skills') {
    const { from, to } = await applyInfluence(message, options, outcome, scene, encounter.id);
    if (context?.isReroll) lines.push(t('guide.reroll'));
    if (to !== from) lines.push(t('guide.total', { from, to }));
    for (const { points, text } of crossedThresholds(encounter.thresholds, from, to)) {
      lines.push(t('guide.threshold', { points: points!, text }));
    }
    if (outcome === 'criticalFailure' && encounter.penalty) lines.push(t('guide.penalty', { penalty: encounter.penalty }));
  }

  const { escapeHTML } = foundry.utils;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: encounter.name }),
    flavor: escapeHTML(t('guide.flavor')),
    content: lines.map((line) => `<p>${escapeHTML(line)}</p>`).join(''),
    whisper: game.users.filter((user) => user.isGM).map((user) => user.id),
  });
}

export function registerGuide(): void {
  Hooks.on('createChatMessage', (message: ChatMessage) => void resolveRoll(message));
}
