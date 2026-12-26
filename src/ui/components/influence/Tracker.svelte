<script lang="ts">
  import { t } from '@/influence/i18n';
  import {
    adjust,
    CHECK_GROUPS,
    MODIFIER_GROUPS,
    playerView,
    toggled,
    type CheckGroup,
    type CreatureSummary,
    type InfluenceEncounter,
    type InfluenceCheck,
    type InfluenceState,
    type InfluenceView,
    type Pane,
    type PlayedEncounter,
    type SkillChoice,
  } from '@/influence/model';
  import CheckEntry from './CheckEntry.svelte';
  import Editor from './Editor.svelte';
  import './influence.css';
  import Meter from './Meter.svelte';
  import ModifierEntry from './ModifierEntry.svelte';
  import Portrait from './Portrait.svelte';
  import StatBlock from './StatBlock.svelte';
  import Switcher from './Switcher.svelte';

  interface GmControls {
    encounter: InfluenceEncounter;
    lores?: SkillChoice[];
    onChange: (edit: (state: InfluenceState) => Partial<InfluenceState>) => void;
    onRound: (by: number) => void;
    /** Set while the scene has another encounter to link with. */
    onLink?: () => void;
    onReset: () => void;
    onPost: (group: CheckGroup, check: InfluenceCheck) => void;
    onEdit: () => void;
    /** Set while the panel edits the encounter. */
    editing?: {
      isNew: boolean;
      creatures: CreatureSummary[];
      pwol?: boolean;
      newId: () => string;
      onPickImage?: (current: string) => Promise<string | null>;
      onSave: (encounter: InfluenceEncounter) => void;
      onDelete: () => void;
      onCancel: () => void;
    };
  }

  let {
    tracker,
    skills,
    gm,
    view: stored,
    others,
    folded = false,
    onHelp,
  }: {
    tracker: InfluenceState;
    skills: SkillChoice[];
    /** Only a GM's client passes this; a player's passes the stored view. */
    gm?: GmControls;
    view?: InfluenceView;
    /** Set while the scene has more than one encounter to switch between. */
    others?: { current: string; encounters: PlayedEncounter[]; onChoose: (id: string) => void; onAdd?: () => void };
    /** Only the header shows. */
    folded?: boolean;
    onHelp?: () => void;
  } = $props();

  let previewing = $state(false);
  // Running and editing share the tab, so the pencil opens the rows the GM was looking at.
  let pane = $state<Pane>('checks');
  const view = $derived(gm ? playerView(gm.encounter, tracker) : stored);
</script>

