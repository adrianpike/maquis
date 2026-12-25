// Target behavior for the Acoustic channel once it is ported from WebJack to webmodem
// (github.com/adrianpike/webmodem, see its docs/API.md "Using webmodem as a maquis channel").
//
// These run against a fake webmodem that implements the documented API. Until
// channels/acoustic.js is ported they're skipped; run them with
//   MAQUIS_ACOUSTIC_PORTED=1 npm test
// while porting, and delete the skip once they pass. (Node 18's `todo` would fail the run.)
const test = require('node:test');
const assert = require('node:assert');
const Acoustic = require('../src/channels/acoustic.js');
const { runChannelContract, settle } = require('./channel-contract');

const PENDING = process.env.MAQUIS_ACOUSTIC_PORTED === '1'
  ? {}
  : { skip: 'Acoustic still uses WebJack; set MAQUIS_ACOUSTIC_PORTED=1 to run' };

class FakeWebmodemError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

// Implements the webmodem Webmodem API (docs/API.md) with test controls.
class FakeWebmodem {
  constructor(options) {
    if (options.framing === 'ax25' && !/^[A-Z0-9]{1,6}(-\d{1,2})?$/i.test((options.ax25 || {}).source || '')) {
      throw new FakeWebmodemError('INVALID_CALLSIGN', 'Invalid callsign');
    }
    this.options = options;
    this.started = false;
    this.startCalls = 0;
    this.stopCalls = 0;
    this.sent = [];
    this.onPacket = null;
    this.onError = null;
    FakeWebmodem.instances.push(this);
  }
  start() {
    this.startCalls++;
    return new Promise((resolve, reject) => {
      this.resolveStart = () => { this.started = true; resolve(); };
      this.rejectStart = (err) => reject(err);
    });
  }
  async stop() { this.stopCalls++; this.started = false; }
  async send(payload) {
    if (!this.started) { throw new FakeWebmodemError('NOT_STARTED'); }
    this.sent.push(payload);
  }
  // test controls
  emitPacket(bytes) { if (this.started && this.onPacket) { this.onPacket(bytes, {}); } }
  emitError(code, message) { this.started = false; if (this.onError) { this.onError(new FakeWebmodemError(code, message)); } }
}
FakeWebmodem.instances = [];

const MODE_CONFIG = { callsign: 'N0CALL-7', framing: 'ax25' };
const makeAcoustic = (modeConfig = MODE_CONFIG) => {
  FakeWebmodem.instances = [];
  return new Acoustic(modeConfig, { createModem: (opts) => new FakeWebmodem(opts) });
};
const modem = () => FakeWebmodem.instances[FakeWebmodem.instances.length - 1];

runChannelContract('Acoustic (webmodem)', () => {
  const channel = makeAcoustic();
  return {
    channel,
    started: () => FakeWebmodem.instances.some((m) => m.startCalls > 0),
    succeed: () => modem().resolveStart(),
    fail: (msg) => modem().rejectStart(new FakeWebmodemError('PERMISSION_DENIED', msg)),
    drop: (msg) => modem().emitError('INPUT_LOST', msg),
    deliver: (bytes) => FakeWebmodem.instances.forEach((m) => m.emitPacket(bytes)),
    transmitted: () => FakeWebmodem.instances.flatMap((m) => m.sent),
    closed: () => FakeWebmodem.instances.every((m) => m.startCalls === 0 || m.stopCalls > 0),
  };
}, PENDING);

test('passes callsign and framing from modeConfig to webmodem', PENDING, async () => {
  const channel = makeAcoustic({ callsign: 'N0CALL-7', framing: 'hdlc' });
  channel.connect(() => {});
  await settle();
  assert.strictEqual(modem().options.framing, 'hdlc');
  assert.strictEqual(modem().options.ax25.source, 'N0CALL-7');
});

test('defaults to AX.25 framing', PENDING, async () => {
  const channel = makeAcoustic({ callsign: 'N0CALL' });
  channel.connect(() => {});
  await settle();
  assert.strictEqual(modem().options.framing, 'ax25');
});

test('an invalid callsign is reported through connect(cb), never thrown', PENDING, async () => {
  const calls = [];
  let channel;
  assert.doesNotThrow(() => { channel = makeAcoustic({ callsign: 'Spartacus-x7Qa', framing: 'ax25' }); });
  channel.connect((err) => calls.push(err));
  await settle();
  assert.strictEqual(calls.length, 1);
  assert.match(calls[0], /callsign/i);
});

test('transmit errors are logged, not thrown', PENDING, async () => {
  const channel = makeAcoustic();
  // Not connected: webmodem.send rejects with NOT_STARTED.
  assert.doesNotThrow(() => channel.transmit(Uint8Array.of(0, 1, 2)));
  await settle();
});

test('the AudioContext is only created on connect (user gesture)', PENDING, () => {
  makeAcoustic();
  assert.ok(FakeWebmodem.instances.every((m) => m.startCalls === 0));
});
