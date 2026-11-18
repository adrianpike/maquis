const protobuf = require('protobufjs');

var MaquisMessage = new protobuf.Type("MaquisMessage");
MaquisMessage.add(new protobuf.Field("body", 1, "string"));
MaquisMessage.add(new protobuf.Field("sid", 2, "string"));
MaquisMessage.add(new protobuf.Field("ts", 3, "double"));
MaquisMessage.add(new protobuf.Field("sig", 4, "string"));
MaquisMessage.add(new protobuf.Field("requestAck", 5, "bool"));

var AckProto = new protobuf.Type('MaquisAck');
AckProto.add(new protobuf.Field('msgHash', 1, 'string'));
AckProto.add(new protobuf.Field('ackerId', 2, 'string'));
AckProto.add(new protobuf.Field("ts", 3, "double"));

var GcmMessage = new protobuf.Type("MaquisGCMMessage");
GcmMessage.add(new protobuf.Field("ciphertext", 1, "bytes"));
GcmMessage.add(new protobuf.Field("iv", 2, "bytes"));

class MissingKeyError extends Error {
  constructor(message = 'Encryption is enabled but no symmetric key is configured.') {
    super(message);
    this.name = 'MissingKeyError';
  }
}

class InvalidKeyError extends Error {
  constructor(message = 'The symmetric key is not a valid base64-encoded AES key.') {
    super(message);
    this.name = 'InvalidKeyError';
  }
}

class DecryptError extends Error {
  constructor(message = 'Received an encrypted message that could not be decrypted with the configured key.') {
    super(message);
    this.name = 'DecryptError';
  }
}

async function importSymmetricKey(symmetricKey, usages) {
  if (!symmetricKey) {
    throw new MissingKeyError();
  }

  let bytes;
  try {
    let raw = atob(symmetricKey.trim());
    bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      bytes[i] = raw.charCodeAt(i);
    }
  } catch(e) {
    throw new InvalidKeyError();
  }

  try {
    return await globalThis.crypto.subtle.importKey("raw", bytes, "AES-GCM", false, usages);
  } catch(e) {
    throw new InvalidKeyError();
  }
}

class MaquisPacket {
  static async encode(message, options) {
    let versionAndType = 0x00;

    var msg = MaquisMessage.create(message);
    let protoBufArr = MaquisMessage.encode(msg).finish();

    let packetBuf = new Uint8Array(protoBufArr.byteLength + 1);
    packetBuf[0] = versionAndType;
    packetBuf.set(protoBufArr, 1);
    
    if (options.cryptoMode && options.cryptoMode != 'none') {
      let key = await importSymmetricKey(options.symmetricKey, ["encrypt"]);
    
      let iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
      let value = await globalThis.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        packetBuf
      );

      let encryptedProtoBufArr = GcmMessage.encode({
        ciphertext: new Uint8Array(value),
        iv: iv
      }).finish();
      let encryptedPacketBuf = new Uint8Array(encryptedProtoBufArr.byteLength + 1);
      encryptedPacketBuf[0] = 0x02;
      encryptedPacketBuf.set(encryptedProtoBufArr, 1);

      return encryptedPacketBuf;
    } else {
      return packetBuf;
    }
  }

  static encodeAck(message) {
    let version = 0x01; // TODO: make this a nibble, first nibble is version, second is message type

    var msg = AckProto.create(message);
    let protoBufArr = AckProto.encode(msg).finish();
    
    let packetBuf = new Uint8Array(protoBufArr.byteLength + 1);
    packetBuf[0] = 0x01;
    packetBuf.set(protoBufArr, 1);

    return packetBuf;
  }

  static async decode(packet, options) {
    let packetBuf = new Uint8Array(packet);
    if (packetBuf[0] == 0x00) {
      let message = MaquisMessage.decode(packetBuf.slice(1));
      message.encrypted = false;
      return message;
    } else if (packetBuf[0] == 0x01) {
      let ack = AckProto.decode(packetBuf.slice(1));
      ack.encrypted = false;
      return ack;
    } else if (packetBuf[0] == 0x02) {
      // It's a wrapped symmetric crypto packet - the inner one can be either an ack or a message, so we'll decrypt & then re-decode
      var protobufPacket = GcmMessage.decode(packetBuf.slice(1));

      let key = await importSymmetricKey(options.symmetricKey, ["decrypt"]);

      let value;
      try {
        value = await globalThis.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: protobufPacket.iv },
          key,
          protobufPacket.ciphertext
        );
      } catch(e) {
        throw new DecryptError();
      }
      let inner = await this.decode(value, options);
      if (inner) { inner.encrypted = true; }
      return inner;
    } else {
      console.error('Unknown message type: ', packetBuf[0]);
      // throw new Error('Unknown message type, ignoring', packetBuf[0]);
    }
  }
}

MaquisPacket.MissingKeyError = MissingKeyError;
MaquisPacket.InvalidKeyError = InvalidKeyError;
MaquisPacket.DecryptError = DecryptError;

module.exports = MaquisPacket;
