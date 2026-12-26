<script lang="ts">
  import { t } from '@/influence/i18n';
  import { STEPS, type Step } from '@/influence/model';

  let { step, furthest, onGo }: { step: Step; furthest: number; onGo: (step: Step) => void } = $props();
</script>

<ol>
  {#each STEPS as name, i (name)}
    <li>
      <button
        type="button"
        class={{ done: i < furthest }}
        disabled={i > furthest}
        aria-current={name === step ? 'step' : undefined}
        aria-label={t('wizard.step', { number: i + 1, name: t(`wizard.${name}.title`) })}
        title={t(`wizard.${name}.title`)}
        onclick={() => onGo(name)}
      >
        {i + 1}
      </button>
    </li>
  {/each}
</ol>

<style>
  ol {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 0.375rem;
    margin: 0;
  }

  li:last-child {
    flex: none;
  }

  li:not(:last-child)::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--inf-rule);
  }

  button {
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    border-radius: 50%;
    font-size: 0.875rem;
  }

  .done {
    border-color: var(--inf-gold);
    color: var(--inf-gold);
  }

  [aria-current] {
    border-color: var(--inf-gold);
    background: var(--inf-gold);
    color: var(--inf-ground);
  }
</style>
