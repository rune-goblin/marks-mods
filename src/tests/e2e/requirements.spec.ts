import { test, expect } from 'foundry-test';

test('a feature that an active module requires is on, and its checkbox is locked', async ({ gmPage }) => {
  await gmPage.evaluate(async () => {
    const w = window as any;
    w.game.modules.get('guided-test').flags['marks-mods'] = { requires: ['influence'] };
    await new w.foundry.applications.settings.SettingsConfig().render({ force: true });
  });
  const config = gmPage.locator('#settings-config');
  await config.locator('button[data-tab="marks-mods"]').click();
  const box = config.locator('input[name="marks-mods.featureInfluence"]');
  await expect(box).toBeChecked();
  await expect(box).toBeDisabled();
  await expect(config).toContainText('Required by Guided Test.');
  await expect(config.locator('input[name="marks-mods.featureFog"]')).toBeEnabled();
  const submitted = await gmPage.evaluate(() => {
    const w = window as any;
    const form = document.querySelector<HTMLFormElement>('#settings-config form, form#settings-config')!;
    return Object.keys(new w.foundry.applications.ux.FormDataExtended(form).object);
  });
  expect(submitted).toContain('marks-mods.featureFog');
  expect(submitted).not.toContain('marks-mods.featureInfluence');
});
