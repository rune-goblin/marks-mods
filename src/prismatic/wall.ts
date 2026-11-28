import type { ActorPF2e, RegionDocumentPF2e, ScenePF2e, SpellPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import {
  castSpell,
  feet,
  lineShape,
  pf2eRegionFlags,
  placeRegion,
  redrawLine,
  shapeSources,
  spellAt,
  type MoveArgs,
} from '@/shared/regions';
import {
  KINDS,
  SPHERE_RADIUS_FEET,
  WALL_LENGTH_FEET,
  allLayers,
  kindOfSlug,
  lineEnds,
  nearestCorner,
  readKind,
  readLayers,
  type Geometry,
  type LayerId,
  type Layers,
  type LineShape,
  type Point,
  type Rect,
  type WallKind,
} from './rules';

export const WALL_FLAG = 'prismaticWall';

export interface WallFlag {
  kind: WallKind;
  layers: Layers;
  dc: number | null;
  caster: string | null;
  spell: string | null;
}

export interface Wall extends WallFlag {
  region: RegionDocumentPF2e;
  geometry: Geometry;
}

export function localize(key: string, data?: Record<string, string | number>): string {
  const path = `${MODULE_ID}.prismatic.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
}

export function warn(key: string, data?: Record<string, string | number>): void {
  ui.notifications.warn(localize(`warn.${key}`, data));
}

export function spellName(kind: WallKind): string {
  return localize(`names.${kind}`);
}

function readWallFlag(value: unknown): WallFlag | null {
  if (!value || typeof value !== 'object') return null;
  const flag = value as Partial<WallFlag>;
  const text = (field: unknown) => (typeof field === 'string' ? field : null);
  return {
    kind: readKind(flag.kind),
    layers: readLayers(flag.layers),
    dc: typeof flag.dc === 'number' && flag.dc > 0 ? flag.dc : null,
    caster: text(flag.caster),
    spell: text(flag.spell),
  };
}

// The bundled typings predate v14's line shape.
type Shape = { type: string; x?: number; y?: number; length?: number; rotation?: number; radius?: number };

function shapeOf(region: RegionDocumentPF2e, type: 'line' | 'circle'): Shape | null {
  return (region.shapes as unknown as Shape[]).find((candidate) => candidate.type === type) ?? null;
}

function geometryOf(region: RegionDocumentPF2e, kind: WallKind): Geometry | null {
  if (kind === 'sphere') {
    const circle = shapeOf(region, 'circle');
    if (!circle?.radius) return null;
    return { type: 'circle', center: { x: circle.x ?? 0, y: circle.y ?? 0 }, radius: circle.radius };
  }
  const line = shapeOf(region, 'line');
  if (!line) return null;
  const shape: LineShape = { x: line.x ?? 0, y: line.y ?? 0, length: line.length ?? 0, rotation: line.rotation ?? 0 };
  return { type: 'line', ends: lineEnds(shape) };
}

export function wallOf(region: RegionDocumentPF2e): Wall | null {
  const flag = readWallFlag(region.flags[MODULE_ID]?.[WALL_FLAG]);
  const geometry = flag ? geometryOf(region, flag.kind) : null;
  return flag && geometry ? { ...flag, region, geometry } : null;
}

export function wallsOnCanvas(): Wall[] {
  return [...(canvas.scene?.regions ?? [])].flatMap((region) => wallOf(region) ?? []);
}

function spellDC(spell: SpellPF2e<ActorPF2e> | null): number | null {
  const dc = spell?.spellcasting?.statistic?.dc.value ?? null;
  return dc && dc > 0 ? dc : null;
}

function flagFor(kind: WallKind, spell: SpellPF2e<ActorPF2e> | null, caster: ActorPF2e | null): WallFlag {
  return {
    kind,
    layers: allLayers(),
    dc: spellDC(spell),
    caster: (spell?.actor ?? caster)?.uuid ?? null,
    spell: spell?.uuid ?? null,
  };
}

/**
 * A region PF2e places from a spell card's area becomes the wall. Writing into the pending
 * creation keeps it on the placing client, so no GM needs to be online. The rainbow drawn along
 * the region stands in for its own highlight, which stays visible on the Regions layer.
 */
function onPreCreateRegion(region: RegionDocumentPF2e): void {
  const kind = kindOfSlug(pf2eRegionFlags(region).origin?.slug);
  const geometry = kind ? geometryOf(region, kind) : null;
  if (!kind || !geometry || region.flags[MODULE_ID]?.[WALL_FLAG]) return;
  const spell = castSpell(region);
  const flag = flagFor(kind, spell, null);
  flag.caster ??= pf2eRegionFlags(region).origin?.actor ?? null;
  const center = geometry.type === 'circle' ? casterCorner(region, spell?.actor ?? null, geometry.center) : null;
  region.updateSource({
    visibility: CONST.REGION_VISIBILITY.LAYER,
    flags: { [MODULE_ID]: { [WALL_FLAG]: flag } },
    ...(center ? { shapes: movedCircle(region, center) } : {}),
  });
}

function casterSpace(caster: ActorPF2e | null, scene: unknown): Rect | null {
  const token = caster?.getActiveTokens(true, false).find((candidate) => candidate.document.parent === scene);
  return token?.bounds ?? null;
}

/** PF2e's placement snaps a burst to any grid point; the sphere belongs on a corner of the caster's space. */
function casterCorner(region: RegionDocumentPF2e, caster: ActorPF2e | null, center: Point): Point | null {
  const space = casterSpace(caster, region.parent);
  return space ? nearestCorner(center, space) : null;
}

function movedCircle(region: RegionDocumentPF2e, center: Point): object[] {
  return (region.shapes as unknown as { type: string; toObject(): object }[]).map((shape) =>
    shape.type === 'circle' ? { ...shape.toObject(), ...center } : shape.toObject(),
  );
}

export function registerWallCreation(): void {
  Hooks.on('preCreateRegion', onPreCreateRegion);
}

export async function setLayer(wall: Wall, layer: LayerId, active: boolean): Promise<void> {
  await wall.region.update({ flags: { [MODULE_ID]: { [WALL_FLAG]: { layers: { [layer]: active } } } } });
}

export async function setDC(wall: Wall, dc: number | null): Promise<void> {
  await wall.region.update({ flags: { [MODULE_ID]: { [WALL_FLAG]: { dc } } } });
}

export function casterOf(wall: { caster: string | null }): ActorPF2e | null {
  const actor = wall.caster ? fromUuidSync(wall.caster, { strict: false }) : null;
  return actor instanceof CONFIG.Actor.documentClass ? (actor as ActorPF2e) : null;
}

export function spellOf(wall: { spell: string | null }): SpellPF2e<ActorPF2e> | null {
  return spellAt(wall.spell ?? undefined);
}

interface PlaceOptions {
  /** The cast spell, which supplies the caster and DC. */
  spell?: SpellPF2e<ActorPF2e> | null;
  dc?: number;
}

function regionData(kind: WallKind, shape: object, flag: WallFlag): object {
  return {
    name: spellName(kind),
    shapes: [shape],
    color: game.user.color.toString(),
    highlightMode: 'coverage',
    displayMeasurements: true,
    visibility: CONST.REGION_VISIBILITY.LAYER,
    flags: { [MODULE_ID]: { [WALL_FLAG]: flag } },
  };
}

function startPlacing(
  kind: WallKind,
  shape: object,
  options: PlaceOptions,
  onMove?: (args: MoveArgs) => boolean | void,
): Promise<RegionDocumentPF2e | null> {
  const caster = options.spell?.actor ?? canvas.tokens.controlled[0]?.actor ?? null;
  const flag = flagFor(kind, options.spell ?? null, caster);
  if (options.dc) flag.dc = options.dc;
  return placeRegion(regionData(kind, shape, flag), { onMove });
}

/** A sphere's centre stays on a grid corner; a wall's origin takes the grid points any placement does. */
type SnapMode = Parameters<typeof canvas.grid.getSnappedPoint>[1]['mode'];

function snapFor(kind: WallKind): SnapMode {
  const modes = CONST.GRID_SNAPPING_MODES;
  return (kind === 'sphere' ? modes.VERTEX : modes.CENTER | modes.VERTEX | modes.EDGE_MIDPOINT) as SnapMode;
}

export async function moveWall(wall: Wall, delta: Point, snap: boolean): Promise<void> {
  const type = wall.geometry.type;
  const shapes = shapeSources(wall.region).map((shape) => {
    if (shape.type !== type) return shape;
    const moved = { x: shape.x + delta.x, y: shape.y + delta.y };
    const point = snap ? canvas.grid.getSnappedPoint(moved, { mode: snapFor(wall.kind) }) : moved;
    return { ...shape, x: point.x, y: point.y };
  });
  await wall.region.update({ shapes } as never);
}

/** Draws the wall's line again and moves the wall there, keeping its layers, DC and caster. */
export async function redrawWall(wall: Wall): Promise<void> {
  if (canvasReady() && wall.geometry.type === 'line') await redrawLine(wall.region, WALL_LENGTH_FEET);
}

function canvasReady(): boolean {
  if (canvas.ready && canvas.scene) return true;
  warn('noScene');
  return false;
}

/** A wall for a caster who never placed it through PF2e's card, or a GM placing one by hand. */
export async function placePrismaticWall(options: PlaceOptions = {}): Promise<RegionDocumentPF2e | null> {
  if (!canvasReady()) return null;
  return startPlacing('wall', lineShape(WALL_LENGTH_FEET), options);
}

/**
 * A sphere placed by hand. The centre follows the mouse to the nearest corner of the caster's
 * space, or to any grid corner when the caster has no token here. Shift frees it.
 */
export async function placePrismaticSphere(options: PlaceOptions = {}): Promise<RegionDocumentPF2e | null> {
  if (!canvasReady()) return null;
  const caster = options.spell?.actor ?? canvas.tokens.controlled[0]?.actor ?? null;
  const space = casterSpace(caster, canvas.scene);
  const onMove = ({ shape, position, snap }: MoveArgs): boolean => {
    const center = !snap
      ? position
      : space
        ? nearestCorner(position, space)
        : canvas.grid.getSnappedPoint(position, { mode: CONST.GRID_SNAPPING_MODES.VERTEX });
    shape.updateSource({ x: center.x, y: center.y });
    return false;
  };
  const shape = { type: 'circle', x: 0, y: 0, radius: feet(SPHERE_RADIUS_FEET) };
  return startPlacing('sphere', shape, options, onMove);
}

export async function clearPrismaticWalls(scene: ScenePF2e): Promise<void> {
  const ids = scene.regions.contents.filter((region) => region.flags[MODULE_ID]?.[WALL_FLAG]).map((region) => region.id);
  if (ids.length) await scene.deleteEmbeddedDocuments('Region', ids);
}

export function wallName(wall: Wall): string {
  const caster = casterOf(wall);
  const spell = spellName(wall.kind);
  return caster ? localize('titleBy', { spell, name: caster.name }) : spell;
}

export function spellImg(wall: { kind: WallKind; spell: string | null }): string {
  return spellOf(wall)?.img ?? KINDS[wall.kind].img;
}
