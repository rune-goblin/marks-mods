import type { ActorPF2e, RegionDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { rankOf, specFor } from './specs';

type Flags = Record<string, Record<string, unknown> | undefined>;

interface EdgeLike {
  object?: { document?: { flags?: Flags; parent?: { regions?: { get(id: string): RegionDocumentPF2e | undefined } } } };
}

interface SweepLike {
  config: { type?: string; source?: { object?: { actor?: ActorPF2e | null } } };
}

type TestEdge = (this: SweepLike, edge: EdgeLike, edgeTypes: unknown) => boolean;

/** The senses that see through the spell wall behind this edge, or null for any other edge. */
function seeThroughOf(edge: EdgeLike): string[] | null {
  const wall = edge.object?.document;
  const regionId = wall?.flags?.[MODULE_ID]?.spellWallRegion;
  if (typeof regionId !== 'string') return null;
  const region = wall?.parent?.regions?.get(regionId);
  const flag = region?.flags[MODULE_ID]?.spellWall as { slug?: string; rank?: number } | undefined;
  const spec = specFor(flag?.slug);
  return spec?.seeThrough ? spec.seeThrough(rankOf(spec, flag?.rank)) : null;
}

function senseTypes(actor: ActorPF2e | null | undefined): string[] {
  const senses = (actor?.system as { perception?: { senses?: { type?: string }[] } } | undefined)?.perception?.senses;
  return Array.isArray(senses) ? senses.flatMap((sense) => (sense.type ? [sense.type] : [])) : [];
}

/**
 * Foundry walls block sight for every viewer alike, but Wall of Shadow lets darkvision see through
 * at lower ranks. Each token's sight leaves the wall out when the token has the sense its rank
 * needs; light, sound and movement still meet the wall as built.
 */
export function registerSight(): void {
  const sweep = foundry.canvas.geometry.ClockwiseSweepPolygon.prototype as unknown as { _testEdgeInclusion: TestEdge };
  const original = sweep._testEdgeInclusion;
  sweep._testEdgeInclusion = function (edge, edgeTypes) {
    if (!original.call(this, edge, edgeTypes)) return false;
    if (this.config.type !== 'sight') return true;
    const through = seeThroughOf(edge);
    if (!through) return true;
    return !senseTypes(this.config.source?.object?.actor).some((type) => through.includes(type));
  };
}
