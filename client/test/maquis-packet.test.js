const test = require('node:test');
const assert = require('node:assert');
const { generateKey } = require('./helpers');
const MaquisPacket = require('../src/maquis-packet.js');

const message = () => ({ body: 'hello', sid: 'Spartacus-abcd', ts: 1700000000000, sig: '', requestAck: true });

test('plaintext message round-trips and is marked unencrypted', async () => {
  const encoded = await MaquisPacket.encode(message(), { cryptoMode: 'none' });
  assert.strictEqual(encoded[0], 0x00);
  const decoded = await MaquisPacket.decode(encoded, {});
  assert.strictEqual(decoded.body, 'hello');
  assert.strictEqual(decoded.encrypted, false);
});

test('symmetric message round-trips and is marked encrypted', async () => {
  const symmetricKey = await generateKey();
  const encoded = await MaquisPacket.encode(message(), { cryptoMode: 'symmetric', symmetricKey });
  assert.strictEqual(encoded[0], 0x02);
  const decoded = await MaquisPacket.decode(encoded, { symmetricKey });
  assert.strictEqual(decoded.body, 'hello');
  assert.strictEqual(decoded.sid, 'Spartacus-abcd');
  assert.strictEqual(decoded.encrypted, true);
});

test('ack round-trips', async () => {
  const encoded = MaquisPacket.encodeAck({ msgHash: 'abc', ackerId: 'Spartacus-efgh', ts: 1 });
  const decoded = await MaquisPacket.decode(encoded, {});
  assert.strictEqual(decoded.ackerId, 'Spartacus-efgh');
  assert.strictEqual(decoded.msgHash, 'abc');
});

test('encoding in symmetric mode without a key fails with MissingKeyError', async () => {
  for (const symmetricKey of [undefined, null, '']) {
    await assert.rejects(
      MaquisPacket.encode(message(), { cryptoMode: 'symmetric', symmetricKey }),
      MaquisPacket.MissingKeyError
    );
  }
});

test('encoding with a malformed key fails with InvalidKeyError', async () => {
  for (const symmetricKey of ['not base64 !!!', btoa('too short')]) {
    await assert.rejects(
      MaquisPacket.encode(message(), { cryptoMode: 'symmetric', symmetricKey }),
      MaquisPacket.InvalidKeyError
    );
  }
});

test('decoding an encrypted packet without a key fails with MissingKeyError', async () => {
  const encoded = await MaquisPacket.encode(message(), { cryptoMode: 'symmetric', symmetricKey: await generateKey() });
  await assert.rejects(MaquisPacket.decode(encoded, {}), MaquisPacket.MissingKeyError);
});

test('decoding with the wrong key fails with DecryptError', async () => {
  const encoded = await MaquisPacket.encode(message(), { cryptoMode: 'symmetric', symmetricKey: await generateKey() });
  await assert.rejects(MaquisPacket.decode(encoded, { symmetricKey: await generateKey() }), MaquisPacket.DecryptError);
});
