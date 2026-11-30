<script lang="ts">
  import { onMount } from 'svelte';
  import type { RegionDocumentPF2e, TokenDocumentPF2e } from 'foundry-pf2e';
  import { hazardLabel, hazardSummary, sendHazard } from '@/walls/card';
  import type { Hazard } from '@/walls/hazards';
  import {
    changeFlag,
    choiceFeature,
    choiceLabel,
    chosen,
    hazardsOf,
    hex,
    localize as t,
    redraw,
    spellName,
    wallColor,
    wallOf,
    type SpellWall,
  } from '@/walls/wall';
  import type { SpellWallApp } from '@/ui/SpellWallApp';
  import Frame from '../prismatic/Frame.svelte';

  let { app, regionUuid }: { app: SpellWallApp; regionUuid: string } = $props();

  function read(): SpellWall | null {
    const region = fromUuidSync(regionUuid, { strict: false });
    return region instanceof CONFIG.Region.documentClass ? wallOf(region as RegionDocumentPF2e) : null;
  }

  function targeted(): TokenDocumentPF2e[] {
    return [...game.user.targets].flatMap((token) => (token.document.actor ? [token.document] : []));
  }

  let wall = $state.raw<SpellWall | null>(read());
  let targets = $state.raw<TokenDocumentPF2e[]>(targeted());
  let sending = $state(false);

  const hazards = $derived(wall ? hazardsOf(wall) : []);
  const color = $derived(wall ? hex(wallColor(wall)) : '#fff');
  const options = $derived(wall?.spec.choices?.(wall.flag.rank) ?? []);
  const current = $derived(wall ? chosen(wall) : null);
  const feature = $derived(wall && current ? choiceFeature(wall, current) : null);
  /** Only a save rolls against the DC; a spell attack uses the caster's modifier. */
  const usesDC = $derived(hazards.some((hazard) => hazard.roll?.kind === 'save'));
  const needsDC = $derived(!!wall && wall.flag.dc === null && usesDC);

  onMount(() => {
    // A section's remains are regions of their own, and they change what an ice wall can send.
    const refresh = () => {
      wall = read();
      if (!wall) void app.close();
    };
    const onTarget = () => {
      targets = targeted();
    };
    const hooks = [
      ['createRegion', Hooks.on('createRegion', refresh)],
      ['updateRegion', Hooks.on('updateRegion', refresh)],
      ['deleteRegion', Hooks.on('deleteRegion', refresh)],
      ['targetToken', Hooks.on('targetToken', onTarget)],
    ] as const;
    return () => hooks.forEach(([hook, id]) => Hooks.off(hook, id));
  });

  function ready(hazard: Hazard): boolean {
    return !!wall && targets.length > 0 && !sending && !(hazard.roll?.kind === 'save' && wall.flag.dc === null);
  }

  function none(): string {
    const key = `${wall?.spec.key}.noHazard`;
    return game.i18n.has(`marks-mods.walls.${key}`) ? t(key) : t('panel.none');
  }

  async function changeDC(event: Event): Promise<void> {
    if (!wall) return;
    const value = Number((event.currentTarget as HTMLInputElement).value);
    await changeFlag(wall, { dc: Number.isInteger(value) && value > 0 ? value : null });
  }

  async function send(hazard: Hazard): Promise<void> {
    if (!wall) return;
    sending = true;
    try {
      await sendHazard(wall, hazard, targets);
    } finally {
      sending = false;
    }
  }

  async function dismiss(): Promise<void> {
    if (!wall) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: t('dismiss') },
      content: `<p>${t('panel.dismiss', { spell: spellName(wall.spec) })}</p>`,
    });
    if (confirmed) await wall.region.delete();
  }
</script>

<Frame
  {app}
  title={wall ? t('panel.title', { name: spellName(wall.spec), rank: wall.flag.rank }) : t('panel.gone')}
  closeLabel={t('tester.close')}
  onclose={() => app.close()}
