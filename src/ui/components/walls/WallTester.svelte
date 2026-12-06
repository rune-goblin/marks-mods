<script lang="ts">
  import type { RegionDocumentPF2e, ScenePF2e } from 'foundry-pf2e';
  import { KINDS, type WallKind } from '@/prismatic/rules';
  import {
    clearPrismaticWalls,
    placePrismaticSphere,
    placePrismaticWall,
    spellName as prismaticName,
    wallName,
    wallsOnCanvas,
  } from '@/prismatic/wall';
  import { SPECS, hasHitPoints, type WallSpec } from '@/walls/specs';
  import { clearSpellWalls, localize as t, placeSpellWall, spellName, wallsOn } from '@/walls/wall';
  import { openSpell, pf2eSpellUuid } from '@/shared/spells';
  import { PrismaticWallApp } from '@/ui/PrismaticWallApp';
  import { SpellWallApp } from '@/ui/SpellWallApp';
  import type { WallTesterApp } from '@/ui/WallTesterApp';
  import Frame from '../prismatic/Frame.svelte';

  const MAX_RANK = 10;

  let { app }: { app: WallTesterApp } = $props();

  type Row = { name: string; rank: number } & ({ spec: WallSpec } | { kind: WallKind });

  const rows: Row[] = [
    ...SPECS.map((spec) => ({ name: spellName(spec), rank: spec.baseRank, spec })),
    ...(Object.keys(KINDS) as WallKind[]).map((kind) => ({ name: prismaticName(kind), rank: KINDS[kind].rank, kind })),
  ].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));

  let ranks = $state<Record<string, number>>(Object.fromEntries(SPECS.map((spec) => [spec.slug, spec.baseRank])));
  let query = $state('');

  const groups = $derived.by(() => {
    const needle = query.trim().toLocaleLowerCase();
    const byRank = new Map<number, Row[]>();
    for (const row of rows) {
      if (needle && !row.name.toLocaleLowerCase().includes(needle)) continue;
      byRank.set(row.rank, [...(byRank.get(row.rank) ?? []), row]);
    }
    return [...byRank].map(([rank, members]) => ({ rank, rows: members }));
  });

  type Placed = { id: string; name: string; rank: number; spellId: string; region: RegionDocumentPF2e; open: () => void };

  const spellIdOf = (row: Row) => ('kind' in row ? KINDS[row.kind].spellId : row.spec.spellId);

  /** Bumped by region changes, so the list of placed walls reads the scene afresh. */
  let version = $state(0);

  $effect(() => {
    const bump = () => {
      version++;
    };
    const hooks = ['canvasReady', 'createRegion', 'updateRegion', 'deleteRegion'].map((hook) => [hook, Hooks.on(hook, bump)] as const);
    return () => hooks.forEach(([hook, id]) => Hooks.off(hook, id));
  });

  const placed = $derived.by((): Placed[] => {
    void version;
    const scene = canvas.ready ? (canvas.scene as ScenePF2e | null) : null;
    if (!scene) return [];
    const spellWalls = wallsOn(scene).map((wall) => ({
      id: wall.region.id,
      name: spellName(wall.spec),
      rank: wall.flag.rank,
      spellId: wall.spec.spellId,
      region: wall.region,
      open: () => void SpellWallApp.open(wall),
    }));
    const prismatic = wallsOnCanvas().map((wall) => ({
      id: wall.region.id,
      name: wallName(wall),
      rank: KINDS[wall.kind].rank,
      spellId: KINDS[wall.kind].spellId,
      region: wall.region,
      open: () => void PrismaticWallApp.open(wall),
    }));
    return [...spellWalls, ...prismatic].sort((a, b) => a.name.localeCompare(b.name) || a.rank - b.rank);
  });

  function find(region: RegionDocumentPF2e): void {
    const bounds = (region.object as { bounds?: PIXI.Rectangle } | null)?.bounds;
    if (bounds) void canvas.animatePan({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
  }

  function ranksOf(spec: WallSpec): number[] {
    return Array.from({ length: MAX_RANK - spec.baseRank + 1 }, (_, index) => spec.baseRank + index);
  }

  /** What changes at a breakpoint, and the Hardness and HP a section has at this rank. */
  function tip(spec: WallSpec, rank: number): string {
    const lines = spec.heightened?.includes(rank) ? [t(`${spec.key}.heightened.${rank}`)] : [];
    if (hasHitPoints(spec)) lines.push(t('tester.stats', { ...spec.defense(rank) }));
    return lines.join('\n');
  }

  function ringAllowed(spec: WallSpec): boolean {
    return !!spec.ringFromRank && ranks[spec.slug] >= spec.ringFromRank;
  }

  function place(spec: WallSpec, ring = false): void {
    void placeSpellWall(spec.slug, { rank: ranks[spec.slug], ring });
  }

  function placePrismatic(kind: WallKind): void {
    void (kind === 'sphere' ? placePrismaticSphere() : placePrismaticWall());
  }

  async function clear(): Promise<void> {
    const scene = canvas.scene as ScenePF2e | null;
    if (!scene) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: t('tester.clear') },
      content: `<p>${t('tester.clearConfirm')}</p>`,
    });
    if (!confirmed) return;
    clearSpellWalls(scene);
    await clearPrismaticWalls(scene);
  }
