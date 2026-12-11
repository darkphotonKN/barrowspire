// FIXTURE — must be REJECTED by the notice-hand fence (design-guideline: The notice hand): the notice hand
// named outside the board's notices. Not compiled, not imported. lint-fence.sh asserts the rule rejects it.
declare const CANVAS_FONT: { notice: string; body: string };
export const bad = CANVAS_FONT.notice;
