<script lang="ts">
  import { signed } from '@/influence/format';
  import { t } from '@/influence/i18n';
  import {
    checkLabel,
    shiftedChecks,
    type CheckGroup,
    type InfluenceEncounter,
    type InfluenceCheck,
    type InfluenceModifier,
    type InfluenceState,
    type ModifierGroup,
    type Pane,
    type SkillChoice,
  } from '@/influence/model';
  import CheckEntry from './CheckEntry.svelte';
  import Diamond from './Diamond.svelte';
  import ModifierEntry from './ModifierEntry.svelte';
  import Tabs from './Tabs.svelte';

  let {
    pane = $bindable(),
    encounter,
    tracker,
    skills,
    lores = [],
    onReveal,
    onActivate,
    onPost,
    onReset,
  }: {
    pane: Pane;
    encounter: InfluenceEncounter;
    tracker: InfluenceState;
    skills: SkillChoice[];
    lores?: SkillChoice[];
    onReveal: (id: string) => void;
    onActivate: (id: string) => void;
    onPost: (group: CheckGroup, check: InfluenceCheck) => void;
    onReset: () => void;
  } = $props();

  const uid = $props.id();
  let custom = $state<InfluenceCheck>({ id: '', skill: '', lore: '', dc: null, hint: '' });

  const checks = $derived<Record<CheckGroup, (InfluenceCheck & { shift?: number })[]>>({
    discovery: encounter.discovery,
    skills: shiftedChecks(encounter, tracker.active),
  });
  const reached = $derived(encounter.thresholds.filter(({ points }) => tracker.points >= points!).length);
  const ready = $derived(!!custom.skill && Number.isInteger(custom.dc) && custom.dc! > 0);
  const scope = ({ covers }: InfluenceModifier) =>
    covers
      ? encounter.skills
          .filter((check) => covers.includes(check.id))
          .map((check) => checkLabel(check, skills))
          .join(', ')
      : '';
</script>

