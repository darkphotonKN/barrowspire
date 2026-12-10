/**
 * The quest log's key in every world (FS-VHYYH §G R48): a tunable, read by whatever binds it
 * (`keydown-${key}`, the UI scene) and whatever shows it (the corner icon's label, the run's controls
 * panel, R52, R60). Phaser-free and store-free, so the corner row's layout reads it as it is.
 */

import type { RunKeyBinding } from "@/scenes/runActions";

export const QUEST_LOG_KEY = { key: "J", label: "J" } as const satisfies RunKeyBinding;
