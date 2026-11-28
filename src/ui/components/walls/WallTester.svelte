<script lang="ts">
  import type { ScenePF2e } from 'foundry-pf2e';
  import { KINDS, type WallKind } from '@/prismatic/rules';
  import { clearPrismaticWalls, placePrismaticSphere, placePrismaticWall, spellName as prismaticName } from '@/prismatic/wall';
  import { SPECS, hasHitPoints, type WallSpec } from '@/walls/specs';
  import { clearSpellWalls, localize as t, placeSpellWall, spellName } from '@/walls/wall';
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
    if (confirmed) await Promise.all([clearSpellWalls(scene), clearPrismaticWalls(scene)]);
  }
</script>

<Frame {app} title={t('tester.title')} closeLabel={t('tester.close')} onclose={() => app.close()}>
  <p class="muted hint">{t('tester.hint')}</p>
  <ul class="walls">
    {#each rows as row (row.name)}
      <li>
        <div class="head">
          <span class="name">{row.name}</span>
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
  </ul>
  <button type="button" class="clear" onclick={clear}>
    <i class="fa-solid fa-trash" inert></i>
    {t('tester.clear')}
  </button>
</Frame>

<style>
  .hint {
    margin: 0;
    font-size: 0.8125rem;
  }

  .walls {
    display: flex;
    flex-direction: column;
    max-height: 60vh;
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

  .clear {
    align-self: flex-end;
  }
</style>
