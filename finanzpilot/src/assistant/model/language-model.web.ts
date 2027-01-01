import type { ModelState } from './model-state';

const state: ModelState = { status: 'unsupported' };

/** Die Browser-Vorschau antwortet immer nach festen Regeln. */
export const languageModel = {
  getState: (): ModelState => state,
  subscribe: () => () => {},
  isReady: () => false,
  async complete() {},
  async download() {},
  cancelDownload() {},
  async remove() {},
  async unload() {},
};
