# Channels

A channel is a transport that moves maquis packets: WebSocket to a commbloc backend, or
audio through the speaker and microphone (Acoustic). `ChannelManager`
(`src/lib/ChannelManager.js`) owns the active channel. The rest of the app never talks to a
channel directly.

The behavior below is enforced by a shared test suite, `test/channel-contract.js`. Every
channel runs it:

| Channel | Test file | Status |
|---|---|---|
| Websocket (Commbloc mode) | `test/websocket.test.js` | passing |
| `FakeChannel` (stand-in used by the `ChannelManager` tests) | `test/fake-channel.test.js` | passing |
| Acoustic (webmodem) | `test/acoustic.test.js` | pending the port from WebJack. Run with `MAQUIS_ACOUSTIC_PORTED=1 npm test` |

## Interface

```js
class SomeChannel {
  constructor(modeConfig)  // must not open the transport
  connect(cb)              // open the transport
  disconnect()             // release it
  transmit(bytes)          // send one packet (Uint8Array)
  onMessage                // property, set by ChannelManager: (bytes) => void
}
```

### `constructor(modeConfig)`

`modeConfig` is `config.modeConfig` from the settings screen. The constructor must not open
sockets, start audio or request permissions. If the config is bad, report the problem from
`connect(cb)`. Don't throw.

### `connect(cb)`

Opens the transport.

- Call `cb()` with no argument once the transport is ready to send and receive.
- Call `cb(message)` with a non-empty, human-readable string if opening fails. Call it once
  per failure, even when the transport reports several events: a WebSocket fires both
  `error` and `close`, for example.
- If a working connection is lost later, call `cb(message)` again.
  `ChannelManager` shows the message next to the Connect button and marks the channel
  disconnected.

Whether a channel connects as soon as it's configured is set in `ChannelManager`, not in
the channel:

| Mode | Channel | `autoConnect` | Why |
|---|---|---|---|
| Commbloc | `channels/websocket.js` | `true` | Nothing to ask the user for. |
| Acoustic | `channels/acoustic.js` | `false` | Browsers only start audio after a user gesture, so `connect()` must come from the Connect button. |

### `disconnect()`

Releases the transport. It must:

- close sockets, stop microphone tracks, and close AudioContexts the channel created;
- stop calling `onMessage` straight away, including for events from the old transport that
  were already in flight;
- not report the disconnect as an error through the old `connect` callback;
- be safe to call twice, or before `connect()`;
- leave the channel able to `connect()` again.

`ChannelManager` also ignores events from replaced channels, but channels can't rely on
that. The contract tests check that each channel handles this itself.

### `transmit(bytes)`

Hands one packet to the transport, with the bytes unchanged. It must not throw. Log
transport errors instead. The UI has already shown the message as sent, and send failures
that matter (like a missing encryption key) are caught earlier, in `MaquisPacket.encode`.

### `onMessage(bytes)`

Called once per received packet with exactly the bytes that were transmitted, as a
`Uint8Array` or `ArrayBuffer`. A channel must:

- **keep packet boundaries.** `MaquisPacket.decode` reads the first byte as the packet type
  (`0x00` message, `0x01` ack, `0x02` AES-GCM wrapped), so a packet split in two, two packets
  merged, or framing bytes leaking in would all break decoding;
- **drop corrupt packets.** Don't deliver damaged bytes. Maquis has no integrity check on
  plaintext packets;
- **carry packets of at least 2048 bytes.** The largest packet today (an encrypted
  1000-character message) is 1067 bytes.

## Acoustic channel and webmodem

The Acoustic channel currently uses WebJack: 300 baud, 1200/2400 Hz, raw bytes, no framing,
which Direwolf can't decode reliably. It's being replaced by
[webmodem](https://github.com/adrianpike/webmodem), which speaks standard 1200-baud AX.25
(Bell 202), so commbloc's Direwolf/TNC links can carry maquis traffic directly.

Webmodem's API contract and the adapter mapping are in webmodem's `docs/API.md`, under
"Using webmodem as a maquis channel". In short:

| Channel | Webmodem |
|---|---|
| `new Acoustic(modeConfig, { createModem })` | `createModem` defaults to `(opts) => new Webmodem(opts)`. Tests inject a fake. |
| `connect(cb)` | `start()`: resolve → `cb()`, reject → `cb(err.message)`, `onError(err)` → `cb(err.message)` |
| `disconnect()` | `stop()` |
| `transmit(bytes)` | `send(bytes)`, errors logged |
| `onMessage` | from `onPacket(payload)` |

New Acoustic settings (the settings screen doesn't have them yet):

| `modeConfig` key | Default | Meaning |
|---|---|---|
| `callsign` | none (required for AX.25) | Station callsign, e.g. `N0CALL-7`. Separate from the maquis station ID (`sid`), which isn't a valid callsign. |
| `framing` | `'ax25'` | `'ax25'` interoperates with Direwolf and TNCs. `'hdlc'` is raw frames for webmodem-to-webmodem links only. |

**Legal:** on amateur frequencies, AX.25 frames carry your callsign and, in most
jurisdictions, the payload must not be encrypted. Maquis's symmetric crypto mode produces
encrypted payloads. Check your local rules.
