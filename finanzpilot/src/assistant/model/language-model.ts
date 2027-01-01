import * as Device from 'expo-device';
import { DownloadTask, File, FileMode, Paths } from 'expo-file-system';
import { initLlama, type LlamaContext } from 'llama.rn';
import { Platform } from 'react-native';
import { createHash } from 'react-native-quick-crypto';

import type { LanguageModel } from '../engine';
import { modelInfo } from './model-info';
import type { ModelState } from './model-state';

const CHUNK_BYTES = 4 * 1024 * 1024;
const SPARE_BYTES = 500_000_000;
const CONTEXT_TOKENS = 4096;
const MAX_ANSWER_TOKENS = 400;

/** Auf iOS würde iCloud den Dokumente-Ordner sichern. Die Datei lässt sich jederzeit neu laden. */
const folder = Platform.OS === 'ios' ? Paths.cache : Paths.document;
const modelFile = () => new File(folder, modelInfo.fileName);
const partialFile = () => new File(folder, `${modelInfo.fileName}.part`);

/** Lädt, prüft und betreibt das Sprachmodell. Gesendet wird dabei nichts aus der App. */
function createLanguageModel() {
  let state: ModelState = isInstalled() ? { status: 'ready' } : { status: 'absent' };
  let download: AbortController | null = null;
  let context: Promise<LlamaContext> | null = null;
  let running: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function set(next: ModelState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  /** Die Datei bekommt ihren endgültigen Namen erst nach bestandener Prüfung. */
  function isInstalled() {
    const file = modelFile();
    return file.exists && file.size === modelInfo.bytes;
  }

  function load() {
    context ??= initLlama({
      model: modelFile().uri,
      n_ctx: CONTEXT_TOKENS,
      n_gpu_layers: Platform.OS === 'ios' ? 99 : 0,
    }).catch((error: unknown) => {
      context = null;
      throw error;
    });
    return context;
  }

  /** Entfernt das Modell und mit ihm die zuletzt gelesenen Finanzdaten aus dem Arbeitsspeicher. */
  async function unload() {
    const loaded = context;
    context = null;
    if (!loaded) return;
    const active = await loaded.catch(() => null);
    if (!active) return;
    await active.stopCompletion();
    await running;
    await active.release();
  }

  function discard(file: File) {
    if (file.exists) file.delete();
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    isReady: () => state.status === 'ready',

    async complete(messages, { onText, signal }) {
      const active = await load();
      // Nach einem Stopp rechnet das Modell noch kurz weiter und nimmt solange nichts an.
      await running;
      if (signal.aborted) return;
      const stop = () => void active.stopCompletion();
      signal.addEventListener('abort', stop);
      let shown = '';
      // `content` ist der ganze bisherige Text ohne Steuerzeichen und Gedanken des Modells.
      const show = (content = '') => {
        if (signal.aborted || content.length <= shown.length) return;
        onText(content.slice(shown.length));
        shown = content;
      };
      const completion = active.completion(
        {
          messages,
          n_predict: MAX_ANSWER_TOKENS,
          temperature: 0.3,
          top_p: 0.9,
          enable_thinking: false,
          reasoning_format: 'auto',
        },
        ({ content }) => show(content),
      );
      running = completion.catch(() => undefined);
      try {
        show((await completion).content);
        if (!signal.aborted && shown.trim() === '') throw new Error('Das Modell hat nichts geantwortet.');
      } finally {
        signal.removeEventListener('abort', stop);
      }
    },

    async download() {
      if (state.status !== 'absent') return;
      if (Device.totalMemory !== null && Device.totalMemory < modelInfo.minMemoryBytes) {
        set({ status: 'absent', problem: 'Dein Gerät hat dafür zu wenig Arbeitsspeicher. Nötig sind etwa 6 GB.' });
        return;
      }
      if (Paths.availableDiskSpace < modelInfo.bytes + SPARE_BYTES) {
        set({ status: 'absent', problem: 'Auf deinem Gerät ist zu wenig Platz. Nötig sind etwa 4 GB.' });
        return;
      }
      const controller = new AbortController();
      const { signal } = controller;
      download = controller;
      set({ status: 'downloading', progress: 0 });
      try {
        discard(partialFile());
        await new DownloadTask(modelInfo.url, partialFile(), {
          signal,
          onProgress({ bytesWritten }) {
            const progress = Math.min(bytesWritten / modelInfo.bytes, 1);
            const shown = state.status === 'downloading' ? state.progress : 1;
            if (!signal.aborted && progress - shown >= 0.01) set({ status: 'downloading', progress });
          },
        }).downloadAsync();
        set({ status: 'checking', progress: 0 });
        const genuine = await hasExpectedHash(signal, (progress) => set({ status: 'checking', progress }));
        if (signal.aborted) throw new Error('Abgebrochen');
        if (!genuine) {
          discard(partialFile());
          set({ status: 'absent', problem: 'Die Datei ist beschädigt angekommen. Versuche es erneut.' });
          return;
        }
        discard(modelFile());
        partialFile().rename(modelInfo.fileName);
        set({ status: 'ready' });
      } catch {
        try {
          discard(partialFile());
        } catch {
          // Der nächste Versuch räumt den Rest auf.
        }
        set({
          status: 'absent',
          problem: signal.aborted ? undefined : 'Der Download hat nicht geklappt. Prüfe deine Verbindung.',
        });
      } finally {
        download = null;
      }
    },

    cancelDownload: () => download?.abort(),

    async remove() {
      if (state.status !== 'ready') return;
      set({ status: 'absent' });
      await unload();
      discard(modelFile());
    },

    unload,
  } satisfies LanguageModel & Record<string, unknown>;
}

async function hasExpectedHash(signal: AbortSignal, onProgress: (progress: number) => void) {
  const handle = partialFile().open(FileMode.ReadOnly);
  try {
    if (handle.size !== modelInfo.bytes) return false;
    const hash = createHash('sha256');
    let read = 0;
    let reported = 0;
    while (read < modelInfo.bytes) {
      if (signal.aborted) return false;
      const bytes = await handle.readBytes(CHUNK_BYTES);
      if (bytes.length === 0) return false;
      hash.update(bytes);
      read += bytes.length;
      if (read / modelInfo.bytes - reported >= 0.01) {
        reported = read / modelInfo.bytes;
        onProgress(reported);
      }
    }
    return hash.digest('hex') === modelInfo.sha256;
  } finally {
    handle.close();
  }
}

export const languageModel = createLanguageModel();
