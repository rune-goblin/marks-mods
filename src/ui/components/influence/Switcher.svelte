<script lang="ts">
  import { t } from '@/influence/i18n';
  import { meterLength, thresholdPoints, type PlayedEncounter } from '@/influence/model';
  import Portrait from './Portrait.svelte';

  let {
    current,
    encounters,
    gm,
    onChoose,
    onAdd,
  }: {
    current: string;
    encounters: PlayedEncounter[];
    gm: boolean;
    onChoose: (id: string) => void;
    onAdd?: () => void;
  } = $props();

  const uid = $props.id();
  let open = $state(false);
</script>

<h2>
  <button type="button" class="name" popovertarget={uid} aria-expanded={open} title={t('switch')}>
    <span>{encounters.find(({ encounter }) => encounter.id === current)?.encounter.name}</span>
    <i class="fa-solid fa-caret-down" aria-hidden="true"></i>
  </button>
</h2>

<div id={uid} class="list" popover="auto" data-dock-hold={open || undefined} ontoggle={(event) => (open = event.newState === 'open')}>
  {#each encounters as { encounter, state } (encounter.id)}
    {@const goal = meterLength(thresholdPoints(encounter), state.points)}
    <button
      type="button"
      class="entry"
      popovertarget={uid}
      popovertargetaction="hide"
      aria-current={encounter.id === current}
      onclick={() => onChoose(encounter.id)}
    >
      <Portrait img={encounter.img} name={encounter.name} />
      <span class="who">
        <span class="label">{encounter.name}</span>
        <small>
          {#if encounter.rounds}
            <span>
              {#if gm}
                <i class={['fa-solid', state.linked ? 'fa-link' : 'fa-link-slash']} role="img" aria-label={t(state.linked ? 'linked' : 'unlinked')}></i>
              {/if}
              {t('Round', { round: state.round, rounds: encounter.rounds })}
            </span>
          {/if}
          {#if gm && !state.shown}
            <span><i class="fa-solid fa-eye-slash" aria-hidden="true"></i> {t('hidden')}</span>
          {/if}
        </small>
      </span>
      <span class="points" role="img" aria-label={t('Meter', { points: state.points, goal })}>{state.points} / {goal}</span>
    </button>
  {/each}
  {#if onAdd}
    <button type="button" class="add" popovertarget={uid} popovertargetaction="hide" onclick={onAdd}>
      <i class="fa-solid fa-plus" aria-hidden="true"></i>
      {t('add')}
    </button>
  {/if}
</div>

<style>
  h2 {
    flex: 1;
    min-width: 0;
    font-size: 1.5rem;
    line-height: 1.25;
  }

  .name {
    anchor-name: --influence-name;
    justify-content: flex-start;
    max-width: 100%;
    margin-left: -0.375rem;
    padding: 0 0.375rem;
    border-color: transparent;

    span {
      overflow: hidden;
      line-height: 1.25;
      text-overflow: ellipsis;
    }

    i {
      flex: none;
      color: var(--inf-gold);
      font-size: 1rem;
    }
  }

  .list {
    position: fixed;
    position-anchor: --influence-name;
    position-area: bottom span-right;
    position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
    inset: auto;
    width: 22rem;
    max-width: calc(100vw - 1rem);
    max-height: 60vh;
    margin: 0.25rem 0;
    padding: 0.25rem;
    overflow-y: auto;
    border: 1px solid var(--inf-rule);
    border-radius: 6px;
    background: var(--inf-ground);
    box-shadow: 0 4px 18px rgb(0 0 0 / 50%);
    color: var(--inf-ink);
    font-size: 1rem;
    font-weight: 300;
  }

  .list:popover-open {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .entry {
    --portrait: 2.25rem;
    justify-content: flex-start;
    gap: 0.625rem;
    width: 100%;
    height: auto;
    padding: 0.375rem 0.5rem;
    border-color: transparent;
    text-align: left;

    &[aria-current='true'] .label {
      color: var(--inf-gold);
    }
  }

  .who {
    display: grid;
    flex: 1;
    gap: 0.25rem;
    min-width: 0;
  }

  .label {
    overflow: hidden;
    font-weight: 400;
    line-height: 1.25;
    text-overflow: ellipsis;
  }

  small {
    display: flex;
    gap: 0.75rem;
    font-size: 0.875rem;
    opacity: 0.75;
  }

  .points {
    font-variant-numeric: tabular-nums;
  }

  .add {
    justify-content: flex-start;
    width: 100%;
    margin-top: 0.25rem;
    border-color: transparent;
    color: var(--inf-gold);
  }
</style>
