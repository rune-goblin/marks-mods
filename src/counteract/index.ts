import type { ChatMessagePF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { CounteractApp } from '@/ui/CounteractApp';
import type { ContextMenuEntry } from '@/ui/contextMenu';
import { registerApply } from './apply';
import {
  abilitySources,
  cardTargetName,
  counteractCard,
  rollerActor,
  saveSources,
  skillRank,
  skillSources,
  spellSources,
  warn,
} from './counteract';
import { registerHazardCard } from './hazardCard';
import { registerReroll } from './reroll';
import { registerSocket } from './socket';

function messageOf(li: HTMLElement): ChatMessagePF2e | undefined {
  return game.messages.get(li.dataset.messageId ?? '');
}

async function openPicker(message: ChatMessagePF2e): Promise<void> {
  const card = counteractCard(message);
  const actor = rollerActor();
  if (!actor) {
    warn(game.user.isGM ? 'noActor' : 'noCharacter');
    return;
  }
  const spells = await spellSources(actor);
  const skills = skillSources(actor);
  const saves = saveSources(actor);
  const abilities = await abilitySources(actor);
  await CounteractApp.open({
    actor,
    cardId: message.id,
    card,
    targetName: cardTargetName(message, card),
    skillRank: skillRank(actor),
    spells,
    skills,
    saves,
    abilities,
  });
}

export function registerCounteract(): void {
  registerSocket();
  registerHazardCard();
  registerApply();
  registerReroll();
  Hooks.on('getChatMessageContextOptions', (_app: unknown, options: ContextMenuEntry[]) => {
    options.push({
      label: `${MODULE_ID}.counteract.menu`,
      icon: 'fa-solid fa-shield-halved',
      visible: (li) => {
        const message = messageOf(li);
        return !!message;
      },
      onClick: (_event, li) => {
        const message = messageOf(li);
        if (message) void openPicker(message);
      },
    });
  });
}
