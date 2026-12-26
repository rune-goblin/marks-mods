<script lang="ts">
  import { t } from '@/influence/i18n';
  import { windowDrag } from '@/ui/windowDrag.svelte';
  import './influence.css';

  let { app, onShare }: { app: foundry.applications.api.ApplicationV2; onShare?: () => void } = $props();

  const drag = windowDrag(() => app);
  const actions = [
    { key: 'discover', icon: 'fa-magnifying-glass' },
    { key: 'influence', icon: 'fa-comments' },
  ];
  const degrees = ['criticalSuccess', 'success', 'failure', 'criticalFailure'];
</script>

<div class="influence help">
  <header
    class={{ dragging: drag.dragging }}
    role="presentation"
    onpointerdown={drag.start}
    onpointermove={drag.move}
    onpointerup={drag.end}
    onpointercancel={drag.end}
  >
    <h2>{t('help.title')}</h2>
    <button type="button" class="icon" aria-label={t('editor.close')} title={t('editor.close')} onclick={() => void app.close()}>
      <i class="fa-solid fa-xmark" inert></i>
    </button>
  </header>

  <section>
    <h3>{t('help.goal.name')} <i class="fa-solid fa-trophy" aria-hidden="true"></i></h3>
    <p>{t('help.goal.text')}</p>
    <p>{t('help.turn')}</p>
  </section>
  {#each actions as { key, icon } (key)}
    <section>
      <h3>{t(`help.${key}.name`)} <i class={['fa-solid', icon]} aria-hidden="true"></i></h3>
      <p>{t(`help.${key}.roll`)}</p>
      <dl>
        {#each degrees as degree (degree)}
          <dt class={degree}>{t(`help.${degree}`)}</dt>
          <dd>{t(`help.${key}.${degree}`)}</dd>
        {/each}
      </dl>
    </section>
  {/each}
  <section>
    <h3>{t('help.modifiers.name')} <i class="fa-solid fa-scale-balanced" aria-hidden="true"></i></h3>
    <p>{t('help.modifiers.text')}</p>
  </section>

  {#if onShare}
    <footer>
      <button type="button" onclick={onShare}><i class="fa-solid fa-eye" aria-hidden="true"></i> {t('help.show')}</button>
    </footer>
  {/if}
</div>

<style>
  .help {
    display: grid;
    gap: 1rem;
    width: 40rem;
    max-width: calc(100vw - 2rem);
    max-height: calc(100vh - 2rem);
    overflow-y: auto;
  }

  header {
    display: flex;
    align-items: center;
    cursor: grab;
    touch-action: none;
    user-select: none;
  }

  .dragging {
    cursor: grabbing;
  }

  h2 {
    flex: 1;
    font-size: 1.5rem;
  }

  section {
    display: grid;
    gap: 0.5rem;
  }

  h3 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 0.25rem;
    border-bottom: 1px solid var(--inf-rule);
    color: var(--inf-gold);
    font-size: 1.125rem;
  }

  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.25rem 1rem;
    margin: 0 0 0 1rem;
  }

  dd {
    margin: 0;
  }

  .criticalSuccess,
  .success {
    color: #7cc47c;
  }

  .criticalFailure {
    color: var(--inf-accent);
  }

  footer {
    display: flex;
    justify-content: flex-end;
  }
</style>
