<script lang="ts">
  import { checkLabel, initialState, newEncounter, playerView, resetProgress, stepRound, toggleLink, withEncounter, type CheckGroup, type InfluenceEncounter, type InfluenceCheck } from '@/influence/model';
  import { t } from '@/influence/i18n';
  import Tracker from '@/ui/components/influence/Tracker.svelte';
  import SceneMap from './SceneMap.svelte';
  import { scenes as samples, SKILLS, type MockScene, type PlayedEncounter } from './scenes';

  const KEY = 'social-encounter-prototype';
  const newId = () => crypto.randomUUID().slice(0, 8);

  function load(): MockScene[] {
    try {
      return (JSON.parse(localStorage.getItem(KEY)!) as MockScene[] | null) ?? samples();
    } catch {
      return samples();
    }
  }

  let scenes = $state<MockScene[]>(load());
  let sceneId = $state('hall');
  let seat = $state<'gm' | 'player'>('gm');
  let chosen = $state<Record<string, string>>({});
  let editing = $state<'current' | PlayedEncounter | null>(null);
  let chat = $state<{ id: string; speaker: string; group: CheckGroup; text: string }[]>([]);

  const scene = $derived(scenes.find((s) => s.id === sceneId)!);
  const visible = $derived(scene.encounters.filter((played) => seat === 'gm' || played.state.shown));
  const current = $derived(visible.find((played) => played.encounter.id === chosen[sceneId]) ?? visible[0]);
  // A new encounter joins the scene only once it is saved.
  const isNew = $derived(!!editing && editing !== 'current');
  const open = $derived(editing && editing !== 'current' ? editing : current);

  const others = $derived(
    current && visible.length > 1
      ? { current: current.encounter.id, encounters: visible, onChoose: (id: string) => (chosen[sceneId] = id), onAdd: seat === 'gm' ? add : undefined }
      : undefined,
  );

  function add() {
    editing = { encounter: newEncounter(newId), state: initialState() };
  }

  function change(edit: (all: PlayedEncounter[]) => PlayedEncounter[]) {
    scene.encounters = edit(scene.encounters);
    persist();
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(scenes));
    } catch {
      // Storage can be blocked in a sandboxed frame; the page works without it.
    }
  }

  function save(encounter: InfluenceEncounter) {
    scene.encounters = withEncounter(scene.encounters, encounter);
    chosen[sceneId] = encounter.id;
    editing = null;
    persist();
  }

  function remove(id: string) {
    scene.encounters = scene.encounters.filter((played) => played.encounter.id !== id);
    editing = null;
    persist();
  }

  function post(group: CheckGroup, check: InfluenceCheck) {
    chat.unshift({ id: newId(), speaker: current!.encounter.name, group, text: `${t('dc')} ${check.dc} ${checkLabel(check, SKILLS)}` });
  }

  function restore() {
    scenes = samples();
    chat = [];
    persist();
  }
</script>

