<script lang="ts">
  import type { MockScene } from './scenes';

  let { scene }: { scene: MockScene } = $props();

  const SPOTS: Record<MockScene['map'], [number, number][]> = {
    hall: [[1010, 330], [1130, 640]],
    bridge: [[800, 440]],
    crossroads: [[700, 330], [1000, 560]],
  };
  const trees = [[90, 110], [210, 60], [330, 130], [1240, 90], [1360, 170], [1480, 70], [120, 800], [260, 850], [1280, 800], [1430, 840], [1530, 730], [560, 70]];
</script>

<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <pattern id="flags" width="100" height="100" patternUnits="userSpaceOnUse">
      <rect width="100" height="100" fill="#4d4640" />
      <path d="M2 2h46v46H2zM52 2h46v96H52zM2 52h46v46H2z" fill="#5a5149" />
    </pattern>
    <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse">
      <path d="M100 0H0v100" fill="none" stroke="#000" stroke-opacity=".22" />
    </pattern>
  </defs>
  {#if scene.map === 'hall'}
    <rect width="1600" height="900" fill="url(#flags)" />
    <path d="M0 0h1600v70H0zM0 830h1600v70H0z" fill="#241f1c" />
    <rect x="860" y="70" width="300" height="760" fill="#6d1f2f" />
    <path d="M880 70v760M1140 70v760" stroke="#c5a253" stroke-width="5" />
    <rect x="600" y="410" width="820" height="130" rx="8" fill="#6f4727" stroke="#3a2412" stroke-width="8" />
    {#each { length: 7 }, i}
      <circle cx={660 + i * 115} cy="475" r="26" fill="#d9d2c0" /><circle cx={660 + i * 115} cy="475" r="15" fill="#a55a32" />
      <rect x={635 + i * 115} y="355" width="50" height="40" rx="8" fill="#4a2e18" /><rect x={635 + i * 115} y="555" width="50" height="40" rx="8" fill="#4a2e18" />
    {/each}
    {#each [540, 760, 1240, 1480] as x}
      <circle cx={x} cy="150" r="38" fill="#7c7268" stroke="#2f2925" stroke-width="7" /><circle cx={x} cy="750" r="38" fill="#7c7268" stroke="#2f2925" stroke-width="7" />
    {/each}
  {:else}
    <rect width="1600" height="900" fill={scene.map === 'bridge' ? '#5b7442' : '#6d7a45'} />
    {#if scene.map === 'bridge'}
      <path d="M660 0Q560 250 690 450T640 900H960Q860 650 940 450T930 0z" fill="#2f6f86" />
      <path d="M740 0Q650 250 760 450T720 900M840 0Q770 250 860 450T850 900" fill="none" stroke="#7fb4c1" stroke-width="5" stroke-dasharray="60 40" />
      <path d="M0 390H1600V510H0z" fill="#a78a5c" />
      <path d="M600 370H1000V530H600z" fill="#8a8074" stroke="#4c463f" stroke-width="12" />
    {:else}
      <path d="M0 380Q500 350 800 450T1600 480V590Q1100 590 800 550T0 490z" fill="#b1925f" />
      <path d="M740 0Q770 260 760 450T690 900H820Q880 640 860 450T860 0z" fill="#b1925f" />
      <circle cx="808" cy="495" r="42" fill="#8f897c" stroke="#5b564c" stroke-width="8" />
    {/if}
    {#each trees as [x, y]}
      <circle cx={x! + 8} cy={y! + 10} r="68" fill="#000" opacity=".2" /><circle cx={x} cy={y} r="66" fill="#33522f" /><circle cx={x! - 14} cy={y! - 16} r="38" fill="#47693b" />
    {/each}
  {/if}
  <rect width="1600" height="900" fill="url(#grid)" />
  {#each scene.creatures as creature, i (creature.id)}
    {@const [x, y] = SPOTS[scene.map][i]!}
    <clipPath id="clip-{creature.id}"><circle cx={x} cy={y} r="46" /></clipPath>
    <image href={creature.img} x={x - 46} y={y - 46} width="92" height="92" clip-path="url(#clip-{creature.id})" />
    <circle cx={x} cy={y} r="46" fill="none" stroke="#16181e" stroke-width="6" />
  {/each}
</svg>

<style>
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
