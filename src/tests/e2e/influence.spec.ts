import type { Locator, Page } from '@playwright/test';
import { test, expect } from 'foundry-test';

const panel = (page: Page) => page.locator('#marks-mods-influence');
const button = (page: Page, name: string | RegExp) => panel(page).getByRole('button', { name });

test('a GM builds an influence encounter on a scene, runs it and edits it in play', async ({ gmPage, playerPage }) => {
  test.setTimeout(120_000);
  const { sceneId, actorId, prior } = await gmPage.evaluate(async () => {
    const w = window as any;
    const prior = game.scenes.active?.id ?? null;
    const actor = await w.Actor.create({
      name: '__e2e_Abbot',
      type: 'npc',
      system: { details: { level: { value: 5 } }, perception: { mod: 12 }, saves: { will: { value: 14 } } },
    });
    const scene = await Scene.create({ name: '__e2e_Influence', width: 1000, height: 1000, navigation: true });
    await scene.createEmbeddedDocuments('Token', [await actor.getTokenDocument({ x: 200, y: 200 }).then((t: any) => t.toObject())]);
    await scene.activate();
    return { sceneId: scene.id, actorId: actor.id, prior };
  });

  try {
    await gmPage.waitForFunction((id) => canvas.ready && canvas.scene?.id === id, sceneId);
    await playerPage.waitForFunction((id) => canvas.ready && canvas.scene?.id === id, sceneId);
    await expect(panel(gmPage)).toHaveCount(0);

    await gmPage.locator(`#scene-navigation [data-scene-id="${sceneId}"]`).first().click({ button: 'right' });
    await gmPage.locator('#context-menu').getByText('Create influence encounter').click();
    await panel(gmPage).getByLabel('Fill from a creature').selectOption({ label: '__e2e_Abbot' });
    await expect(panel(gmPage).getByLabel('Will')).toHaveValue('14');
    await panel(gmPage).getByLabel('Name', { exact: true }).fill('');
    await button(gmPage, 'Next').click();
    await expect(panel(gmPage).getByRole('alert')).toContainText('Give the encounter a name.');
    await panel(gmPage).getByLabel('Name', { exact: true }).fill('__e2e_Abbot');
    await button(gmPage, 'How Influence works').click();
    await gmPage.locator('#marks-mods-influence-help').getByRole('button', { name: 'Close' }).click();
    await button(gmPage, 'Next').click();

    await expect(panel(gmPage).getByRole('heading', { name: 'Influence skills' })).toBeVisible();
    await expect(panel(gmPage).getByLabel('DC', { exact: true })).toHaveValue('20');
    const example = await panel(gmPage).getByLabel('Hint').getAttribute('placeholder');
    await gmPage.screenshot({ path: 'test/e2e-results/influence-skills.png' });
    await panel(gmPage).getByLabel('Hint').fill('quote the founder');
    await button(gmPage, 'Next').click();
    await expect(panel(gmPage).getByRole('heading', { name: 'Discovery checks' })).toBeVisible();
    expect(await panel(gmPage).getByLabel('Hint').getAttribute('placeholder')).not.toBe(example);
    await gmPage.screenshot({ path: 'test/e2e-results/influence-discovery.png' });
    await button(gmPage, 'Next').click();
    await expect(panel(gmPage)).toContainText('A party of four gets 12 turns');
    await gmPage.screenshot({ path: 'test/e2e-results/influence-results.png' });
    for (const i of [0, 1, 2]) await panel(gmPage).getByLabel('Result', { exact: true }).nth(i).fill(`Result ${i}`);
    await button(gmPage, 'Next').click();
    await button(gmPage, 'Add a weakness').click();
    await panel(gmPage).getByLabel('Trigger').fill('Piety moves him.');
    await button(gmPage, 'Add a resistance').click();
    await panel(gmPage).getByLabel('Trigger').first().fill('Flattery costs the party 1 Influence.');
    const effect = panel(gmPage).getByLabel('Effect').first();
    await effect.selectOption({ label: 'DC + another number' });
    await button(gmPage, 'Create encounter').click();
    await expect(panel(gmPage).getByRole('alert')).toContainText('Give every DC change a number.');
    await panel(gmPage).getByLabel('DC change').pressSequentially('25');
    await expect(panel(gmPage).getByLabel('DC change')).toHaveValue('25');
    await effect.selectOption({ label: 'Another effect, no DC change' });
    await gmPage.screenshot({ path: 'test/e2e-results/influence-modifiers.png' });
    await button(gmPage, 'Create encounter').click();

    await expect(panel(gmPage).getByRole('heading', { name: '__e2e_Abbot' })).toBeVisible();
    await expect(panel(playerPage)).toHaveCount(0);
    await panel(gmPage).getByRole('tab', { name: 'Modifiers' }).click();
    await panel(gmPage).getByRole('checkbox').click();
    await expect(panel(gmPage).getByRole('checkbox')).toBeChecked();
    const layers = await panel(gmPage)
      .getByRole('checkbox')
      .evaluate((box) => ['::before', '::after'].map((layer) => getComputedStyle(box, layer).content));
    expect(layers).toEqual(['none', 'none']);
    await gmPage.screenshot({ path: 'test/e2e-results/influence-checkbox.png' });

    await panel(gmPage).getByRole('tab', { name: 'Checks' }).click();
    const raise = button(gmPage, 'Raise Influence');
    await raise.click();
    await raise.click();
    await raise.click();
    await expect(panel(gmPage).locator('output')).toHaveText('3');
    const skill = panel(gmPage).getByRole('listitem').filter({ hasText: 'quote the founder' });
    await expect(skill).toContainText('18');

    const another = panel(gmPage).getByRole('group', { name: 'Post a custom check to chat' });
    await expect(another.getByRole('button', { name: 'Discover' })).toBeDisabled();
    await another.getByLabel('DC of the custom check').fill('17');
    await another.getByLabel('Skill for the custom check').selectOption('society');
    await gmPage.screenshot({ path: 'test/e2e-results/influence-play.png' });
    for (const [action, group] of [['Discover', 'discovery'], ['Influence', 'skills']] as const) {
      await another.getByRole('button', { name: action }).click();
      await expect
        .poll(() => gmPage.evaluate(() => game.messages.contents.at(-1)?.content ?? ''))
        .toMatch(new RegExp(`society\\|dc:17.*influence:${group}:`));
    }

    await button(gmPage, 'Preview what players see').click();
    await expect(panel(gmPage)).toContainText('Nothing discovered yet.');
    await gmPage.screenshot({ path: 'test/e2e-results/influence-preview.png' });
    await button(gmPage, 'Back to GM view').click();

    await button(gmPage, 'Show').first().click();
    await expect(panel(playerPage).locator('output')).toHaveText('3');
    await expect(panel(playerPage)).not.toContainText('Diplomacy');
    await skill.getByRole('button', { name: 'Reveal this entry to players' }).click();
    await expect(panel(playerPage)).toContainText('quote the founder');
    await expect(panel(playerPage).getByRole('button', { name: 'Edit this encounter' })).toHaveCount(0);
    await gmPage.screenshot({ path: 'test/e2e-results/influence-run.png' });
    await playerPage.screenshot({ path: 'test/e2e-results/influence-player.png' });

    await skill.getByRole('button', { name: 'Post the check to chat' }).click();
    const guide = await gmPage.evaluate(async () => {
      const w = window as any;
      // A natural 1 would lower the critical success these totals count on.
      w.CONFIG.Dice.randomUniform = () => 0.5;
      const posted = game.messages.contents.at(-1);
      const html = await w.foundry.applications.ux.TextEditor.implementation.enrichHTML(posted.content);
      const options = posted.content.match(/options:([^|\]]+)/)[1];
      const actor = game.actors.getName('__e2e_Abbot');
      await actor.skills.diplomacy.roll({ dc: { value: -30 }, extraRollOptions: [options], skipDialog: true });
      for (let i = 0; i < 50 && !game.messages.contents.at(-1).whisper.length; i++) await new Promise((r) => setTimeout(r, 100));
      return { link: html.includes('inline-check'), dc: posted.content.includes('dc:18'), text: game.messages.contents.at(-1).content };
    });
    expect(guide).toMatchObject({ link: true, dc: true });
    expect(guide.text).toContain('Influence 4 reached: Result 0');
    await expect(panel(gmPage).locator('output')).toHaveText('5');
    await expect(panel(playerPage).locator('output')).toHaveText('5');

    const reroll = await gmPage.evaluate(async () => {
      const rolled = game.messages.contents.findLast((m: any) => m.isCheckRoll);
      const before = game.messages.contents.at(-1)!.id;
      await (window as any).game.pf2e.Check.rerollFromMessage(rolled);
      for (let i = 0; i < 50 && (game.messages.contents.at(-1)!.id === before || !game.messages.contents.at(-1)!.whisper.length); i++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      return game.messages.contents.at(-1)!.content;
    });
    expect(reroll).toContain('The reroll replaces the earlier result.');
    await expect(panel(gmPage).locator('output')).toHaveText('5');

    const goal = 'Win the use of the abbey library for the winter';
    await button(gmPage, 'Edit this encounter').click();
    await panel(gmPage).getByLabel('Goal').fill(goal);
    await button(gmPage, 'Save encounter').click();
    await panel(gmPage).getByText(goal).dblclick();
    await expect(panel(gmPage).getByRole('tab', { name: 'Checks' })).toHaveCount(0);
    const middle = async (target: Locator) => {
      const box = (await target.boundingBox())!;
      return box.y + box.height / 2;
    };
    const row = await middle(panel(gmPage).getByRole('heading', { name: '__e2e_Abbot' }));
    for (const name of ['How Influence works', 'Edit this encounter', 'Hide']) {
      expect(Math.abs((await middle(button(gmPage, name))) - row)).toBeLessThan(2);
    }
    expect(await middle(panel(gmPage).getByText(goal))).toBeGreaterThan(row + 10);
    await gmPage.screenshot({ path: 'test/e2e-results/influence-folded.png' });
    await panel(gmPage).getByText(goal).dblclick();

    await button(gmPage, 'Edit this encounter').click();
    await expect(panel(gmPage).getByRole('tab', { name: 'Checks' })).toBeVisible();
    await gmPage.screenshot({ path: 'test/e2e-results/influence-edit.png' });
    await panel(gmPage).getByLabel('Level').fill('7');
    await button(gmPage, 'Save encounter').click();
    await expect(panel(playerPage)).toContainText('21');
    await expect(panel(playerPage).locator('output')).toHaveText('5');

    await button(gmPage, 'How Influence works').click();
    await gmPage.locator('#marks-mods-influence-help').getByRole('button', { name: 'Show players' }).click();
    await expect(playerPage.locator('#marks-mods-influence-help')).toBeVisible();
    await gmPage.locator('#marks-mods-influence-help').getByRole('button', { name: 'Close' }).click();
    await playerPage.locator('#marks-mods-influence-help').getByRole('button', { name: 'Close' }).click();

    await button(gmPage, 'Reset the tracker').click();
    await gmPage.locator('dialog.application, .dialog').getByRole('button', { name: 'Yes' }).click();
    await expect(panel(gmPage).locator('output')).toHaveText('0');
    await expect(panel(playerPage)).toHaveCount(0);

    await button(gmPage, 'Edit this encounter').click();
    await button(gmPage, 'Delete').click();
    await button(gmPage, 'Delete').click();
    await expect(panel(gmPage)).toHaveCount(0);
  } finally {
    await gmPage.evaluate(
      async ({ sceneId, actorId, prior }) => {
        if (prior) await game.scenes.get(prior)?.activate();
        await game.scenes.get(sceneId)?.delete();
        await game.actors.get(actorId)?.delete();
        const mine = game.messages.filter((m: any) => m.alias === '__e2e_Abbot').map((m: any) => m.id);
        await (window as any).ChatMessage.deleteDocuments(mine);
      },
      { sceneId, actorId, prior },
    );
  }
});

