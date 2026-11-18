const Acoustic = require('../channels/acoustic.js');
const Websocket = require('../channels/websocket.js');

// Acoustic needs a user gesture before the browser will start an AudioContext,
// so it waits for the Connect button. Commbloc connects as soon as it's configured.
const DEFAULT_CHANNELS = {
  Acoustic: { Channel: Acoustic, autoConnect: false },
  Commbloc: { Channel: Websocket, autoConnect: true },
};
const FALLBACK_MODE = 'Acoustic';

// Owns the active transport channel. Swapping config tears down the old channel,
// and every callback is tagged with a generation so events from a channel (or
// connection attempt) that has since been replaced are dropped.
class ChannelManager {
  constructor({ onMessage, onStatus, channels = DEFAULT_CHANNELS } = {}) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.channels = channels;
    this.channel = null;
    this.generation = 0;
  }

  apply(config) {
    this._teardown();

    const spec = this.channels[config.mode] || this.channels[FALLBACK_MODE];
    const channel = new spec.Channel(config.modeConfig || {});
    const generation = this.generation;
    channel.onMessage = (data) => {
      if (generation === this.generation && typeof this.onMessage === 'function') {
        this.onMessage(data);
      }
    };
    this.channel = channel;

    if (spec.autoConnect) {
      this.connect();
    }
  }

  connect() {
    const channel = this.channel;
    if (!channel) { return; }
    const generation = this.generation;
    channel.connect((err) => {
      if (generation !== this.generation) { return; }
      this._status(err ? { connected: false, error: String(err) } : { connected: true, error: null });
    });
  }

  disconnect() {
    if (!this.channel) { return; }
    this.generation++;
    if (typeof this.channel.disconnect === 'function') {
      this.channel.disconnect();
    }
    this._status({ connected: false, error: null });
  }

  transmit(packet) {
    if (!this.channel) {
      throw new Error('No channel configured.');
    }
    this.channel.transmit(packet);
  }

  _teardown() {
    if (this.channel) {
      this.disconnect();
      this.channel.onMessage = null;
      this.channel = null;
    }
    this.generation++;
  }

  _status(status) {
    if (typeof this.onStatus === 'function') {
      this.onStatus(status);
    }
  }
}

ChannelManager.DEFAULT_CHANNELS = DEFAULT_CHANNELS;

module.exports = ChannelManager;
