class Websocket {

  constructor(config) {
    this.config = config;
    this.connected = false;
  }

  // `cb(err)` is called with no argument once the socket opens, and with an
  // error string if it fails to open or later drops. It is called at most once
  // per failure, so an error followed by the resulting close only reports once.
  connect(cb) {
    let failed = false;
    const current = () => socket && socket === this.socket;
    const fail = (message) => {
      if (!current()) { return; } // events from a socket we've already disconnected
      this.connected = false;
      if (!failed) {
        failed = true;
        cb(message);
      }
    };

    let socket;
    try {
      socket = new WebSocket(`ws://${this.config.url}`);
      socket.binaryType = 'arraybuffer';
    } catch(e) {
      cb('Unable to initialize websocket.');
      return;
    }
    this.socket = socket;

    socket.addEventListener('message', (evt) => {
      if (current() && typeof(this.onMessage) === 'function') {
        this.onMessage(evt.data);
      }
    });

    socket.addEventListener('error', (err) => {
      console.log('Error connecting to websocket', err);
      fail(this.connected ? 'Connection lost.' : 'Unable to connect.');
    });

    socket.addEventListener('open', () => {
      if (!current()) { return; }
      this.connected = true;
      cb();
    });

    socket.addEventListener('close', () => {
      fail('Connection closed.');
    });
  }

  disconnect() {
    this.connected = false;
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  transmit(message) {
    try {
      this.socket.send(message);
    } catch (err) {
      console.error(err);
    }
  }
}

module.exports = Websocket;
