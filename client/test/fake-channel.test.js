// Keeps the FakeChannel used by channel-manager.test.js honest: it must behave like a real channel.
const { fakeChannelClass } = require('./helpers');
const { runChannelContract } = require('./channel-contract');

runChannelContract('FakeChannel', () => {
  const FakeChannel = fakeChannelClass();
  const channel = new FakeChannel({});
  return {
    channel,
    started: () => channel.connectCallbacks.length > 0,
    succeed: () => channel.finishConnect(),
    fail: (msg) => channel.finishConnect(msg),
    drop: (msg) => channel.finishConnect(msg),
    deliver: (bytes) => channel.receive(bytes),
    transmitted: () => channel.transmitted,
    closed: () => channel.disconnected,
  };
});
