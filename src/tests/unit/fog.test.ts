import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFog } from '@/fog/clear';
import { extendResetTool } from '@/fog';

const calls: string[] = [];
const update = vi.fn(async (_updates: any[]) => void calls.push('update'));
const create = vi.fn(async (_data: any[]) => void calls.push('create'));
const confirm = vi.fn(async () => false);
const collection = new Map<string, unknown>();
const gm = { id: 'gm', isGM: true };

beforeEach(() => {
  calls.length = 0;
  collection.clear();
  vi.clearAllMocks();
  vi.stubGlobal('game', {
    user: gm,
    collections: new Map([['FogExploration', collection]]),
    i18n: { localize: (key: string) => key },
  });
  vi.stubGlobal('ui', { notifications: { info: vi.fn(), warn: vi.fn() } });
  vi.stubGlobal('foundry', { applications: { api: { DialogV2: { confirm } } } });
  vi.stubGlobal('canvas', {
    scene: { id: 'scene', levels: [{ id: 'ground' }, { id: 'upper' }] },
    fog: {
      tokenVision: true,
      fogExploration: true,
      save: async () => void calls.push('save'),
      sync: async () => void calls.push('sync'),
    },
  });
  vi.stubGlobal('getDocumentClass', () => ({
    database: { get: async () => [{ id: 'fog1', level: 'ground' }] },
    updateDocuments: update,
    createDocuments: create,
  }));
});

afterEach(() => vi.unstubAllGlobals());

describe('clearFog', () => {
  it('explores every level of the GM fog before syncing it to the players', async () => {
    await clearFog();
    expect(calls).toEqual(['save', 'update', 'create', 'sync']);
    expect(update.mock.calls[0]![0]).toMatchObject([{ _id: 'fog1' }]);
    expect(create.mock.calls[0]![0]).toMatchObject([{ scene: 'scene', level: 'upper', user: 'gm' }]);
    expect(collection.has('fog1')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([
    ['a player calls it', () => vi.stubGlobal('game', { ...game, user: { id: 'player', isGM: false } }), 'gmOnly'],
    ['no Scene is in view', () => vi.stubGlobal('canvas', { ...canvas, scene: null }), 'noScene'],
    ['token vision is off', () => Object.assign(canvas.fog, { tokenVision: false }), 'disabled'],
    ['fog exploration is off', () => Object.assign(canvas.fog, { fogExploration: false }), 'disabled'],
  ])('rejects without touching the fog when %s', async (_case, arrange, key) => {
    arrange();
    await expect(clearFog()).rejects.toThrow(`marks-mods.fog.${key}`);
    expect(calls).toEqual([]);
  });

  it('rejects when the sync fails', async () => {
    Object.assign(canvas.fog, { sync: () => Promise.reject(new Error('sync failed')) });
    await expect(clearFog()).rejects.toThrow('sync failed');
    expect(ui.notifications.info).not.toHaveBeenCalled();
  });
});

describe('extendResetTool', () => {
  function resetTool() {
    const reset = vi.fn();
    const tool = { onChange: reset as (event?: unknown, active?: boolean) => void, toolclip: { items: [] as object[] } };
    extendResetTool({ lighting: { tools: { reset: tool } } } as never);
    return { reset, tool };
  }

  it('keeps the reset on a plain click', () => {
    const { reset, tool } = resetTool();
    tool.onChange({ shiftKey: false }, true);
    expect(reset).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks to clear on a shift-click', () => {
    const { reset, tool } = resetTool();
    tool.onChange({ shiftKey: true }, true);
    expect(reset).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('warns when the Scene has no fog exploration', () => {
    (canvas.fog as { fogExploration: boolean }).fogExploration = false;
    const { tool } = resetTool();
    tool.onChange({ shiftKey: true }, true);
    expect(confirm).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledOnce();
  });

  it('adds the shift-click line to the toolclip', () => {
    expect(resetTool().tool.toolclip.items).toHaveLength(1);
  });
});
