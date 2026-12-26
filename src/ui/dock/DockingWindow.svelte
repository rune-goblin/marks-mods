<script lang="ts" generics="P extends Record<string, unknown>">
  import { flushSync, onMount, untrack, type Component } from 'svelte';
  import { MODULE_ID } from '@/constants';
  import { clampPosition, dragTo, undock, type DockState } from './model';

  let {
    content: Content,
    props,
    initial,
    resizable = false,
    onSave,
  }: {
    content: Component<P & { folded: boolean }>;
    props: P;
    initial: DockState;
    resizable?: boolean;
    onSave: (state: DockState) => void;
  } = $props();

  // A press that travels this far is a drag, and must not also fire the tab's click.
  const DRAG_SLOP = 4;
  // Mirrors --dock-tuck: the second click of a double-click on the tab must not land on the bar sliding out under it.
  const UNFURL_MS = 300;
  const TUCK_DELAY_MS = 600;
  const WIDTH_STEP = 16;

  let dock = $state<DockState>(untrack(() => ({ ...initial })));
  let dragging = $state(false);
  let resizing = $state(false);
  let unfurling = $state(false);
  // A docked window slides out its minimized bar from the tab, and tucks it away once the pointer leaves.
  let out = $state(false);
  let dragged = false;
  let unfurlTimer: ReturnType<typeof setTimeout> | undefined;
  let tuckTimer: ReturnType<typeof setTimeout> | undefined;
  let element: HTMLElement;
  let body: HTMLElement;

  const tucked = $derived(!!dock.edge && !out);
  const across = $derived(dock.edge === 'top' || dock.edge === 'bottom');

  // A docked window is anchored to its edge in CSS, so it stays flush while its content grows or shrinks.
  const placement = $derived.by(() => {
    switch (dock.edge) {
      case 'left':
        return `left: 0; top: ${dock.top}px`;
      case 'right':
        return `right: 0; top: ${dock.top}px`;
      case 'top':
        return `top: 0; left: ${dock.left}px`;
      case 'bottom':
        return `bottom: 0; left: ${dock.left}px`;
      default:
        return `left: ${dock.left}px; top: ${dock.top}px`;
    }
  });

  const t = (key: string) => game.i18n.localize(`${MODULE_ID}.dock.${key}`);
  const size = () => ({ width: element.offsetWidth, height: element.offsetHeight });
  const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
  const save = () => onSave($state.snapshot(dock));

  const contentWidth = () => body.clientWidth - parseFloat(getComputedStyle(body).paddingRight);

  // The content's CSS may stop short of the width asked for, so the width it took is the one to keep.
  function setWidth(width: number | undefined) {
    dock.width = width;
    flushSync();
    if (width !== undefined) dock.width = contentWidth();
  }

  function startResize(event: PointerEvent) {
    if (event.button !== 0) return;
    const handle = event.currentTarget as HTMLElement;
    const start = { x: event.clientX, width: contentWidth() };
    let moved = false;
    handle.setPointerCapture(event.pointerId);
    resizing = true;

    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - start.x) <= DRAG_SLOP) return;
      moved = true;
      setWidth(start.width + ev.clientX - start.x);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      resizing = false;
      if (moved) save();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', up, { once: true });
  }

  function onResizeKey(event: KeyboardEvent) {
    const by = { ArrowLeft: -WIDTH_STEP, ArrowRight: WIDTH_STEP }[event.key];
    if (!by) return;
    // Foundry pans the canvas on arrow keys.
    event.preventDefault();
    event.stopPropagation();
    setWidth(contentWidth() + by);
    save();
  }

  function resetWidth() {
    setWidth(undefined);
    save();
  }

  function toggleFold() {
    if (dock.edge) {
      out = false;
      dock = undock(dock, size(), viewport());
    } else dock.folded = !dock.folded;
    save();
  }

  function startDrag(event: PointerEvent) {
    if (event.button !== 0) return;
    dragged = false;
    const { pointerId } = event;
    const from = dock.edge;
    const start = { x: event.clientX, y: event.clientY, left: element.offsetLeft, top: element.offsetTop };

    const move = (ev: PointerEvent) => {
      if (!dragged) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) <= DRAG_SLOP) return;
        dragged = true;
        dragging = true;
        game.tooltip.deactivate();
        element.setPointerCapture(pointerId);
      }
      const raw = { left: start.left + ev.clientX - start.x, top: start.top + ev.clientY - start.y };
      const next = dragTo(raw, dock.edge, dock.folded, size(), viewport());
      if (next.edge !== dock.edge) out = false;
      dock = { ...dock, ...next };
    };

    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!dragged) return;
      dragging = false;
      // A window torn off its edge expands on release; expanding mid-drag would push it back onto the edge.
      if (from && !dock.edge) dock.folded = false;
      out = false;
      save();
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // The content marks its toolbar row with data-dock-toolbar; its own controls keep their clicks.
  const onToolbar = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest('[data-dock-toolbar]') &&
    !target.closest('button, a, input, select, textarea, label, [role="button"]');

  function onContentPointerDown(event: PointerEvent) {
    if (!onToolbar(event.target)) return;
    // Stops text selection and the browser's own image drag from taking the gesture.
    event.preventDefault();
    startDrag(event);
  }

  function onContentDblClick(event: MouseEvent) {
    if (onToolbar(event.target)) toggleFold();
  }

  // Keyboard activation clicks with no pointer detail; a mouse folds the window by double-click only.
  function onGripClick(event: MouseEvent) {
    if (event.detail === 0) toggleFold();
  }

  function slideOut() {
    if (dragged) return;
    out = true;
    unfurling = true;
    clearTimeout(unfurlTimer);
    unfurlTimer = setTimeout(() => (unfurling = false), UNFURL_MS);
  }

  function onLeave() {
    // Content marked data-dock-hold, such as an open form, keeps the window out.
    if (!out || dragging || element.querySelector('[data-dock-hold]')) return;
    clearTimeout(tuckTimer);
    tuckTimer = setTimeout(() => (out = false), TUCK_DELAY_MS);
  }

  function keepOnScreen() {
    if (dragging) return;
    const { left, top } = clampPosition(dock.left, dock.top, size(), viewport());
    if (left !== dock.left || top !== dock.top) dock = { ...dock, left, top };
  }

  onMount(() => {
    keepOnScreen();
    const observer = new ResizeObserver(keepOnScreen);
    observer.observe(element);
    window.addEventListener('resize', keepOnScreen);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', keepOnScreen);
      clearTimeout(unfurlTimer);
      clearTimeout(tuckTimer);
    };
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={element}
  class={[
    'dock',
    dock.edge && `dock-${dock.edge}`,
    { 'dock-tucked': tucked, 'dock-dragging': dragging, 'dock-resizable': resizable, 'dock-resizing': resizing, 'dock-unfurling': unfurling },
  ]}
  style={placement}
  style:--dock-width={dock.width ? `${dock.width}px` : undefined}
  onpointerenter={() => clearTimeout(tuckTimer)}
  onpointerleave={onLeave}
>
  <button
    type="button"
    class="dock-grip"
    aria-label={t('grip')}
    aria-expanded={!dock.folded}
    data-tooltip=""
    inert={tucked}
    onpointerdown={startDrag}
    onclick={onGripClick}
    ondblclick={toggleFold}
  >
    <i class="fa-solid fa-grip-vertical"></i>
  </button>
  <div bind:this={body} class="dock-content" inert={tucked} onpointerdown={onContentPointerDown} ondblclick={onContentDblClick}>
    <Content {...props} folded={dock.folded} />
  </div>
  {#if resizable && !dock.folded}
    <button
      type="button"
      class="dock-resize"
      aria-label={t('resize')}
      data-tooltip=""
      onpointerdown={startResize}
      onkeydown={onResizeKey}
      ondblclick={resetWidth}
    >
      <i class="fa-solid fa-grip-lines-vertical"></i>
    </button>
  {/if}
  {#if dock.edge}
    <button
      type="button"
      class="dock-tab"
      aria-label={t('tab')}
      data-tooltip=""
      inert={!tucked}
      onpointerdown={startDrag}
      onclick={slideOut}
    >
      <i class={['fa-solid', across ? 'fa-grip' : 'fa-grip-vertical']}></i>
    </button>
  {/if}
</div>

<style>
  .dock {
    --dock-tab: 1.25rem;
    --dock-tab-length: 3.5rem;
    --dock-tuck: 220ms cubic-bezier(0.22, 1, 0.36, 1);
    --dock-border: rgb(236 230 216 / 20%);
    --dock-ground: rgb(22 24 30 / 94%);
    --dock-hover: rgb(236 230 216 / 10%);
    --dock-radius: 6px;
    position: fixed;
    z-index: 100;
    display: flex;
    border: 1px solid var(--dock-border);
    border-radius: var(--dock-radius);
    background: var(--dock-ground);
    color: #ece6d8;
    font-size: 1rem;
    text-shadow: none;
    box-shadow: 0 2px 8px rgb(0 0 0 / 45%);
    transition:
      transform var(--dock-tuck),
      background-color var(--dock-tuck),
      border-color var(--dock-tuck),
      box-shadow var(--dock-tuck);
  }

  .dock-content {
    min-width: 0;
    padding: var(--dock-padding, 0.5rem) var(--dock-padding, 0.5rem) var(--dock-padding, 0.5rem) 0;
    transition: opacity var(--dock-tuck);

    &:empty {
      display: none;
    }
  }

  .dock-content :global([data-dock-toolbar]) {
    cursor: grab;
    user-select: none;
  }

  .dock-dragging .dock-content :global([data-dock-toolbar]) {
    cursor: grabbing;
  }

  .dock-unfurling .dock-content {
    pointer-events: none;
  }

  button {
    flex: none;
    width: auto;
    min-width: 0;
    height: auto;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: 0;
    background: none;
    box-shadow: none;
    color: inherit;
    cursor: grab;
    touch-action: none;
  }

  /* The grip spans the header row only; --dock-header sets that row's height. */
  .dock-grip {
    align-self: flex-start;
    width: var(--dock-tab);
    height: calc(var(--dock-header, 2rem) + 2 * var(--dock-padding, 0.5rem));
    border-radius: calc(var(--dock-radius) - 1px) 0 0 calc(var(--dock-radius) - 1px);
    opacity: 0.7;
    transition:
      opacity var(--dock-tuck),
      background-color 120ms ease;

    &:hover {
      background: var(--dock-hover);
      opacity: 1;
    }
  }

  .dock-tucked .dock-grip,
  .dock-tucked .dock-content {
    opacity: 0;
  }

  /* Flatten the corners the window rests against. */
  .dock-left {
    border-left: none;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }

  .dock-right {
    border-right: none;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }

  .dock-top {
    border-top: none;
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }

  .dock-bottom {
    border-bottom: none;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }

  /* Tucked, all but the tab slides off the edge. */
  .dock-tucked.dock-left {
    transform: translateX(calc(-100% + var(--dock-tab)));
  }

  .dock-tucked.dock-right {
    transform: translateX(calc(100% - var(--dock-tab)));
  }

  .dock-tucked.dock-top {
    transform: translateY(calc(-100% + var(--dock-tab)));
  }

  .dock-tucked.dock-bottom {
    transform: translateY(calc(100% - var(--dock-tab)));
  }

  /* On a horizontal edge the strip left on screen would run the window's whole width, so only the tab shows. */
  .dock-tucked.dock-top,
  .dock-tucked.dock-bottom {
    border-color: transparent;
    background: transparent;
    box-shadow: none;
  }

  .dock-tab {
    position: absolute;
    opacity: 0;
    transition:
      opacity var(--dock-tuck),
      background-color 120ms ease;

    &:hover {
      background: var(--dock-hover);
    }
  }

  .dock-tucked .dock-tab {
    opacity: 1;
  }

  .dock-left .dock-tab,
  .dock-right .dock-tab {
    top: 0;
    bottom: 0;
    width: var(--dock-tab);
  }

  .dock-left .dock-tab {
    right: 0;
    border-radius: 0 calc(var(--dock-radius) - 1px) calc(var(--dock-radius) - 1px) 0;
  }

  .dock-right .dock-tab {
    left: 0;
    border-radius: calc(var(--dock-radius) - 1px) 0 0 calc(var(--dock-radius) - 1px);
  }

  .dock-top .dock-tab,
  .dock-bottom .dock-tab {
    left: 50%;
    width: var(--dock-tab-length);
    height: var(--dock-tab);
    margin-left: calc(var(--dock-tab-length) / -2);
    border: 1px solid var(--dock-border);
    background: var(--dock-ground);
    box-shadow: 0 2px 8px rgb(0 0 0 / 45%);

    &:hover {
      background: rgb(34 37 45);
    }
  }

  .dock-top .dock-tab {
    bottom: 0;
    border-top: none;
    border-radius: 0 0 var(--dock-radius) var(--dock-radius);
  }

  .dock-bottom .dock-tab {
    top: 0;
    border-bottom: none;
    border-radius: var(--dock-radius) var(--dock-radius) 0 0;
  }

  /* Matches the grip's column on the left, folded or not, so folding keeps the width. */
  .dock-resizable .dock-content {
    padding-right: var(--dock-tab);
  }

  .dock-resize {
    position: absolute;
    top: 0;
    right: -0.25rem;
    bottom: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: calc(var(--dock-tab) + 0.25rem);
    padding-right: 0.25rem;
    font-size: 0.875rem;
    cursor: ew-resize;

    i {
      opacity: 0.55;
      transition: opacity 120ms ease;
    }

    &:hover i,
    &:focus-visible i {
      opacity: 1;
    }
  }

  .dock-resizing {
    user-select: none;

    .dock-resize i {
      opacity: 1;
    }
  }

  .dock-dragging,
  .dock-dragging button {
    cursor: grabbing;
  }

  @media (prefers-reduced-motion: reduce) {
    .dock,
    .dock-content,
    .dock-grip,
    .dock-tab {
      transition: none;
    }
  }
</style>
