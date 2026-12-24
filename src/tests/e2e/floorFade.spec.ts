import { test, expect } from 'foundry-test';

test('a floor eases out over a token and back in', async ({ gmPage, moduleId }) => {
  const samples = await gmPage.evaluate(async (id) => {
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const priorScene = canvas.scene?.id;
    const priorFade = { ...CONFIG.Canvas.hoverFade };
    const scene = await Scene.create({
      name: 'floor fade',
      width: 1000,
      height: 1000,
      padding: 0,
      grid: { size: 100 },
      tokenVision: false,
      levels: [
        { _id: 'groundLevel00000', name: 'Ground', elevation: { bottom: 0, top: 10 }, visibility: { levels: ['upperLevel000000'] } },
        { _id: 'upperLevel000000', name: 'Upper', elevation: { bottom: 10, top: 20 }, background: { src: 'icons/svg/mystery-man.svg' } },
      ],
      initialLevel: 'groundLevel00000',
    });
    try {
      await scene.createEmbeddedDocuments('Region', [{
        name: 'floor',
        shapes: [{ type: 'rectangle', x: 0, y: 0, width: 500, height: 1000 }],
        elevation: { bottom: 10, top: null },
        levels: ['groundLevel00000', 'upperLevel000000'],
        behaviors: [{ type: 'defineSurface', system: { placement: 'bottom', occlusion: true } }],
      }]);
      await scene.view();
      const [token] = await scene.createEmbeddedDocuments('Token', [{ name: 'walker', x: 700, y: 400, elevation: 0, level: 'groundLevel00000' }]);
      token.object.control();
      // Headless Chromium draws a few frames a second, so a short fade would fall between them.
      Object.assign(CONFIG.Canvas.hoverFade, { delay: 0, duration: 2500 });
      await sleep(800);

      const art = canvas.primary.levelTextures.find((mesh: any) => mesh.elevation === 10 && mesh.name.endsWith('background'));
      const record = async (x: number) => {
        await token.update({ x }, { animate: false });
        const amounts: number[] = [];
        const inMask: boolean[] = [];
        const sample = () => {
          amounts.push(art._occlusionState.surface);
          inMask.push(canvas.masks.occlusion.surfaces.geometry.graphicsData.length > 0);
        };
        canvas.app.ticker.add(sample);
        await sleep(4000);
        canvas.app.ticker.remove(sample);
        return { amounts, inMask };
      };
      const out = await record(200);
      const back = await record(700);
      await game.settings.set(id, 'animateFloors', false);
      return { out, back, off: await record(200) };
    } finally {
      await game.settings.set(id, 'animateFloors', true);
      Object.assign(CONFIG.Canvas.hoverFade, priorFade);
      if (priorScene) await game.scenes.get(priorScene)?.view();
      await scene.delete();
    }
  }, moduleId);

  const between = (amounts: number[]) => amounts.filter((amount) => amount > 0.05 && amount < 0.95).length;
  expect(samples.out.amounts.at(-1)).toBeCloseTo(1);
  expect(between(samples.out.amounts)).toBeGreaterThan(2);
  expect(samples.back.amounts.at(-1)).toBeCloseTo(0);
  expect(between(samples.back.amounts)).toBeGreaterThan(2);
  samples.back.amounts.forEach((amount, i) => {
    if (amount > 0.05) expect(samples.back.inMask[i]).toBe(true);
  });
  expect(samples.back.inMask.at(-1)).toBe(false);
  // Foundry's own amount is always 1, and its mask alone decides what shows.
  expect(samples.off.amounts.every((amount) => amount === 1)).toBe(true);
});
