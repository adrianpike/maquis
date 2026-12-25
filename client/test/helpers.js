// Node 18 doesn't expose WebCrypto as a global without a flag; the browser does.
if (!globalThis.crypto || !globalThis.crypto.subtle) {
  globalThis.crypto = require('node:crypto').webcrypto;
}

async function generateKey() {
  const key = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
  );
  const raw = new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', key));
  return btoa(String.fromCharCode(...raw));
}

// A stand-in channel that records calls and lets tests drive callbacks by hand.
function fakeChannelClass() {
  const instances = [];
  class FakeChannel {
    constructor(config) {
      this.config = config;
      this.connectCallbacks = [];
      this.transmitted = [];
      this.disconnected = false;
      instances.push(this);
    }
    connect(cb) { this.disconnected = false; this.connectCallbacks.push(cb); }
    disconnect() { this.disconnected = true; }
    transmit(packet) { this.transmitted.push(packet); }
    // Simulate the transport reporting a connection result.
    finishConnect(err) { this.connectCallbacks[this.connectCallbacks.length - 1](err); }
    receive(data) { if (!this.disconnected && typeof this.onMessage === 'function') this.onMessage(data); }
  }
  FakeChannel.instances = instances;
  return FakeChannel;
}

module.exports = { generateKey, fakeChannelClass };
