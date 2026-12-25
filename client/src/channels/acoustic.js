// Sends packets as audio, through webmodem (Bell 202 AFSK with AX.25 or HDLC framing).
// See docs/channels.md for the behavior every channel must have.

// Loaded lazily: webmodem is an ES module, which Node can't require() in the tests.
const defaultCreateModem = (options) => {
  const { Webmodem } = require('webmodem');
  return new Webmodem(options);
};

const messageOf = (err) => (err && err.message) || String(err);

class Acoustic {

  constructor(config, { createModem = defaultCreateModem } = {}) {
    this.config = config || {};
    this.createModem = createModem;
    this.modem = null;
  }

  // Must be called from a user gesture, or the browser won't start audio.
  connect(cb) {
    this.disconnect(); // never leave an earlier modem holding the microphone

    let modem;
    try {
      modem = this.createModem({
        framing: this.config.framing || 'ax25',
        ax25: { source: this.config.callsign },
      });
    } catch (err) { // bad callsign or options
      cb(messageOf(err));
      return;
    }
    this.modem = modem;

    // False once this modem has been disconnected or replaced.
    const current = () => this.modem === modem;

    modem.onPacket = (payload) => {
      if (current() && typeof(this.onMessage) === 'function') {
        this.onMessage(payload);
      }
    };
    modem.onError = (err) => {
      if (current()) { cb(messageOf(err)); }
    };
    modem.start().then(
      () => { if (current()) { cb(); } },
      (err) => { if (current()) { cb(messageOf(err)); } }
    );
  }

  disconnect() {
    const modem = this.modem;
    this.modem = null;
    if (modem) {
      modem.stop().catch((err) => console.error('Error stopping the modem', err));
    }
  }

  transmit(message) {
    if (!this.modem) {
      console.error('Acoustic channel is not connected; packet dropped.');
      return;
    }
    this.modem.send(message).catch((err) => console.error('Acoustic transmit failed', err));
  }
}

module.exports = Acoustic;
