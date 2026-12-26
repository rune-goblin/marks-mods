<script lang="ts">
  import { meterGroups, meterLength } from '@/influence/model';
  import Diamond from './Diamond.svelte';
  import { t } from '@/influence/i18n';

  let {
    points,
    round,
    thresholds,
    rounds,
    onPoints,
    onSet,
    onRound,
    linked = false,
    onLink,
  }: {
    points: number;
    round: number;
    thresholds: number[];
    rounds: number | null;
    onPoints?: (by: number) => void;
    onSet?: (points: number) => void;
    onRound?: (by: number) => void;
    linked?: boolean;
    onLink?: () => void;
  } = $props();

  const length = $derived(meterLength(thresholds, points));
  const groups = $derived(meterGroups(thresholds, points));
  const overTime = $derived(!!rounds && round > rounds);
  let preview = $state<number | null>(null);
  let echo = $state<{ step: number; id: number } | null>(null);

  // Clicking the highest filled mark steps back one, so the first mark also clears the track.
  const target = (step: number) => (step === points ? step - 1 : step);
  const lit = (step: number) => step <= (preview ?? points);
  const changing = (step: number) => preview !== null && step <= preview !== step <= points;

  const set = (step: number) => {
    onSet?.(target(step));
    echo = { step, id: (echo?.id ?? 0) + 1 };
  };
</script>

