/**
 * The dev sound board's player (FS-AND39 R15): each press renders that effect from the same
 * generators the game installs at boot (`renderGameplaySfx`), at the board's own context's sample
 * rate, and plays it once at `SFX_MAX_GAIN`, the loudest the game plays. No Phaser.
 *
 * The context is made on the first press, a gesture, so the browser's autoplay policy blocks
 * nothing. A repeat press stops that effect and starts it from the top, as the game's player does
 * (R13); different effects overlap.
 *
 * An interface effect (FS-WDM0X) is a loaded file, not generated: `playFile` fetches its URLs in the
 * game's order (`uiSoundUrls`, m4a first), plays the first that loads and decodes on the board's context
 * at the same gain, and keeps it for the next press (the owner's quests browser check, 2026-12-11).
 */

import { renderGameplaySfx } from "@/audio/gameplaySfx";
import type { GameplayEffect } from "@/audio/gameplaySounds";
import { SFX_MAX_GAIN } from "@/audio/sfxSetting";
import { uiSoundUrls, type UiEffect } from "@/audio/uiSounds";
import { fetchStaticBytes } from "@/utils/api";

/** One played effect, as far as the board reaches it. An `AudioBufferSourceNode` is one. */
interface BoardSource {
  buffer: unknown;
  onended: (() => void) | null;
  connect(node: unknown): void;
  start(): void;
  stop(): void;
}

/** The board's Web Audio context, as far as it reaches it. An `AudioContext` is one. */
export interface BoardAudioContext {
  readonly sampleRate: number;
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  close(): Promise<void>;
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(channel: number): Float32Array };
  /** A file's bytes decoded; rejects on bytes it cannot decode. */
  decodeAudioData(bytes: ArrayBuffer): Promise<unknown>;
  createBufferSource(): BoardSource;
  createGain(): { gain: { value: number }; connect(node: unknown): void };
}

export interface SoundBoardPlayer {
  /** Renders `effect` and plays it now, restarting it if it still rings. */
  play(effect: GameplayEffect): void;
  /** Loads `effect`'s file (once) and plays it, restarting it if it still rings; nothing if no file loads. */
  playFile(effect: UiEffect): Promise<void>;
  /** Closes the context, if one was made; the next press makes a fresh one. */
  close(): void;
}

/** The browser's own context, or none where there is no Web Audio. */
function browserContext(): BoardAudioContext | undefined {
  if (typeof AudioContext === "undefined") return undefined;
  return new AudioContext() as unknown as BoardAudioContext;
}

/** A URL's bytes, or none when it does not load. */
export type FetchBytes = (url: string) => Promise<ArrayBuffer | null>;

export function createSoundBoardPlayer(
  makeContext: () => BoardAudioContext | undefined = browserContext,
  fetchBytes: FetchBytes = fetchStaticBytes,
): SoundBoardPlayer {
  let context: BoardAudioContext | undefined;
  let output: unknown;
  const ringing = new Map<GameplayEffect | UiEffect, BoardSource>();
  /** Each file decoded on the context, or none, as its load settles; kept until the context closes. */
  let files = new Map<UiEffect, Promise<unknown>>();

  function ready(): BoardAudioContext | undefined {
    if (!context) {
      context = makeContext();
      if (!context) return undefined;
      const gain = context.createGain();
      gain.gain.value = SFX_MAX_GAIN;
      gain.connect(context.destination);
      output = gain;
    }
    if (context.state === "suspended") void context.resume();
    return context;
  }

  /** `buffer` played now as `effect`, stopping that effect's last source if it still rings. */
  function start(audio: BoardAudioContext, effect: GameplayEffect | UiEffect, buffer: unknown): void {
    ringing.get(effect)?.stop();
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    source.onended = () => {
      if (ringing.get(effect) === source) ringing.delete(effect);
    };
    ringing.set(effect, source);
    source.start();
  }

  /** The first of `effect`'s URLs that loads and decodes on `audio`, or none. */
  async function decoded(audio: BoardAudioContext, effect: UiEffect): Promise<unknown> {
    for (const url of uiSoundUrls(effect)) {
      const bytes = await fetchBytes(url);
      if (!bytes) continue;
      try {
        return await audio.decodeAudioData(bytes);
      } catch {
        // an undecodable file: the next URL
      }
    }
    return undefined;
  }

  return {
    play(effect) {
      const audio = ready();
      if (!audio) return;
      const samples = renderGameplaySfx(effect, audio.sampleRate);
      const buffer = audio.createBuffer(1, samples.length, audio.sampleRate);
      buffer.getChannelData(0).set(samples);
      start(audio, effect, buffer);
    },
    async playFile(effect) {
      const audio = ready();
      if (!audio) return;
      let file = files.get(effect);
      if (!file) {
        file = decoded(audio, effect);
        files.set(effect, file);
      }
      const buffer = await file;
      // closed while it loaded: that context is gone
      if (buffer === undefined || context !== audio) return;
      start(audio, effect, buffer);
    },
    close() {
      if (!context) return;
      void context.close();
      context = undefined;
      output = undefined;
      ringing.clear();
      files = new Map();
    },
  };
}