{#if view}
  <div class={['influence', 'tracker', { gm: !!gm }]}>
    {#if gm?.editing}
      <Editor bind:pane encounter={gm.encounter} {skills} {onHelp} {...gm.editing} />
    {:else}
      <header data-dock-toolbar>
        <Portrait img={view.img} name={view.name} />
        <div class="title">
          <div class="name">
            {#if others}
              <Switcher {...others} gm={!!gm} />
            {:else}
              <h2 title={view.name}>{view.name}</h2>
            {/if}
            <div class="tools">
              {#if onHelp}
                <button type="button" class="icon" aria-label={t('help.open')} title={t('help.open')} onclick={onHelp}>
                  <i class="fa-solid fa-circle-question" aria-hidden="true"></i>
                </button>
              {/if}
              {#if gm}
                {#if !folded}
                  <button
                    type="button"
                    class="icon"
                    aria-pressed={previewing}
                    aria-label={t('playerView')}
                    title={t('playerView')}
                    onclick={() => (previewing = !previewing)}
                  >
                    <i class="fa-solid fa-users" aria-hidden="true"></i>
                  </button>
                {/if}
                <button type="button" class="icon" aria-label={t('edit')} title={t('edit')} onclick={gm.onEdit}>
                  <i class="fa-solid fa-pen" aria-hidden="true"></i>
                </button>
                <button type="button" title={t(tracker.shown ? 'hide' : 'show')} onclick={() => gm.onChange((s) => ({ shown: !s.shown }))}>
                  <i class={['fa-solid', tracker.shown ? 'fa-eye-slash' : 'fa-eye']} aria-hidden="true"></i>
                  {t(tracker.shown ? 'hideShort' : 'showShort')}
                </button>
              {/if}
            </div>
          </div>
          {#if gm?.encounter.goal}<p>{gm.encounter.goal}</p>{/if}
        </div>
      </header>

      {#if !folded}
        {#if gm && previewing}
          <p class="preview">
            <span>{t(tracker.shown ? 'previewShown' : 'previewHidden')}</span>
            <button type="button" onclick={() => (previewing = false)}>{t('gmView')}</button>
          </p>
        {/if}

        <div class="body">
          {#if gm && !previewing}
            <Meter
              points={tracker.points}
              round={tracker.round}
              thresholds={view.thresholds}
              rounds={view.rounds}
              onPoints={(by) => gm.onChange((s) => ({ points: adjust(s.points, by, 0) }))}
              onSet={(points) => gm.onChange(() => ({ points }))}
              onRound={gm.onRound}
              linked={tracker.linked}
              onLink={gm.onLink}
            />
            <StatBlock
              bind:pane
              encounter={gm.encounter}
              {tracker}
              {skills}
              onReveal={(id) => gm.onChange((s) => ({ revealed: toggled(s.revealed, id) }))}
              onActivate={(id) => gm.onChange((s) => ({ active: toggled(s.active, id) }))}
              onPost={gm.onPost}
              lores={gm.lores}
              onReset={gm.onReset}
            />
          {:else}
            <Meter points={tracker.points} round={tracker.round} thresholds={view.thresholds} rounds={view.rounds} />
            <div class="found">
              {#each CHECK_GROUPS as group (group)}
                {#if view.checks[group].length}
                  <h3>{t(`groups.${group}`)}</h3>
                  {#each view.checks[group] as check (check.id)}
                    <CheckEntry {check} {skills} />
                  {/each}
                {/if}
              {/each}
              {#each MODIFIER_GROUPS as group (group)}
                {#if view.modifiers[group].length}
                  <h3>{t(`groups.${group}`)}</h3>
                  {#each view.modifiers[group] as modifier (modifier.id)}
                    <ModifierEntry {modifier} {group} />
                  {/each}
                {/if}
              {/each}
              {#if !tracker.revealed.length}<p class="nothing">{t('nothing')}</p>{/if}
            </div>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .tracker {
    width: clamp(24rem, var(--dock-width, 0px), 51rem);
    max-width: 100%;
  }

  /* The meter fits 12 marks on a line by default and 24 at the widest. */
  .gm {
    width: clamp(28rem, var(--dock-width, 31rem), 51rem);
  }

  header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .title {
    flex: 1;
    min-width: 0;
    margin-left: 0.25rem;

    p {
      line-height: 1.25;
      opacity: 0.75;
    }
  }

  .name {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  h2 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 1.5rem;
    line-height: 1.25;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tools {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.25rem;
  }

  .icon[aria-pressed='true'] {
    color: var(--inf-gold);
  }

  .preview {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.875rem;
    padding: 0.25rem 0.25rem 0.25rem 0.75rem;
    border-radius: 4px;
    background: var(--inf-wash);
    color: var(--inf-gold);

    span {
      flex: 1;
    }
  }

  .body {
    display: flex;
    flex-direction: column;
    max-height: 66vh;
    padding-top: 1rem;
  }

  .found {
    min-height: 0;
    overflow-y: auto;

    h3 {
      margin-top: 0.75rem;
      color: var(--inf-gold);
      font-size: 1.0625rem;
    }
  }

  .nothing {
    font-style: italic;
    opacity: 0.75;
  }
</style>
