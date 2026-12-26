<script lang="ts">
  let { img, name }: { img: string; name: string } = $props();
</script>

{#if img}
  <img src={img} alt="" draggable="false" />
{:else}
  <span aria-hidden="true">{name.trim()[0] ?? '?'}</span>
{/if}

<style>
  img,
  span {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--portrait, 3.5rem);
    height: var(--portrait, 3.5rem);
    border: 1px solid var(--inf-gold);
    border-radius: 50%;
    background: var(--inf-field);
    color: var(--inf-gold);
    font-size: calc(var(--portrait, 3.5rem) * 0.43);
    object-fit: cover;
    object-position: top;
  }
</style>
