import type { ActorPF2e, ChatMessagePF2e, RegionDocumentPF2e, ScenePF2e, SpellPF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { drawPath } from '@/shared/drawPath';
import { SENSE, regionWalls, type Senses } from '@/shared/regionWalls';
import { castSpell, pf2eRegionFlags, placeRegion, shapeSources, spellAt, type ShapeSource } from '@/shared/regions';
import type { Hazard, HazardState } from './hazards';
import {
  cellsOf,
  inCircle,
  joinLines,
  joinRuns,
  lightOverlap,
  lineBetween,
  nearestOpen,
  overlapAlpha,
  pointsAlong,
  ringPath,
  runMidpoint,
  samePoint,
  sectionsOf,
  segmentsOf,
  squaresBeside,
  type Box,
  type Path,
  type Point,
} from './rules';
import {
  CHROMATIC_COLORS,
  artOf,
  CHROMATIC_HEX,
  chromaticColor,
  hasHitPoints,
  levelForRank,
  rankOf,
  specFor,
  type ChromaticColor,
  type WallSpec,
} from './specs';

const REGION_FLAG = 'spellWall';
const SECTION_FLAG = 'spellWallSection';
const LIGHT_FLAG = 'spellWallLight';
const BEHAVIOR_FLAG = 'spellWallTerrain';
const REMAINS_FLAG = 'spellWallRemains';
const ACTOR_FLAG = 'spellWallActor';
const MELT_FLAG = 'spellWallMelt';
const CHOICE_FLAG = 'spellWallMaterial';
const CHANNEL = `module.${MODULE_ID}`;
/** In grid squares: a small block that leaves the squares beside the wall clear. */
const TOKEN_SIZE = 0.5;
const FREE_MOVE = { ignoreWalls: true, ignoreCost: true };

interface SectionToken {
  document: TokenDocumentPF2e;
  _canDrag: () => boolean;
}

interface WallFlag {
  slug: string;
  rank: number;
  caster: string | null;
  spell: string | null;
  /** Sections destroyed or removed, by index. */
  down: number[];
  /** Sections below this index have had their token, so one removed by hand isn't built again. */
  built: number;
  color: ChromaticColor | null;
  penalty: boolean;
  /** The caster's choice after placing: Wall of Metal's metal, or Wall of Flesh's feature. */
  choice: string | null;
  /** The caster's spell DC, which the GM can set when no spell placed the wall. */
  dc: number | null;
}

export interface SpellWall {
  region: RegionDocumentPF2e;
  spec: WallSpec;
  flag: WallFlag;
  path: Path | null;
  /** The squares of a wall laid through them, as top-left corners. */
  cells: Point[];
  sections: Point[][];
  /** How wide the wall's area is, in pixels. */
  width: number;
  /** A burst's core, at the middle of its region. */
  core: { center: Point; radius: number } | null;
}

type Shape = ShapeSource & { hole?: boolean; width?: number; height?: number; innerWidth?: number; outerWidth?: number };

export function localize(key: string, data?: Record<string, string | number>): string {
  const path = `${MODULE_ID}.walls.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
}

export function spellName(spec: WallSpec): string {
  return localize(`${spec.key}.name`);
}

function optional(key: string): string {
  const path = `${MODULE_ID}.walls.${key}`;
  return game.i18n.has(path) ? `<p>${game.i18n.localize(path)}</p>` : '';
}

function warn(key: string): void {
  ui.notifications.warn(localize(`warn.${key}`));
}

function readFlag(value: unknown): WallFlag | null {
  if (!value || typeof value !== 'object') return null;
  const flag = value as Partial<WallFlag>;
  const spec = specFor(flag.slug);
  if (!spec) return null;
  const text = (field: unknown) => (typeof field === 'string' ? field : null);
  return {
    slug: spec.slug,
    rank: rankOf(spec, flag.rank),
    caster: text(flag.caster),
    spell: text(flag.spell),
    down: Array.isArray(flag.down) ? flag.down.filter((index) => Number.isInteger(index)) : [],
    built: typeof flag.built === 'number' ? flag.built : 0,
    color: CHROMATIC_COLORS.includes(flag.color as ChromaticColor) ? (flag.color as ChromaticColor) : null,
    penalty: flag.penalty === true,
    // Walls from before Wall of Flesh's choice stored the metal as `material`.
    choice: text(flag.choice) ?? text((flag as { material?: unknown }).material),
    dc: typeof flag.dc === 'number' && flag.dc > 0 ? flag.dc : null,
  };
}

function pixelsPerFoot(scene: ScenePF2e | null): number {
  const grid = scene?.grid ?? canvas.grid;
  return grid.size / grid.distance;
}

function shapesOf(region: RegionDocumentPF2e): Shape[] {
  return shapeSources(region) as Shape[];
}

type Geometry = Pick<SpellWall, 'path' | 'cells' | 'width' | 'core'>;

function geometryOf(region: RegionDocumentPF2e, spec: WallSpec): Geometry {
  const shapes = shapesOf(region).filter((shape) => !shape.hole);
  if (spec.placement === 'burst') {
    // Bursts placed before the region took in the core were rings around it; they share its centre.
    const area = shapes.find((shape) => shape.type === 'circle' || shape.type === 'ring');
    if (!area) return { path: null, cells: [], width: 0, core: null };
    const core = { center: { x: area.x, y: area.y }, radius: spec.lengthFeet * pixelsPerFoot(region.parent) };
    return { path: ringPath(core.center, core.radius), cells: [], width: core.radius * 2, core };
  }
  const step = region.parent?.grid.size ?? canvas.dimensions.size;
  const ring = shapes.find((shape) => shape.type === 'ring' || shape.type === 'circle');
  if (ring?.radius) {
    const width = ring.type === 'ring' ? (ring.innerWidth ?? 0) + (ring.outerWidth ?? 0) : step;
    return { path: ringPath({ x: ring.x, y: ring.y }, ring.radius), cells: [], width, core: null };
  }
  const lines = shapes.filter((shape) => shape.type === 'line');
  if (lines.length) {
    const path = joinLines(lines.map((line) => ({ x: line.x, y: line.y, length: line.length ?? 0, rotation: line.rotation ?? 0 })));
    return { path, cells: [], width: lines[0].width ?? step, core: null };
  }
  const cells = shapes.filter((shape) => shape.type === 'rectangle').map(({ x, y }) => ({ x, y }));
  return { path: null, cells, width: step, core: null };
}

export function wallOf(region: RegionDocumentPF2e): SpellWall | null {
  const flag = readFlag(region.flags[MODULE_ID]?.[REGION_FLAG]);
  const spec = flag ? specFor(flag.slug) : null;
  if (!flag || !spec) return null;
  const geometry = geometryOf(region, spec);
  if (!geometry.path && !geometry.cells.length) return null;
  const sectionPx = hasHitPoints(spec) && spec.sectionFeet ? spec.sectionFeet * pixelsPerFoot(region.parent) : null;
  const sections = geometry.path ? sectionsOf(geometry.path, sectionPx) : [];
  return { region, spec, flag, sections, ...geometry };
}

export function wallsOn(scene: ScenePF2e | null): SpellWall[] {
  return [...(scene?.regions ?? [])].flatMap((region) => wallOf(region as RegionDocumentPF2e) ?? []);
}

export function standing(wall: SpellWall): Point[][] {
  return wall.sections.filter((_, index) => !wall.flag.down.includes(index));
}

export function standingPaths(wall: SpellWall): Path[] {
  return joinRuns(wall.sections, wall.flag.down);
}

/** Whether this client sees the wall: an invisible one shows to the GM, and to players once a token of it is revealed. */
export function shownTo(wall: SpellWall): boolean {
  if (!wall.spec.invisible || game.user.isGM) return true;
  const scene = wall.region.parent as ScenePF2e | null;
  return !!scene && sectionTokens(scene, wall.region.id).some((token) => !token.hidden);
}

function sensesOf(spec: WallSpec | undefined): Senses {
  const value = (sense: 'none' | 'normal') => (sense === 'normal' ? SENSE.NORMAL : SENSE.NONE);
  const senses = spec?.senses ?? { move: 'none', sight: 'none', light: 'none', sound: 'none' };
  return { move: value(senses.move), sight: value(senses.sight), light: value(senses.light), sound: value(senses.sound) };
}

function blocksAnything(spec: WallSpec): boolean {
  return Object.values(spec.senses).some((sense) => sense !== 'none');
}

/** Foundry walls along each standing section, blocking what the spell says the wall blocks. */
export const spellWalls = regionWalls({
  flag: 'spellWallRegion',
  senses: (region) => sensesOf(wallOf(region)?.spec),
  segmentsOf(region) {
    const wall = wallOf(region);
    return wall && blocksAnything(wall.spec) ? standing(wall).flatMap(segmentsOf) : [];
  },
  owns: (region) => !!wallOf(region),
});

function spellDC(spell: SpellPF2e<ActorPF2e> | null): number | null {
  const dc = spell?.spellcasting?.statistic?.dc.value ?? null;
  return dc && dc > 0 ? dc : null;
}

function flagFor(spec: WallSpec, spell: SpellPF2e<ActorPF2e> | null, caster: string | null, rank?: number): WallFlag {
  rank = rankOf(spec, rank ?? spell?.rank);
  const flag: WallFlag = {
    slug: spec.slug,
    rank,
    caster: spell?.actor?.uuid ?? caster,
    spell: spell?.uuid ?? null,
    down: [],
    built: 0,
    color: null,
    penalty: false,
    choice: null,
    dc: spellDC(spell),
  };
  return flag;
}

type FlagChange = Partial<Pick<WallFlag, 'color' | 'penalty' | 'choice' | 'dc'>>;
type FlagRequest = { type: 'walls-flag'; sceneId: string; regionId: string; changes: FlagChange };

/** What's settled after placing: a rolled colour, a choice the rank allows, or the DC. */
function validChange(wall: SpellWall, changes: FlagChange): FlagChange | null {
  const valid: FlagChange = {};
  if (changes.color !== undefined && CHROMATIC_COLORS.includes(changes.color as ChromaticColor)) valid.color = changes.color;
  if (typeof changes.penalty === 'boolean') valid.penalty = changes.penalty;
  if (typeof changes.choice === 'string' && wall.spec.choices?.(wall.flag.rank).includes(changes.choice)) {
    valid.choice = changes.choice;
  }
  if (changes.dc === null || (Number.isInteger(changes.dc) && changes.dc! > 0)) valid.dc = changes.dc;
  return Object.keys(valid).length ? valid : null;
}

function mayChoose(wall: SpellWall, user: User): boolean {
  if (user.isGM) return true;
  const caster = wall.flag.caster ? fromUuidSync(wall.flag.caster, { strict: false }) : null;
  return caster instanceof CONFIG.Actor.documentClass && caster.testUserPermission(user, 'OWNER');
}

/** A player may not own the region they placed, so their choice goes through the active GM. */
export async function changeFlag(wall: SpellWall, changes: FlagChange): Promise<void> {
  const valid = validChange(wall, changes);
  if (!valid) return;
  if (wall.region.isOwner) {
    await wall.region.update({ flags: { [MODULE_ID]: { [REGION_FLAG]: valid } } });
    return;
  }
  const gm = game.users.activeGM;
  if (!gm) {
    warn('noGM');
    return;
  }
  const scene = wall.region.parent as ScenePF2e;
  const request: FlagRequest = { type: 'walls-flag', sceneId: scene.id, regionId: wall.region.id, changes: valid };
  game.socket.emit(CHANNEL, request, { recipients: [gm.id] });
}

/**
 * A burst stands on a grid point. Its region takes in the core as well as the surroundings: walls
 * block the core while it stands, and the ground it stood on stays difficult terrain once it falls.
 */
function burstShape(spec: WallSpec, center: Point): object {
  const snapped = canvas.grid.getSnappedPoint(center, { mode: CONST.GRID_SNAPPING_MODES.VERTEX });
  return { type: 'circle', ...snapped, radius: feetToPixels(spec.lengthFeet + (spec.aroundFeet ?? 0)) };
}

/** A placed burst's area, from its circle or from the smaller circle PF2e places for the spell's own area. */
function burstShapes(region: RegionDocumentPF2e, spec: WallSpec): object[] | null {
  const shape = shapesOf(region).find((candidate) => !candidate.hole && ['ring', 'circle'].includes(candidate.type));
  return shape ? [burstShape(spec, { x: shape.x, y: shape.y })] : null;
}

/** A line, ring or burst PF2e places from the spell card becomes the wall, tagged on the placing client. */
function onPreCreateRegion(region: RegionDocumentPF2e): void {
  const own = readFlag(region.flags[MODULE_ID]?.[REGION_FLAG]);
  if (own) {
    const spec = specFor(own.slug);
    const shapes = spec?.placement === 'burst' ? burstShapes(region, spec) : null;
    if (shapes) region.updateSource({ shapes } as never);
    return;
  }
  const { origin } = pf2eRegionFlags(region);
  const spec = specFor(origin?.slug);
  if (!spec || (spec.placement !== 'line' && spec.placement !== 'burst')) return;
  const shapes = spec.placement === 'burst' ? burstShapes(region, spec) : null;
  if (spec.placement === 'burst' ? !shapes : !shapesOf(region).some((shape) => ['line', 'ring', 'circle'].includes(shape.type))) return;
  const flag = flagFor(spec, castSpell(region), origin?.actor ?? null);
  region.updateSource({
    name: spellName(spec),
    visibility: CONST.REGION_VISIBILITY.LAYER,
    flags: { [MODULE_ID]: { [REGION_FLAG]: flag } },
    ...(shapes ? { shapes, displayMeasurements: false } : {}),
  } as never);
}

/** The placing client rolls a chromatic wall's colour, since dice can't roll inside the creation. */
async function rollColor(region: RegionDocumentPF2e, userId: string): Promise<void> {
  const wall = wallOf(region);
  if (userId !== game.user.id || wall?.spec.key !== 'chromatic' || wall.flag.color) return;
  const rolls: Roll[] = [];
  const dice = async (faces: number) => {
    const roll = await new Roll(`1d${faces}`).evaluate();
    rolls.push(roll);
    return roll.total ?? 1;
  };
  const values = [await dice(wall.flag.rank < 7 ? 4 : 8)];
  if (wall.flag.rank >= 7 && values[0] === 8) values.push(await dice(7));
  const { color, penalty } = chromaticColor(wall.flag.rank, () => values.shift() ?? 1);
  await changeFlag(wall, { color, penalty });
  const text = localize('chromatic.color', { color: localize(`colors.${color}`) });
  const extra = penalty ? ` ${localize('chromatic.penalty')}` : '';
  await ChatMessage.create({ content: `<p>${text}${extra}</p>`, rolls } as never);
}

function isActiveGM(): boolean {
  return !!game.users.activeGM?.isSelf;
}

/** One shared hazard holds a spell's statistics; each section's token carries its rank's own. */
async function hazardActor(spec: WallSpec): Promise<ActorPF2e | null> {
  const existing = (game.actors.contents as ActorPF2e[]).find((actor) => actor.flags[MODULE_ID]?.[ACTOR_FLAG] === spec.slug);
  // A hazard made before its spell's art changed takes the new art.
  if (existing && spec.img && existing.img !== spec.img) {
    await existing.update({ img: spec.img, prototypeToken: { texture: { src: spec.img } } } as never);
  }
  if (existing || !hasHitPoints(spec)) return existing ?? null;
  const defense = spec.defense(spec.baseRank);
  const img = spec.img ?? 'icons/svg/wall.svg';
  const created = await Actor.create({
    name: spellName(spec),
    type: 'hazard',
    img,
    system: {
      attributes: {
        hp: { value: defense.hp, max: defense.hp, temp: 0, details: '' },
        ac: { value: defense.ac },
        hardness: defense.hardness,
        immunities: (spec.immunities ?? []).map((type) => ({ type })),
        weaknesses: spec.weaknesses ?? [],
      },
      details: {
        level: { value: levelForRank(spec.baseRank) },
        isComplex: false,
        description: `<p>${localize(`${spec.key}.description`)}</p>`,
        disable: optional(`${spec.key}.disable`),
      },
      traits: { value: spec.traits ?? [], rarity: 'common', size: { value: 'med' } },
    },
    prototypeToken: { actorLink: false, width: TOKEN_SIZE, height: TOKEN_SIZE, texture: { src: img } },
    flags: { [MODULE_ID]: { [ACTOR_FLAG]: spec.slug } },
  } as never);
  return (created as ActorPF2e | undefined) ?? null;
}

interface SectionRef {
  region: string;
  index: number;
}

function sectionRef(token: TokenDocumentPF2e): SectionRef | null {
  const ref = token.flags[MODULE_ID]?.[SECTION_FLAG] as Partial<SectionRef> | undefined;
  return ref && typeof ref.region === 'string' && typeof ref.index === 'number' ? { region: ref.region, index: ref.index } : null;
}

export function isSectionToken(token: TokenDocumentPF2e): boolean {
  return !!sectionRef(token);
}

function sectionTokens(scene: ScenePF2e, regionId: string): TokenDocumentPF2e[] {
  return (scene.tokens.contents as TokenDocumentPF2e[]).filter((token) => sectionRef(token)?.region === regionId);
}

function tokenCenter(token: TokenDocumentPF2e, step: number): Point {
  return { x: token.x + (token.width * step) / 2, y: token.y + (token.height * step) / 2 };
}

/** Where a section's token stands: halfway along its section, or at the middle of a burst. */
function sectionPoint(wall: SpellWall, index: number): Point {
  return wall.core?.center ?? runMidpoint(wall.sections[index]);
}

/** A burst's one token stands a full square at its middle, where it's easy to target. */
function tokenSize(spec: WallSpec): number {
  return spec.placement === 'burst' ? 1 : TOKEN_SIZE;
}

function tokenData(wall: SpellWall, actor: ActorPF2e, index: number): object {
  const spec = wall.spec as WallSpec & { defense(rank: number): { ac: number; hardness: number; hp: number } };
  const defense = spec.defense(wall.flag.rank, wall.flag.choice);
  const step = wall.region.parent?.grid.size ?? canvas.dimensions.size;
  const center = sectionPoint(wall, index);
  const scale = tokenSize(spec);
  const size = step * scale;
  return {
    name: spellName(spec),
    actorId: actor.id,
    actorLink: false,
    x: center.x - size / 2,
    y: center.y - size / 2,
    width: scale,
    height: scale,
    // The GM reveals an unseen wall's token once the party knows it's there.
    hidden: !!spec.invisible,
    texture: { src: artOf(spec, wall.flag.choice).img ?? actor.img },
    disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
    displayBars: CONST.TOKEN_DISPLAY_MODES.HOVER,
    displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
    bar1: { attribute: 'attributes.hp' },
    delta: {
      system: {
        attributes: { hp: { value: defense.hp, max: defense.hp }, ac: { value: defense.ac }, hardness: defense.hardness },
        details: { level: { value: levelForRank(wall.flag.rank) } },
      },
    },
    flags: { [MODULE_ID]: { [SECTION_FLAG]: { region: wall.region.id, index } } },
  };
}

/** A metal chosen after placing gives every section its Hardness and Hit Points; an untouched section stays at full HP. */
async function syncStats(tokens: TokenDocumentPF2e[], wall: SpellWall): Promise<void> {
  if (!hasHitPoints(wall.spec) || !wall.spec.choices) return;
  const { hardness, hp } = wall.spec.defense(wall.flag.rank, wall.flag.choice);
  for (const token of tokens) {
    const attributes = (token.actor as ActorPF2e | null)?.system.attributes as
      | { hardness?: number; hp?: { value: number; max: number } }
      | undefined;
    if (!attributes?.hp || (attributes.hardness === hardness && attributes.hp.max === hp)) continue;
    const value = attributes.hp.value >= attributes.hp.max ? hp : Math.min(attributes.hp.value, hp);
    await token.actor?.update({ system: { attributes: { hardness, hp: { max: hp, value } } } } as never);
  }
}

async function syncTokens(scene: ScenePF2e, wall: SpellWall): Promise<void> {
  const step = scene.grid.size;
  const tokens = sectionTokens(scene, wall.region.id);
  const gone: string[] = [];
  for (const token of tokens) {
    const index = sectionRef(token)!.index;
    const run = wall.sections[index];
    if (!run || wall.flag.down.includes(index)) {
      gone.push(token.id);
      continue;
    }
    const center = sectionPoint(wall, index);
    const size = step * token.width;
    const changes: Record<string, unknown> = {};
    if (!samePoint(tokenCenter(token, step), center)) Object.assign(changes, { x: center.x - size / 2, y: center.y - size / 2 });
    // The art follows the caster's choice, as Wall of Flesh's does.
    const img = artOf(wall.spec, wall.flag.choice).img;
    if (img && token.texture.src !== img) changes['texture.src'] = img;
    if (!Object.keys(changes).length) continue;
    // v14 constrains even API moves, and the wall's own Foundry walls would stop its tokens.
    await token.update(changes, { animate: false, constrainOptions: FREE_MOVE, [MODULE_ID]: { sync: true } } as never);
  }
  if (gone.length) await scene.deleteEmbeddedDocuments('Token', gone);
  await syncStats(tokens.filter((token) => !gone.includes(token.id)), wall);

  if (!hasHitPoints(wall.spec) || wall.flag.built >= wall.sections.length) return;
  const actor = await hazardActor(wall.spec);
  if (!actor) return;
  const held = new Set(tokens.map((token) => sectionRef(token)!.index));
  const fresh = wall.sections
    .map((_, index) => index)
    .filter((index) => index >= wall.flag.built && !wall.flag.down.includes(index) && !held.has(index));
  await wall.region.update({ flags: { [MODULE_ID]: { [REGION_FLAG]: { built: wall.sections.length } } } });
  if (fresh.length) await scene.createEmbeddedDocuments('Token', fresh.map((index) => tokenData(wall, actor, index)) as never);
}

/** A thick wall's fallen sections are cut out of its area, so they stop being difficult terrain. */
async function syncHoles(wall: SpellWall): Promise<void> {
  if (!wall.spec.thick || !hasHitPoints(wall.spec) || !wall.path) return;
  const shapes = shapesOf(wall.region);
  const solid = shapes.filter((shape) => !shape.hole);
  const template = solid.find((shape) => shape.type === 'line');
  if (!template) return;
  const wanted = wall.flag.down.flatMap((index) => {
    const run = wall.sections[index];
    if (!run) return [];
    return run.slice(1).map((to, n) => ({ ...template, ...lineBetween(run[n], to), hole: true }));
  });
  const key = (shape: Shape) => [shape.x, shape.y, shape.length, shape.rotation].map((n) => Math.round(n ?? 0)).join(',');
  const have = shapes.filter((shape) => shape.hole).map(key).sort().join('|');
  if (have === wanted.map(key).sort().join('|')) return;
  await wall.region.update({ shapes: [...solid, ...wanted] } as never);
}

function terrainActions(): string[] {
  return Object.keys(CONFIG.Token.movement.actions).filter((action) => ['walk', 'crawl'].includes(action));
}

function terrainBehavior(name: string): object {
  return {
    name,
    type: 'modifyMovementCost',
    system: { difficulties: Object.fromEntries(terrainActions().map((action) => [action, 2])) },
    flags: { [MODULE_ID]: { [BEHAVIOR_FLAG]: true } },
  };
}

/** Only a GM may give a region behaviours, so the terrain arrives once the GM's client sees the wall. */
async function syncTerrain(wall: SpellWall): Promise<void> {
  const wanted = !!wall.spec.difficult?.(wall.flag.rank);
  const behaviors = (wall.region.behaviors.contents as unknown as { id: string; flags: Record<string, Record<string, unknown>> }[]).filter(
    (behavior) => behavior.flags[MODULE_ID]?.[BEHAVIOR_FLAG],
  );
  if (wanted && !behaviors.length) {
    await wall.region.createEmbeddedDocuments('RegionBehavior', [terrainBehavior(spellName(wall.spec))] as never);
  } else if (!wanted && behaviors.length) {
    await wall.region.deleteEmbeddedDocuments('RegionBehavior', behaviors.map((behavior) => behavior.id));
  }
}

interface LightLike {
  id: string;
  x: number;
  y: number;
  config: { color: unknown; alpha: number };
  flags: Record<string, Record<string, unknown> | undefined>;
}

export function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** The colour the wall shows: a chromatic wall's rolled colour, or its spell's own. */
export function wallColor(wall: SpellWall): number {
  return wall.flag.color ? CHROMATIC_HEX[wall.flag.color] : wall.spec.style.color;
}

/** The tint one Foundry light gives. A wall's overlapping lights share it, so the wall tints no deeper than one light. */
const LIGHT_ALPHA = 0.35;

/** A wall that sheds light carries a light every 10 feet along it, so the glow follows its length. */
async function syncLights(scene: ScenePF2e, wall: SpellWall | null, regionId: string): Promise<void> {
  const current = (scene.lights.contents as unknown as LightLike[]).filter((light) => light.flags[MODULE_ID]?.[LIGHT_FLAG] === regionId);
  const light = wall?.spec.light;
  const spacing = 10 * pixelsPerFoot(scene);
  const wanted = wall && light ? standing(wall).flatMap((run) => pointsAlong(run, spacing)) : [];
  const unique = wanted.filter((point, index) => wanted.findIndex((other) => samePoint(other, point, 2)) === index);
  const color = wall ? hex(wallColor(wall)) : '';
  const alpha = light ? Math.round(overlapAlpha(LIGHT_ALPHA, lightOverlap(unique.length, light.dim, 10)) * 1000) / 1000 : 0;
  const matches =
    current.length === unique.length &&
    unique.every((point) =>
      current.some(
        (existing) =>
          samePoint(existing, point, 1) &&
          String(existing.config.color) === color &&
          Math.abs(existing.config.alpha - alpha) < 0.002,
      ),
    );
  if (matches) return;
  if (current.length) await scene.deleteEmbeddedDocuments('AmbientLight', current.map((existing) => existing.id));
  if (!unique.length || !light) return;
  await scene.createEmbeddedDocuments(
    'AmbientLight',
    unique.map((point) => ({
      x: Math.round(point.x),
      y: Math.round(point.y),
      config: { bright: light.bright, dim: light.dim, color, alpha },
      flags: { [MODULE_ID]: { [LIGHT_FLAG]: regionId } },
    })) as never,
  );
}

function remainsOf(scene: ScenePF2e, regionId: string): string[] {
  return scene.regions.contents
    .filter((region) => (region.flags[MODULE_ID]?.[REMAINS_FLAG] as { region?: string } | undefined)?.region === regionId)
    .map((region) => region.id);
}

async function reconcile(scene: ScenePF2e, regionId: string): Promise<void> {
  const region = scene.regions.get(regionId) as RegionDocumentPF2e | undefined;
  const wall = region ? wallOf(region) : null;
  if (!wall) {
    const tokens = sectionTokens(scene, regionId).map((token) => token.id);
    if (tokens.length) await scene.deleteEmbeddedDocuments('Token', tokens);
    await syncLights(scene, null, regionId);
    const remains = region ? [] : remainsOf(scene, regionId);
    if (remains.length) await scene.deleteEmbeddedDocuments('Region', remains);
    return;
  }
  await syncTerrain(wall);
  await syncHoles(wall);
  // The hole update above changes the region, so the tokens and lights read it afresh.
  const fresh = wallOf(scene.regions.get(regionId) as RegionDocumentPF2e) ?? wall;
  await syncTokens(scene, fresh);
  await syncLights(scene, fresh, regionId);
}

const queues = new Map<string, Promise<void>>();

function enqueue(scene: ScenePF2e, regionId: string, task: () => Promise<void>): void {
  const key = `${scene.id}.${regionId}`;
  const next = (queues.get(key) ?? Promise.resolve()).then(task, task).catch((error) => console.error(`${MODULE_ID} |`, error));
  queues.set(key, next);
  void next.finally(() => {
    if (queues.get(key) === next) queues.delete(key);
  });
}

function sync(scene: ScenePF2e | null, regionId: string): void {
  if (scene && isActiveGM()) enqueue(scene, regionId, () => reconcile(scene, regionId));
}

/** The placing client asks for the caster's choice on a chat card, when the rank offers more than one. */
async function offerChoice(region: RegionDocumentPF2e, userId: string): Promise<void> {
  const wall = wallOf(region);
  const options = wall?.spec.choices?.(wall.flag.rank) ?? [];
  if (userId !== game.user.id || !wall || options.length < 2) return;
  const scene = region.parent as ScenePF2e;
  await ChatMessage.create({
    content: `<p>${localize(`${wall.spec.key}.choose`, { name: spellName(wall.spec) })}</p>`,
    flags: { [MODULE_ID]: { [CHOICE_FLAG]: { scene: scene.id, region: region.id } } },
  } as never);
}

/** The stalagmite rises under the creatures in its area and pushes each to the nearest unoccupied space. */
async function pushOut(scene: ScenePF2e, regionId: string): Promise<void> {
  const region = scene.regions.get(regionId) as RegionDocumentPF2e | undefined;
  const wall = region ? wallOf(region) : null;
  if (!wall?.core || wall.flag.down.length) return;
  const { center, radius } = wall.core;
  const step = scene.grid.size;
  const boxOf = (token: TokenDocumentPF2e): Box => ({ x: token.x, y: token.y, width: token.width * step, height: token.height * step });
  const tokens = (scene.tokens.contents as TokenDocumentPF2e[]).filter((token) => !isSectionToken(token));
  const caught = tokens.filter((token) => token.actor?.isOfType('creature') && inCircle(boxOf(token), center, radius, step));
  if (!caught.length) return;
  const occupied = tokens.filter((token) => !caught.includes(token)).map(boxOf);
  const updates = caught.map((token) => {
    const to = nearestOpen(boxOf(token), center, radius, step, occupied);
    occupied.push({ ...boxOf(token), ...to });
    return { _id: token.id, x: to.x, y: to.y };
  });
  await scene.updateEmbeddedDocuments('Token', updates, { constrainOptions: FREE_MOVE } as never);
}

function push(scene: ScenePF2e | null, region: RegionDocumentPF2e): void {
  if (scene && isActiveGM() && wallOf(region)?.core) enqueue(scene, region.id, () => pushOut(scene, region.id));
}

function onCreateRegion(region: RegionDocumentPF2e, _options: unknown, userId: string): void {
  if (!wallOf(region)) return;
  void rollColor(region, userId);
  void offerChoice(region, userId);
  push(region.parent, region);
  sync(region.parent, region.id);
}

/** A burst laid down again rises under whoever stands there now. */
function onShapesChange(region: RegionDocumentPF2e, changes: { shapes?: unknown }): void {
  if (changes.shapes) push(region.parent, region);
}

function onRegionChange(region: RegionDocumentPF2e): void {
  if (region.flags[MODULE_ID]?.[REGION_FLAG]) sync(region.parent, region.id);
}

async function markDown(scene: ScenePF2e, ref: SectionRef): Promise<void> {
  const region = scene.regions.get(ref.region) as RegionDocumentPF2e | undefined;
  const wall = region ? wallOf(region) : null;
  if (!wall || wall.flag.down.includes(ref.index)) return;
  const down = [...wall.flag.down, ref.index];
  // With every section fallen the spell is over, unless remains or a burst's surroundings outlast it.
  if (!wall.spec.remains && !wall.spec.aroundFeet && wall.sections.every((_, index) => down.includes(index))) {
    await dismissWall(scene, wall.region.id);
    return;
  }
  await wall.region.update({ flags: { [MODULE_ID]: { [REGION_FLAG]: { down } } } });
}

/** `dismiss` marks a wall being removed whole, its section tokens first and then its region. */
interface DismissOptions {
  [MODULE_ID]?: { dismiss?: boolean };
}

/** A section token removed by hand takes its stretch of wall with it. */
function onDeleteToken(token: TokenDocumentPF2e, options: DismissOptions): void {
  const scene = token.parent as ScenePF2e | null;
  const ref = sectionRef(token);
  if (!scene || !ref || !isActiveGM() || options[MODULE_ID]?.dismiss) return;
  enqueue(scene, ref.region, () => markDown(scene, ref));
}

/**
 * Removes a wall whole: its section tokens, then its region. Foundry's active GM updates the tokens
 * inside a deleted region, so tokens deleted after their region race that update. Runs in the wall's queue.
 */
async function dismissWall(scene: ScenePF2e, regionId: string): Promise<void> {
  const options = { [MODULE_ID]: { dismiss: true } };
  const tokens = sectionTokens(scene, regionId).map((token) => token.id);
  if (tokens.length) await scene.deleteEmbeddedDocuments('Token', tokens, options as never);
  if (scene.regions.has(regionId)) await scene.deleteEmbeddedDocuments('Region', [regionId], options as never);
}

type DismissRequest = { type: 'walls-dismiss'; sceneId: string; regionIds: string[] };

/** Only the active GM removes walls, each in its own queue; anyone else asks it. */
function dismiss(scene: ScenePF2e, regionIds: string[]): void {
  if (isActiveGM()) {
    for (const regionId of regionIds) enqueue(scene, regionId, () => dismissWall(scene, regionId));
    return;
  }
  const gm = game.users.activeGM;
  if (!gm) {
    warn('noGMDismiss');
    return;
  }
  const request: DismissRequest = { type: 'walls-dismiss', sceneId: scene.id, regionIds };
  game.socket.emit(CHANNEL, request, { recipients: [gm.id] });
}

function onDismissRequest(message: Partial<DismissRequest>, senderId: string): void {
  const scene = game.scenes.get(message.sceneId ?? '') as ScenePF2e | undefined;
  const sender = game.users.get(senderId);
  if (!scene || !sender || !Array.isArray(message.regionIds)) return;
  const allowed = message.regionIds.filter((regionId) => {
    const region = scene.regions.get(regionId);
    return !!region && (sender.isGM || region.testUserPermission(sender, 'OWNER'));
  });
  dismiss(scene, allowed);
}

function onPreDeleteRegion(region: RegionDocumentPF2e, options: DismissOptions): boolean | void {
  const scene = region.parent as ScenePF2e | null;
  if (!scene || options[MODULE_ID]?.dismiss || !wallOf(region) || !sectionTokens(scene, region.id).length) return;
  dismiss(scene, [region.id]);
  return false;
}

/** A wall along square borders falls into the squares on both sides; any other into the band it stood on. */
function remainsShapes(wall: SpellWall, run: Point[], step: number): object[] {
  if (wall.spec.placement === 'edges') {
    return squaresBeside(run, step).map(({ x, y }) => ({ type: 'rectangle', x, y, width: step, height: step }));
  }
  return run.slice(1).map((to, n) => ({ type: 'line', ...lineBetween(run[n], to), width: step }));
}

export function remainsWidth(slug: string, step: number): number {
  return specFor(slug)?.placement === 'edges' ? step * 2 : step;
}

async function leaveRemains(scene: ScenePF2e, wall: SpellWall, index: number): Promise<string | null> {
  const run = wall.sections[index];
  if (!run || !wall.spec.remains) return null;
  const step = scene.grid.size;
  const name = localize(`${wall.spec.key}.remains`);
  const [created] = await scene.createEmbeddedDocuments('Region', [
    {
      name,
      color: hex(wall.spec.remains.tint),
      shapes: remainsShapes(wall, run, step),
      visibility: CONST.REGION_VISIBILITY.LAYER,
      behaviors: [terrainBehavior(name)],
      flags: { [MODULE_ID]: { [REMAINS_FLAG]: { region: wall.region.id, slug: wall.spec.slug, run: run.flatMap((p) => [p.x, p.y]) } } },
    },
  ] as never);
  return (created as { id?: string } | undefined)?.id ?? null;
}

export interface Remains {
  id: string;
  slug: string;
  run: Point[];
}

export function remainsOn(scene: ScenePF2e | null): Remains[] {
  return [...(scene?.regions ?? [])].flatMap((region) => {
    const flag = region.flags[MODULE_ID]?.[REMAINS_FLAG] as { slug?: string; run?: number[] } | undefined;
    if (!flag || typeof flag.slug !== 'string' || !Array.isArray(flag.run)) return [];
    const run: Point[] = [];
    for (let n = 0; n + 1 < flag.run.length; n += 2) run.push({ x: flag.run[n], y: flag.run[n + 1] });
    return [{ id: region.id, slug: flag.slug, run }];
  });
}

export function isRemains(region: RegionDocumentPF2e): boolean {
  return !!region.flags[MODULE_ID]?.[REMAINS_FLAG];
}

async function destroySection(token: TokenDocumentPF2e): Promise<void> {
  const scene = token.parent as ScenePF2e | null;
  const ref = sectionRef(token);
  const region = scene && ref ? (scene.regions.get(ref.region) as RegionDocumentPF2e | undefined) : undefined;
  const wall = region ? wallOf(region) : null;
  if (!scene || !ref || !wall) {
    await token.delete();
    return;
  }
  const name = spellName(wall.spec);
  const remains = await leaveRemains(scene, wall, ref.index);
  const damage = wall.spec.remains?.damage?.(wall.flag.rank) ?? '';
  const own = `${MODULE_ID}.walls.${wall.spec.key}.destroyed`;
  const text = game.i18n.has(own) ? game.i18n.format(own, { name, damage }) : localize('destroyed', { name });
  const melt = remains && wall.spec.remains?.meltsInFire ? { [MELT_FLAG]: { scene: scene.id, region: remains } } : {};
  await ChatMessage.create({ content: `<p>${text}</p>`, flags: { [MODULE_ID]: melt } } as never);
  await markDown(scene, ref);
  if (scene.tokens.has(token.id)) await token.delete();
}

const destroying = new Set<string>();

function onUpdateActor(actor: ActorPF2e): void {
  const token = actor.token as TokenDocumentPF2e | null;
  if (!isActiveGM() || !token || !isSectionToken(token)) return;
  if ((actor.attributes.hp?.value ?? 1) > 0 || destroying.has(token.uuid)) return;
  destroying.add(token.uuid);
  const scene = token.parent as ScenePF2e;
  enqueue(scene, sectionRef(token)!.region, () => destroySection(token).finally(() => destroying.delete(token.uuid)));
}

function feetToPixels(value: number): number {
  return value * pixelsPerFoot(canvas.scene as ScenePF2e | null);
}

function lineShapeFor(spec: WallSpec): object {
  return { type: 'line', x: 0, y: 0, length: feetToPixels(spec.lengthFeet), width: canvas.dimensions.size, rotation: 0 };
}

function burstShapeFor(spec: WallSpec): object {
  return { type: 'circle', x: 0, y: 0, radius: feetToPixels(spec.lengthFeet + (spec.aroundFeet ?? 0)) };
}

function ringShapeFor(spec: WallSpec): object {
  const half = spec.thick ? canvas.dimensions.size / 2 : canvas.dimensions.size / 10;
  return { type: 'ring', x: 0, y: 0, radius: feetToPixels(spec.ringRadiusFeet ?? 10), innerWidth: half, outerWidth: half };
}

/** The region shapes that hold a drawn wall: thin lines along square borders, or the squares themselves. */
function drawnShapes(spec: WallSpec, path: Point[]): object[] {
  const step = canvas.dimensions.size;
  if (spec.placement === 'squares') {
    return cellsOf(path, step).map(({ x, y }) => ({ type: 'rectangle', x, y, width: step, height: step }));
  }
  const width = step / 5;
  return segmentsOf(path).map(([x0, y0, x1, y1]) => ({ type: 'line', ...lineBetween({ x: x0, y: y0 }, { x: x1, y: y1 }), width }));
}

function regionData(spec: WallSpec, flag: WallFlag, shapes: object[]): object {
  return {
    name: spellName(spec),
    shapes,
    color: game.user.color.toString(),
    highlightMode: 'coverage',
    // Foundry measures a ring along its middle, which marks neither the burst's edge nor its surroundings'.
    displayMeasurements: spec.placement !== 'burst',
    visibility: CONST.REGION_VISIBILITY.LAYER,
    flags: { [MODULE_ID]: { [REGION_FLAG]: flag } },
  };
}

function canvasReady(): boolean {
  if (canvas.ready && canvas.scene) return true;
  warn('noScene');
  return false;
}

function draw(spec: WallSpec): Promise<Point[] | null> {
  if (!canvas.grid.isSquare) {
    warn('squareGrid');
    return Promise.resolve(null);
  }
  ui.notifications.info(localize(`drawHint.${spec.placement}`));
  return drawPath({
    mode: spec.placement === 'squares' ? 'squares' : 'edges',
    maxFeet: spec.lengthFeet,
    color: spec.style.color,
    label: (feet, max) => localize('length', { feet, max }),
    finishAtMax: spec.lengthFeet <= 5,
  });
}

type CreateRequest = { type: 'walls-create'; sceneId: string; data: object };

/** A player without permission to create regions hands the drawn wall to the active GM. */
async function createRegion(data: object): Promise<void> {
  const scene = canvas.scene as ScenePF2e | null;
  if (!scene) return;
  if (game.user.can('REGION_CREATE' as never)) {
    await scene.createEmbeddedDocuments('Region', [data] as never);
    return;
  }
  const gm = game.users.activeGM;
  if (!gm) {
    warn('noGM');
    return;
  }
  const request: CreateRequest = { type: 'walls-create', sceneId: scene.id, data };
  game.socket.emit(CHANNEL, request, { recipients: [gm.id] });
}

function onFlagRequest(message: Partial<FlagRequest>, senderId: string): void {
  const scene = game.scenes.get(message.sceneId ?? '') as ScenePF2e | undefined;
  const region = scene?.regions.get(message.regionId ?? '') as RegionDocumentPF2e | undefined;
  const wall = region ? wallOf(region) : null;
  const sender = game.users.get(senderId);
  if (!wall || !sender || !mayChoose(wall, sender) || !message.changes) return;
  const valid = validChange(wall, message.changes);
  if (valid) void wall.region.update({ flags: { [MODULE_ID]: { [REGION_FLAG]: valid } } });
}

function onSocket(message: { type?: string } & Partial<CreateRequest> & Partial<FlagRequest>, senderId: string): void {
  if (message.type === 'walls-flag' && isActiveGM()) onFlagRequest(message, senderId);
  if (message.type === 'walls-dismiss' && isActiveGM()) onDismissRequest(message as Partial<DismissRequest>, senderId);
  if (message.type !== 'walls-create' || !isActiveGM()) return;
  const scene = game.scenes.get(message.sceneId ?? '') as ScenePF2e | undefined;
  const flag = readFlag((message.data as { flags?: Record<string, Record<string, unknown>> })?.flags?.[MODULE_ID]?.[REGION_FLAG]);
  if (scene && flag) void scene.createEmbeddedDocuments('Region', [message.data] as never);
}

export interface PlaceOptions {
  spell?: SpellPF2e<ActorPF2e> | null;
  /** Places the ring form, for a spell that offers one at its rank. */
  ring?: boolean;
  /** Casts at this rank in place of the spell's own. */
  rank?: number;
}

function casterOf(options: PlaceOptions): ActorPF2e | null {
  return options.spell?.actor ?? (canvas.tokens.controlled[0]?.actor as ActorPF2e | undefined) ?? null;
}

/** A wall placed from a macro or a card button: a line or ring to drop, or a path to draw. */
export async function placeSpellWall(slug: string, options: PlaceOptions = {}): Promise<void> {
  const spec = specFor(slug);
  if (!spec) {
    warn('unknown');
    return;
  }
  if (!canvasReady()) return;
  const flag = flagFor(spec, options.spell ?? null, casterOf(options)?.uuid ?? null, options.rank);
  if (spec.placement === 'line') {
    const ring = options.ring && spec.ringFromRank && flag.rank >= spec.ringFromRank;
    await placeRegion(regionData(spec, flag, [ring ? ringShapeFor(spec) : lineShapeFor(spec)]));
    return;
  }
  if (spec.placement === 'burst') {
    await placeRegion(regionData(spec, flag, [burstShapeFor(spec)]));
    return;
  }
  const path = await draw(spec);
  if (path) await createRegion(regionData(spec, flag, drawnShapes(spec, path)));
}

/**
 * Clears what walls whose region is gone left behind: section tokens, lights, rubble and Foundry walls.
 * It runs through each wall's own queue, after any clean-up already under way, so nothing is deleted twice.
 */
function sweepOrphans(scene: ScenePF2e): void {
  if (!isActiveGM()) return;
  const referenced = new Set<string>();
  const add = (regionId: unknown) => {
    if (typeof regionId === 'string') referenced.add(regionId);
  };
  for (const token of scene.tokens.contents as TokenDocumentPF2e[]) add(sectionRef(token)?.region);
  for (const light of scene.lights.contents as unknown as { flags: Record<string, Record<string, unknown> | undefined> }[]) {
    add(light.flags[MODULE_ID]?.[LIGHT_FLAG]);
  }
  for (const region of scene.regions.contents) add((region.flags[MODULE_ID]?.[REMAINS_FLAG] as { region?: unknown } | undefined)?.region);
  for (const regionId of referenced) if (!scene.regions.get(regionId)) sync(scene, regionId);
  spellWalls.sweep(scene);
}

/**
 * Removes every spell wall from a scene, with whatever their fallen sections left. Each wall's rubble
 * goes in its own clean-up, after its tokens; the sweep takes rubble whose wall was already gone.
 */
export function clearSpellWalls(scene: ScenePF2e): void {
  dismiss(scene, wallsOn(scene).map((wall) => wall.region.id));
  sweepOrphans(scene);
}

/** Lays the wall down again where the GM draws or drops it: every section stands again, and damaged ones keep their damage. */
export async function redraw(wall: SpellWall): Promise<void> {
  if (!canvasReady()) return;
  const { spec, region } = wall;
  let shapes: object[] | null = null;
  if (spec.placement === 'line') {
    const ring = shapesOf(region).find((shape) => shape.type === 'ring' && !shape.hole);
    const placed = await placeRegion(
      { name: region.name, shapes: [ring ? ringShapeFor(spec) : lineShapeFor(spec)], color: game.user.color.toString(), displayMeasurements: true },
      { create: false },
    );
    shapes = placed ? shapeSources(placed).filter((shape) => !(shape as Shape).hole) : null;
  } else if (spec.placement === 'burst') {
    const placed = await placeRegion(
      { name: region.name, shapes: [burstShapeFor(spec)], color: game.user.color.toString(), displayMeasurements: false },
      { create: false },
    );
    shapes = placed ? burstShapes(placed, spec) : null;
  } else {
    const path = await draw(spec);
    shapes = path ? drawnShapes(spec, path) : null;
  }
  if (!shapes?.length) return;
  const scene = region.parent as ScenePF2e;
  const remains = remainsOf(scene, region.id);
  if (remains.length) await scene.deleteEmbeddedDocuments('Region', remains);
  await region.update({ shapes, flags: { [MODULE_ID]: { [REGION_FLAG]: { down: [], built: 0 } } } } as never);
}

/** `sync` marks the wall setting its own tokens back on their sections. */
interface SyncOptions {
  [MODULE_ID]?: { sync?: boolean };
}

/** A wall moves only by Redraw: any other move of a section's token puts it back on the wall. */
function onUpdateToken(token: TokenDocumentPF2e, changes: { x?: number; y?: number }, options: SyncOptions): void {
  if ((changes.x === undefined && changes.y === undefined) || options[MODULE_ID]?.sync) return;
  const ref = sectionRef(token);
  if (ref) sync(token.parent as ScenePF2e | null, ref.region);
}

/** Section tokens stay where their wall puts them; the token HUD's Redraw moves a wall. */
function onDrawToken(token: SectionToken): void {
  if (isSectionToken(token.document)) token._canDrag = () => false;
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
  const ref = token ? sectionRef(token) : null;
  const region = ref ? (token?.parent?.regions.get(ref.region) as RegionDocumentPF2e | undefined) : undefined;
  const wall = region ? wallOf(region) : null;
  const column = html.querySelector('.col.right');
  if (!game.user.isGM || !wall || !column) return;
  column.append(
    hudButton('fa-pen-ruler', localize('redraw'), () => void redraw(wall)),
    hudButton('fa-trash', localize('dismiss'), () => void wall.region.delete()),
  );
}

function wallSpell(message: ChatMessagePF2e): { spell: SpellPF2e<ActorPF2e>; spec: WallSpec } | null {
  if (!message.flags.pf2e.casting) return null;
  const item = message.item;
  if (!item?.isOfType('spell') || !item.actor) return null;
  const spec = specFor(item.slug ?? game.pf2e.system.sluggify(item.name));
  return spec ? { spell: item as SpellPF2e<ActorPF2e>, spec } : null;
}

function cardButton(label: string, onClick: () => void): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'spell-button';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  wrapper.append(button);
  return wrapper;
}

function meltedRemains(message: ChatMessagePF2e): RegionDocumentPF2e | null {
  const flag = message.flags[MODULE_ID]?.[MELT_FLAG] as { scene?: string; region?: string } | undefined;
  const scene = flag?.scene ? game.scenes.get(flag.scene) : null;
  return (scene?.regions.get(flag?.region ?? '') as RegionDocumentPF2e | undefined) ?? null;
}

/** The GM decides whether fire destroyed an ice section; melting clears its ice, terrain and drawing alike. */
function addMeltButton(message: ChatMessagePF2e, html: HTMLElement): void {
  const remains = game.user.isGM ? meltedRemains(message) : null;
  const content = html.querySelector('.message-content');
  if (!remains || !content) return;
  const button = cardButton(localize('melt'), () => {
    button.remove();
    void remains.delete();
  });
  content.append(button);
}

function choiceWall(message: ChatMessagePF2e): SpellWall | null {
  const flag = message.flags[MODULE_ID]?.[CHOICE_FLAG] as { scene?: string; region?: string } | undefined;
  const scene = flag?.scene ? game.scenes.get(flag.scene) : null;
  const region = scene?.regions.get(flag?.region ?? '') as RegionDocumentPF2e | undefined;
  return region ? wallOf(region) : null;
}

/** A metal names its Hardness and Hit Points; a wall of flesh's feature only itself. */
export function choiceLabel(wall: SpellWall, option: string): string {
  const { key } = wall.spec;
  const stats = wall.spec.defense?.(wall.flag.rank, option);
  return localize(`${key}.option`, {
    name: localize(`${key}.choices.${option}`),
    hardness: stats?.hardness ?? 0,
    hp: stats?.hp ?? 0,
  });
}

/** What a choice does, as the spell states it, for a choice with more to it than its statistics. */
export function choiceFeature(wall: SpellWall, option: string): string | null {
  const path = `${MODULE_ID}.walls.${wall.spec.key}.features.${option}`;
  return game.i18n.has(path) ? game.i18n.localize(path) : null;
}

/** The choice in force: the caster's, or the metal a wall of metal stands as until they choose. */
export function chosen(wall: SpellWall): string | null {
  const defense = wall.spec.defense?.(wall.flag.rank, wall.flag.choice) as { material?: string } | undefined;
  return defense?.material ?? wall.flag.choice;
}

/** One button per option the rank allows, the current one ticked; the caster's owner or the GM may change it. */
function addChoiceButtons(message: ChatMessagePF2e, html: HTMLElement): void {
  const wall = choiceWall(message);
  const content = html.querySelector('.message-content');
  if (!wall?.spec.choices || !content) return;
  const current = chosen(wall);
  const label = (option: string) => (option === current ? `✓ ${choiceLabel(wall, option)}` : choiceLabel(wall, option));
  const group = document.createElement('div');
  if (!mayChoose(wall, game.user)) {
    group.textContent = current ? label(current) : '';
  } else {
    for (const option of wall.spec.choices(wall.flag.rank)) {
      const button = cardButton(label(option), () => {
        void changeFlag(wall, { choice: option });
        for (const each of group.querySelectorAll('button')) each.disabled = true;
      });
      const feature = choiceFeature(wall, option);
      if (feature) button.dataset.tooltip = feature;
      group.append(button);
    }
  }
  content.append(group);
}

/** Every client redraws its choice cards when the choice lands, so the tick moves for everyone. */
function onChoiceChange(region: RegionDocumentPF2e, changes: object): void {
  if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${REGION_FLAG}.choice`)) return;
  for (const message of game.messages.contents as ChatMessagePF2e[]) {
    const flag = message.flags[MODULE_ID]?.[CHOICE_FLAG] as { region?: string } | undefined;
    if (flag?.region === region.id) void ui.chat.updateMessage(message);
  }
}

