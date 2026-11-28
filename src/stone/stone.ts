import type { ActorPF2e, ChatMessagePF2e, ScenePF2e, SpellPF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import type { Point } from '@/prismatic/rules';
import { SENSE } from '@/shared/regionWalls';
import { drawStonePath } from './draw';
import {
  AC,
  BASE_RANK,
  HARDNESS,
  MAX_FEET,
  SECTION_FEET,
  STONE_SLUG,
  capPath,
  hitPointsForRank,
  levelForRank,
  rubbleSquares,
  sectionCenter,
  sectionsOf,
  segmentsOf,
  unitEdges,
  type Edge,
} from './rules';

const CHANNEL = `module.${MODULE_ID}`;
const SECTION_FLAG = 'stoneSection';
const WALL_FLAG = 'stoneWall';
const RUBBLE_FLAG = 'stoneRubble';
const ACTOR_FLAG = 'stoneWallActor';
/** In grid squares: a small block that leaves the squares beside the wall clear. */
const TOKEN_SIZE = 0.5;

export const STONE_IMG = `modules/${MODULE_ID}/assets/wall-of-stone.webp`;

interface Cast {
  rank: number;
  caster: string | null;
  spell: string | null;
}

interface SectionFlag extends Cast {
  group: string;
  index: number;
  edges: number[][];
}

type CreateRequest = { type: 'stone-create'; sceneId: string; path: number[]; cast: Cast };

export function localize(key: string, data?: Record<string, string | number>): string {
  const path = `${MODULE_ID}.stone.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
}

function warn(key: string): void {
  ui.notifications.warn(localize(`warn.${key}`));
}

function sectionOf(token: TokenDocumentPF2e): SectionFlag | null {
  const flag = token.flags[MODULE_ID]?.[SECTION_FLAG] as Partial<SectionFlag> | undefined;
  if (!flag || typeof flag.group !== 'string' || !Array.isArray(flag.edges)) return null;
  return {
    group: flag.group,
    index: typeof flag.index === 'number' ? flag.index : 0,
    edges: flag.edges,
    rank: typeof flag.rank === 'number' ? flag.rank : BASE_RANK,
    caster: typeof flag.caster === 'string' ? flag.caster : null,
    spell: typeof flag.spell === 'string' ? flag.spell : null,
  };
}

interface RubbleFlag {
  group: string;
  edges: number[][];
}

function rubbleOf(region: { flags: Record<string, Record<string, unknown> | undefined> }): RubbleFlag | null {
  const flag = region.flags[MODULE_ID]?.[RUBBLE_FLAG] as Partial<RubbleFlag> | undefined;
  return flag && typeof flag.group === 'string' && Array.isArray(flag.edges)
    ? { group: flag.group, edges: flag.edges }
    : null;
}

/** Every rubble pile on the scene, by region, with the edges whose section fell there. */
export function rubblePiles(scene: ScenePF2e): { id: string; edges: Edge[] }[] {
  return scene.regions.contents.flatMap((region) => {
    const rubble = rubbleOf(region);
    return rubble ? [{ id: region.id, edges: toEdges(rubble.edges) }] : [];
  });
}

export function isRubble(region: { flags: Record<string, Record<string, unknown> | undefined> }): boolean {
  return !!rubbleOf(region);
}

export function isStoneToken(token: TokenDocumentPF2e): boolean {
  return !!sectionOf(token);
}

function toEdges(flat: number[][]): Edge[] {
  return flat.map(([x0, y0, x1, y1]) => [
    { x: x0, y: y0 },
    { x: x1, y: y1 },
  ]);
}

function edgesOf(section: SectionFlag): Edge[] {
  return toEdges(section.edges);
}

/** Every standing section on the scene, for drawing the wall. */
export function standingSections(scene: ScenePF2e): Edge[][] {
  return (scene.tokens.contents as TokenDocumentPF2e[]).flatMap((token) => {
    const section = sectionOf(token);
    return section ? [edgesOf(section)] : [];
  });
}

/** One shared hazard holds a section's statistics; each section's token keeps its own Hit Points. */
async function stoneActor(): Promise<ActorPF2e | null> {
  const existing = (game.actors.contents as ActorPF2e[]).find((actor) => actor.flags[MODULE_ID]?.[ACTOR_FLAG]);
  if (existing) return existing;
  const hp = hitPointsForRank(BASE_RANK);
  const created = await Actor.create({
    name: localize('name'),
    type: 'hazard',
    img: STONE_IMG,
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
      },
      traits: { value: ['earth'], rarity: 'common', size: { value: 'med' } },
    },
    prototypeToken: { actorLink: false, width: TOKEN_SIZE, height: TOKEN_SIZE, texture: { src: STONE_IMG } },
    flags: { [MODULE_ID]: { [ACTOR_FLAG]: true } },
  } as never);
  return (created as ActorPF2e | undefined) ?? null;
}

function toPoints(flat: number[]): Point[] {
  const points: Point[] = [];
  for (let index = 0; index + 1 < flat.length; index += 2) points.push({ x: flat[index], y: flat[index + 1] });
  return points;
}

/** Builds the wall on the GM's client: a block, and its walls, for every 10-foot section. */
async function createWall(scene: ScenePF2e, path: Point[], cast: Cast): Promise<void> {
  const step = scene.grid.size;
  const maxEdges = Math.floor(MAX_FEET / scene.grid.distance);
  const edges = unitEdges(capPath(path, step, maxEdges), step);
  if (!edges.length) return;
  const actor = await stoneActor();
  if (!actor) return;

  const group = foundry.utils.randomID();
  const perSection = Math.max(1, Math.round(SECTION_FEET / scene.grid.distance));
  const sections = sectionsOf(edges, perSection);
  const hp = hitPointsForRank(cast.rank);
  const size = step * TOKEN_SIZE;
  const tokens = (await scene.createEmbeddedDocuments(
    'Token',
    sections.map((section, index) => {
      const center = sectionCenter(section);
      const flag: SectionFlag = {
        ...cast,
        group,
        index,
        edges: section.map(([a, b]) => [a.x, a.y, b.x, b.y]),
      };
      return {
        name: localize('sectionName', { index: index + 1 }),
        actorId: actor.id,
        actorLink: false,
        x: center.x - size / 2,
        y: center.y - size / 2,
        width: TOKEN_SIZE,
        height: TOKEN_SIZE,
        // Kept in place: the block marks its stretch of wall.
        locked: true,
        texture: { src: STONE_IMG },
        disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
        displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER,
        displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
        bar1: { attribute: 'attributes.hp' },
        delta: {
          system: { attributes: { hp: { value: hp, max: hp } }, details: { level: { value: levelForRank(cast.rank) } } },
        },
        flags: { [MODULE_ID]: { [SECTION_FLAG]: flag } },
      };
    }) as never,
  )) as unknown as TokenDocumentPF2e[];

  await scene.createEmbeddedDocuments(
    'Wall',
    tokens.flatMap((token) => {
      const section = sectionOf(token);
      return section
        ? segmentsOf(edgesOf(section)).map((c) => ({
            c,
            move: SENSE.NORMAL,
            sight: SENSE.NORMAL,
            light: SENSE.NORMAL,
            sound: SENSE.NORMAL,
            flags: { [MODULE_ID]: { [WALL_FLAG]: token.id } },
          }))
        : [];
    }) as never,
  );
}

function wallIdsOf(scene: ScenePF2e, tokenId: string): string[] {
  return (scene.walls.contents as unknown as { id: string; flags: Record<string, Record<string, unknown> | undefined> }[])
    .filter((wall) => wall.flags[MODULE_ID]?.[WALL_FLAG] === tokenId)
    .map((wall) => wall.id);
}

function isActiveGM(): boolean {
  return !!game.users.activeGM?.isSelf;
}

/** A removed block takes its stretch of wall with it. */
function onDeleteToken(token: TokenDocumentPF2e): void {
  const scene = token.parent;
  if (!isActiveGM() || !scene || !isStoneToken(token)) return;
  const ids = wallIdsOf(scene, token.id);
  if (ids.length) void scene.deleteEmbeddedDocuments('Wall', ids);
}

/** A destroyed section can be moved through, but its rubble is difficult terrain. */
async function crumble(token: TokenDocumentPF2e): Promise<void> {
  const scene = token.parent;
  const section = sectionOf(token);
  if (!scene || !section) return;
  const step = scene.grid.size;
  const actions = Object.keys(CONFIG.Token.movement.actions).filter((action) => ['walk', 'crawl'].includes(action));
  await scene.createEmbeddedDocuments('Region', [
    {
      name: localize('rubble'),
      color: '#8a7a64',
      shapes: rubbleSquares(edgesOf(section), step).map(({ x, y }) => ({
        type: 'rectangle',
        x,
        y,
        width: step,
        height: step,
      })),
      // The scattered stones show the rubble; the region's own highlight stays on the Regions layer.
      visibility: CONST.REGION_VISIBILITY.LAYER,
      behaviors: [
        {
          name: localize('rubble'),
          type: 'modifyMovementCost',
          system: { difficulties: Object.fromEntries(actions.map((action) => [action, 2])) },
        },
      ],
      flags: { [MODULE_ID]: { [RUBBLE_FLAG]: { group: section.group, edges: section.edges } } },
    },
  ] as never);
  await ChatMessage.create({ content: `<p>${localize('crumbled', { name: token.name })}</p>` });
  await token.delete();
}

const crumbling = new Set<string>();

function onUpdateActor(actor: ActorPF2e): void {
  const token = actor.token as TokenDocumentPF2e | null;
  if (!isActiveGM() || !token || !isStoneToken(token)) return;
  if ((actor.attributes.hp?.value ?? 1) > 0 || crumbling.has(token.uuid)) return;
  crumbling.add(token.uuid);
  void crumble(token).finally(() => crumbling.delete(token.uuid));
}

/** Removes every section of a wall, and the rubble of any that fell. */
async function dismiss(scene: ScenePF2e, group: string): Promise<void> {
  const tokens = (scene.tokens.contents as TokenDocumentPF2e[]).filter((token) => sectionOf(token)?.group === group);
  const regions = scene.regions.contents.filter((region) => rubbleOf(region)?.group === group);
  if (tokens.length) await scene.deleteEmbeddedDocuments('Token', tokens.map((token) => token.id));
  if (regions.length) await scene.deleteEmbeddedDocuments('Region', regions.map((region) => region.id));
}

function castOf(spell: SpellPF2e<ActorPF2e> | null, caster: ActorPF2e | null): Cast {
  return {
    rank: Math.max(BASE_RANK, spell?.rank ?? BASE_RANK),
    caster: (spell?.actor ?? caster)?.uuid ?? null,
    spell: spell?.uuid ?? null,
  };
}

/** The GM builds the wall at once; anyone else hands the drawn path to the active GM. */
function submit(path: Point[], cast: Cast): void {
  const scene = canvas.scene as ScenePF2e | null;
  if (!scene) return;
  if (game.user.isGM) {
    void createWall(scene, path, cast);
    return;
  }
  const gm = game.users.activeGM;
  if (!gm) {
    warn('noGM');
    return;
  }
  const request: CreateRequest = { type: 'stone-create', sceneId: scene.id, path: path.flatMap((p) => [p.x, p.y]), cast };
  game.socket.emit(CHANNEL, request, { recipients: [gm.id] });
}

function draw(): Promise<Point[] | null> {
  if (!canvas.ready || !canvas.scene) {
    warn('noScene');
    return Promise.resolve(null);
  }
  if (!canvas.grid.isSquare) {
    warn('squareGrid');
    return Promise.resolve(null);
  }
  ui.notifications.info(localize('drawHint'));
  return drawStonePath({ length: (feet, max) => localize('length', { feet, max }) });
}

export async function drawWallOfStone(options: { spell?: SpellPF2e<ActorPF2e> | null } = {}): Promise<void> {
  const caster = options.spell?.actor ?? canvas.tokens?.controlled[0]?.actor ?? null;
  const cast = castOf(options.spell ?? null, caster);
  const path = await draw();
  if (path) submit(path, cast);
}

async function redraw(scene: ScenePF2e, section: SectionFlag): Promise<void> {
  const path = await draw();
  if (!path) return;
  await dismiss(scene, section.group);
  await createWall(scene, path, { rank: section.rank, caster: section.caster, spell: section.spell });
}

function onSocket(message: { type?: string } & Partial<CreateRequest>, senderId: string): void {
  if (message.type !== 'stone-create' || !isActiveGM()) return;
  const scene = game.scenes.get(message.sceneId ?? '') as ScenePF2e | undefined;
  const { path, cast } = message;
  if (!scene || !Array.isArray(path) || !cast || typeof cast.rank !== 'number') return;
  const sender = game.users.get(senderId);
  const caster = cast.caster ? fromUuidSync(cast.caster, { strict: false }) : null;
  const allowed =
    !!sender && (sender.isGM || (caster instanceof CONFIG.Actor.documentClass && caster.testUserPermission(sender, 'OWNER')));
  if (!allowed) return;
  void createWall(scene, toPoints(path.filter((value) => typeof value === 'number')), cast);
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
  const section = token ? sectionOf(token) : null;
  const scene = token?.parent as ScenePF2e | null | undefined;
  const column = html.querySelector('.col.right');
  if (!game.user.isGM || !section || !scene || !column) return;
  column.append(
    hudButton('fa-pen-ruler', localize('redraw'), () => void redraw(scene, section)),
    hudButton('fa-trash', localize('dismiss'), () => void dismiss(scene, section.group)),
  );
}

function stoneSpell(message: ChatMessagePF2e): SpellPF2e<ActorPF2e> | null {
  if (!message.flags.pf2e.casting) return null;
  const item = message.item;
  if (!item?.isOfType('spell') || !item.actor) return null;
  const slug = item.slug ?? game.pf2e.system.sluggify(item.name);
  return slug === STONE_SLUG ? (item as SpellPF2e<ActorPF2e>) : null;
}

/** PF2e can't place a wall that bends, so the spell card gets a button to draw it. */
function onRenderMessage(message: ChatMessagePF2e, html: HTMLElement): void {
  const spell = stoneSpell(message);
  const buttons = html.querySelector('.chat-card .card-buttons');
  if (!spell || !buttons || !spell.actor.isOwner) return;
  const wrapper = document.createElement('div');
  wrapper.className = 'spell-button';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = localize('draw');
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    void drawWallOfStone({ spell });
  });
  wrapper.append(button);
  buttons.append(wrapper);
}

export function registerStone(): void {
  Hooks.on('deleteToken', onDeleteToken);
  Hooks.on('updateActor', onUpdateActor);
  Hooks.on('renderTokenHUD', onRenderTokenHUD);
  Hooks.on('renderChatMessageHTML', onRenderMessage);
  Hooks.once('ready', () => {
    game.socket.on(CHANNEL, onSocket);
  });
}
