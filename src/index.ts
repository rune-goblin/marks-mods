import './styles.css';
import { registerBarrage } from './barrage';
import { MODULE_ID } from './constants';
import { registerSettings } from './settings';
import { registerSpellAreas } from './shared/spellAreas';
import { registerCounteract } from './counteract';
import { registerGlimpse } from './glimpse';
import { placePrismaticSphere, placePrismaticWall, registerPrismatic } from './prismatic';
import { registerSell } from './sell';
import { drawWallOfStone, openWallTester, placeSpellWall, placeWallOfForce, registerWalls } from './walls';
import { awardXp, openAwardXp, registerXp, sparklePCs } from './xp';

interface ModuleApi {
  version: string;
  openAwardXp: typeof openAwardXp;
  awardXp: typeof awardXp;
  sparklePCs: typeof sparklePCs;
  placePrismaticWall: typeof placePrismaticWall;
  placePrismaticSphere: typeof placePrismaticSphere;
  placeWallOfForce: typeof placeWallOfForce;
  drawWallOfStone: typeof drawWallOfStone;
  placeSpellWall: typeof placeSpellWall;
  openWallTester: typeof openWallTester;
}

registerSettings();
registerBarrage();
registerGlimpse();
registerCounteract();
registerXp();
registerSell();
registerPrismatic();
registerSpellAreas();
registerWalls();

Hooks.once('init', () => {
  // Set here, through Foundry's route, so the frames' CSS finds the served art under any route prefix.
  const panel = foundry.utils.getRoute(`modules/${MODULE_ID}/assets/panel.webp`);
  document.documentElement.style.setProperty(`--${MODULE_ID}-panel`, `url("${panel}")`);
  console.log(`${MODULE_ID} | init`);
});

Hooks.once('ready', () => {
  const module = game.modules.get(MODULE_ID);
  const version = module?.version ?? '0.0.0';
  const api: ModuleApi = { version, openAwardXp, awardXp, sparklePCs, placePrismaticWall, placePrismaticSphere, placeWallOfForce, drawWallOfStone, placeSpellWall, openWallTester };
  // `api` is the Foundry convention for a public API, but isn't a typed field on Module.
  if (module) (module as { api?: ModuleApi }).api = api;
  console.log(`${MODULE_ID} | ready (v${version})`);
});
