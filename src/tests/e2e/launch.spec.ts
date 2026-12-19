import { test, expect } from 'foundry-test';

test.describe('Module launches', () => {
  test('exposes the public API', async ({ gmPage, moduleId }) => {
    const api = await gmPage.evaluate((id) => {
      const entries = Object.entries(game.modules.get(id).api ?? {});
      return Object.fromEntries(entries.map(([key, value]) => [key, typeof value]));
    }, moduleId);
    expect(api).toMatchObject({
      version: 'string',
      openAwardXp: 'function',
      awardXp: 'function',
      sparklePCs: 'function',
    });
  });
});
