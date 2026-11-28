<script lang="ts">
  import { onMount } from 'svelte';
  import type { RegionDocumentPF2e, TokenDocumentPF2e } from 'foundry-pf2e';
  import { sendSaves } from '@/prismatic/card';
  import { CHECKS, LAYERS, activeLayers, nextToCounteract, spellUuid, type CheckId, type LayerId } from '@/prismatic/rules';
  import { localize as t, redrawWall, setDC, setLayer, spellName, wallName, wallOf, type Wall } from '@/prismatic/wall';
  import type { PrismaticWallApp } from '@/ui/PrismaticWallApp';
  import Frame from './Frame.svelte';

  let { app, regionUuid }: { app: PrismaticWallApp; regionUuid: string } = $props();

  function read(): Wall | null {
    const region = fromUuidSync(regionUuid, { strict: false });
    return region instanceof CONFIG.Region.documentClass ? wallOf(region as RegionDocumentPF2e) : null;
  }

  function targeted(): TokenDocumentPF2e[] {
    return [...game.user.targets].flatMap((token) => (token.document.actor ? [token.document] : []));
  }

  let wall = $state.raw<Wall | null>(read());
  let targets = $state.raw<TokenDocumentPF2e[]>(targeted());
  let sending = $state(false);

  const standing = $derived(wall ? activeLayers(wall.layers) : []);
  const next = $derived(wall ? nextToCounteract(wall.layers) : null);
  const ready = $derived(!!wall && wall.dc !== null && targets.length > 0 && !sending);

  onMount(() => {
    const onUpdate = (region: RegionDocumentPF2e) => {
      if (region.uuid !== regionUuid) return;
      wall = read();
      if (!wall) void app.close();
    };
    const onDelete = (region: RegionDocumentPF2e) => {
      if (region.uuid === regionUuid) void app.close();
    };
    const onTarget = () => {
      targets = targeted();
    };
    const hooks = [
      ['updateRegion', Hooks.on('updateRegion', onUpdate)],
      ['deleteRegion', Hooks.on('deleteRegion', onDelete)],
      ['targetToken', Hooks.on('targetToken', onTarget)],
    ] as const;
    return () => hooks.forEach(([hook, id]) => Hooks.off(hook, id));
  });

  async function toggle(layer: LayerId, active: boolean): Promise<void> {
    if (wall) await setLayer(wall, layer, active);
  }

  async function changeDC(event: Event): Promise<void> {
    if (!wall) return;
    const value = Number((event.currentTarget as HTMLInputElement).value);
    await setDC(wall, Number.isInteger(value) && value > 0 ? value : null);
  }

  async function openSpell(uuid: string): Promise<void> {
    const item = await fromUuid(uuid);
    if (item && 'sheet' in item) await (item.sheet as { render(options: object): unknown }).render({ force: true });
  }

  async function send(checks: CheckId[]): Promise<void> {
    if (!wall || !checks.length) return;
    sending = true;
    try {
      await sendSaves(wall, targets, checks);
    } finally {
      sending = false;
    }
  }

  async function dismiss(): Promise<void> {
    if (!wall) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: t('dismiss.title') },
      content: `<p>${t('dismiss.content', { spell: spellName(wall.kind) })}</p>`,
    });
    if (confirmed) await wall.region.delete();
  }
</script>

