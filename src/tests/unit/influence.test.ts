import { describe, expect, it } from 'vitest';
import en from '../../../lang/en.json';
import {
  checkSlug,
  crossedThresholds,
  difficultyOf,
  effectOf,
  hintKey,
  inlineCheck,
  issues,
  levelDC,
  LORE,
  meterGroups,
  newEncounter,
  newCheck,
  gainedBefore,
  nextSkills,
  scoreRoll,
  withGained,
  playerView,
  reconcile,
  relevelDC,
  rolledCheck,
  shiftedChecks,
  withoutSkill,
  type InfluenceEncounter,
} from '@/influence/model';

function encounter(): InfluenceEncounter {
  let n = 0;
  return {
    ...newEncounter(() => `new${n++}`),
    name: 'The Abbot',
    level: 5,
    discovery: [{ ...newCheck('see', 'perception', 5) }],
    skills: [newCheck('talk', 'diplomacy', 5), { ...newCheck('pray', 'religion', 5), hint: 'quote the founder' }],
    thresholds: [{ id: 'four', points: 4, text: 'He opens the gate.' }],
    resistances: [{ id: 'threat', text: 'Threats offend him.', dc: 5, covers: null }],
    weaknesses: [{ id: 'piety', text: 'Piety moves him.', dc: 2, covers: ['pray'] }],
  };
}

const state = (edit = {}) => ({ shown: true, points: 0, round: 1, revealed: [], active: [], ...edit });

describe('level-based DCs', () => {
  it.each([
    [-1, 13],
    [0, 14],
    [5, 20],
    [12, 30],
    [20, 40],
    [25, 50],
  ])('gives level %i a standard DC of %i', (level, dc) => {
    expect(levelDC(level)).toBe(dc);
  });

  it('has no DC past the table', () => {
    expect(levelDC(26)).toBeNull();
    expect(levelDC(null)).toBeNull();
  });

  it('takes the level off under Proficiency Without Level', () => {
    expect(levelDC(5, 'hard', true)).toBe(17);
    expect(levelDC(-1, 'standard', true)).toBe(13);
    expect(difficultyOf(5, 17, true)).toBe('hard');
  });

  it('names the difficulty a DC matches', () => {
    expect(difficultyOf(5, 22)).toBe('hard');
    expect(difficultyOf(5, 21)).toBeNull();
  });

  it('moves a DC set by difficulty with the level and leaves a typed one', () => {
    expect(relevelDC(22, 5, 7)).toBe(25);
    expect(relevelDC(21, 5, 7)).toBe(21);
    expect(relevelDC(22, 5, null)).toBe(22);
  });
});

describe('modifiers in force', () => {
  it('shifts only the skills each one covers', () => {
    expect(shiftedChecks(encounter(), ['threat', 'piety']).map((check) => check.dc)).toEqual([25, 23]);
  });
});

describe('playerView', () => {
  it('holds nothing the GM has yet to reveal', () => {
    const text = JSON.stringify(playerView(encounter(), state()));
    for (const secret of ['quote the founder', 'Threats offend him.', 'He opens the gate.', 'diplomacy']) expect(text).not.toContain(secret);
  });

  it('gives a revealed skill its hint and its DC after modifiers', () => {
    const view = playerView(encounter(), state({ revealed: ['pray'], active: ['piety'] }));
    expect(view.checks.skills).toEqual([{ id: 'pray', skill: 'religion', lore: '', dc: 18, hint: 'quote the founder' }]);
  });
});

describe('editing an encounter in play', () => {
  it('keeps what players know when rows move', () => {
    const edited = encounter();
    edited.skills.reverse();
    const view = playerView(edited, reconcile(state({ points: 3, revealed: ['pray'] }), edited));
    expect(view.checks.skills.map((check) => check.id)).toEqual(['pray']);
  });

  it('drops deleted entries from the state and keeps the total', () => {
    const edited = { ...encounter(), weaknesses: [] };
    expect(reconcile(state({ points: 3, revealed: ['piety', 'talk'], active: ['piety'] }), edited)).toMatchObject({
      points: 3,
      revealed: ['talk'],
      active: [],
    });
  });

  it('flags a modifier whose only skill was deleted', () => {
    const before = encounter();
    const after = { ...before, ...withoutSkill(before, 'pray') };
    expect(issues(after)).toEqual([{ key: 'covers', step: 'modifiers', id: 'piety' }]);
  });
});

describe('issues', () => {
  it('passes a complete encounter', () => {
    expect(issues(encounter())).toEqual([]);
  });

  it('asks for a name, DCs and result text on a new one', () => {
    let n = 0;
    const keys = new Set(issues(newEncounter(() => `${n++}`)).map((issue) => issue.key));
    expect([...keys].sort()).toEqual(['dc', 'name', 'thresholdText']);
  });

  it('flags an unnamed lore and results out of order', () => {
    const c = encounter();
    c.skills[0]!.skill = LORE;
    c.thresholds.push({ id: 'low', points: 2, text: 'He nods.' });
    expect(issues(c)).toEqual([
      { key: 'lore', step: 'skills', id: 'talk' },
      { key: 'order', step: 'results', id: 'low' },
    ]);
  });
});