test('the Scenes sidebar opens a new encounter on a scene out of view, and Cancel leaves the scene as it was', async ({ gmPage }) => {
  const { sceneId, prior } = await gmPage.evaluate(async () => {
    const prior = canvas.scene?.id ?? null;
    await Promise.all(game.scenes.filter((s: any) => s.name === '__e2e_Influence_sidebar').map((s: any) => s.delete()));
    const scene = await Scene.create({ name: '__e2e_Influence_sidebar', width: 1000, height: 1000, navigation: false });
    ui.sidebar.expand();
    ui.sidebar.changeTab('scenes', 'primary');
    return { sceneId: scene.id, prior };
  });
  try {
    await gmPage.locator(`#scenes [data-entry-id="${sceneId}"]`).click({ button: 'right' });
    await gmPage.locator('#context-menu').getByText('Create influence encounter').click();
    await expect(panel(gmPage).getByLabel('Name', { exact: true })).toBeVisible();
    expect(await gmPage.evaluate(() => canvas.scene.id)).toBe(sceneId);
    await button(gmPage, 'Cancel').click();
    await expect(panel(gmPage)).toHaveCount(0);
    expect(await gmPage.evaluate((id) => game.scenes.get(id).flags['marks-mods'] ?? null, sceneId)).toBeNull();
  } finally {
    await gmPage.evaluate(
      async ({ sceneId, prior }) => {
        if (prior) await game.scenes.get(prior)?.view();
        await game.scenes.get(sceneId)?.delete();
        ui.sidebar.changeTab('chat', 'primary');
        ui.sidebar.collapse();
      },
      { sceneId, prior },
    );
  }
});

