import { describe, expect, it } from "vitest";
import type { ActionMap, ClientAction } from "./client";

// FS-JS7C8 §E R47: nothing about facing goes up; the client has no `face` action to send (checked
// by tsc: the directive fails once the entry exists)
describe("ActionMap (FS-JS7C8 §E R47)", () => {
  it("should carry no face action", () => {
    // @ts-expect-error: there is no face action
    const face: ActionMap["face"] | undefined = undefined;
    expect(face).toBeUndefined();
  });
});

// FS-9JV5K §B R5, §D R17: the merchant's buy and the bag's use_item are both client actions (checked by
// tsc: an action missing from the union extracts to never, and the object fails to type)
describe("ClientAction (FS-9JV5K §B R5, §D R17)", () => {
  it("should carry a buy and a use_item", () => {
    const buy: Extract<ClientAction, { action: "buy" }> = { action: "buy", payload: { merchant_id: "merchant-1", ware: "antidote" }, seq: 1 };
    const use: Extract<ClientAction, { action: "use_item" }> = { action: "use_item", payload: { item_entity_id: "antidote-1" }, seq: 2 };
    expect([buy.action, use.action]).toEqual(["buy", "use_item"]);
  });
});

// FS-DQ0VV §E R32: the bag's destroy_item is a client action (checked by tsc, as above)
describe("ClientAction (FS-DQ0VV §E R32)", () => {
  it("should carry a destroy_item naming the bag item", () => {
    const destroy: Extract<ClientAction, { action: "destroy_item" }> = { action: "destroy_item", payload: { item_entity_id: "helm-1" }, seq: 1 };
    expect(destroy.payload).toEqual({ item_entity_id: "helm-1" });
  });
});

// FS-7P736 R2, R13: the roll is a client action carrying the chosen direction (checked by tsc, as above)
describe("ClientAction (FS-7P736 R2, R13)", () => {
  it("should carry a roll with its direction", () => {
    const roll: Extract<ClientAction, { action: "roll" }> = { action: "roll", payload: { dir_x: 1, dir_y: 0 }, seq: 1 };
    expect(roll.payload).toEqual({ dir_x: 1, dir_y: 0 });
  });
});