describe('posted checks', () => {
  it.each([
    ['Heraldry', 'heraldry-lore'],
    ['Heraldry Lore', 'heraldry-lore'],
    ["Pharasma's Church lore ", 'pharasmas-church-lore'],
    ['Folklore', 'folklore-lore'],
  ])('rolls the lore %s as %s', (lore, slug) => {
    expect(checkSlug({ skill: LORE, lore })).toBe(slug);
  });

  it('keep the hint out of chat', () => {
    const text = inlineCheck(encounter().skills[1]!, 'skills', 'abc');
    expect(text).toContain('@Check[religion|dc:20|');
    expect(text).not.toContain('quote the founder');
  });

  it('name their encounter in the roll they lead to', () => {
    expect(rolledCheck(['skill-check', 'marks-mods:influence:discovery:aBc123'])).toEqual({ group: 'discovery', encounterId: 'aBc123' });
    expect(rolledCheck(['skill-check'])).toBeNull();
  });
});

describe('the GM guide', () => {
  it('offers the unknown skills from the lowest DC up, after modifiers', () => {
    const played = { encounter: encounter(), state: state({ active: ['piety'] }) };
    expect(nextSkills(played, 2).map((check) => [check.id, check.dc])).toEqual([
      ['pray', 18],
      ['talk', 20],
    ]);
  });

  it('scores a roll, and lets a reroll replace what the first roll gained', () => {
    expect(scoreRoll(2, 'criticalSuccess')).toEqual({ to: 4, gained: 2 });
    expect(scoreRoll(4, 'failure', 2)).toEqual({ to: 2, gained: 0 });
    expect(scoreRoll(4, 'criticalSuccess', 2)).toEqual({ to: 4, gained: 2 });
    expect(scoreRoll(1, 'success', -1)).toEqual({ to: 3, gained: 1 });
  });

  it('takes nothing back from a reroll of a critical failure at 0 Influence', () => {
    const { gained } = scoreRoll(0, 'criticalFailure');
    expect(gained).toBe(0);
    expect(scoreRoll(0, 'success', gained).to).toBe(1);
  });

  it('keeps what a roll gained among its options', () => {
    const options = ['skill-check', 'marks-mods:influence:skills:aBc123'];
    const marked = withGained(options, 2);
    expect(gainedBefore(options)).toBe(0);
    expect(gainedBefore(marked)).toBe(2);
    expect(rolledCheck(marked)).toEqual({ group: 'skills', encounterId: 'aBc123' });
    expect(withGained(marked, 0)).toEqual(options);
    expect(gainedBefore(withGained(marked, -1))).toBe(-1);
  });

  it('names a result only as the total passes it', () => {
    const { thresholds } = encounter();
    expect(crossedThresholds(thresholds, 3, 5)).toHaveLength(1);
    expect(crossedThresholds(thresholds, 4, 5)).toHaveLength(0);
  });
});

describe('building a new encounter', () => {
  it('needs an entry for both Influence and Discovery', () => {
    const found = issues({ ...encounter(), discovery: [], skills: [], resistances: [], weaknesses: [] });
    expect(found).toEqual([
      { key: 'noSkills', step: 'skills' },
      { key: 'noDiscovery', step: 'discovery' },
    ]);
  });

  it('gives every skill its own hint in each group', () => {
    const { hints } = en['marks-mods'].influence;
    const skills = Object.keys(hints.skills);
    expect(Object.keys(hints.discovery)).toEqual(skills);
    expect(new Set([...Object.values(hints.skills), ...Object.values(hints.discovery)]).size).toBe(skills.length * 2);
    for (const skill of skills) expect(hintKey('discovery', skill)).toBe(`hints.discovery.${skill}`);
    expect(hintKey('skills', 'piloting')).toBe('hints.skills.lore');
  });
});

describe('the effect of a resistance or weakness', () => {
  it.each([
    [2, 'typical'],
    [5, 'strong'],
    [0, 'other'],
    [3, 'custom'],
    [null, 'custom'],
  ])('reads a DC change of %s as %s', (dc, effect) => {
    expect(effectOf(dc)).toBe(effect);
  });

  it('needs a number for a custom change, and skills only for a DC change', () => {
    const [threat] = encounter().resistances;
    const found = (change: object) => issues({ ...encounter(), resistances: [{ ...threat!, ...change }] });
    expect(found({ dc: null })).toEqual([{ key: 'change', step: 'modifiers', id: 'threat' }]);
    expect(found({ dc: 0, covers: [] })).toEqual([]);
    expect(found({ dc: 2, covers: [] })).toEqual([{ key: 'covers', step: 'modifiers', id: 'threat' }]);
  });
});

describe('meter groups', () => {
  it.each([
    ['ends each group on a threshold', [4, 6], 0, [[1, 2, 3, 4], [5, 6]]],
    ['stops at the last threshold when the points pass it', [2], 4, [[1, 2]]],
    ['grows with the points without thresholds', [], 3, [[1, 2, 3]]],
    ['sorts thresholds and drops repeats and zero', [3, 0, 1, 3], 0, [[1], [2, 3]]],
    ['keeps one mark without thresholds', [], 0, [[1]]],
  ])('%s', (_name, thresholds, points, groups) => {
    expect(meterGroups(thresholds, points)).toEqual(groups);
  });
});
