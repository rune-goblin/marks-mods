<script lang="ts">
  import { signed } from '@/influence/format';
  import { t } from '@/influence/i18n';
  import type { InfluenceModifier, ModifierGroup } from '@/influence/model';

  let {
    modifier,
    group,
    scope = '',
    active = false,
    onActivate,
  }: {
    modifier: Pick<InfluenceModifier, 'text' | 'dc'>;
    group: ModifierGroup;
    scope?: string;
    active?: boolean;
    onActivate?: () => void;
  } = $props();

  const by = $derived(signed((group === 'weaknesses' ? -1 : 1) * (modifier.dc ?? 0)));
</script>

{#snippet effect()}
  <b>{t('dcChange', { by })}</b>
  <span>{scope}</span>
{/snippet}

<div class={['entry', { active }]}>
  <p>{modifier.text}</p>
  {#if modifier.dc && onActivate}
    <label title={t('apply')}>
      <input type="checkbox" checked={active} onchange={onActivate} />
      {@render effect()}
    </label>
  {:else if modifier.dc}
    <div class="effect">{@render effect()}</div>
  {/if}
</div>

<style>
  .entry {
    flex: 1;
    min-width: 0;
    padding-top: 0.25rem;
  }

  label,
  .effect {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    margin-top: 0.1875rem;

    span {
      opacity: 0.72;
    }
  }

  label {
    cursor: pointer;
  }

  b {
    flex: none;
    padding: 0 0.3125rem;
    border: 1px solid var(--inf-accent);
    border-radius: 0.25rem;
    color: var(--inf-accent);
    font-weight: 400;
  }

  .active b {
    background: var(--inf-accent);
    color: var(--inf-ground);
  }
</style>
