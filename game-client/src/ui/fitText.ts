/**
 * A one-line Text cut to a width with an ellipsis, so a long name never runs past its room: the quest
 * log's titles beside their marks and the quest tracker's names (FS-VHYYH §G).
 */

/** What of a Phaser Text is measured and cut. */
export interface FittedText {
  readonly width: number;
  setText(words: string): unknown;
}

/** Cuts `text`, showing `words`, a letter at a time until it is no wider than `room` px. */
export function fitTextWidth(text: FittedText, words: string, room: number): void {
  let cut = words;
  while (text.width > room && cut.length > 1) {
    cut = cut.slice(0, -1);
    text.setText(`${cut.trimEnd()}…`);
  }
}
