<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { t } from '@/influence/i18n';
  import {
    checkLabel,
    DEGREES,
    EFFECT_KEYS,
    effectOf,
    EFFECTS,
    DIFFICULTY_KEYS,
    difficultyOf,
    hintKey,
    issues,
    levelDC,
    LORE,
    MAX_LEVEL,
    MIN_LEVEL,
    newCheck,
    newModifier,
    newThreshold,
    PARTY_SIZE,
    relevelDC,
    STEP_PANE,
    STEPS,
    toggled,
    withoutSkill,
    type CheckGroup,
    type CreatureSummary,
    type Difficulty,
    type Effect,
    type InfluenceEncounter,
    type InfluenceCheck,
    type InfluenceModifier,
    type IssueKey,
    type ModifierGroup,
    type Pane,
    type SkillChoice,
    type Step,
  } from '@/influence/model';
  import Portrait from './Portrait.svelte';
  import Steps from './Steps.svelte';
  import Tabs from './Tabs.svelte';

  let {
    pane = $bindable(),
    encounter,
    isNew,
    skills,
    creatures,
    pwol = false,
    newId,
    onPickImage,
    onHelp,
    onSave,
    onDelete,
    onCancel,
  }: {
    pane: Pane;
    encounter: InfluenceEncounter;
    /** A new encounter is built step by step; a saved one opens with every field in tabs. */
    isNew: boolean;
    skills: SkillChoice[];
    creatures: CreatureSummary[];
    pwol?: boolean;
    newId: () => string;
    onPickImage?: (current: string) => Promise<string | null>;
    onHelp?: () => void;
    onSave: (encounter: InfluenceEncounter) => void;
    onDelete: () => void;
    onCancel: () => void;
  } = $props();

  // The editor changes its own copy, so nothing at the table changes until Save.
  const original = untrack(() => $state.snapshot(encounter)) as InfluenceEncounter;
  let draft = $state<InfluenceEncounter>(structuredClone(original));
  const uid = $props.id();
  let form: HTMLFormElement;
  let step = $state<Step>('creature');
  let furthest = $state(0);
  let checked = $state<readonly Step[]>([]);
  let asking = $state<'discard' | 'delete' | null>(null);

  const found = $derived(issues(draft).filter((issue) => checked.includes(issue.step)));
  const flagged = $derived(found.flatMap((issue) => STEP_PANE[issue.step] ?? []));
  const inView = (at: Step) => (isNew ? at === step : (STEP_PANE[at] ?? pane) === pane);
  const messages = $derived([...new Set(found.filter((issue) => inView(issue.step)).map((issue) => issue.key))]);
  const last = $derived(step === STEPS.at(-1));
  const bad = (key: IssueKey, id?: string) => found.some((issue) => issue.key === key && issue.id === id);
  const dirty = $derived(JSON.stringify(draft) !== JSON.stringify(original));

  async function focus(selector: string) {
    await tick();
    form.querySelector<HTMLElement>(selector)?.focus();
  }

  async function save() {
    checked = STEPS;
    if (!found.length) {
      onSave($state.snapshot(draft) as InfluenceEncounter);
      return;
    }
    if (!messages.length) {
      step = found[0]!.step;
      pane = flagged[0] ?? pane;
    }
    await focus('[aria-invalid="true"], .invalid button');
  }

  async function go(to: Step) {
    step = to;
    furthest = Math.max(furthest, STEPS.indexOf(to));
    await focus('.step-title');
  }

  async function next() {
    checked = [...checked, step];
    if (messages.length) await focus('[aria-invalid="true"], .invalid button');
    else await go(STEPS[STEPS.indexOf(step) + 1]!);
  }

  function cancel() {
    if (dirty) asking = 'discard';
    else onCancel();
  }

  function setLevel(level: number | null) {
    for (const check of [...draft.discovery, ...draft.skills]) check.dc = relevelDC(check.dc, draft.level, level, pwol);
    draft.level = level;
  }

  function fillFrom(id: string) {
    const creature = creatures.find((c) => c.id === id);
    if (!creature) return;
    const { name, img, level, perception, will } = creature;
    setLevel(level);
    Object.assign(draft, { name, img, perception, will });
    for (const check of [...draft.discovery, ...draft.skills]) check.dc ??= levelDC(level, 'standard', pwol);
  }

  async function pickImage() {
    draft.img = (await onPickImage?.(draft.img)) ?? draft.img;
  }

  function addCheck(group: CheckGroup) {
    const used = draft[group].map((check) => check.skill);
    const next = skills.find((skill) => !used.includes(skill.slug)) ?? skills[0]!;
    draft[group].push(newCheck(newId(), next.slug, draft.level, pwol));
  }

  function removeCheck(group: CheckGroup, id: string) {
    if (group === 'skills') Object.assign(draft, withoutSkill(draft, id));
    else draft.discovery = draft.discovery.filter((check) => check.id !== id);
  }

  function addThreshold() {
    const last = draft.thresholds.at(-1)?.points ?? 2;
    draft.thresholds.push(newThreshold(newId(), last + 2));
  }

  // A custom change keeps its field while its number passes through 2 or 5, as when typing 25.
  let custom = $state(
    untrack(() => [...original.resistances, ...original.weaknesses].filter(({ dc }) => effectOf(dc) === 'custom').map(({ id }) => id)),
  );
  const effectFor = ({ id, dc }: InfluenceModifier): Effect => (custom.includes(id) ? 'custom' : effectOf(dc));

  function setEffect(modifier: InfluenceModifier, effect: Effect) {
    custom = custom.filter((id) => id !== modifier.id);
    if (effect === 'custom') custom.push(modifier.id);
    modifier.dc = effect === 'custom' ? null : EFFECTS[effect];
  }

  const coverLabel = (check: InfluenceCheck) => `${checkLabel(check, skills) || t('editor.lore')} ${check.dc ?? ''}`.trim();