{#snippet reveal(id: string)}
  {@const shown = tracker.revealed.includes(id)}
  {@const label = t(shown ? 'conceal' : 'reveal')}
  <button type="button" class="icon" aria-pressed={shown} aria-label={label} title={label} onclick={() => onReveal(id)}>
    <i class={['fa-solid', shown ? 'fa-eye' : 'fa-eye-slash']} aria-hidden="true"></i>
  </button>
{/snippet}

{#snippet checkList(group: CheckGroup)}
  <details open>
    <summary>
      <h3>{t(`groups.${group}`)}</h3>
      <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
    </summary>
    <ul>
      {#each checks[group] as check (check.id)}
        <li class={{ revealed: tracker.revealed.includes(check.id) }}>
          <CheckEntry {check} {skills} shift={check.shift} />
          {@render reveal(check.id)}
          <button type="button" class="icon" aria-label={t('post')} title={t('post')} onclick={() => onPost(group, check)}>
            <i class="fa-solid fa-message" aria-hidden="true"></i>
          </button>
        </li>
      {/each}
    </ul>
  </details>
{/snippet}

{#snippet postCustom(group: CheckGroup, action: string)}
  <button type="button" title={t('post')} disabled={!ready} onclick={() => onPost(group, $state.snapshot(custom))}>
    <i class="fa-solid fa-message" aria-hidden="true"></i>
    {action}
  </button>
{/snippet}

{#snippet modifierList(group: ModifierGroup)}
  {#if encounter[group].length}
    <h3>{t(`groups.${group}`)}</h3>
    <ul>
      {#each encounter[group] as modifier (modifier.id)}
        <li class={{ revealed: tracker.revealed.includes(modifier.id) }}>
          <ModifierEntry
            {modifier}
            {group}
            scope={scope(modifier)}
            active={tracker.active.includes(modifier.id)}
            onActivate={() => onActivate(modifier.id)}
          />
          {@render reveal(modifier.id)}
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<section>
  <div class="bar">
    <Tabs bind:pane {uid}>
      {#snippet badge(name)}
        {#if name === 'results'}
          <span class="marks" role="img" aria-label={t('resultsReached', { reached, total: encounter.thresholds.length })}>
            {#each encounter.thresholds as { id, points } (id)}
              <Diamond filled={tracker.points >= points!} />
            {/each}
          </span>
        {:else if name === 'modifiers' && tracker.active.length}
          <span class="count" role="img" aria-label={t('inForce', { count: tracker.active.length })}>{tracker.active.length}</span>
        {/if}
      {/snippet}
    </Tabs>
    <button type="button" class="icon" aria-label={t('reset')} title={t('reset')} onclick={onReset}>
      <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
    </button>
  </div>

  <div class="pane" role="tabpanel" id="{uid}-pane" aria-labelledby="{uid}-tab-{pane}">
    {#if pane === 'checks'}
      {#if encounter.perception !== null || encounter.will !== null}
        <p class="senses">
          {#if encounter.perception !== null}<span>{t('perception')} <b>{signed(encounter.perception)}</b></span>{/if}
          {#if encounter.will !== null}<span>{t('will')} <b>{signed(encounter.will)}</b></span>{/if}
        </p>
      {/if}
      {@render checkList('discovery')}
      {@render checkList('skills')}
      <div class="custom" role="group" aria-labelledby="{uid}-custom">
        <p id="{uid}-custom">{t('custom.title')}</p>
        <input type="number" min="1" placeholder={t('dc')} bind:value={custom.dc} aria-label={t('custom.dc')} />
        <select bind:value={custom.skill} aria-label={t('custom.skill')}>
          <option value="" disabled>{t('custom.choose')}</option>
          {#each skills as skill (skill.slug)}
            <option value={skill.slug}>{skill.label}</option>
          {/each}
          {#if lores.length}
            <optgroup label={t('custom.lores')}>
              {#each lores as lore (lore.slug)}
                <option value={lore.slug}>{lore.label}</option>
              {/each}
            </optgroup>
          {/if}
        </select>
        {@render postCustom('discovery', t('help.discover.name'))}
        {@render postCustom('skills', t('help.influence.name'))}
      </div>
    {:else if pane === 'results'}
      <ol>
        {#each encounter.thresholds as { id, points, text } (id)}
          {@const met = tracker.points >= points!}
          <li class={{ reached: met }}>
            <Diamond filled={met} />
            <strong>{t('threshold', { points: points! })}</strong>
            <span>{met ? t('reached') : t('toGo', { points: points! - tracker.points })}</span>
            <p>{text}</p>
          </li>
        {/each}
      </ol>
      {#if encounter.penalty}
        <h3>{t('penalty')}</h3>
        <p>{encounter.penalty}</p>
      {/if}
    {:else}
      {@render modifierList('resistances')}
      {@render modifierList('weaknesses')}
    {/if}
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    min-height: 0;
    margin-top: 0.75rem;
  }

  .bar {
    display: flex;
    flex: none;
    align-items: center;
    border-bottom: 1px solid var(--inf-rule);
  }

  .marks {
    display: flex;
    gap: 0.1875rem;
    font-size: 0.5rem;
  }

  .count {
    min-width: 1.25rem;
    padding: 0 0.3125rem;
    border-radius: 0.625rem;
    background: var(--inf-accent);
    color: var(--inf-ground);
    font-size: 0.875rem;
    line-height: 1.25rem;
  }

  .pane {
    min-height: 0;
    overflow-y: auto;
    padding: 0.75rem 0.25rem 0.25rem 0;
    scrollbar-width: thin;
    scrollbar-color: var(--inf-gold) transparent;
  }

  .senses {
    display: flex;
    gap: 1.25rem;
    margin-bottom: 0.75rem;
    color: rgb(236 230 216 / 72%);
  }

  b {
    color: var(--inf-ink);
    font-weight: 400;
  }

  h3 {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 0.5rem;
    color: var(--inf-gold);
    font-size: 1.0625rem;
  }

  h3::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--inf-rule);
  }

  ul + h3,
  ol + h3,
  details + details {
    margin-top: 1rem;
  }

  summary {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
    list-style: none;

    i {
      font-size: 0.75rem;
      opacity: 0.7;
    }
  }

  details:not([open]) summary i {
    transform: rotate(-90deg);
  }

  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  ul li {
    display: flex;
    align-items: flex-start;
    gap: 0.25rem;
    margin: 0.125rem 0 0;
    padding: 0.125rem 0.25rem 0.125rem 0.375rem;
    border-radius: 4px;
  }

  .revealed {
    background: var(--inf-wash);

    > button[aria-pressed='true'] {
      color: var(--inf-gold);
    }
  }

  .custom {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin-top: 1rem;
    padding: 0.75rem 0 0 0.375rem;
    border-top: 1px dashed var(--inf-rule);

    p {
      flex: 1 0 100%;
      color: rgb(236 230 216 / 72%);
      font-size: 0.875rem;
    }

    input {
      flex: none;
      width: 3.5rem;
    }

    select {
      flex: 1 1 8rem;
    }
  }

  ol li {
    display: grid;
    grid-template-columns: 1.25rem 1fr auto;
    gap: 0.125rem 0.625rem;
    align-items: center;
    padding: 0.375rem 0;

    > span {
      opacity: 0.72;
    }

    > p {
      grid-column: 2 / -1;
      opacity: 0.8;
    }
  }

  strong {
    font-weight: 400;
  }

  .reached {
    > strong,
    > span {
      color: var(--inf-accent);
      opacity: 1;
    }

    > p {
      opacity: 1;
    }
  }
</style>
