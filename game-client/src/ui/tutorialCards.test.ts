import { describe, expect, it } from "vitest";
import { RUN_ACTIONS } from "@/scenes/runActions";
import { TUTORIAL_CARDS } from "./tutorialCards";

// FS-PG5A4 §A R1, R3, §E R30–R36, §F R37 (I-PG5A4-3): a card is data, one entry of the client's catalogue
// drawn by the one piece; v1 holds the Left Alt card and the welcome, each naming a picture drawn in code.

describe("the tutorial card catalogue (FS-PG5A4 R1, R30)", () => {
  it("should hold the Left Alt card and the welcome, each under its own id with a picture and one button", () => {
    expect(Object.keys(TUTORIAL_CARDS).sort()).toEqual(["reveal_key", "welcome"]);
    for (const [id, card] of Object.entries(TUTORIAL_CARDS)) {
      expect(card.id).toBe(id);
      expect(typeof card.picture).toBe("function");
      expect(card.words.length).toBeGreaterThan(0);
    }
  });
});

describe("the v1 cards' words (FS-PG5A4 R33, R35, R37)", () => {
  it("should say the Left Alt card's words, the key's name read from the run's own binding", () => {
    const card = TUTORIAL_CARDS.reveal_key;
    expect(card.title).toBe("Look closer");
    expect(card.words).toEqual([
      `Hold ${RUN_ACTIONS.reveal.label} to observe your surroundings. Objects of interest are outlined for as long as you hold it.`,
    ]);
    expect(card.button).toBe("So be it");
  });

  it("should say the welcome's two paragraphs, agreeing with the landing page and the Elder", () => {
    const card = TUTORIAL_CARDS.welcome;
    expect(card.title).toBe("The Spire");
    expect(card.words).toEqual([
      "One grey morning the town woke to a tower on the old barrow field. Nobody heard it rise, and its door was already open. Some who went in came back with gold. Most never came back.",
      "The roads east and west lead out to the fields. The Spire's door stands at the north of town. Go up when you choose.",
    ]);
    expect(card.button).toBe("So be it");
  });

  it("should keep the barrow voice: no 'tutorial', no delvers or users, no Lich Lord named, no emoji", () => {
    for (const card of Object.values(TUTORIAL_CARDS)) {
      const copy = [card.title, ...card.words, card.button].join(" ");
      expect(copy).not.toMatch(/tutorial|delver|user|operator|Lich/i);
      expect(copy).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});
