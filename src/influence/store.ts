import type {
  ArrayField,
  BooleanField,
  ModelPropsFromSchema,
  NumberField,
  SchemaField,
  SourceFromSchema,
  StringField,
} from 'foundry-pf2e/foundry/common/data/fields.mjs';
import type { DataSchema } from 'foundry-pf2e/foundry/common/abstract/_types.mjs';
import { MODULE_ID } from '@/constants';
import { resetProgress, stepRound, toggleLink, withEncounter, type InfluenceEncounter, type InfluenceState, type PlayedEncounter } from './model';

const FLAG = 'influence';

type Text = StringField<string, string, true, false, true>;
type Whole = NumberField<number, number, true, true, true>;
type Count = NumberField<number, number, true, false, true>;
type Rows<T extends DataSchema> = ArrayField<SchemaField<T>>;
type CheckSchema = { id: Text; skill: Text; lore: Text; dc: Whole; hint: Text };
type ThresholdSchema = { id: Text; points: Whole; text: Text };
type ModifierSchema = { id: Text; text: Text; dc: Whole; covers: ArrayField<Text, string[], string[], true, true, true> };
type EncounterSchema = {
  id: Text;
  name: Text;
  img: Text;
  goal: Text;
  level: Whole;
  perception: Whole;
  will: Whole;
  rounds: Whole;
  discovery: Rows<CheckSchema>;
  skills: Rows<CheckSchema>;
  thresholds: Rows<ThresholdSchema>;
  resistances: Rows<ModifierSchema>;
  weaknesses: Rows<ModifierSchema>;
  penalty: Text;
};
type StateSchema = {
  shown: BooleanField;
  points: Count;
  round: Count;
  linked: BooleanField;
  revealed: ArrayField<Text>;
  active: ArrayField<Text>;
};
type Section<T extends DataSchema> = SchemaField<T, SourceFromSchema<T>, ModelPropsFromSchema<T>, true, false, true>;
type SceneSchema = { encounters: ArrayField<SchemaField<{ encounter: Section<EncounterSchema>; state: Section<StateSchema> }>> };

const { fields } = foundry.data;
const text = (): Text => new fields.StringField({ required: true, nullable: false, blank: true, initial: '' });
const whole = (): Whole => new fields.NumberField({ required: true, nullable: true, integer: true, initial: null });
const count = (min: number): Count => new fields.NumberField({ required: true, nullable: false, integer: true, min, initial: min });
const checks = () => new fields.ArrayField(new fields.SchemaField({ id: text(), skill: text(), lore: text(), dc: whole(), hint: text() }));
const modifiers = () =>
  new fields.ArrayField(
    new fields.SchemaField({
      id: text(),
      text: text(),
      dc: whole(),
      covers: new fields.ArrayField(text(), { required: true, nullable: true, initial: null }),
    }),
  );

class SceneEncounters extends foundry.abstract.DataModel<null, SceneSchema> {
  static override defineSchema(): SceneSchema {
    return {
      encounters: new fields.ArrayField(
        new fields.SchemaField({
          encounter: new fields.SchemaField({
            id: text(),
            name: text(),
            img: text(),
            goal: text(),
            level: whole(),
            perception: whole(),
            will: whole(),
            rounds: whole(),
            discovery: checks(),
            skills: checks(),
            thresholds: new fields.ArrayField(new fields.SchemaField({ id: text(), points: whole(), text: text() })),
            resistances: modifiers(),
            weaknesses: modifiers(),
            penalty: text(),
          }),
          state: new fields.SchemaField({
            shown: new fields.BooleanField({ initial: false }),
            points: count(0),
            round: count(1),
            linked: new fields.BooleanField({ initial: true }),
            revealed: new fields.ArrayField(text()),
            active: new fields.ArrayField(text()),
          }),
        }),
      ),
    } as SceneSchema;
  }
}

export function readEncounters(scene: Scene): PlayedEncounter[] {
  const flag = (scene.getFlag(MODULE_ID, FLAG) as object | undefined) ?? {};
  return (new SceneEncounters(flag, { strict: false, fallback: true }).toObject() as { encounters: PlayedEncounter[] }).encounters;
}

let writes: Promise<unknown> = Promise.resolve();

// Writes queue because the scene's flag updates only once the server answers: two quick clicks
// would otherwise both start from the same total.
function write(scene: Scene, edit: (encounters: PlayedEncounter[]) => PlayedEncounter[]): Promise<unknown> {
  const next = writes.then(() => scene.setFlag(MODULE_ID, FLAG, { encounters: edit(readEncounters(scene)) }));
  writes = next.catch(() => undefined);
  return next;
}

export const writeState = (scene: Scene, id: string, edit: (state: InfluenceState) => Partial<InfluenceState>): Promise<unknown> =>
  write(scene, (all) =>
    all.map((played) => (played.encounter.id === id ? { ...played, state: { ...played.state, ...edit(played.state) } } : played)),
  );

export const writeRound = (scene: Scene, id: string, by: number): Promise<unknown> => write(scene, (all) => stepRound(all, id, by));

export const writeLink = (scene: Scene, id: string): Promise<unknown> => write(scene, (all) => toggleLink(all, id));

export const writeReset = (scene: Scene, id: string): Promise<unknown> => write(scene, (all) => resetProgress(all, id));

export const saveEncounter = (scene: Scene, encounter: InfluenceEncounter): Promise<unknown> =>
  write(scene, (all) => withEncounter(all, encounter));

export const deleteEncounter = (scene: Scene, id: string): Promise<unknown> =>
  write(scene, (all) => all.filter((played) => played.encounter.id !== id));

export const changesEncounters = (changed: { flags?: Record<string, Record<string, unknown>> }): boolean =>
  FLAG in (changed.flags?.[MODULE_ID] ?? {});
