import {h, render, Component, createRef} from 'preact';
import 'normalize.css';
import './style.css';

import '@ionic/react/css/core.css';
import { setupIonicReact } from '@ionic/react';

import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';

setupIonicReact();

import { IonApp } from '@ionic/react';
import { IonButton, IonIcon } from '@ionic/react';
import { cog } from 'ionicons/icons';


import {Sha256} from '@aws-crypto/sha256-js';

const MaquisPacket = require('./maquis-packet.js');

const ChannelManager = require('./lib/ChannelManager.js');

import MessageComposer from './components/MessageComposer';
import MessageLog from './components/MessageLog';
import ChannelStatus from './components/ChannelStatus';
import { RandomPrintableString } from './utils/crypto';
import MaquisConfig from './components/MaquisConfig';

const DEFAULT_CONFIG = {
  mode: 'Acoustic',
  modeConfig: {
    callsign: '', // For Acoustic; required for AX.25
    framing: 'ax25', // For Acoustic: { ax25, hdlc }
    retransmit: 1,
    url: document.location.hostname // For websocket, need to split out default configs
  },
  showRaw: true,
  symmetricKey: undefined,
  requestAck: false,
  sid: 'Spartacus-' + RandomPrintableString(4),
  cryptoMode: 'none' // { none, sign, full (but we need a given pubkey to target) } // todo: use signal protocol if we have enough bandwidth? counter, would it be smarter to just tunnel IP and enable signal natively
};

class MaquisBase extends Component {
  constructor() {
    super();
    
    let persistentConfig;
    try {
      persistentConfig = JSON.parse(window.localStorage.getItem('config'));
    } catch(e) {
      persistentConfig = {};
    }

    this.state = { // This is the default and initial state :)
      config: Object.assign({}, DEFAULT_CONFIG, persistentConfig),
      messages: [],
      configVisible: false,
      connected: false,
      connectionError: null,
      sendError: null
    }

    this.channels = new ChannelManager({
      onMessage: this.onMessage.bind(this),
      onStatus: ({ connected, error }) => {
        this.setState({ connected: connected, connectionError: error });
      }
    });
  }

  componentDidMount() {
    this.channels.apply(this.state.config);
  }

  componentWillUnmount() {
    this.channels.disconnect();
  }

  // Merge, persist and apply in one step, so the channel is always built from the
  // config being saved rather than whatever this.state held before setState lands.
  updateConfig(newConfig) {
    const config = Object.assign({}, this.state.config, newConfig);
    this.setState({ config: config, configVisible: false });
    try {
      window.localStorage.setItem('config', JSON.stringify(config));
    } catch(e) {
      console.error('Unable to persist config', e);
    }
    this.channels.apply(config);
  }
  
  async onMessage(rawPacket) {
    try {
      let packet = await MaquisPacket.decode(rawPacket, {symmetricKey: this.state.config.symmetricKey });
      if (packet) {
        if (packet.requestAck && packet.requestAck == true) {
          // TODO: when there's encryption, i should only ack things i can decrypt
          let hash = new Sha256();
          hash.update(rawPacket);
          
          hash.digest().then((digest) => {
            let ackPacket = {
              msgHash: new TextDecoder().decode(digest),
              ackerId: this.state.config.sid,
              ts: new Date().getTime(),
            }
            const encodedPacket = MaquisPacket.encodeAck(ackPacket);
            this.channels.transmit(encodedPacket);
          });
        }
        
        if (packet.ackerId) {
          let newMessages = this.state.messages.map((message) => {
            if (message.direction === 'outgoing' && message.digest == packet.msgHash) {
              message.acked = true;
            }
            return message;
          });
          this.setState({ messages: newMessages });
        } else {
          let message = Object.assign({}, packet);
          message.acked = false;
          message.direction = 'incoming'; // Don't like this, maybe an enum?
          this.setState({ messages: this.state.messages.concat([message]) });
        }
      }
    } catch(e) {
      console.error(e);
      if (e instanceof MaquisPacket.MissingKeyError || e instanceof MaquisPacket.InvalidKeyError || e instanceof MaquisPacket.DecryptError) {
        this.setState({ messages: this.state.messages.concat([{
          direction: 'incoming',
          encrypted: true,
          error: e.message,
          receivedAt: new Date().getTime()
        }]) });
      }
    }
  }
  
  async sendMessage(messageBody) {
    let packet = {
      body: messageBody,
      sid: this.state.config.sid,
      ts: new Date().getTime(),
      sig: '', // TODO
      requestAck: this.state.config.requestAck,
      type: 'message' // can also be [ack,coords]
    }
    let encodedPacket;
    try {
      encodedPacket = await MaquisPacket.encode(packet, {symmetricKey: this.state.config.symmetricKey, cryptoMode: this.state.config.cryptoMode });
      this.channels.transmit(encodedPacket);
    } catch(e) {
      console.error(e);
      this.setState({ sendError: 'Message not sent: ' + e.message });
      return;
    }
    this.setState({ sendError: null });
    
    let message = Object.assign({}, packet);
    message.encrypted = encodedPacket[0] === 0x02;
    message.acked = false;
    message.direction = 'outgoing'; // Don't like this
    let hash = new Sha256();
    hash.update(encodedPacket);
    hash.digest().then((digest) => {
      message.digest = new TextDecoder().decode(digest),
      this.setState({ messages: this.state.messages.concat([message]) });
    });
  }
  
  render() {
    return (<IonApp>
      <ion-header>
        <ion-toolbar>
          <ion-title> 
            maquis
          </ion-title>
          <ion-buttons slot="secondary">
            <IonButton onClick={() => {
              let newConfig = !this.state.configVisible;
              this.setState({ configVisible: newConfig });
            }} fill="">
            <IonIcon slot="icon-only" icon={cog}></IonIcon>
          </IonButton>
          <ChannelStatus
            connected={this.state.connected}
            error={this.state.connectionError}
            onConnect={() => this.channels.connect()}
            onDisconnect={() => this.channels.disconnect()}
          />
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding">
      <div id="maquis">
      {this.state.configVisible &&
        <MaquisConfig config={this.state.config} onSubmit={(newConfig) => {
          this.updateConfig(newConfig);
        }} />}
        {this.state.sendError &&
          <div id="sendError">{this.state.sendError}</div>
        }
        {this.state.connected ?
          <MessageComposer onSubmit={(body) => {
            this.sendMessage(body);
          }} />
          : <div id="disconnectionWarning">{this.state.config.mode} Backend <strong>not connected</strong>.</div>
        }
        <MessageLog messages={this.state.messages} onRetransmit={this.sendMessage.bind(this)} />
        </div>
        
        </ion-content>
        </IonApp>)
        
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').then(registration => {
      console.log('SW registered: ', registration);
    }).catch(registrationError => {
      console.log('SW registration failed: ', registrationError);
    });
  });
}

render((
  <MaquisBase />
), document.body);