/** PF2e's card can't draw a wall with a shaped path or place a spell's ring form, so it gets buttons for those. */
function onRenderMessage(message: ChatMessagePF2e, html: HTMLElement): void {
  addMeltButton(message, html);
  addChoiceButtons(message, html);
  const found = wallSpell(message);
  const buttons = html.querySelector('.chat-card .card-buttons');
  if (!found || !buttons || !found.spell.actor.isOwner) return;
  const { spell, spec } = found;
  const name = spellName(spec);
  if (spec.placement === 'edges' || spec.placement === 'squares') {
    buttons.append(cardButton(localize('draw', { name }), () => void placeSpellWall(spec.slug, { spell })));
  }
  if (spec.ringFromRank && rankOf(spec, spell.rank) >= spec.ringFromRank) {
    buttons.append(cardButton(localize('ring', { name }), () => void placeSpellWall(spec.slug, { spell, ring: true })));
  }
}

/** Catches up on walls changed while no GM was connected. */
function syncAll(): void {
  if (!isActiveGM()) return;
  for (const scene of game.scenes as Iterable<ScenePF2e>) {
    for (const wall of wallsOn(scene)) sync(scene, wall.region.id);
    sweepOrphans(scene);
  }
}

export function hazardState(wall: SpellWall): HazardState {
  const scene = wall.region.parent as ScenePF2e | null;
  return {
    rank: wall.flag.rank,
    color: wall.flag.color,
    penalty: wall.flag.penalty,
    choice: chosen(wall),
    remains: !!scene && remainsOf(scene, wall.region.id).length > 0,
  };
}

