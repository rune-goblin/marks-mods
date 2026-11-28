import type { ActorPF2e, ChatMessagePF2e, ItemPF2e, RegionDocumentPF2e, SpellPF2e } from 'foundry-pf2e';

export type ShapeSource = { type: string; x: number; y: number; length?: number; rotation?: number; radius?: number };

export function shapeSources(region: RegionDocumentPF2e): ShapeSource[] {
  return (region.shapes as unknown as { toObject(): ShapeSource }[]).map((shape) => shape.toObject());
}

export function feet(distance: number): number {
  return (distance / canvas.dimensions.distance) * canvas.dimensions.size;
}

export interface MoveArgs {
  shape: { updateSource(data: object): unknown };
  position: { x: number; y: number };
  snap: boolean;
}

interface RegionPlacer {
  placeRegion(
    data: object,
    options?: { create?: boolean; onMove?: (args: MoveArgs) => boolean | void },
  ): Promise<RegionDocumentPF2e | null>;
}

// The bundled typings predate v14's placeRegion.
export function placeRegion(
  data: object,
  options?: { create?: boolean; onMove?: (args: MoveArgs) => boolean | void },
): Promise<RegionDocumentPF2e | null> {
  return (canvas.regions as unknown as RegionPlacer).placeRegion(data, options);
}

export function lineShape(lengthFeet: number): ShapeSource {
  return { type: 'line', x: 0, y: 0, length: feet(lengthFeet), width: canvas.dimensions.size, rotation: 0 } as ShapeSource;
}

/** Lets the user place a fresh line and moves the region's line there, leaving its other shapes. */
export async function redrawLine(region: RegionDocumentPF2e, lengthFeet: number): Promise<void> {
  const placed = await placeRegion(
    { name: region.name, shapes: [lineShape(lengthFeet)], color: game.user.color.toString(), displayMeasurements: true },
    { create: false },
  );
  const line = placed ? shapeSources(placed).find((candidate) => candidate.type === 'line') : null;
  if (!line) return;
  const others = shapeSources(region).filter((candidate) => candidate.type !== 'line');
  await region.update({ shapes: [line, ...others] } as never);
}

export function moveShape(region: RegionDocumentPF2e, type: string, to: (shape: ShapeSource) => ShapeSource): object[] {
  return shapeSources(region).map((shape) => (shape.type === type ? to(shape) : shape));
}

interface OriginFlag {
  slug?: string;
  actor?: string;
  uuid?: string;
}

export function pf2eRegionFlags(region: RegionDocumentPF2e): { origin?: OriginFlag; messageId?: string } {
  return (region.flags.pf2e ?? {}) as { origin?: OriginFlag; messageId?: string };
}

export function spellAt(uuid: string | null | undefined): SpellPF2e<ActorPF2e> | null {
  const item = uuid ? fromUuidSync<ItemPF2e>(uuid, { strict: false }) : null;
  return item instanceof CONFIG.Item.documentClass && item.isOfType('spell') && item.actor
    ? (item as SpellPF2e<ActorPF2e>)
    : null;
}

/** The spell behind a region PF2e placed from a spell card. */
export function castSpell(region: RegionDocumentPF2e): SpellPF2e<ActorPF2e> | null {
  const { origin, messageId } = pf2eRegionFlags(region);
  const message = messageId ? (game.messages.get(messageId) as ChatMessagePF2e | undefined) : undefined;
  // The card's spell carries the casting entry; a wand or scroll's spell exists only there.
  const fromCard = message?.item?.isOfType('spell') ? (message.item as SpellPF2e<ActorPF2e>) : null;
  return fromCard ?? spellAt(origin?.uuid);
}
