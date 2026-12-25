import {h, render, Component, createRef} from 'preact';
import {IonItem, IonInput, IonSelect, IonSelectOption } from '@ionic/react';

class AcousticConfig extends Component {
  render({config, setState}) {
    return <div>
      <IonItem>
        <IonInput label="Callsign" type="text" name="callsign" placeholder="N0CALL-7" value={config.callsign}
          onIonInput={(e) => {
            setState({ callsign: e.target.value.trim() });
          }}
        />
      </IonItem>
      <IonItem>
        <IonSelect label="Framing" name="framing" value={config.framing || 'ax25'} onIonChange={(e) => {
          setState({ framing: e.target.value });
        }}>
          <IonSelectOption value="ax25">AX.25 (Direwolf, TNCs)</IonSelectOption>
          <IonSelectOption value="hdlc">Raw HDLC (maquis to maquis only)</IonSelectOption>
        </IonSelect>
      </IonItem>
    </div>
  }
}

class WebsocketConfig extends Component {
  render({config, setState}) {
    return <IonItem>
      <IonInput label="Websocket URL" type="text" name="url" value={config.url}
              onIonInput={(e) => {
                setState({ url: e.target.value });
              }}
            />
    </IonItem>
  }
}

class ModeConfig extends Component {
  render({mode, config = {}, setState}) {
    // Merge, so editing one field doesn't drop the others.
    const update = (change) => setState({ modeConfig: Object.assign({}, config, change) });
    switch(mode) {
      case 'Commbloc':
        return <WebsocketConfig config={config} setState={update} />
        break;
      case 'Acoustic':
        return <AcousticConfig config={config} setState={update} />
        break;
    }

  }
}

export default ModeConfig;
