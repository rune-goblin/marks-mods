<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '@/influence/i18n';
  import { PANES, type Pane } from '@/influence/model';

  let {
    pane = $bindable(),
    uid,
    flagged = [],
    badge,
  }: {
    pane: Pane;
    /** The panel under the tabs takes the id `{uid}-pane` and the label `{uid}-tab-{pane}`. */
    uid: string;
    flagged?: Pane[];
    badge?: Snippet<[Pane]>;
  } = $props();

  // Foundry pans the canvas on arrow keys, so the tabs keep the ones they use.
  const step = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    pane = PANES[(PANES.indexOf(pane) + by + PANES.length) % PANES.length]!;
    document.getElementById(`${uid}-tab-${pane}`)?.focus();
  };
</script>

<div role="tablist">
  {#each PANES as name (name)}
    <button
      type="button"
      role="tab"
      id="{uid}-tab-{name}"
      aria-selected={pane === name}
      aria-controls="{uid}-pane"
      tabindex={pane === name ? 0 : -1}
      onclick={() => (pane = name)}
      onkeydown={step}
    >
      {t(`panes.${name}`)}
      {#if flagged.includes(name)}
        <i class="fa-solid fa-circle-exclamation" role="img" aria-label={t('editor.incomplete')} title={t('editor.incomplete')}></i>
      {/if}
      {@render badge?.(name)}
    </button>
  {/each}
</div>

<style>
  div {
    display: flex;
    flex: 1;
    min-width: 0;
  }

  button {
    height: 2.25rem;
    margin-bottom: -1px;
    padding: 0 0.625rem;
    border: none;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    color: rgb(236 230 216 / 72%);
  }

  button[aria-selected='true'] {
    border-bottom-color: var(--inf-gold);
    color: var(--inf-ink);
  }

  i {
    color: var(--inf-accent);
  }
</style>
