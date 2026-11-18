import {h, Component} from 'preact';

class ChannelStatus extends Component {
  render({ connected, error, onConnect, onDisconnect }) {
    return <div id="channelStatus">
      {connected
        ? <input type="button" value="Disconnect" onClick={() => onDisconnect()} />
        : <input type="button" value="Connect" onClick={() => onConnect()} />
      }
      {error && <span class="connectionError">{error}</span>}
    </div>
  }
}

export default ChannelStatus;
