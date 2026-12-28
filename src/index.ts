import './styles.css';
import { registerBarrage } from './barrage';
import { MODULE_ID } from './constants';
import { FEATURES, featureEnabled, registerSettings, type Feature } from './settings';
import { registerSpellAreas } from './shared/spellAreas';
import { registerCounteract } from './counteract';
import { registerFog } from './fog';
import { clearFog } from './fog/clear';
import { registerGlimpse } from './glimpse';
import { registerHoverFade } from './hoverFade';
import { registerInfluence } from './influence';
import { placePrismaticSphere, placePrismaticWall, registerPrismatic } from './prismatic';
import { registerSell } from './sell';
import { drawWallOfStone, openWallTester, placeSpellWall, placeWallOfForce, registerWalls } from './walls';
import { awardXp, openAwardXp, registerXp, sparklePCs } from './xp';

const xpApi = { openAwardXp, awardXp, sparklePCs };
const wallsApi = { placePrismaticWall, placePrismaticSphere, placeWallOfForce, drawWallOfStone, placeSpellWall, openWallTester };
const fogApi = { clearFog };

type ModuleApi = { version: string } & Partial<typeof xpApi & typeof wallsApi & typeof fogApi>;

const REGISTER: Record<Feature, () => void> = {
  xp: registerXp,
  barrage: registerBarrage,
  counteract: registerCounteract,
  glimpse: registerGlimpse,
  walls: () => {
    registerPrismatic();
    registerSpellAreas();
    registerWalls();
  },
  sell: registerSell,
  fog: registerFog,
  hoverFade: registerHoverFade,
  influence: registerInfluence,
};

Hooks.once('init', () => {
  registerSettings();
  // A disabled feature registers nothing, so turning one back on takes a reload.
  for (const feature of FEATURES) if (featureEnabled(feature)) REGISTER[feature]();

  // Set here, through Foundry's route, so the frames' CSS finds the served art under any route prefix.
  const panel = foundry.utils.getRoute(`modules/${MODULE_ID}/assets/panel.webp`);
  document.documentElement.style.setProperty(`--${MODULE_ID}-panel`, `url("${panel}")`);
  console.log(`${MODULE_ID} | init`);
});

Hooks.once('ready', () => {
  const module = game.modules.get(MODULE_ID);
  const version = module?.version ?? '0.0.0';
  const api: ModuleApi = {
    version,
    ...(featureEnabled('xp') ? xpApi : {}),
    ...(featureEnabled('walls') ? wallsApi : {}),
    ...(featureEnabled('fog') ? fogApi : {}),
  };
  // `api` is the Foundry convention for a public API, but isn't a typed field on Module.
  if (module) (module as { api?: ModuleApi }).api = api;
  console.log(`${MODULE_ID} | ready (v${version})`);
});
