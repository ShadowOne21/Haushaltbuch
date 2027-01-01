const mockContent = new TextEncoder().encode('ein winziges Modell');
const mockFiles = new Map<string, Uint8Array>();
let mockServed = mockContent;
let mockFailure: Error | null = null;
const mockContext = { completion: jest.fn(), stopCompletion: jest.fn(async () => {}), release: jest.fn(async () => {}) };

jest.unmock('@/assistant/model/language-model');
jest.mock('./model-info', () => ({
  modelInfo: {
    fileName: 'm.gguf', url: 'https://example.org/m', bytes: mockContent.length, minMemoryBytes: 5e9,
    sha256: jest.requireActual('node:crypto').createHash('sha256').update(mockContent).digest('hex'),
  },
}));
jest.mock('expo-device', () => ({ totalMemory: 8e9 }));
jest.mock('llama.rn', () => ({ initLlama: jest.fn(async () => mockContext) }));
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(_: unknown, name: string) {
      this.name = name;
    }
    get uri() { return `file:///${this.name}`; }
    get exists() { return mockFiles.has(this.name); }
    get size() { return mockFiles.get(this.name)?.length ?? 0; }
    delete() { mockFiles.delete(this.name); }
    rename(name: string) {
      mockFiles.set(name, mockFiles.get(this.name)!);
      mockFiles.delete(this.name);
      this.name = name;
    }
    write(data: Uint8Array) { mockFiles.set(this.name, data); }
    open() {
      const data = mockFiles.get(this.name)!;
      let offset = 0;
      return {
        size: data.length,
        close() {},
        readBytes: async () => new Uint8Array(data.subarray(offset, (offset += 7))),
      };
    }
  }
  class DownloadTask {
    file: File;
    constructor(_: string, file: File) {
      this.file = file;
    }
    async downloadAsync() {
      this.file.write(mockServed);
      if (mockFailure) throw mockFailure;
      return this.file;
    }
  }
  return { File, DownloadTask, FileMode: { ReadOnly: 'r' }, Paths: { cache: {}, document: {}, availableDiskSpace: 9e9 } };
});

function start() {
  let model!: typeof import('./language-model').languageModel;
  jest.isolateModules(() => {
    model = jest.requireActual('./language-model').languageModel;
  });
  return model;
}

beforeEach(() => {
  mockFiles.clear();
  mockServed = mockContent;
  mockFailure = null;
  jest.clearAllMocks();
});

it('lädt, prüft, merkt sich das Modell und löscht es wieder', async () => {
  const model = start();
  expect(model.isReady()).toBe(false);
  await model.download();
  expect(model.getState()).toEqual({ status: 'ready' });
  expect([...mockFiles.keys()]).toEqual(['m.gguf']);
  expect(start().isReady()).toBe(true);
  await model.remove();
  expect(mockFiles.size).toBe(0);
  await model.download();
  expect(model.isReady()).toBe(true);
});

it('verwirft eine veränderte Datei gleicher Größe', async () => {
  mockServed = new TextEncoder().encode('EIN winziges Modell');
  const model = start();
  await model.download();
  expect(model.getState()).toMatchObject({ status: 'absent', problem: expect.stringContaining('beschädigt') });
  expect(mockFiles.size).toBe(0);
});

it('räumt nach einem abgebrochenen Download auf', async () => {
  mockFailure = new Error('offline');
  const model = start();
  await model.download();
  expect(model.getState()).toMatchObject({ status: 'absent', problem: expect.stringContaining('Verbindung') });
  expect(mockFiles.size).toBe(0);
});

it('gibt nur neuen sichtbaren Text weiter und räumt beim Sperren den Speicher', async () => {
  const model = start();
  await model.download();
  mockContext.completion.mockImplementation(async (_: unknown, onToken: (data: object) => void) => {
    onToken({ token: '<|channel>' });
    onToken({ token: 'Hal', content: 'Hal' });
    onToken({ token: 'lo', content: 'Hallo' });
    return { content: 'Hallo!' };
  });
  const chunks: string[] = [];
  await model.complete([], { onText: (chunk) => chunks.push(chunk), signal: new AbortController().signal });
  expect(chunks).toEqual(['Hal', 'lo', '!']);
  await model.unload();
  expect(mockContext.release).toHaveBeenCalledTimes(1);
});
