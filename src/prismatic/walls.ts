import { SENSE, regionWalls } from '@/shared/regionWalls';
import { activeLayers, wallSegments } from './rules';
import { wallOf } from './wall';

/**
 * The opaque wall blocks sight and nothing else: creatures pass through, and sound and light carry.
 * The walls exist while any layer stands, since counteracting the last one ends the spell.
 */
export const visionWalls = regionWalls({
  flag: 'prismaticRegion',
  senses: { move: SENSE.NONE, sight: SENSE.NORMAL, light: SENSE.NONE, sound: SENSE.NONE },
  segmentsOf(region) {
    const wall = wallOf(region);
    return wall && activeLayers(wall.layers).length ? wallSegments(wall.geometry) : [];
  },
  owns: (region) => !!wallOf(region),
});
