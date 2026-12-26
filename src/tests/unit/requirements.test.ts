import { describe, expect, it } from 'vitest';
import { requiredBy } from '@/requirements';

const asks = (requires: unknown) => ({ 'marks-mods': { requires } });

describe('features that other modules require', () => {
  it('names only the active modules that ask for the feature', () => {
    const modules = [
      { title: 'Points of Interest', active: true, flags: asks(['influence']) },
      { title: 'Switched off', active: false, flags: asks(['influence']) },
      { title: 'Wants walls', active: true, flags: asks(['walls']) },
      { title: 'Malformed', active: true, flags: asks('influence') },
      { title: 'No flags', active: true },
    ];
    expect(requiredBy('influence', modules)).toEqual(['Points of Interest']);
    expect(requiredBy('fog', modules)).toEqual([]);
  });
});