test('an open editor keeps a docked panel from sliding away', async ({ gmPage }) => {
  const prior = await gmPage.evaluate(async () => {
    const prior = game.settings.get('marks-mods', 'influencePanelDock');
    await game.settings.set('marks-mods', 'influencePanelDock', { edge: 'left', left: 0, top: 200, folded: true });
    const scene = await Scene.create({ name: '__e2e_Influence_dock', width: 1000, height: 1000 });
    await scene.setFlag('marks-mods', 'influence', {
      encounters: [{ encounter: { id: 'docked', name: '__e2e_Docked', level: 5 }, state: {} }],
    });
    await scene.view();
    return prior;
  });
  try {
    const tucked = panel(gmPage).locator('.dock-tucked');
    await expect(tucked).toHaveCount(1);
    await panel(gmPage).locator('.dock-tab').click();
    await button(gmPage, 'Edit this encounter').click();
    await gmPage.mouse.move(1000, 700);
    await gmPage.waitForTimeout(1200);
    await expect(tucked).toHaveCount(0);
    await button(gmPage, 'Cancel').click();
    await gmPage.mouse.move(1000, 700);
    await expect(tucked).toHaveCount(1);
  } finally {
    await gmPage.evaluate(async (prior) => {
      await game.scenes.getName('__e2e_Influence_dock')?.delete();
      await game.settings.set('marks-mods', 'influencePanelDock', prior);
    }, prior);
  }
});