>
  {#if wall}
    {@const shown = wall}
    <div class="dc">
      {#if usesDC}
        <label for="{regionUuid}-dc">{t('panel.dc')}</label>
        <input
          id="{regionUuid}-dc"
          type="number"
          min="1"
          step="1"
          value={shown.flag.dc ?? ''}
          placeholder="—"
          onchange={changeDC}
        />
        {#if needsDC}
          <span class="muted">{t('panel.needDC')}</span>
        {/if}
      {/if}
      <span class="tools">
        <button type="button" class="plain" title={t('redraw')} aria-label={t('redraw')} onclick={() => redraw(shown)}>
          <i class="fa-solid fa-pen-ruler" inert></i>
        </button>
        <button type="button" class="plain" title={t('dismiss')} aria-label={t('dismiss')} onclick={dismiss}>
          <i class="fa-solid fa-trash" inert></i>
        </button>
      </span>
    </div>

    {#if options.length > 1}
      <div class="choices" role="group" aria-label={t('panel.choice')}>
        {#each options as option (option)}
          <button
            type="button"
            class={{ active: option === current }}
            aria-pressed={option === current}
            data-tooltip={choiceFeature(shown, option) ?? undefined}
            onclick={() => changeFlag(shown, { choice: option })}
          >
            {choiceLabel(shown, option)}
          </button>
        {/each}
      </div>
    {/if}

    {#if feature}
      <p class="feature">{feature}</p>
    {/if}

    {#if hazards.length}
      <ul class="hazards" style:--wall={color}>
        {#each hazards as hazard (hazard.id)}
          {@const summary = hazardSummary(hazard)}
          {@const label = hazardLabel(hazard, shown.flag.color)}
          <li>
            <span class="text">
              <span class="name">{label} <span class="roll">{summary.roll}</span></span>
              <span class="when">{t(`hazard.${hazard.text}.when`)}</span>
              <span class="result">{summary.result}</span>
            </span>
            <button
              type="button"
              class="primary"
              disabled={!ready(hazard)}
              aria-label={t('panel.sendLabel', { hazard: label })}
              onclick={() => send(hazard)}
            >
              <i class="fa-solid fa-paper-plane" inert></i>
              {t('panel.send')}
            </button>
          </li>
        {/each}
      </ul>
      <div class="targets">
        <span class="muted">{t('panel.targets')}</span>
        {#if targets.length}
          <strong>{targets.map((token) => token.name).join(', ')}</strong>
        {:else}
          <span class="muted">{t('panel.noTargets')}</span>
        {/if}
      </div>
    {:else if !feature}
      <p class="none">{none()}</p>
    {/if}
  {:else}
    <p class="muted">{t('panel.gone')}</p>
  {/if}
</Frame>

<style>
  .dc {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .dc label {
    font-weight: 700;
  }
  .tools {
    display: flex;
    gap: 0.25rem;
    margin-left: auto;
  }

  .feature {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.35;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .hazards {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .hazards li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    padding: 0.375rem 0.25rem;
    border-top: 1px solid #ffffff14;
  }
  .hazards .name {
    color: color-mix(in srgb, var(--wall) 50%, #fff);
  }
  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }
  .name {
    font-weight: 700;
  }
  .roll {
    margin-left: 0.25rem;
    color: #ffffffa0;
    font-size: 0.75rem;
    font-weight: 600;
  }
  .when,
  .result {
    color: #ffffffb0;
    font-size: 0.8125rem;
  }
  .result {
    color: #fff;
  }
  /* `button.primary` outranks the frame's shared button rules. */
  .hazards button.primary {
    height: 1.75rem;
    font-size: 0.8125rem;
  }

  .targets {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    min-width: 0;
  }
  .targets strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .none {
    margin: 0;
    padding: 0.5rem;
    border: 1px dashed #ffffff40;
    border-radius: 4px;
    font-size: 0.8125rem;
    text-align: center;
  }
</style>
