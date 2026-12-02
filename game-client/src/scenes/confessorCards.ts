/**
 * The Confessor's two cards (FS-8RZ51 § Change: A reset at the Confessor, U31–U34, U38): his offer to
 * unlearn the player's path, then the price of it, answered Yes or No. This is the one place their
 * words live, beside the town folk's (`townLines.ts`), whose telling of his stays as it was (U31).
 *
 * The cards only say and offer; what a choice does is the town's (`HubScene.offerReset`,
 * `HubScene.confirmReset`), and the refusal words are the server's (U29).
 */

import type { Dialogue, DialogueChoice, HubScene } from "./HubScene";
import { TOWN_LINES } from "./townLines";

/** His line on the first card (U31), the owner's words. */
export const CONFESSOR_LINE = "The Spire wrote a path into you. I can unwrite it.\nKneel, and forget what you have learned.";
/** All he says on the price card (U33): no warning about what is lost. */
export const PRICE_LINE = "Every path unlearned has its price.";
/** The notice as the reset lands (U34). */
export const POINTS_RETURNED = "Your points are returned.";

/** The price on its own line (U33). */
export const priceLine = (price: number): string => `Price: ${price} gold`;

/** What the player holds that his first card reads, as it opens (U32). */
export interface OwnPassives {
  /** Whether any rank is held. */
  held: boolean;
  /** `passive_reset_price`, absent from a server that cannot reset. */
  price?: number;
}

/** Ends the conversation from either card. */
const FAREWELL: DialogueChoice = { id: "farewell", label: "Farewell", register: "cancel" };

/**
 * His first card (U31, U32): his role, his line, [Unlearn my path] and [Farewell], no [Listen].
 * [Unlearn my path] turns to the price card, a new reset id with it; with nothing held, or no price
 * on the wire, it shows but cannot be picked.
 */
export function confessorCard(own: OwnPassives): Dialogue {
  const offerable = own.held && own.price !== undefined;
  return {
    role: TOWN_LINES.Confessor.role,
    line: CONFESSOR_LINE,
    choices: [
      {
        id: "unlearn",
        label: "Unlearn my path",
        register: "actionable",
        enabled: () => offerable,
        next: (scene: HubScene) => scene.offerReset(),
      },
      FAREWELL,
    ],
  };
}

/**
 * The price card (U33, U34): his line, the price on its own line below with a blank line between,
 * [Yes] and [No]. [Yes] sends the reset and keeps the card up while it waits, held while it cannot
 * be sent; [No] turns back to his first card. Redrawn after a refusal, the server's words stand under
 * his line.
 */
export function confessorPriceCard(price: number, refusal?: string): Dialogue {
  const said = refusal ? `${PRICE_LINE}\n${refusal}` : PRICE_LINE;
  return {
    role: TOWN_LINES.Confessor.role,
    line: `${said}\n\n${priceLine(price)}`,
    choices: [
      {
        id: "yes",
        label: "Yes",
        register: "actionable",
        act: (scene) => scene.confirmReset(),
        stays: true,
        enabled: ({ resetHeld }) => !resetHeld,
        // a yes that commits the player (FS-WDM0X § Change M12)
        sound: "confirm",
      },
      { id: "no", label: "No", register: "cancel", next: (scene) => confessorCard(scene.ownPassives()) },
    ],
  };
}
