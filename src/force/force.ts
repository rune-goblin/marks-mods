import type { ActorPF2e, RegionDocumentPF2e, ScenePF2e, SpellPF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { lineEnds, midpoint, type Point } from '@/prismatic/rules';
import { SENSE, regionWalls } from '@/shared/regionWalls';
import {
  castSpell,
  lineShape,
  moveShape,
  pf2eRegionFlags,
  placeRegion,
  redrawLine,
  shapeSources,
} from '@/shared/regions';
import {
  AC,
  BASE_RANK,
  FORCE_IMG,
  FORCE_SLUG,
  HARDNESS,
  LENGTH_FEET,
  hitPointsForRank,
  levelForRank,
  samePoint,
  tokenCorner,
} from './rules';

const REGION_FLAG = 'forceWall';
const TOKEN_FLAG = 'forceRegion';
const ACTOR_FLAG = 'forceWallActor';
/** In grid squares: a small marker that stays clear of the squares around it. */
const TOKEN_SIZE = 0.5;

interface ForceFlag {
  rank: number;
  caster: string | null;
  spell: string | null;
}

export function localize(key: string, data?: Record<string, string | number>): string {
  const path = `${MODULE_ID}.force.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
}

function readForceFlag(region: RegionDocumentPF2e): ForceFlag | null {
  const value = region.flags[MODULE_ID]?.[REGION_FLAG] as Partial<ForceFlag> | undefined;
  if (!value || typeof value !== 'object') return null;
  const text = (field: unknown) => (typeof field === 'string' ? field : null);
  const rank = typeof value.rank === 'number' && value.rank >= BASE_RANK ? value.rank : BASE_RANK;
  return { rank, caster: text(value.caster), spell: text(value.spell) };
}

function lineEndsOf(region: RegionDocumentPF2e): [Point, Point] | null {
  const line = shapeSources(region).find((shape) => shape.type === 'line');
  if (!line) return null;
  return lineEnds({ x: line.x, y: line.y, length: line.length ?? 0, rotation: line.rotation ?? 0 });
}

export function isForceWall(region: RegionDocumentPF2e): boolean {
  return !!forceLineEnds(region);
}

export function forceLineEnds(region: RegionDocumentPF2e): [Point, Point] | null {
  return readForceFlag(region) ? lineEndsOf(region) : null;
}

function regionOf(token: TokenDocumentPF2e): RegionDocumentPF2e | null {
  const id = token.flags[MODULE_ID]?.[TOKEN_FLAG];
  const region = typeof id === 'string' ? token.parent?.regions.get(id) : null;
  return (region as RegionDocumentPF2e | undefined) ?? null;
}

/** Whether the party can see the wall: the GM always, players once its token is revealed. */
export function forceWallShown(region: RegionDocumentPF2e): boolean {
  if (game.user.isGM) return true;
  const scene = region.parent;
  return !!scene && tokensOf(scene, region.id).some((token) => !token.hidden);
}

export function isForceToken(token: TokenDocumentPF2e): boolean {
  return typeof token.flags[MODULE_ID]?.[TOKEN_FLAG] === 'string';
}

function tokensOf(scene: ScenePF2e, regionId: string): TokenDocumentPF2e[] {
  return (scene.tokens.contents as TokenDocumentPF2e[]).filter(
    (token) => token.flags[MODULE_ID]?.[TOKEN_FLAG] === regionId,
  );
}

function tokenCenter(token: TokenDocumentPF2e): Point {
  const size = token.parent?.grid.size ?? canvas.dimensions.size;
  return { x: token.x + (token.width * size) / 2, y: token.y + (token.height * size) / 2 };
}

/** The wall blocks creatures, incorporeal and ethereal ones too. It's invisible, so sight, light and sound pass. */
export const forceWalls = regionWalls({
  flag: 'forceWallRegion',
  senses: { move: SENSE.NORMAL, sight: SENSE.NONE, light: SENSE.NONE, sound: SENSE.NONE },
  segmentsOf(region) {
    const ends = readForceFlag(region) ? lineEndsOf(region) : null;
    return ends ? [[ends[0].x, ends[0].y, ends[1].x, ends[1].y].map(Math.round)] : [];
  },
  owns: isForceWall,
});

function flagFor(spell: SpellPF2e<ActorPF2e> | null, caster: ActorPF2e | null): ForceFlag {
  return {
    rank: Math.max(BASE_RANK, spell?.rank ?? BASE_RANK),
    caster: (spell?.actor ?? caster)?.uuid ?? null,
    spell: spell?.uuid ?? null,
  };
}

function onPreCreateRegion(region: RegionDocumentPF2e): void {
  const { origin } = pf2eRegionFlags(region);
  if (origin?.slug !== FORCE_SLUG || region.flags[MODULE_ID]?.[REGION_FLAG] || !lineEndsOf(region)) return;
  const flag = flagFor(castSpell(region), null);
  flag.caster ??= origin.actor ?? null;
  region.updateSource({
    visibility: CONST.REGION_VISIBILITY.LAYER,
    flags: { [MODULE_ID]: { [REGION_FLAG]: flag } },
  });
}

/** One shared hazard holds the wall's statistics; each wall's token keeps its own Hit Points. */
async function wallActor(): Promise<ActorPF2e | null> {
  const existing = (game.actors.contents as ActorPF2e[]).find((actor) => actor.flags[MODULE_ID]?.[ACTOR_FLAG]);
  // A hazard made before the module had its own icon picks it up.
  if (existing && existing.img !== FORCE_IMG) {
    await existing.update({ img: FORCE_IMG, prototypeToken: { texture: { src: FORCE_IMG } } } as never);
  }
  if (existing) return existing;
  const hp = hitPointsForRank(BASE_RANK);
  const created = await Actor.create({
    name: localize('name'),
    type: 'hazard',
    img: FORCE_IMG,
    system: {
      attributes: {
        hp: { value: hp, max: hp, temp: 0, details: '' },
        ac: { value: AC },
        hardness: HARDNESS,
        immunities: [{ type: 'critical-hits' }, { type: 'precision' }],
      },
      details: {
        level: { value: levelForRank(BASE_RANK) },
        isComplex: false,
        description: `<p>${localize('description')}</p>`,
        disable: `<p>${localize('disable')}</p>`,
      },
      traits: { value: ['force'], rarity: 'common', size: { value: 'med' } },
    },
    prototypeToken: { actorLink: false, width: TOKEN_SIZE, height: TOKEN_SIZE, texture: { src: FORCE_IMG } },
    flags: { [MODULE_ID]: { [ACTOR_FLAG]: true } },
  } as never);
  return (created as ActorPF2e | undefined) ?? null;
}

async function createToken(region: RegionDocumentPF2e): Promise<void> {
  const scene = region.parent;
  const flag = readForceFlag(region);
  const ends = lineEndsOf(region);
  if (!scene || !flag || !ends || tokensOf(scene, region.id).length) return;
  const actor = await wallActor();
  if (!actor) return;
  const hp = hitPointsForRank(flag.rank);
  const corner = tokenCorner(midpoint(ends), scene.grid.size * TOKEN_SIZE);
  await scene.createEmbeddedDocuments('Token', [
    {
      name: localize('name'),
      actorId: actor.id,
      actorLink: false,
      x: corner.x,
      y: corner.y,
      width: TOKEN_SIZE,
      height: TOKEN_SIZE,
      // The wall is invisible: the GM reveals the token once the party knows it's there.
      hidden: true,
      texture: { src: FORCE_IMG },
      disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
      displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER,
      displayName: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER,
      bar1: { attribute: 'attributes.hp' },
      delta: { system: { attributes: { hp: { value: hp, max: hp } }, details: { level: { value: levelForRank(flag.rank) } } } },
      flags: { [MODULE_ID]: { [TOKEN_FLAG]: region.id } },
    },
  ] as never);
}

function isActiveGM(): boolean {
  return !!game.users.activeGM?.isSelf;
}

function onCreateRegion(region: RegionDocumentPF2e): void {
  if (isActiveGM() && isForceWall(region)) void createToken(region);
}

/** A redraw or an edit on the Regions layer carries the token to the wall's new midpoint. */
function onUpdateRegion(region: RegionDocumentPF2e): void {
  const scene = region.parent;
  const ends = lineEndsOf(region);
  if (!isActiveGM() || !scene || !ends || !readForceFlag(region)) return;
  const center = midpoint(ends);
  for (const token of tokensOf(scene, region.id)) {
    if (samePoint(tokenCenter(token), center)) continue;
    const corner = tokenCorner(center, scene.grid.size * token.width);
    void token.update({ x: corner.x, y: corner.y }, { animate: false } as never);
  }
}

function onDeleteRegion(region: RegionDocumentPF2e): void {
  const scene = region.parent;
  if (!isActiveGM() || !scene) return;
  const ids = tokensOf(scene, region.id).map((token) => token.id);
  if (ids.length) void scene.deleteEmbeddedDocuments('Token', ids);
}

/** Dragging the token moves the wall with it; the walls rebuild when the region lands. */
function onUpdateToken(token: TokenDocumentPF2e, changes: { x?: number; y?: number }): void {
  if (!isActiveGM() || (changes.x === undefined && changes.y === undefined)) return;
  const region = regionOf(token);
  const ends = region ? lineEndsOf(region) : null;
  if (!region || !ends) return;
  const center = midpoint(ends);
  const target = tokenCenter(token);
  if (samePoint(center, target)) return;
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  const shapes = moveShape(region, 'line', (shape) => ({ ...shape, x: shape.x + dx, y: shape.y + dy }));
  void region.update({ shapes } as never);
}

/** Deleting the token dismisses the wall. */
function onDeleteToken(token: TokenDocumentPF2e): void {
  if (isActiveGM()) void regionOf(token)?.delete();
}

async function shatter(token: TokenDocumentPF2e): Promise<void> {
  const region = regionOf(token);
  await ChatMessage.create({ content: `<p>${localize('shattered', { name: token.name })}</p>` });
  if (region) await region.delete();
  else await token.delete();
}

const shattering = new Set<string>();

/** At 0 Hit Points the wall is destroyed. */
function onUpdateActor(actor: ActorPF2e): void {
  const token = actor.token as TokenDocumentPF2e | null;
  if (!isActiveGM() || !token?.flags[MODULE_ID]?.[TOKEN_FLAG]) return;
  const hp = actor.attributes.hp?.value ?? 1;
  if (hp > 0 || shattering.has(token.uuid)) return;
  shattering.add(token.uuid);
  void shatter(token).finally(() => shattering.delete(token.uuid));
}

/**
 * The token sits on its own wall, and Foundry stops a GM's drag at walls unless unconstrained
 * movement is on. This token alone ignores walls while dragged, so it can carry the wall anywhere.
 */
function onDrawToken(token: { document: TokenDocumentPF2e; _getDragConstrainOptions?: () => object }): void {
  if (!token.document.flags[MODULE_ID]?.[TOKEN_FLAG]) return;
  token._getDragConstrainOptions = () => ({ ignoreWalls: true, ignoreCost: true });
}

function hudButton(icon: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'control-icon';
  button.dataset.tooltip = label;
  button.setAttribute('aria-label', label);
  const glyph = document.createElement('i');
  glyph.className = `fa-solid ${icon}`;
  glyph.inert = true;
  button.append(glyph);
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onClick();
  });
  return button;
}

function onRenderTokenHUD(hud: { document?: TokenDocumentPF2e; object?: { document: TokenDocumentPF2e } }, html: HTMLElement): void {
  const token = hud.document ?? hud.object?.document;
  const region = token ? regionOf(token) : null;
  const column = html.querySelector('.col.right');
  if (!game.user.isGM || !region || !column) return;
  column.append(
    hudButton('fa-pen-ruler', localize('redraw'), () => void redrawLine(region, LENGTH_FEET)),
    hudButton('fa-trash', localize('dismiss'), () => void region.delete()),
  );
}

/** A wall for a caster who never placed it through PF2e's card. */
export async function placeWallOfForce(options: { spell?: SpellPF2e<ActorPF2e> | null } = {}): Promise<RegionDocumentPF2e | null> {
  if (!canvas.ready || !canvas.scene) {
    ui.notifications.warn(localize('noScene'));
    return null;
  }
  const caster = options.spell?.actor ?? canvas.tokens.controlled[0]?.actor ?? null;
  return placeRegion({
    name: localize('name'),
    shapes: [lineShape(LENGTH_FEET)],
    color: game.user.color.toString(),
    highlightMode: 'coverage',
    displayMeasurements: true,
    visibility: CONST.REGION_VISIBILITY.LAYER,
    flags: { [MODULE_ID]: { [REGION_FLAG]: flagFor(options.spell ?? null, caster) } },
  });
}

export function registerForce(): void {
  forceWalls.register();
  Hooks.on('preCreateRegion', onPreCreateRegion);
  Hooks.on('createRegion', onCreateRegion);
  Hooks.on('updateRegion', onUpdateRegion);
  Hooks.on('deleteRegion', onDeleteRegion);
  Hooks.on('updateToken', onUpdateToken);
  Hooks.on('deleteToken', onDeleteToken);
  Hooks.on('updateActor', onUpdateActor);
  Hooks.on('renderTokenHUD', onRenderTokenHUD);
  Hooks.on('drawToken', onDrawToken);
}
