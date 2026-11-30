export function pf2eSpellUuid(id: string): string {
  return `Compendium.pf2e.spells-srd.Item.${id}`;
}

/** Opens a spell's sheet, as a link to it in PF2e would. */
export async function openSpell(uuid: string): Promise<void> {
  const item = await fromUuid(uuid);
  if (item && 'sheet' in item) await (item.sheet as { render(options: object): unknown }).render({ force: true });
}
