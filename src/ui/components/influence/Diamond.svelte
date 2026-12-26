<script lang="ts">
  let { filled = false }: { filled?: boolean } = $props();
</script>

<i class={{ filled }} aria-hidden="true"></i>

<style>
  /* Sized in em, so the meter, the Results tab and the result list each scale it by font size. */
  i {
    position: relative;
    display: block;
    flex: none;
    width: 1.25em;
    height: 1.25em;
  }

  i::before {
    content: '';
    position: absolute;
    inset: 0.125em;
    border: 0.125em solid var(--inf-accent);
    border-radius: 0.125em;
    transform: rotate(45deg);
  }

  i.filled::before {
    background: var(--inf-accent);
  }
</style>