export function hazardsOf(wall: SpellWall): Hazard[] {
  return wall.spec.hazards?.(hazardState(wall)) ?? [];
}

export function casterOfWall(wall: SpellWall): ActorPF2e | null {
  const actor = wall.flag.caster ? fromUuidSync(wall.flag.caster, { strict: false }) : null;
  return actor instanceof CONFIG.Actor.documentClass ? (actor as ActorPF2e) : null;
}

export function spellOf(wall: SpellWall): SpellPF2e<ActorPF2e> | null {
  return spellAt(wall.flag.spell);
}

export function registerWalls(): void {
  spellWalls.register();
  Hooks.on('preCreateRegion', onPreCreateRegion);
  Hooks.on('createRegion', onCreateRegion);
  Hooks.on('updateRegion', onRegionChange);
  Hooks.on('updateRegion', onChoiceChange);
  Hooks.on('updateRegion', onShapesChange);
  Hooks.on('deleteRegion', onRegionChange);
  Hooks.on('updateToken', onUpdateToken);
  Hooks.on('deleteToken', onDeleteToken);
  Hooks.on('preDeleteRegion', onPreDeleteRegion);
  Hooks.on('drawToken', onDrawToken);
  Hooks.on('updateActor', onUpdateActor);
  Hooks.on('renderTokenHUD', onRenderTokenHUD);
  Hooks.on('renderChatMessageHTML', onRenderMessage);
  Hooks.once('ready', () => {
    game.socket.on(CHANNEL, onSocket);
    syncAll();
  });
}