{#snippet mark(step: number, filled: boolean)}
  {#if thresholds.includes(step)}
    <Diamond {filled} />
  {:else}
    <i class={['pip', { filled }]} aria-hidden="true"></i>
  {/if}
{/snippet}

<div class="row points">
  <span>{t('Points')}</span>
  {#if onSet}
    <div class="meter" role="group" aria-label={t('Meter', { points, goal: length })}>
      {#each groups as group (group[0])}
        <ol>
          {#each group as step (step)}
            <li class={{ changing: changing(step), threshold: thresholds.includes(step) }}>
              <button
                type="button"
                aria-label={t('SetPoints', { points: target(step) })}
                onclick={() => set(step)}
                onpointerenter={() => (preview = target(step))}
                onpointerleave={() => (preview = null)}
                onfocus={() => (preview = target(step))}
                onblur={() => (preview = null)}
              >
                {@render mark(step, lit(step))}
                <!-- An outline of the mark itself swells and fades, so the pulse keeps the mark's shape. -->
                {#if echo?.step === step}
                  {#key echo.id}
                    <span class="echo" aria-hidden="true" onanimationend={() => (echo = null)}>{@render mark(step, false)}</span>
                  {/key}
                {/if}
              </button>
              {#if thresholds.includes(step)}<span>{step}</span>{/if}
            </li>
          {/each}
        </ol>
      {/each}
    </div>
  {:else}
    <div
      class="meter"
      role="meter"
      aria-label={t('Meter', { points, goal: length })}
      aria-valuemin={0}
      aria-valuemax={length}
      aria-valuenow={Math.min(points, length)}
      aria-valuetext={String(points)}
    >
      {#each groups as group (group[0])}
        <ol>
          {#each group as step (step)}
            <li>
              {@render mark(step, lit(step))}
              {#if thresholds.includes(step)}<span>{step}</span>{/if}
            </li>
          {/each}
        </ol>
      {/each}
    </div>
  {/if}
  {#if onPoints}
    <button type="button" aria-label={t('Lower')} disabled={points === 0} onclick={() => onPoints?.(-1)}>
      <i class="fa-solid fa-minus"></i>
    </button>
  {/if}
  <output>{points}</output>
  {#if onPoints}
    <button type="button" aria-label={t('Raise')} onclick={() => onPoints?.(1)}>
      <i class="fa-solid fa-plus"></i>
    </button>
  {/if}
</div>

{#if rounds}
  <div class={['row', { 'late': overTime }]}>
    <span>{t('Round', { round, rounds })}</span>
    {#if onLink}
      <button type="button" class={['icon', { linked }]} aria-label={t(linked ? 'unlink' : 'link')} title={t(linked ? 'unlink' : 'link')} onclick={onLink}>
        <i class={['fa-solid', linked ? 'fa-link' : 'fa-link-slash']} aria-hidden="true"></i>
      </button>
    {/if}
    {#if onRound}
      <button type="button" aria-label={t('PreviousRound')} disabled={round === 1} onclick={() => onRound?.(-1)}>
        <i class="fa-solid fa-minus"></i>
      </button>
      <button type="button" aria-label={t('NextRound')} onclick={() => onRound?.(1)}>
        <i class="fa-solid fa-plus"></i>
      </button>
    {/if}
  </div>
{/if}

<style>
  .row {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
    min-height: 2rem;

    > span {
      flex: 1;
    }

    > button {
      flex: none;
      width: 2rem;
      height: 2rem;
      padding: 0;
    }
  }

  .points {
    align-items: flex-start;

    > span {
      flex: none;
      margin-right: 0.25rem;
      line-height: 2rem;
    }
  }

  output {
    min-width: 2ch;
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
    line-height: 2rem;
    text-align: center;
  }

  .linked {
    color: var(--inf-gold);
  }

  .late > span {
    color: var(--inf-accent);
  }

  /* The row gap and the bottom padding hold the threshold numbers under each line of marks. */
  .meter,
  ol {
    display: flex;
    flex-wrap: wrap;
    gap: 1.25rem 0.375rem;
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .meter {
    flex: 1;
    padding: 0.375rem 0 1.25rem;

    li {
      --inf-mark-glow: var(--inf-gold);
      position: relative;
      width: 1.25rem;
      height: 1.25rem;
      margin: 0;
    }

    li.threshold {
      --inf-mark-glow: var(--inf-accent);
    }

    /* Sized like the diamond, so neither the li nor Foundry's button sizing can stretch it. */
    .pip {
      display: block;
      flex: none;
      width: 1.25em;
      height: 1.25em;
      border: 1px solid var(--inf-gold);
      border-radius: 50%;
    }

    .pip.filled {
      background: var(--inf-gold);
    }

    /* The button draws nothing of its own; drop-shadow traces only the mark's painted shape. */
    button {
      position: relative;
      display: block;
      width: auto;
      height: auto;
      min-width: 0;
      min-height: 0;
      margin: 0;
      padding: 0;
      border: none;
      border-radius: 0;
      background: none;
      box-shadow: none;
      font-size: inherit;
      line-height: 0;
      cursor: pointer;
      transition:
        transform 160ms cubic-bezier(0.3, 0.7, 0.4, 1.4),
        filter 160ms ease-out;

      &:hover,
      &:focus,
      &:focus-visible,
      &:active {
        border: none;
        outline: none;
        background: none;
        box-shadow: none;
      }

      &:hover {
        filter: drop-shadow(0 0 0.25rem var(--inf-mark-glow));
        transform: scale(1.12);
      }

      &:focus-visible {
        filter: drop-shadow(0 0 1px var(--inf-mark-glow)) drop-shadow(0 0 0.375rem var(--inf-mark-glow));
      }

      &:active {
        transform: scale(0.9);
        transition-duration: 60ms;
      }
    }

    .echo {
      position: absolute;
      inset: 0;
      pointer-events: none;
      animation: inf-mark-echo 560ms cubic-bezier(0.15, 0.6, 0.3, 1) forwards;
    }

    @media (prefers-reduced-motion: reduce) {
      button {
        transition: none;
      }

      button:hover,
      button:active {
        transform: none;
      }

      .echo {
        display: none;
      }
    }

    /* While the pointer rests on a mark, the marks a click would fill or empty show half strength. */
    li.changing button {
      opacity: 0.5;
    }

    li > span {
      position: absolute;
      top: 1.375rem;
      left: 50%;
      font-size: 0.875rem;
      transform: translateX(-50%);
    }
  }

  @keyframes inf-mark-echo {
    from {
      opacity: 0.9;
      transform: scale(1);
    }

    to {
      opacity: 0;
      transform: scale(2.2);
    }
  }
</style>