</script>

{#snippet remove(onclick: () => void)}
  <button type="button" class="icon" aria-label={t('editor.removeRow')} title={t('editor.removeRow')} {onclick}>
    <i class="fa-solid fa-trash" aria-hidden="true"></i>
  </button>
{/snippet}

{#snippet checkRows(group: CheckGroup)}
  <section>
    {#if !isNew}<h3>{t(`groups.${group}`)}</h3>{/if}
    {#each draft[group] as check (check.id)}
      <div class="check-row">
        <div class="skill">
          <select bind:value={check.skill} aria-label={t('editor.skill')}>
            {#each skills as skill (skill.slug)}
              <option value={skill.slug}>{skill.label}</option>
            {/each}
            <option value={LORE}>{t('editor.lore')}</option>
          </select>
          {#if check.skill === LORE}
            <input
              type="text"
              bind:value={check.lore}
              placeholder={t('editor.loreExample')}
              aria-label={t('editor.loreName')}
              aria-invalid={bad('lore', check.id)}
            />
          {/if}
        </div>
        <select
          value={difficultyOf(draft.level, check.dc, pwol) ?? ''}
          disabled={draft.level === null}
          title={draft.level === null ? t('editor.levelFirst') : undefined}
          aria-label={t('editor.difficulty')}
          onchange={(event) => (check.dc = levelDC(draft.level, event.currentTarget.value as Difficulty, pwol))}
        >
          <option value="" disabled>{t('difficulty.custom')}</option>
          {#each DIFFICULTY_KEYS as key (key)}
            <option value={key}>{t(`difficulty.${key}`)}</option>
          {/each}
        </select>
        <input type="number" min="1" step="1" bind:value={check.dc} placeholder={t('dc')} aria-label={t('dc')} aria-invalid={bad('dc', check.id)} />
        <input class="hint" type="text" bind:value={check.hint} placeholder={t('editor.example', { example: t(hintKey(group, check.skill)) })} aria-label={t('editor.hint')} />
        {@render remove(() => removeCheck(group, check.id))}
      </div>
    {/each}
    <button type="button" class="add" onclick={() => addCheck(group)}>
      <i class="fa-solid fa-plus" aria-hidden="true"></i>
      {t(group === 'skills' ? 'editor.addSkill' : 'editor.addCheck')}
    </button>
  </section>
{/snippet}

{#snippet modifierRow(group: ModifierGroup, modifier: InfluenceModifier)}
  {@const effect = effectFor(modifier)}
  <div class="modifier">
    <div class="modifier-row">
      <textarea
        rows="2"
        bind:value={modifier.text}
        placeholder={t('editor.exampleText', { example: t(`editor.effects.${group}.${effect === 'other' ? 'otherExample' : 'example'}`) })}
        aria-label={t('editor.trigger')}
        aria-invalid={bad('modifierText', modifier.id)}
      ></textarea>
      {@render remove(() => (draft[group] = draft[group].filter((m) => m.id !== modifier.id)))}
    </div>
    <div class="effect">
      <select value={effect} aria-label={t('editor.effect')} onchange={(event) => setEffect(modifier, event.currentTarget.value as Effect)}>
        {#each EFFECT_KEYS as key (key)}
          <option value={key}>{t(`editor.effects.${group}.${key}`)}</option>
        {/each}
      </select>
      {#if effect === 'custom'}
        <input type="number" min="1" step="1" bind:value={modifier.dc} aria-label={t('editor.change')} aria-invalid={bad('change', modifier.id)} />
      {/if}
    </div>
    {#if effect === 'other'}
      <p class="note">{t('editor.otherNote')}</p>
    {:else}
      <div class={['covers', { invalid: bad('covers', modifier.id) }]} role="group" aria-label={t('editor.covers')}>
        <span>{t('editor.covers')}</span>
        <button type="button" aria-pressed={!modifier.covers} onclick={() => (modifier.covers = modifier.covers ? null : [])}>
          {t('editor.all')}
        </button>
        {#each draft.skills as check (check.id)}
          <button
            type="button"
            aria-pressed={modifier.covers?.includes(check.id) ?? false}
            onclick={() => (modifier.covers = toggled(modifier.covers ?? [], check.id))}
          >
            {coverLabel(check)}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet modifierRows(group: ModifierGroup)}
  <section>
    <h3>{t(`groups.${group}`)}</h3>
    <p class="note">{t(`editor.effects.${group}.note`)}</p>
    {#each draft[group] as modifier (modifier.id)}
      {@render modifierRow(group, modifier)}
    {/each}
    <button type="button" class="add" onclick={() => draft[group].push(newModifier(newId()))}>
      <i class="fa-solid fa-plus" aria-hidden="true"></i>
      {t(group === 'resistances' ? 'editor.addResistance' : 'editor.addWeakness')}
    </button>
  </section>
{/snippet}

{#snippet creatureFields()}
  {#if creatures.length}
    <select value="" aria-label={t('editor.creature')} onchange={(event) => fillFrom(event.currentTarget.value)}>
      <option value="" disabled>{t('editor.chooseCreature')}</option>
      {#each creatures as creature (creature.id)}
        <option value={creature.id}>{creature.name}</option>
      {/each}
    </select>
  {/if}

  <div class="identity">
    {#if onPickImage}
      <button type="button" class="picture" aria-label={t('editor.picture')} title={t('editor.picture')} onclick={pickImage}>
        <Portrait img={draft.img} name={draft.name} />
      </button>
    {:else}
      <Portrait img={draft.img} name={draft.name} />
    {/if}
    <div>
      <input
        class="name"
        type="text"
        bind:value={draft.name}
        placeholder={t('editor.name')}
        aria-label={t('editor.name')}
        aria-invalid={bad('name')}
      />
      <input type="text" bind:value={draft.goal} placeholder={t('editor.goalExample')} aria-label={t('editor.goal')} />
    </div>
  </div>

  <div class="numbers">
    <label>
      {t('editor.level')}
      <input type="number" min={MIN_LEVEL} max={MAX_LEVEL} step="1" bind:value={() => draft.level, (level) => setLevel(level ?? null)} />
    </label>
    <label>{t('perception')} <input type="number" step="1" bind:value={() => draft.perception, (v) => (draft.perception = v ?? null)} /></label>
    <label>{t('will')} <input type="number" step="1" bind:value={() => draft.will, (v) => (draft.will = v ?? null)} /></label>
    <label>
      {t('editor.rounds')}
      <input
        type="number"
        min="1"
        step="1"
        placeholder={t('editor.noLimit')}
        bind:value={() => draft.rounds, (v) => (draft.rounds = v || null)}
      />
    </label>
  </div>
{/snippet}

{#snippet resultRows()}
  <section>
    {#if !isNew}<p class="note">{t('editor.resultsHint')}</p>{/if}
    {#if draft.rounds}
      <p class="note">{t('editor.turns', { rounds: draft.rounds, turns: draft.rounds * PARTY_SIZE })}</p>
    {/if}
    {#if draft.thresholds.length}
      <div class="result-row note" aria-hidden="true"><span>{t('editor.points')}</span><span>{t('editor.result')}</span></div>
    {/if}
    {#each draft.thresholds as threshold (threshold.id)}
      <div class="result-row">
        <input
          type="number"
          min="1"
          step="1"
          bind:value={threshold.points}
          aria-label={t('editor.points')}
          aria-invalid={bad('points', threshold.id) || bad('order', threshold.id)}
        />
        <textarea
          rows="2"
          bind:value={threshold.text}
          aria-label={t('editor.result')}
          aria-invalid={bad('thresholdText', threshold.id)}
        ></textarea>
        {@render remove(() => (draft.thresholds = draft.thresholds.filter((other) => other.id !== threshold.id)))}
      </div>
    {/each}
    <button type="button" class="add" onclick={addThreshold}>
      <i class="fa-solid fa-plus" aria-hidden="true"></i>
      {t('editor.addResult')}
    </button>
  </section>
  <section>
    <h3>{t('penalty')}</h3>
    <textarea bind:value={draft.penalty} placeholder={t('editor.penaltyExample')} aria-label={t('penalty')}></textarea>
  </section>
{/snippet}

<form
  bind:this={form}
  data-dock-hold
  novalidate
  onsubmit={(event) => {
    event.preventDefault();
    void (isNew && !last ? next() : save());
  }}
>
  <header data-dock-toolbar>
    <h2>{t(isNew ? 'new' : 'editor.title')}</h2>
    {#if onHelp}
      <button type="button" class="icon" aria-label={t('help.open')} title={t('help.open')} onclick={onHelp}>
        <i class="fa-solid fa-circle-question" aria-hidden="true"></i>
      </button>
    {/if}
  </header>

  {#if isNew}
    <Steps {step} {furthest} onGo={go} />
    <div class="pane">
      <div class="intro">
        <h3 class="step-title" tabindex="-1">{t(`wizard.${step}.title`)}</h3>
        <p>{t(`wizard.${step}.text`, { name: draft.name })}</p>
        {#if step === 'skills' || step === 'discovery'}
          <dl>
            {#each [...DEGREES].reverse() as degree (degree)}
              <div>
                <dt>{t(`help.${degree}`)}</dt>
                <dd>{t(`wizard.${step}.${degree}`)}</dd>
              </div>
            {/each}
          </dl>
          <p>{t(`wizard.${step}.task`, { name: draft.name })}</p>
        {/if}
      </div>
      {#if step === 'creature'}
        {@render creatureFields()}
      {:else if step === 'results'}
        {@render resultRows()}
      {:else if step === 'modifiers'}
        {@render modifierRows('resistances')}
        {@render modifierRows('weaknesses')}
      {:else}
        {@render checkRows(step)}
      {/if}
    </div>
  {:else}
    {@render creatureFields()}
    <div class="bar"><Tabs bind:pane {uid} {flagged} /></div>
    <div class="pane" role="tabpanel" id="{uid}-pane" aria-labelledby="{uid}-tab-{pane}">
      {#if pane === 'checks'}
        {@render checkRows('discovery')}
        {@render checkRows('skills')}
      {:else if pane === 'results'}
        {@render resultRows()}
      {:else}
        {@render modifierRows('resistances')}
        {@render modifierRows('weaknesses')}
      {/if}
    </div>
  {/if}

  {#if messages.length}
    <ul class="issues" role="alert">
      {#each messages as key (key)}<li>{t(`editor.issue.${key}`)}</li>{/each}
    </ul>
  {/if}

  <footer>
    {#if asking}
      <p>{t(asking === 'discard' ? 'editor.unsaved' : 'editor.deletePrompt')}</p>
      <button type="button" onclick={() => (asking = null)}>{t('editor.keep')}</button>
      <button type="button" class="danger" onclick={asking === 'discard' ? onCancel : onDelete}>
        {t(asking === 'discard' ? 'editor.discard' : 'editor.delete')}
      </button>
    {:else}
      {#if !isNew}
        <button type="button" class="delete" onclick={() => (asking = 'delete')}>{t('editor.delete')}</button>
      {/if}
      <button type="button" class={{ start: isNew }} onclick={cancel}>{t('editor.cancel')}</button>
      {#if isNew && step !== STEPS[0]}
        <button type="button" onclick={() => go(STEPS[STEPS.indexOf(step) - 1]!)}>{t('wizard.back')}</button>
      {/if}
      <button type="submit" class="save">{t(!isNew ? 'editor.save' : last ? 'wizard.create' : 'wizard.next')}</button>
    {/if}
  </footer>
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    max-height: 78vh;
    margin: 0;

    > * {
      flex: none;
    }
  }

  header {
    display: flex;
    align-items: center;

    h2 {
      flex: 1;
      font-size: 1.25rem;
    }
  }

  .intro {
    display: grid;
    gap: 0.625rem;

    p {
      max-width: 60ch;
    }
  }

  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.375rem 1rem;
    margin: 0;
    padding: 0.5rem 0.75rem;
    border-radius: 4px;
    background: var(--inf-wash);
  }

  dt {
    color: var(--inf-gold);
    font-size: 0.875rem;
  }

  dd {
    margin: 0;
  }

  .step-title:focus {
    outline: none;
  }

  .start {
    margin-right: auto;
  }

  .identity {
    display: flex;
    align-items: center;
    gap: 0.75rem;

    > div {
      display: grid;
      flex: 1;
      gap: 0.25rem;
      min-width: 0;
    }
  }

  .picture {
    width: 3.5rem;
    height: 3.5rem;
    padding: 0;
    border: none;
    border-radius: 50%;
  }

  .name {
    font-size: 1.25rem;
  }

  .numbers {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }

  .bar {
    display: flex;
    border-bottom: 1px solid var(--inf-rule);
  }

  form > .pane {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    gap: 1rem;
    min-height: 8rem;
    overflow-y: auto;
    padding: 0.25rem;
    scrollbar-width: thin;
    scrollbar-color: var(--inf-gold) transparent;
  }

  footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--inf-rule);

    p {
      flex: 1;
    }
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  h3 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--inf-gold);
    font-size: 1.125rem;
  }

  h3::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--inf-rule);
  }

  .note {
    opacity: 0.72;
  }

  .check-row {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) 3.5rem 2rem;
    gap: 0.25rem 0.375rem;
    align-items: start;
    padding-bottom: 0.375rem;
  }

  .hint {
    grid-row: 2;
    grid-column: 1 / 4;
  }

  .skill {
    display: grid;
    gap: 0.25rem;
  }

  .result-row {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr) 2rem;
    gap: 0.375rem;
    align-items: start;
  }

  .modifier {
    display: grid;
    gap: 0.375rem;
    padding-bottom: 0.5rem;
  }

  .modifier-row {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
  }

  .effect {
    display: flex;
    gap: 0.375rem;
    margin-right: 2.5rem;

    input {
      flex: none;
      width: 3.5rem;
    }
  }

  .covers {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;

    span {
      margin-right: 0.25rem;
      opacity: 0.72;
    }

    button {
      height: 1.625rem;
      padding: 0 0.5rem;
      font-size: 0.875rem;
    }

    button[aria-pressed='true'] {
      border-color: var(--inf-gold);
      background: var(--inf-gold);
      color: var(--inf-ground);
    }
  }

  .add {
    align-self: flex-start;
  }

  [aria-invalid='true'] {
    border-color: var(--inf-accent);
  }

  .invalid {
    border-radius: 4px;
    outline: 1px solid var(--inf-accent);
    outline-offset: 3px;
  }

  .issues {
    flex: none;
    margin: 0;
    padding: 0 0 0 1rem;
    color: var(--inf-accent);
  }

  .delete {
    margin-right: auto;
    border-color: transparent;
    color: var(--inf-accent);
  }

  .danger {
    border-color: var(--inf-accent);
    color: var(--inf-accent);
  }

  .save {
    border-color: var(--inf-gold);
    background: var(--inf-gold);
    color: var(--inf-ground);

    &:hover {
      background: color-mix(in srgb, var(--inf-gold) 85%, #fff);
    }
  }
</style>
