import { createChat } from './chat';
import type { AssistantEngine } from './engine';

function controlled() {
  let emit = (_: string) => {};
  let finish = () => {};
  let fail = () => {};
  const reply = jest.fn<ReturnType<AssistantEngine['reply']>, Parameters<AssistantEngine['reply']>>(
    (_, { onText }) =>
      new Promise((resolve, reject) => {
        emit = onText;
        finish = resolve;
        fail = () => reject(new Error());
      }),
  );
  return { reply, emit: (t: string) => emit(t), finish: () => finish(), fail: () => fail() };
}

it('zeigt die Antwort, während sie entsteht, und gibt den Verlauf weiter', async () => {
  const engine = controlled();
  const chat = createChat(engine);
  const first = chat.send(' Hallo ');
  engine.emit('Guten ');
  expect(chat.getState()).toMatchObject({ answering: true, messages: [{ text: 'Hallo' }, { text: 'Guten ' }] });
  await chat.send('zu früh');
  expect(engine.reply).toHaveBeenCalledTimes(1);
  engine.finish();
  await first;
  expect(chat.getState().answering).toBe(false);

  void chat.send('Weiter');
  expect(engine.reply.mock.calls[1][0].map(({ text }) => text)).toEqual(['Hallo', 'Guten ', 'Weiter']);
});

it('behält beim Stoppen den bisherigen Text und nimmt keinen neuen an', async () => {
  const engine = controlled();
  const chat = createChat(engine);
  const sending = chat.send('Hallo');
  engine.emit('Teil');
  chat.stop();
  engine.emit(' zu spät');
  engine.finish();
  await sending;
  expect(chat.getState()).toMatchObject({ answering: false, messages: [{}, { text: 'Teil' }] });
});

it('lässt eine alte Antwort nicht in einen neuen Chat', async () => {
  const engine = controlled();
  const chat = createChat(engine);
  const sending = chat.send('Hallo');
  chat.startNew();
  engine.emit('zu spät');
  engine.finish();
  await sending;
  expect(chat.getState()).toEqual({ messages: [], answering: false });
});

it('meldet einen Fehler der Engine', async () => {
  const engine = controlled();
  const chat = createChat(engine);
  const sending = chat.send('Hallo');
  engine.fail();
  await sending;
  expect(chat.getState()).toMatchObject({ answering: false, messages: [{}, { failed: true }] });
});