</script>

<Frame {app} title={t('tester.title')} closeLabel={t('tester.close')} onclose={() => app.close()}>
  <p class="muted hint">{t('tester.hint')}</p>
  <input class="search" type="search" placeholder={t('tester.search')} aria-label={t('tester.search')} bind:value={query} />
  <ul class="walls">
    {#each groups as group (group.rank)}
      <li class="rank-head" aria-hidden="true">{t('tester.rankLabel', { rank: group.rank })}</li>
      {#each group.rows as row (row.name)}
        <li>
          <div class="head">
            <button
              type="button"
              class="plain link name"
              title={t('tester.openSpell', { name: row.name })}
              onclick={() => openSpell(pf2eSpellUuid(spellIdOf(row)))}
            >
              {row.name}
            </button>
            <span class="actions">
              {#if 'kind' in row}
                <button type="button" onclick={() => placePrismatic(row.kind)}>
                  {t(row.kind === 'sphere' ? 'tester.burst' : 'tester.line')}
                </button>
              {:else if row.spec.placement === 'line'}
                {@const spec = row.spec}
                <button type="button" onclick={() => place(spec)}>{t('tester.line')}</button>
                {#if spec.ringFromRank}
                  <button
                    type="button"
                    disabled={!ringAllowed(spec)}
                    title={ringAllowed(spec) ? undefined : t('tester.ringFrom', { rank: spec.ringFromRank })}
                    onclick={() => place(spec, true)}
                  >
                    {t('tester.ring')}
                  </button>
                {/if}
              {:else if row.spec.placement === 'burst'}
                {@const spec = row.spec}
                <button type="button" onclick={() => place(spec)}>{t('tester.burst')}</button>
              {:else}
                {@const spec = row.spec}
                <button type="button" onclick={() => place(spec)}>{t('tester.draw')}</button>
              {/if}
            </span>
          </div>
          <div class="ranks" role="group" aria-label={t('tester.rank')}>
            {#if 'kind' in row}
              <span class="chip fixed" title={t('tester.rankLabel', { rank: row.rank })}>{row.rank}</span>
            {:else}
              {@const spec = row.spec}
              {#each ranksOf(spec) as rank (rank)}
                {#if spec.heightened?.includes(rank)}
                  <span class="break" aria-hidden="true"></span>
                {/if}
                <button
                  type="button"
                  class={['chip', { active: ranks[spec.slug] === rank }]}
                  aria-pressed={ranks[spec.slug] === rank}
                  aria-label={t('tester.rankLabel', { rank })}
                  title={tip(spec, rank) || undefined}
                  onclick={() => (ranks[spec.slug] = rank)}
                >
                  {rank}
                </button>
              {/each}
            {/if}
          </div>
        </li>
      {/each}
    {:else}
      <li class="muted empty">{t('tester.noMatch', { query: query.trim() })}</li>
    {/each}
  </ul>

  <section class="placed" aria-label={t('tester.onScene')}>
    <h3>{t('tester.onScene')}</h3>
    {#if placed.length}
      <ul>
        {#each placed as wall (wall.id)}
          <li>
            <button
              type="button"
              class="plain link name"
              title={t('tester.openSpell', { name: wall.name })}
              onclick={() => openSpell(pf2eSpellUuid(wall.spellId))}
            >
              {wall.name}
            </button>
            <span class="muted rank">{wall.rank}</span>
            <button type="button" class="plain" title={t('tester.find')} aria-label={t('tester.find')} onclick={() => find(wall.region)}>
              <i class="fa-solid fa-location-crosshairs" inert></i>
            </button>
            <button type="button" class="plain" title={t('tester.open')} aria-label={t('tester.open')} onclick={wall.open}>
              <i class="fa-solid fa-up-right-from-square" inert></i>
            </button>
            <button
              type="button"
              class="plain"
              title={t('tester.remove')}
              aria-label={t('tester.remove')}
              onclick={() => void wall.region.delete()}
            >
              <i class="fa-solid fa-trash" inert></i>
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted empty">{t('tester.noneOnScene')}</p>
    {/if}
    <button type="button" class="clear" onclick={clear}>
      <i class="fa-solid fa-trash" inert></i>
      {t('tester.clear')}
    </button>
  </section>
</Frame>

<style>
  .hint {
    margin: 0;
    font-size: 0.8125rem;
  }

  .search {
    width: 100%;
    height: 1.75rem;
    margin: 0;
    padding: 0 0.5rem;
    border: 1px solid #ffffff2a;
    border-radius: 4px;
    background: #00000066;
    box-shadow: none;
    color: #fff;
    font-family: inherit;
    font-size: 0.875rem;
  }
  .search:focus {
    border-color: color-mix(in srgb, var(--marks-mods-accent) 70%, #fff);
    outline: none;
  }

  .walls {
    display: flex;
    flex-direction: column;
    max-height: 45vh;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
  .walls li {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0;
    padding: 0.375rem 0.25rem;
    border-top: 1px solid #ffffff14;
  }

  .walls .rank-head {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 0.25rem 0.25rem 0.125rem;
    border-top: none;
    background: #0b0b14;
    color: color-mix(in srgb, var(--marks-mods-accent) 60%, #fff);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .empty {
    margin: 0;
    padding: 0.5rem 0.25rem;
    border-top: none;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* `button.plain.link` outranks the frame's shared button rules. */
  button.plain.link {
    display: block;
    flex: 0 1 auto;
    min-width: 0;
    height: auto;
    margin-right: auto;
    padding: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: #e8e8f0;
    font-size: inherit;
    font-weight: 700;
    text-align: left;
  }
  button.plain.link:hover:not(:disabled) {
    background: none;
    color: #fff;
    text-decoration: underline;
  }

  .ranks {
    display: flex;
    align-items: center;
    gap: 0.125rem;
  }
  /* `button.chip` outranks the frame's shared button rules. */
  .ranks button.chip,
  .ranks .fixed {
    width: 1.625rem;
    min-width: 0;
    height: 1.375rem;
    padding: 0;
    font-size: 0.8125rem;
  }
  .ranks .fixed {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: #e8e8f0;
    color: #0b0b14;
    font-weight: 600;
  }
  .break {
    flex: none;
    width: 2px;
    height: 1.125rem;
    margin: 0 0.25rem;
    border-radius: 1px;
    background: color-mix(in srgb, var(--marks-mods-accent) 60%, #fff);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.25rem;
    width: 6.5rem;
  }

  .placed {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    padding-top: 0.5rem;
    border-top: 1px solid #ffffff2a;
  }
  .placed h3 {
    margin: 0;
    border: none;
    color: #e8e8f0;
    font-family: inherit;
    font-size: 0.875rem;
    font-weight: 700;
  }
  .placed ul {
    display: flex;
    flex-direction: column;
    max-height: 12rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
  .placed li {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    margin: 0;
    padding: 0.125rem 0.25rem;
  }
  .placed .rank {
    width: 1.5rem;
    text-align: center;
  }

  .clear {
    align-self: flex-end;
  }
</style>