<main>
  <SceneMap {scene} />

  <div class="top">
    <h1>Influence encounter builder</h1>
    <nav aria-label="Scenes">
      {#each scenes as s (s.id)}
        <button type="button" aria-pressed={s.id === sceneId} disabled={!!editing} onclick={() => (sceneId = s.id)}>
          {s.name}
          {#if s.encounters.length}<i class="fa-solid fa-comments" title="This scene has an influence encounter"></i>{/if}
        </button>
      {/each}
    </nav>
    <div class="seat" role="group" aria-label="Whose screen">
      <button type="button" aria-pressed={seat === 'gm'} onclick={() => (seat = 'gm')}>GM's screen</button>
      <button type="button" aria-pressed={seat === 'player'} disabled={!!editing} onclick={() => (seat = 'player')}>Player's screen</button>
    </div>
  </div>

  <div class="table">
    <div class="left">
      {#if seat === 'gm'}
        <div class="encounters">
          <button type="button" disabled={!!editing} onclick={add}>
            <i class="fa-solid fa-plus" aria-hidden="true"></i>
            {t(scene.encounters.length ? 'add' : 'create')}
          </button>
        </div>
      {/if}
      {#if open}
        {#key `${open.encounter.id}-${seat}`}
          {#if seat === 'gm'}
            <Tracker
              tracker={open.state}
              skills={SKILLS}
              {others}
              gm={{
                encounter: open.encounter,
                onChange: (edit) => {
                  Object.assign(open.state, edit(open.state));
                  persist();
                },
                onRound: (by) => change((all) => stepRound(all, open.encounter.id, by)),
                onLink: scene.encounters.length > 1 ? () => change((all) => toggleLink(all, open.encounter.id)) : undefined,
                onReset: () => change((all) => resetProgress(all, open.encounter.id)),
                onPost: post,
                onEdit: () => (editing = 'current'),
                editing: editing
                  ? {
                      isNew,
                      creatures: scene.creatures,
                      newId,
                      onSave: save,
                      onDelete: () => remove(open.encounter.id),
                      onCancel: () => (editing = null),
                    }
                  : undefined,
              }}
            />
          {:else}
            <Tracker tracker={open.state} skills={SKILLS} {others} view={playerView(open.encounter, open.state)} />
          {/if}
        {/key}
      {/if}
    </div>

    {#if chat.length}
      <ol class="chat" aria-label="Chat">
        {#each chat as message (message.id)}
          <li><b>{message.speaker}</b><span>{t(`prompt.${message.group}`)}</span><strong>{message.text}</strong></li>
        {/each}
      </ol>
    {/if}
  </div>

  <p class="foot">
    Sample scenes and characters. Your changes stay in this browser.
    <button type="button" disabled={!!editing} onclick={restore}>Restore the samples</button>
  </p>
</main>

<style>
  :global(html, body) {
    margin: 0;
    background: #16181e;
    color-scheme: dark;
  }

  main {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
    min-height: 100vh;
    padding: 0 16px 12px;
    color: #ece6d8;
    font: 16px/1.4 Signika, sans-serif;
  }

  .top,
  .table,
  .foot {
    position: relative;
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 20px;
    margin: 0 -16px;
    padding: 10px 16px;
    background: #16181e;
  }

  h1 {
    margin: 0;
    font-size: 1.375rem;
    font-weight: 600;
  }

  nav,
  .seat,
  .encounters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  nav {
    flex: 1;
  }

  .top button,
  .encounters button,
  .foot button {
    height: 36px;
    padding: 0 12px;
    border: 1px solid #ece6d840;
    border-radius: 4px;
    background: #16181e;
    color: inherit;
    font: inherit;
    white-space: nowrap;
    cursor: pointer;
  }

  button[aria-pressed='true'] {
    border-color: #c5a253 !important;
    color: #e3c477 !important;
  }

  .top button:disabled,
  .encounters button:disabled,
  .foot button:disabled {
    cursor: default;
    opacity: 0.55;
  }

  button:focus-visible {
    outline: 2px solid #e3c477;
    outline-offset: 2px;
  }

  nav i {
    margin-left: 6px;
    font-size: 0.8em;
  }

  .table {
    display: flex;
    flex: 1;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
  }

  .left {
    display: grid;
    flex: 0 1 30rem;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }

  .chat {
    display: grid;
    flex: 0 0 15rem;
    gap: 8px;
    max-height: 70vh;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .chat li {
    display: grid;
    padding: 8px 12px;
    border-radius: 4px;
    background: #efe7d3;
    color: #1e2738;
  }

  .chat strong {
    font-size: 1.125rem;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-self: flex-start;
    gap: 8px 12px;
    margin: 0;
    padding: 4px 4px 4px 12px;
    border-radius: 4px;
    background: #16181e;
  }

  @media (max-width: 760px) {
    h1,
    nav {
      flex: 1 0 100%;
    }
  }

  @media (max-width: 1100px) {
    .table {
      flex-direction: column;
      justify-content: flex-start;
    }

    .left {
      flex: none;
      width: 100%;
      height: auto;
    }

    .chat {
      flex: none;
      width: 100%;
      max-width: 30rem;
    }
  }
</style>
