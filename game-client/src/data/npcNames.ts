/**
 * How the client names an NPC by its NPC id (FS-VHYYH §A R7, §G R49): the words the quest log puts after
 * "Return to" for a quest's turn-in NPC. Pure data, no Phaser.
 *
 * The wire carries an NPC's display name only while the player stands in that NPC's world (`NPCState.name`),
 * and the log names the turn-in NPC from every world, a run included (Edge States: "The turn-in NPC is in a
 * field and the player is in the hub ... the log names the NPC"). So the names are kept here, copied from
 * game-service's map data (`internal/game/hub_map.go`'s hub NPCs, residents and fixed residents, and the
 * fields' layouts), a role with its article ("the Elder") and a person by name ("Mother Silt").
 * `npcNames.test.ts` holds every NPC a quest in the golden names to an entry here, so a quest naming a new
 * NPC fails there until the NPC is named. An id missing here still reads: its words, capitalised.
 */

/** Each NPC id the client names, and the words it is named by. */
export const NPC_NAMES: Readonly<Record<string, string>> = {
  // the hub's function NPCs: the Warden's display name is the Elder (FS-0XMCP R23; FS-VHYYH §H R61)
  warden: "the Elder",
  quartermaster: "the Quartermaster",
  // the hub's notice board, a fixed NPC (FS-S7HGK R18)
  notice_board: "the Notice Board",
  // the hub's residents and fixed residents
  alewife: "the Alewife",
  bellringer: "the Bellringer",
  chandler: "the Chandler",
  confessor: "the Confessor",
  cottar: "the Cottar",
  drover: "the Drover",
  goodwife: "the Goodwife",
  gravedigger: "the Gravedigger",
  herbwife: "the Herbwife",
  penitent: "the Penitent",
  pilgrim: "the Pilgrim",
  ploughman: "the Ploughman",
  smith: "the Smith",
  woodcutter: "the Woodcutter",
  // the fields' residents
  a_hermit: "the hermit",
  brother_wend: "Brother Wend",
  gatewarden: "the Gatewarden",
  ishra: "Ishra",
  keener: "the Keener",
  mother_silt: "Mother Silt",
  old_mosswick: "Old Mosswick",
  veteran: "the Veteran",
  widower: "the Widower",
  // Ain Veshan's five (FS-R1SG7 §F R24)
  tamsa: "Tamsa",
  kemmat: "Kemmat",
  ferrand: "Master Ferrand",
  yessa: "Old Yessa",
  nim: "Nim",
};

/** The words for NPC `id`: its entry, else its id's words capitalised (`old_mosswick` → "Old Mosswick"). */
export function npcName(id: string): string {
  const named = NPC_NAMES[id];
  if (named) return named;
  return id
    .split("_")
    .filter((word) => word.length > 0)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}
