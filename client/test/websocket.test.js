const test = require('node:test');
const assert = require('node:assert');
const Websocket = require('../src/channels/websocket.js');
const { runChannelContract } = require('./channel-contract');

// Minimal browser-WebSocket stand-in.
class FakeSocket {
  constructor(url) {
    this.url = url;
    this.listeners = {};
    this.closed = false;
    this.sent = [];
    FakeSocket.all.push(this);
  }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, evt = {}) { (this.listeners[name] || []).forEach((fn) => fn(evt)); }
  close() { this.closed = true; }
  send(data) { this.sent.push(data); }
  static get last() { return FakeSocket.all[FakeSocket.all.length - 1]; }
}
FakeSocket.all = [];

test.beforeEach(() => { FakeSocket.all = []; globalThis.WebSocket = FakeSocket; });
test.afterEach(() => { delete globalThis.WebSocket; });

runChannelContract('Websocket', () => {
  globalThis.WebSocket = FakeSocket;
  FakeSocket.all = [];
  const channel = new Websocket({ url: 'maquis.internal' });
  return {
    channel,
    started: () => FakeSocket.all.length > 0,
    succeed: () => FakeSocket.last.emit('open'),
    fail: () => { FakeSocket.last.emit('error'); FakeSocket.last.emit('close'); },
    drop: () => FakeSocket.last.emit('close'),
    // Deliver on every socket this channel ever opened, including closed ones,
    // so late events from a previous connection are exercised too.
    deliver: (bytes) => FakeSocket.all.forEach((s) => s.emit('message', { data: bytes.buffer.slice(0) })),
    transmitted: () => FakeSocket.all.flatMap((s) => s.sent),
    closed: () => FakeSocket.all.every((s) => s.closed),
  };
});

test('connects to ws://<url>', () => {
  new Websocket({ url: 'maquis.internal:8080' }).connect(() => {});
  assert.strictEqual(FakeSocket.last.url, 'ws://maquis.internal:8080');
});

test('a failed connection reports one error, not error + close', () => {
  const calls = [];
  const ch = new Websocket({ url: 'nowhere' });
  ch.connect((err) => calls.push(err));
  FakeSocket.last.emit('error');
  FakeSocket.last.emit('close');
  assert.deepStrictEqual(calls, ['Unable to connect.']);
});

test('a dropped connection is reported after a successful open', () => {
  const calls = [];
  const ch = new Websocket({ url: 'maquis.internal' });
  ch.connect((err) => calls.push(err));
  FakeSocket.last.emit('open');
  FakeSocket.last.emit('close');
  assert.deepStrictEqual(calls, [undefined, 'Connection closed.']);
  assert.strictEqual(ch.connected, false);
});

test('a WebSocket constructor failure is reported', () => {
  globalThis.WebSocket = function() { throw new Error('SyntaxError: bad url'); };
  const calls = [];
  new Websocket({ url: '::' }).connect((err) => calls.push(err));
  assert.deepStrictEqual(calls, ['Unable to initialize websocket.']);
});

test('events from a disconnected socket are ignored', () => {
  const calls = [];
  const messages = [];
  const ch = new Websocket({ url: 'maquis.internal' });
  ch.onMessage = (m) => messages.push(m);
  ch.connect((err) => calls.push(err));
  const old = FakeSocket.last;
  old.emit('open');
  ch.disconnect();
  old.emit('message', { data: new ArrayBuffer(1) });
  old.emit('close');
  assert.deepStrictEqual(calls, [undefined]);
  assert.deepStrictEqual(messages, []);
});

test('disconnect closes the socket', () => {
  const ch = new Websocket({ url: 'maquis.internal' });
  ch.connect(() => {});
  ch.disconnect();
  assert.strictEqual(FakeSocket.last.closed, true);
  assert.strictEqual(ch.connected, false);
});