<Frame {app} title={wall ? wallName(wall) : t('names.wall')} closeLabel={t('close')} onclose={() => app.close()}>
  {#if wall}
    <div class="dc">
      <label for="{regionUuid}-dc">{t('dialog.dc')}</label>
      <input
        id="{regionUuid}-dc"
        type="number"
        min="1"
        step="1"
        value={wall.dc ?? ''}
        placeholder="—"
        onchange={changeDC}
      />
      {#if wall.dc === null}
        <span class="muted">{t('dialog.needDC')}</span>
      {/if}
      <span class="tools">
        {#if wall.kind === 'wall'}
          <button
            type="button"
            class="plain"
            title={t('redraw')}
            aria-label={t('redraw')}
            onclick={() => wall && redrawWall(wall)}
          >
            <i class="fa-solid fa-pen-ruler" inert></i>
          </button>
        {/if}
        <button type="button" class="plain" title={t('dismiss.title')} aria-label={t('dismiss.title')} onclick={dismiss}>
          <i class="fa-solid fa-trash" inert></i>
        </button>
      </span>
    </div>

    <ul class="layers">
      {#each LAYERS as layer (layer)}
        {@const check = CHECKS[layer]}
        {@const counter = check.counter}
        <li class={{ down: !wall.layers[layer] }} style:--layer={check.color}>
          <label class="toggle">
            <input
              type="checkbox"
              checked={wall.layers[layer]}
              onchange={(event) => toggle(layer, event.currentTarget.checked)}
            />
            <span class="box" aria-hidden="true"><i class="fa-solid fa-check" inert></i></span>
            <span class="swatch" aria-hidden="true"></span>
            <span class="label">
              <span class="name">
                {t(`layer.${layer}`)}
                {#if layer === next}
                  <span class="next">{t('dialog.next')}</span>
                {/if}
              </span>
              <span class="detail">{t(`detail.${layer}`)}</span>
            </span>
          </label>
          {#if counter}
            <span class="counter">
              <span class="muted">{t('dialog.counteredBy')}</span>
              <button type="button" class="plain link" onclick={() => openSpell(spellUuid(counter))}>
                {t(`spell.${counter}`)}
              </button>
            </span>
          {/if}
        </li>
      {/each}
    </ul>

    {#if standing.length === 0}
      <p class="fallen">{t('dialog.fallen')}</p>
    {:else}
      <p class="muted order">{t('dialog.order')}</p>
    {/if}

    <div class="targets">
      <span class="muted">{t('dialog.targets')}</span>
      {#if targets.length}
        <strong>{targets.map((token) => token.name).join(', ')}</strong>
      {:else}
        <span class="muted">{t('dialog.noTargets')}</span>
      {/if}
    </div>

    <div class="actions">
      <button type="button" disabled={!ready} onclick={() => send(['light'])}>
        <i class="fa-solid fa-sun" inert></i>
        {t('dialog.sendLight')}
      </button>
      <button type="button" class="primary" disabled={!ready || !standing.length} onclick={() => send(standing)}>
        <i class="fa-solid fa-paper-plane" inert></i>
        {t('dialog.send')}
      </button>
    </div>
  {:else}
    <p class="muted">{t('dialog.gone')}</p>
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

  .layers {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .layers li {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    margin: 0;
    padding: 0.375rem 0.25rem;
    border-top: 1px solid #ffffff14;
  }
  .layers li.down {
    opacity: 0.45;
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
  }
  .toggle input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
  }
  .box {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 1.125rem;
    height: 1.125rem;
    border: 1px solid #ffffff50;
    border-radius: 3px;
    background: #00000066;
    color: transparent;
    font-size: 0.6875rem;
  }
  .toggle input:checked + .box {
    border-color: var(--layer);
    background: var(--layer);
    color: #0b0b14;
  }
  .toggle input:focus-visible + .box {
    outline: 2px solid #fff;
    outline-offset: 1px;
  }
  .swatch {
    flex: none;
    width: 0.375rem;
    height: 2rem;
    border-radius: 2px;
    background: var(--layer);
    box-shadow: 0 0 6px var(--layer);
  }
  .label {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    font-weight: 700;
  }
  .next {
    padding: 0 0.375rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--layer) 30%, transparent);
    color: #fff;
    font-size: 0.6875rem;
    font-weight: 700;
    text-transform: uppercase;
  }
  .detail {
    color: #ffffffb0;
    font-size: 0.8125rem;
  }

  .counter {
    display: flex;
    align-items: baseline;
    gap: 0.25rem;
    padding-left: 2.375rem;
    font-size: 0.8125rem;
  }
  /* `button.plain.link` outranks the frame's shared button rules. */
  .counter button.plain.link {
    height: auto;
    min-width: 0;
    padding: 0;
    color: color-mix(in srgb, var(--layer) 55%, #fff);
    font-size: 0.8125rem;
    font-weight: 600;
    text-decoration: underline dotted;
  }
  .counter button.plain.link:hover:not(:disabled) {
    background: none;
    color: #fff;
  }

  .order,
  .fallen {
    margin: 0;
    font-size: 0.8125rem;
  }
  .fallen {
    padding: 0.5rem;
    border: 1px dashed #ffffff40;
    border-radius: 4px;
    text-align: center;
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

  .actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .actions .primary {
    flex: 1;
  }
</style>
