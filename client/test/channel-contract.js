// The behavior every maquis channel (Acoustic, Commbloc/Websocket, ...) must have.
// Documented in client/docs/channels.md. Each channel's test file calls runChannelContract
// with a harness that can drive that channel's underlying transport.
//
// harness = {
//   channel,                 a fresh channel instance
//   started()   -> bool      has the transport been opened (or begun opening)?
//   succeed()                the transport finishes opening
//   fail(msg)                the transport fails to open
//   drop(msg)                an open transport is lost
//   deliver(bytes)           the transport receives one packet
//   transmitted() -> [bytes] packets handed to the transport, in order
//   closed()    -> bool      the transport has been released
// }
// Harness methods may return promises.

const test = require('node:test');
const assert = require('node:assert');

const settle = () => new Promise((resolve) => setImmediate(resolve));
const bytesOf = (data) => Array.from(new Uint8Array(data));

function connectAndRecord(channel) {
  const calls = [];
  channel.connect((err) => calls.push(err));
  return calls;
}

// `options` are passed to every node:test call (e.g. { skip: 'reason' }).
function runChannelContract(name, makeHarness, options = {}) {
  const contractTest = (title, fn) => test(`[${name} contract] ${title}`, options, fn);

  contractTest('constructing a channel does not open the transport', async () => {
    const h = await makeHarness();
    assert.strictEqual(h.started(), false);
  });

  contractTest('connect(cb) opens the transport and calls cb() with no error once ready', async () => {
    const h = await makeHarness();
    const calls = connectAndRecord(h.channel);
    await settle();
    assert.strictEqual(h.started(), true);
    assert.deepStrictEqual(calls, [], 'cb waits until the transport is ready');
    await h.succeed();
    await settle();
    assert.deepStrictEqual(calls, [undefined]);
  });

  contractTest('a failed connect calls cb(errorString) exactly once', async () => {
    const h = await makeHarness();
    const calls = connectAndRecord(h.channel);
    await settle();
    await h.fail('nope');
    await settle();
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(typeof calls[0], 'string');
    assert.ok(calls[0].length > 0);
  });

  contractTest('losing a working connection calls cb(errorString) again', async () => {
    const h = await makeHarness();
    const calls = connectAndRecord(h.channel);
    await settle();
    await h.succeed();
    await settle();
    await h.drop('gone');
    await settle();
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[0], undefined);
    assert.strictEqual(typeof calls[1], 'string');
  });

  contractTest('each received packet reaches onMessage whole and unchanged', async () => {
    const h = await makeHarness();
    const got = [];
    h.channel.onMessage = (data) => got.push(bytesOf(data));
    h.channel.connect(() => {});
    await settle();
    await h.succeed();
    await settle();
    const packets = [[0x00, 1, 2, 3], [0x02, 0x7E, 0xFF, 0x7E], Array.from({ length: 1067 }, (_, i) => i & 0xFF)];
    for (const p of packets) { await h.deliver(Uint8Array.from(p)); }
    await settle();
    assert.deepStrictEqual(got, packets);
  });

  contractTest('transmit(bytes) hands the exact bytes to the transport', async () => {
    const h = await makeHarness();
    h.channel.connect(() => {});
    await settle();
    await h.succeed();
    await settle();
    const packet = Uint8Array.from([0x02, 0x7E, 0x00, 0xFF, 0x10]);
    h.channel.transmit(packet);
    await settle();
    assert.deepStrictEqual(h.transmitted().map(bytesOf), [bytesOf(packet)]);
  });

  contractTest('disconnect() releases the transport and nothing reaches onMessage afterwards', async () => {
    const h = await makeHarness();
    const got = [];
    h.channel.onMessage = (data) => got.push(data);
    h.channel.connect(() => {});
    await settle();
    await h.succeed();
    await settle();
    await h.channel.disconnect();
    await settle();
    assert.strictEqual(h.closed(), true);
    await h.deliver(Uint8Array.of(0x00, 1));
    await settle();
    assert.deepStrictEqual(got, []);
  });

  contractTest('disconnect() is safe to call twice, and before connect', async () => {
    const h = await makeHarness();
    await h.channel.disconnect();
    h.channel.connect(() => {});
    await settle();
    await h.succeed();
    await h.channel.disconnect();
    await h.channel.disconnect();
  });

  contractTest('connect() works again after disconnect()', async () => {
    const h = await makeHarness();
    h.channel.connect(() => {});
    await settle();
    await h.succeed();
    await settle();
    await h.channel.disconnect();
    await settle();
    const calls = connectAndRecord(h.channel);
    await settle();
    await h.succeed();
    await settle();
    assert.deepStrictEqual(calls, [undefined]);
  });
}

module.exports = { runChannelContract, settle };
