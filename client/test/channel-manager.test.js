const test = require('node:test');
const assert = require('node:assert');
const { fakeChannelClass } = require('./helpers');
const ChannelManager = require('../src/lib/ChannelManager.js');

function setup() {
  const Acoustic = fakeChannelClass();
  const Websocket = fakeChannelClass();
  const statuses = [];
  const messages = [];
  const manager = new ChannelManager({
    channels: {
      Acoustic: { Channel: Acoustic, autoConnect: false },
      Commbloc: { Channel: Websocket, autoConnect: true },
    },
    onStatus: (s) => statuses.push(s),
    onMessage: (m) => messages.push(m),
  });
  return { manager, Acoustic, Websocket, statuses, messages };
}

test('Commbloc mode connects automatically using the config it was given', () => {
  const { manager, Websocket, statuses } = setup();
  manager.apply({ mode: 'Commbloc', modeConfig: { url: 'maquis.internal:5555' } });

  assert.strictEqual(Websocket.instances.length, 1);
  const ws = Websocket.instances[0];
  assert.deepStrictEqual(ws.config, { url: 'maquis.internal:5555' });
  assert.strictEqual(ws.connectCallbacks.length, 1, 'should auto-connect');

  ws.finishConnect();
  assert.deepStrictEqual(statuses.at(-1), { connected: true, error: null });
});

test('Acoustic mode waits for an explicit connect (needs a user gesture)', () => {
  const { manager, Acoustic } = setup();
  manager.apply({ mode: 'Acoustic', modeConfig: {} });
  assert.strictEqual(Acoustic.instances[0].connectCallbacks.length, 0);
  manager.connect();
  assert.strictEqual(Acoustic.instances[0].connectCallbacks.length, 1);
});

test('unknown modes fall back to Acoustic', () => {
  const { manager, Acoustic } = setup();
  manager.apply({ mode: 'Sneakerdrop', modeConfig: {} });
  assert.strictEqual(Acoustic.instances.length, 1);
});

test('connection errors are reported, not swallowed', () => {
  const { manager, Websocket, statuses } = setup();
  manager.apply({ mode: 'Commbloc', modeConfig: { url: 'nowhere' } });
  Websocket.instances[0].finishConnect('Unable to connect.');
  assert.deepStrictEqual(statuses.at(-1), { connected: false, error: 'Unable to connect.' });
});

test('a connection that drops after connecting is reported', () => {
  const { manager, Websocket, statuses } = setup();
  manager.apply({ mode: 'Commbloc', modeConfig: {} });
  const ws = Websocket.instances[0];
  ws.finishConnect();
  ws.finishConnect('Connection closed.');
  assert.deepStrictEqual(statuses.at(-1), { connected: false, error: 'Connection closed.' });
});

test('applying a new config tears down the old channel and ignores its late events', () => {
  const { manager, Acoustic, Websocket, statuses, messages } = setup();
  manager.apply({ mode: 'Commbloc', modeConfig: { url: 'old' } });
  const oldWs = Websocket.instances[0];

  manager.apply({ mode: 'Acoustic', modeConfig: {} });
  assert.strictEqual(oldWs.disconnected, true);
  assert.deepStrictEqual(statuses.at(-1), { connected: false, error: null });

  const before = statuses.length;
  oldWs.finishConnect();           // late "connected" from the old socket
  oldWs.receive(new Uint8Array([0]));
  assert.strictEqual(statuses.length, before, 'stale status must be ignored');
  assert.strictEqual(messages.length, 0, 'stale messages must be ignored');

  Acoustic.instances[0].receive(new Uint8Array([1]));
  assert.strictEqual(messages.length, 1);
});

test('changing the websocket URL reconnects with the new URL', () => {
  const { manager, Websocket } = setup();
  manager.apply({ mode: 'Commbloc', modeConfig: { url: 'a' } });
  manager.apply({ mode: 'Commbloc', modeConfig: { url: 'b' } });
  assert.strictEqual(Websocket.instances.length, 2);
  assert.strictEqual(Websocket.instances[0].disconnected, true);
  assert.deepStrictEqual(Websocket.instances[1].config, { url: 'b' });
  assert.strictEqual(Websocket.instances[1].connectCallbacks.length, 1);
});

test('manual disconnect then reconnect works, and ignores the old connection attempt', () => {
  const { manager, Websocket, statuses } = setup();
  manager.apply({ mode: 'Commbloc', modeConfig: {} });
  const ws = Websocket.instances[0];
  ws.finishConnect();
  manager.disconnect();
  assert.strictEqual(ws.disconnected, true);
  assert.deepStrictEqual(statuses.at(-1), { connected: false, error: null });

  const before = statuses.length;
  ws.connectCallbacks[0]('Connection closed.'); // close event from the socket we just closed
  assert.strictEqual(statuses.length, before);

  manager.connect();
  ws.finishConnect();
  assert.deepStrictEqual(statuses.at(-1), { connected: true, error: null });
});

test('transmit without a channel throws a clear error', () => {
  const { manager } = setup();
  assert.throws(() => manager.transmit(new Uint8Array([0])), /No channel/);
});