test('encounters on one scene switch from the name and share a round while linked', async ({ gmPage, playerPage }) => {
  const { sceneId, prior } = await gmPage.evaluate(async () => {
    const prior = game.scenes.active?.id ?? null;
    const scene = await Scene.create({ name: '__e2e_Influence_many', width: 1000, height: 1000, navigation: true });
    const thresholds = [{ id: 'r', points: 4, text: 'Result' }];
    const encounters = ['Duchess', 'Corvin'].map((name) => ({ encounter: { id: name, name, rounds: 3, thresholds }, state: { shown: true } }));
    await scene.setFlag('marks-mods', 'influence', { encounters: [encounters[0]] });
    await scene.activate();
    (window as any).__second = encounters[1];
    return { sceneId: scene.id, prior };
  });
  const rounds = () =>
    gmPage.evaluate((id) => (game.scenes.get(id).flags['marks-mods'] as any).influence.encounters.map((e: any) => e.state.round), sceneId);
  const heading = (page: Page, name: string) => panel(page).getByRole('heading', { name });
  const pick = async (page: Page, from: string, to: RegExp) => {
    await heading(page, from).getByRole('button').click();
    await button(page, to).click();
  };
  try {
    await expect(heading(gmPage, 'Duchess')).toBeVisible();
    await expect(heading(gmPage, 'Duchess').getByRole('button')).toHaveCount(0);
    await expect(button(gmPage, /link rounds/i)).toHaveCount(0);

    await gmPage.evaluate(async (id) => {
      const scene = game.scenes.get(id);
      const { encounters } = scene.getFlag('marks-mods', 'influence') as any;
      await scene.setFlag('marks-mods', 'influence', { encounters: [...encounters, (window as any).__second] });
    }, sceneId);
    await expect(button(gmPage, 'Unlink rounds')).toBeVisible();
    await button(gmPage, 'Next round').click();
    await expect.poll(rounds).toEqual([2, 2]);

    await heading(gmPage, 'Duchess').getByRole('button').click();
    await expect(button(gmPage, /Corvin/)).toBeInViewport({ ratio: 1 });
    const [name, list] = await Promise.all([heading(gmPage, 'Duchess').boundingBox(), panel(gmPage).locator('[popover]').boundingBox()]);
    expect(Math.abs(list!.x - name!.x)).toBeLessThan(12);
    expect(list!.y).toBeGreaterThan(name!.y);
    await gmPage.screenshot({ path: 'test/e2e-results/influence-switch.png' });
    await button(gmPage, /Corvin/).click();
    await expect(heading(gmPage, 'Corvin')).toBeVisible();
    await expect(heading(playerPage, 'Duchess')).toBeVisible();

    await button(gmPage, 'Unlink rounds').click();
    await button(gmPage, 'Next round').click();
    await expect.poll(rounds).toEqual([2, 3]);
    await gmPage.screenshot({ path: 'test/e2e-results/influence-unlinked.png' });
    await button(gmPage, 'Link rounds').click();
    await expect.poll(rounds).toEqual([2, 2]);

    await button(gmPage, 'Reset the tracker').click();
    const prompt = gmPage.locator('dialog.application, .dialog');
    await expect(prompt).toContainText('The round returns to 1 for every linked encounter.');
    await prompt.getByRole('button', { name: 'Yes' }).click();
    await expect.poll(rounds).toEqual([1, 1]);
    await button(gmPage, 'Show').first().click();

    await pick(playerPage, 'Duchess', /Corvin/);
    await expect(heading(playerPage, 'Corvin')).toBeVisible();
    await heading(playerPage, 'Corvin').getByRole('button').click();
    await expect(button(playerPage, 'Add influence encounter')).toHaveCount(0);
    await playerPage.screenshot({ path: 'test/e2e-results/influence-switch-player.png' });
    await playerPage.keyboard.press('Escape');

    await gmPage.locator(`#scene-navigation [data-scene-id="${sceneId}"]`).first().click({ button: 'right' });
    await expect(gmPage.locator('#context-menu').getByText('Create influence encounter')).toHaveCount(0);
    await gmPage.locator('#context-menu').getByText('Add influence encounter').click();
    await button(gmPage, 'Cancel').click();
    await expect(heading(gmPage, 'Corvin')).toBeVisible();
    await pick(gmPage, 'Corvin', 'Add influence encounter');
    await expect(panel(gmPage).getByLabel('Name', { exact: true })).toBeVisible();
    await button(gmPage, 'Cancel').click();
    await expect(heading(gmPage, 'Corvin')).toBeVisible();
  } finally {
    await gmPage.evaluate(
      async ({ sceneId, prior }) => {
        if (prior) await game.scenes.get(prior)?.activate();
        await game.scenes.get(sceneId)?.delete();
      },
      { sceneId, prior },
    );
  }
});
