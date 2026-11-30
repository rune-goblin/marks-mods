<script lang="ts">
  import { untrack } from 'svelte';
  import {
    localize as t,
    rollCounteract,
    sourceDefaults,
    sourceName,
    sourceRef,
    type Choice,
    type CounteractSource,
    type PickerSession,
  } from '@/counteract/counteract';
  import { LEVELS, levelForRank, rankForLevel } from '@/counteract/rules';
  import { sendRequest } from '@/counteract/socket';
  import type { CounteractApp } from '@/ui/CounteractApp';
  import Frame from './Frame.svelte';

  type Field = number | null | undefined;

  let { app, session }: { app: CounteractApp; session: PickerSession } = $props();
  const { actor, targetName, skillRank, spells, skills, saves, abilities } = untrack(() => session);
  const TABS = ['spells', 'skills', 'saves', 'abilities'] as const;
  const isGM = game.user.isGM;
  const signed = new Intl.NumberFormat(game.i18n.lang, { signDisplay: 'always' });

  let tab = $state<(typeof TABS)[number]>(untrack(() => (session.spells.length ? 'spells' : 'skills')));
  let showAll = $state(true);
  let waiting = $state<string | null>(null);

  let selected = $state.raw<CounteractSource | null>(null);
  let name = $state(t('manual'));
  let level = $state<number | null>(null);
  let rank = $state<Field>(null);
  let modifier = $state<Field>(null);

  const shownSpells = $derived(showAll ? spells : spells.filter((spell) => spell.counteracts));
  const mixedModifiers = new Set(spells.map((spell) => spell.modifier)).size > 1;
  const statistics = $derived(tab === 'saves' ? saves : skills);
  const shownLevel = $derived(level !== null && rankForLevel(level) === rank ? String(level) : '');
  const isCount = (value: Field): value is number => Number.isInteger(value) && (value as number) >= 0;
  const ready = $derived(name.trim() !== '' && isCount(rank) && Number.isInteger(modifier));

  function chooseName(source: CounteractSource): string {
    if (source.kind === 'ability' && source.spellName) {
      return t('abilityName', { ability: source.item.name, spell: source.spellName });
    }
    return sourceName(source);
  }

  function choose(source: CounteractSource): void {
    if (selected?.key === source.key) {
      selected = null;
      name = t('manual');
      return;
    }
    const defaults = sourceDefaults(session, source);
    selected = source;
    name = chooseName(source);
    rank = defaults.rank;
    modifier = defaults.modifier;
    level = source.kind === 'skill' || source.kind === 'save' ? actor.level : levelForRank(defaults.rank);
  }

  function pickLevel(value: string): void {
    if (value === '') return;
    level = Number(value);
    rank = rankForLevel(level);
  }

  async function submit(): Promise<void> {
    if (!isCount(rank) || !Number.isInteger(modifier)) return;
    const choice: Choice = { source: selected, name: name.trim(), rank, modifier: modifier as number };
    const pending = sendRequest({
      requestId: foundry.utils.randomID(),
      userId: game.user.id,
      cardId: session.cardId,
      actorUuid: actor.uuid,
      source: sourceRef(choice),
      sourceRank: choice.rank,
      modifier: choice.modifier,
    });
    if (!pending) return;
    if (isGM) {
      void app.close();
    } else {
      waiting = choice.name;
      app.pending = pending;
    }
    const reply = await pending.reply;
    app.pending = null;
    void app.close();
    if (reply.type === 'approve') await rollCounteract(session, choice, reply.approval);
    else if (reply.type === 'refuse' && !isGM) ui.notifications.info(t('refused'));
  }
</script>

