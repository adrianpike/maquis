const test = require('node:test');
const assert = require('node:assert');
const Websocket = require('../src/channels/websocket.js');

// Minimal browser-WebSocket stand-in.
class FakeSocket {
  constructor(url) {
    this.url = url;
    this.listeners = {};
    this.closed = false;
    FakeSocket.last = this;
  }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, evt = {}) { (this.listeners[name] || []).forEach((fn) => fn(evt)); }
  close() { this.closed = true; }
  send() {}
}

test.beforeEach(() => { globalThis.WebSocket = FakeSocket; });
test.afterEach(() => { delete globalThis.WebSocket; });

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

test('disconnect closes the socket', () => {
  const ch = new Websocket({ url: 'maquis.internal' });
  ch.connect(() => {});
  ch.disconnect();
  assert.strictEqual(FakeSocket.last.closed, true);
  assert.strictEqual(ch.connected, false);
});
