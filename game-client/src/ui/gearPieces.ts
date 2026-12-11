/**
 * The gear overlay, its source and the container view, built on the UI scene for one world (FS-TQZ5J
 * § Change: Phase 3, R50, R51): in the town `HubGear`, fed from REST as the active character, with the
 * purse and what it reads it again on, a gold Take and a reset landed at the Confessor; in a field and
 * the run `EquipmentHud`, fed the world's
 * state ticks, its equip and unequip asked of the world, and the container view, whose take the gear's
 * bag pre-checks and the world sends. Their reads (REST, the wallet, the stores) are app state, so they
 * go from the pieces (ADR-0085 D3). The icons are resident art, which the UI scene's own library
 * resolves as a world's did. `uiSceneGear.ts` holds what is built; this is the building.
 */

import type Phaser from "phaser";
import { ActionType } from "@/assets/types/client";
import { containerOpenEffect } from "@/audio/gameplaySounds";
import type { ArtLibrary } from "@/render/art/library";
import { useGameStore } from "@/stores/gameStore";
import { useMailboxStore } from "@/stores/mailboxStore";
import { useQuestStore } from "@/stores/questStore";
import { apiClient } from "@/utils/api";
import { ContainerContents, ContainerView, LOOT_PENDING_MS } from "./ContainerView";
import { EquipmentHud } from "./EquipmentHud";
import { GearOverlay } from "./GearOverlay";
import { HubGear, gearAsCharacter } from "./HubGear";
import { PurseReader } from "./purse";
import { questItemsFrom } from "./questItemsTab";
import type { World } from "./uiBridge";
import { equipmentPiece, hubGearPiece, type GearPieces, type GearWiring } from "./uiSceneGear";

/** The pieces for `world` on `scene`, their icons from `library` (the UI scene's resident art, read as they are built). */
export function mountGearPieces(scene: Phaser.Scene, library: () => ArtLibrary, world: World, wiring: GearWiring): GearPieces {
  const art = library();
  const overlay = new GearOverlay(scene, art, world, wiring.wrapper);
  // a link press on a bag, worn or stash item, in every world (FS-KBA4Q R2): the overlay's own, whatever its source
  overlay.onLink = wiring.link;
  // its tips keep clear of the chat's shown text field, a browser element above the canvas (FS-KBA4Q)
  overlay.tipsAvoid = wiring.tipsAvoid;
  // a bag item dropped on the trash, past its source's pre-checks: the UI scene's destroy confirm asks (FS-DQ0VV R10)
  overlay.onDestroyAsk = wiring.askDestroy;
  // the sort button's turn, in every world: the UI scene plays its toggle sound (FS-HRH2J § Change: Sort by type, S6)
  overlay.onSortPress = wiring.sortToggled;
  // the inventory's Quest tab, in every world: the quest items the app's quest store holds, heard while open (FS-JSMBB R22)
  overlay.questItems = questItemsFrom(useQuestStore);
  const purse = new PurseReader(apiClient, overlay);
  if (world === "hub") {
    const hub = new HubGear(
      overlay,
      gearAsCharacter(apiClient, () => useGameStore.getState().getActiveCharacter()?.id ?? null),
      // a sent change sounds once (FS-AND39 R7); one `send` drops does not, nor a destroy (FS-DQ0VV R25).
      // A load's bag is the destroy confirm's to check its item against (FS-DQ0VV Edge States)
      {
        notice: wiring.notice,
        gearChanged: () => wiring.sounds.play("item_swap"),
        loaded: wiring.bagLoaded,
      },
      purse,
    );
    // a Take that carried gold reads the purse again, open or closed (FS-7TGZ3 R9)
    const stopTakes = useMailboxStore.subscribe((state, prev) => {
      if (state.goldTaken !== prev.goldTaken) hub.refreshPurse();
    });
    // so does the Confessor's reset as it lands: it took its price (FS-8RZ51 § Change: Reset price by points spent, P16)
    const stopResets = useGameStore.subscribe((state, prev) => {
      if (state.resetsLanded !== prev.resetsLanded) hub.refreshPurse();
    });
    const stop = () => {
      stopTakes();
      stopResets();
    };
    return { gear: hubGearPiece(hub, stop), overlay };
  }
  const hud = new EquipmentHud(
    overlay,
    {
      send: (action, payload) => wiring.send(action === ActionType.Equip ? "equip" : "unequip", payload.item_entity_id),
      notice: wiring.notice,
      // each wear and take off as it is asked of the world (FS-AND39 R7)
      gearChanged: () => wiring.sounds.play("item_swap"),
      // an antidote drunk from the bag, sent by the run, the one world that answers it (FS-9JV5K §F R24);
      // a field's bag wears it as any consumable
      ...(world === "run" ? { drink: wiring.drink } : {}),
      // a bag item destroyed, sent by the run or the field: both answer it (FS-DQ0VV R31; the owner's override of R36)
      destroy: wiring.destroy,
    },
    Date.now,
    purse,
  );
  // its take pre-checked by the bag, inside this scene (the charter's rule), and sent by the world
  const container = new ContainerView(
    scene,
    art,
    {
      onLoot: (item) => wiring.take(item),
      // a held currency's take asks the bag nothing: currency takes no slot (FS-T60CR §B R8)
      onTakeCurrency: (entityId, part) => wiring.takeCurrency(entityId, part),
      characterLevel: wiring.level,
      mayTake: () => hud.roomForOne(),
      // the player's own open, once per open: a chest's lid, a sack's or a pile's rustle (FS-AND39 R5)
      onOpen: (kind) => wiring.sounds.play(containerOpenEffect(kind)),
    },
    new ContainerContents(LOOT_PENDING_MS),
  );
  return { gear: equipmentPiece(hud), container, overlay };
}
