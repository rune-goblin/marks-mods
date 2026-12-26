<script lang="ts">
  import { t } from '@/influence/i18n';
  import { signed } from '@/influence/format';
  import { checkLabel, type InfluenceCheck, type SkillChoice } from '@/influence/model';

  let { check, skills, shift = 0 }: { check: InfluenceCheck; skills: SkillChoice[]; shift?: number } = $props();
</script>

<div class={{ shifted: shift !== 0 }}>
  <span class="badge">{t('dc')} <b>{check.dc}</b></span>
  <span>
    {checkLabel(check, skills)}
    {#if shift}<small title={t('shifted', { by: signed(shift) })}>{signed(shift)}</small>{/if}
    {#if check.hint}<span class="hint">{check.hint}</span>{/if}
  </span>
</div>

<style>
  div {
    display: grid;
    flex: 1;
    grid-template-columns: auto 1fr;
    column-gap: 0.5rem;
    align-items: baseline;
    min-width: 0;
    padding-top: 0.25rem;
  }

  .badge {
    padding: 0 0.3125rem;
    border: 1px solid var(--inf-rule);
    border-radius: 0.25rem;
    background: var(--inf-wash);
    color: var(--inf-gold);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  b {
    color: var(--inf-ink);
    font-weight: 400;
  }

  .hint {
    margin-left: 0.25rem;
    opacity: 0.72;
  }

  small,
  .shifted b {
    color: var(--inf-accent);
  }

  .shifted .badge {
    border-color: var(--inf-accent);
  }
</style>
