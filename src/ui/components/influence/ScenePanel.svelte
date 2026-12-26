<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { t } from '@/influence/i18n';
  import { initialState, playerView, type InfluenceEncounter } from '@/influence/model';
  import { partyLores, pickImage, postCheck, resetEncounter, sceneCreatures, standardSkills, withoutLevel } from '@/influence/runtime';
  import { changesEncounters, deleteEncounter, readEncounters, saveEncounter, writeLink, writeRound, writeState } from '@/influence/store';
  import { openInfluenceHelp } from '@/ui/InfluenceHelpApp';
  import Tracker from './Tracker.svelte';

  let {
    scene,
    draft,
    choice,
    folded,
    onChoose,
    onAdd,
    onDraftClosed,
  }: {
    scene: Scene;
    draft?: InfluenceEncounter;
    choice?: string;
    folded: boolean;
    onChoose: (id: string) => void;
    onAdd: () => void;
    onDraftClosed: () => void;
  } = $props();

  const { isGM } = game.user;
  const skills = standardSkills();
  const lores = isGM ? partyLores() : [];

  let all = $state.raw(untrack(() => readEncounters(scene)));
  // A new encounter joins the scene only once it is saved.
  let unsaved = $state.raw(untrack(() => draft));
  let editing = $state(untrack(() => !!draft));
  let chosen = $state(untrack(() => choice));

  const visible = $derived(all.filter((played) => isGM || played.state.shown));
  const current = $derived(
    unsaved ? { encounter: unsaved, state: initialState() } : (visible.find((played) => played.encounter.id === chosen) ?? visible[0]),
  );

  function choose(id: string) {
    chosen = id;
    onChoose(id);
  }

  function stopEditing() {
    editing = false;
    if (!unsaved) return;
    unsaved = undefined;
    onDraftClosed();
  }

  async function save(encounter: InfluenceEncounter) {
    await saveEncounter(scene, encounter);
    choose(encounter.id);
    stopEditing();
  }

  async function remove(id: string) {
    await deleteEncounter(scene, id);
    stopEditing();
  }

  onMount(() => {
    const id = Hooks.on('updateScene', (updated: Scene, changed: object) => {
      if (updated === scene && changesEncounters(changed)) all = readEncounters(scene);
    });
    return () => Hooks.off('updateScene', id);
  });
</script>

{#if current}
  {@const { encounter, state } = current}
  {#key encounter.id}
    <Tracker
      tracker={state}
      {skills}
      {folded}
      onHelp={openInfluenceHelp}
      others={visible.length > 1 ? { current: encounter.id, encounters: visible, onChoose: choose, onAdd: isGM ? onAdd : undefined } : undefined}
      view={playerView(encounter, state)}
      gm={isGM
        ? {
            encounter,
            lores,
            onChange: (edit) => void writeState(scene, encounter.id, edit),
            onRound: (by) => void writeRound(scene, encounter.id, by),
            onLink: all.length > 1 ? () => void writeLink(scene, encounter.id) : undefined,
            onReset: () => void resetEncounter(scene, encounter),
            onPost: (group, check) => void postCheck(encounter, group, check),
            onEdit: () => (editing = true),
            editing: editing
              ? {
                  isNew: !!unsaved,
                  creatures: sceneCreatures(scene),
                  pwol: withoutLevel(),
                  newId: () => foundry.utils.randomID(),
                  onPickImage: pickImage,
                  onSave: (edited) => void save(edited),
                  onDelete: () => void remove(encounter.id),
                  onCancel: stopEditing,
                }
              : undefined,
          }
        : undefined}
    />
  {/key}
{/if}