<Frame {app} title={t('title', { name: actor.name })} closeLabel={t('close')} onclose={() => app.close()}>
  <div class="target">
    <span class="muted">{t('target')}</span>
    <strong>{targetName}</strong>
  </div>

  {#if waiting}
    <div class="waiting">
      <i class="fa-solid fa-hourglass-half" inert></i>
      <span>{t('waiting', { source: waiting })}</span>
    </div>
    <button type="button" onclick={() => app.close()}>{t('cancel')}</button>
  {:else}
    <form
      class="with"
      onsubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <span class="heading">{t('with.heading')}</span>
      <label class="field">
        <span>{t('with.name')}</span>
        <input type="text" class="source-name" required bind:value={name} />
      </label>
      <label class="field">
        <span>{t('with.level')}</span>
        <select class="level" value={shownLevel} onchange={(event) => pickLevel(event.currentTarget.value)}>
          <option value="" disabled>{t('with.custom')}</option>
          {#each LEVELS as option (option)}
            <option value={String(option)}>{t('with.levelOption', { level: option, rank: rankForLevel(option) })}</option>
          {/each}
        </select>
      </label>
      <div class="numbers">
        <label class="field">
          <span>{t('with.rank')}</span>
          <input type="number" min="0" step="1" required bind:value={rank} />
        </label>
        <label class="field">
          <span>{t('with.modifier')}</span>
          <input type="number" step="1" required bind:value={modifier} />
        </label>
      </div>
      {#if selected?.kind === 'ability' && modifier == null}
        <span class="hint">{t('with.abilityHint')}</span>
      {:else if selected?.kind === 'spell' && selected.spent}
        <span class="hint">{t('spentDetail', { entry: selected.entry.name })}</span>
      {/if}
      <button type="submit" class="primary" disabled={!ready}>{t('with.submit')}</button>
    </form>

    <div class="toolbar">
      <div class="tabs" role="group">
        {#each TABS as option (option)}
          <button
            type="button"
            class:active={tab === option}
            aria-pressed={tab === option}
            onclick={() => (tab = option)}
          >
            {t(option)}
          </button>
        {/each}
      </div>
      {#if tab === 'spells'}
        <button type="button" class:active={showAll} aria-pressed={showAll} onclick={() => (showAll = !showAll)}>
          {t('showAll')}
        </button>
      {/if}
    </div>

    <ul class="rows">
      {#if tab === 'spells'}
        {#each shownSpells as source (source.key)}
          <li>
            <button
              type="button"
              class="row"
              class:spent={source.spent}
              class:selected={selected?.key === source.key}
              aria-pressed={selected?.key === source.key}
              onclick={() => choose(source)}
            >
              <img src={source.spell.img} alt="" />
              <span class="label">
                <span class="name">
                  <span class="text">{source.spell.name}</span>
                  {#if source.spent}
                    <span class="cast"><i class="fa-solid fa-check" inert></i>{t('spent')}</span>
                  {:else if source.slots > 1}
                    <span class="muted">{t('slots', { count: source.slots })}</span>
                  {/if}
                </span>
                <span class="detail">
                  {mixedModifiers ? `${source.entry.name} · ${signed.format(source.modifier)}` : source.entry.name}
                </span>
              </span>
              <span class="rank">{t('rank', { rank: source.castRank })}</span>
            </button>
          </li>
        {:else}
          <li class="empty">{spells.length ? t('empty') : t('noSpells', { name: actor.name })}</li>
        {/each}
      {:else if tab === 'abilities'}
        {#each abilities as source (source.key)}
          <li>
            <button
              type="button"
              class="row"
              class:selected={selected?.key === source.key}
              aria-pressed={selected?.key === source.key}
              onclick={() => choose(source)}
            >
              <img src={source.item.img} alt="" />
              <span class="label">
                <span class="name"><span class="text">{source.item.name}</span></span>
                <span class="detail">
                  {source.spellName ? t('linksSpell', { spell: source.spellName }) : t('mentions')}
                </span>
              </span>
              <span class="rank">{t('rank', { rank: source.rank })}</span>
            </button>
          </li>
        {:else}
          <li class="empty">{t('noAbilities', { name: actor.name })}</li>
        {/each}
      {:else}
        {#each statistics as source (source.key)}
          <li>
            <button
              type="button"
              class="row"
              class:selected={selected?.key === source.key}
              aria-pressed={selected?.key === source.key}
              onclick={() => choose(source)}
            >
              <span class="label">
                <span class="name"><span class="text">{source.label}</span></span>
                <span class="detail">{signed.format(source.modifier)}</span>
              </span>
              <span class="rank">{t('rank', { rank: skillRank })}</span>
            </button>
          </li>
        {/each}
      {/if}
    </ul>
  {/if}
</Frame>

<style>
  .target {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    min-width: 0;
  }
  .target strong {
    overflow: hidden;
    font-size: 1rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .waiting {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px dashed #ffffff40;
    border-radius: 4px;
    color: #ffffffd0;
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .tabs {
    display: flex;
    gap: 0.25rem;
  }

  .rows {
    display: flex;
    flex-direction: column;
    min-height: 5rem;
    max-height: 20rem;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: #ffffff40 transparent;
  }
  .rows li {
    flex: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid #ffffff14;
  }
  .rows li.empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    padding: 0.75rem;
    border: 1px dashed #ffffff40;
    border-radius: 4px;
    color: #ffffffa0;
    text-align: center;
    white-space: normal;
  }

  /* `button.row` outranks the frame's shared `.frame button` rule. */
  .rows button.row {
    justify-content: flex-start;
    gap: 0.5rem;
    width: 100%;
    height: 2.75rem;
    padding: 0 0.375rem;
    border-radius: 0;
    background: none;
    font-weight: 400;
    text-align: left;
  }
  .rows button.row:hover:not(:disabled) {
    background: color-mix(in srgb, var(--marks-mods-accent) 35%, transparent);
  }
  .rows button.row img {
    flex: none;
    width: 2rem;
    height: 2rem;
    border: 1px solid #ffffff2a;
    border-radius: 4px;
    object-fit: cover;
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
    align-items: baseline;
    gap: 0.25rem;
    font-weight: 600;
  }
  .text,
  .detail {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .detail {
    color: #ffffff80;
    font-size: 0.75rem;
  }
  .rank {
    flex: none;
    font-weight: 700;
  }

  .rows button.row.spent img {
    filter: grayscale(1);
    opacity: 0.6;
  }
  .rows button.row.spent .text {
    color: #ffffffa0;
  }
  .cast {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 0.25rem;
    padding: 0 0.375rem;
    border: 1px solid #ffffff40;
    border-radius: 999px;
    color: #ffffffc0;
    font-size: 0.6875rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .with {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    padding: 0.625rem;
    border: 1px solid #ffffff20;
    border-radius: 4px;
    background: #ffffff08;
  }
  .heading {
    color: #ffffffa0;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .field {
    display: grid;
    grid-template-columns: 4.5rem 1fr;
    align-items: center;
    gap: 0.5rem;
  }
  .numbers {
    display: flex;
    gap: 1rem;
  }
  .numbers .field {
    grid-template-columns: 4.5rem auto;
  }
  /* `input.source-name` and `select.level` outrank Foundry's global input and select rules. */
  .field input.source-name,
  .field select.level {
    width: 100%;
    height: 1.75rem;
    margin: 0;
    padding: 0 0.375rem;
    border: 1px solid #ffffff2a;
    border-radius: 4px;
    background: #00000066;
    box-shadow: none;
    color: #fff;
    font-family: inherit;
    font-size: 0.875rem;
  }
  .field input.source-name:focus,
  .field select.level:focus {
    border-color: color-mix(in srgb, var(--marks-mods-accent) 70%, #fff);
    outline: none;
  }
  .field select.level option {
    background: #1b1b1f;
    color: #fff;
  }
  .hint {
    color: #ffffff80;
    font-size: 0.75rem;
  }
  .rows button.row.selected {
    background: color-mix(in srgb, var(--marks-mods-accent) 55%, transparent);
    box-shadow: inset 3px 0 0 var(--marks-mods-accent);
  }
</style>
