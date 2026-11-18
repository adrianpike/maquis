import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardSubtitle, IonCardTitle, IonText, IonIcon } from '@ionic/react';
import { arrowUpCircleOutline, arrowDownCircleOutline, checkmarkCircleOutline, helpCircleOutline, lockClosedOutline, lockOpenOutline } from 'ionicons/icons';

import {h, render, Component, createRef} from 'preact';

class Message extends Component {
  render(msg) {


  }
}

class Timestamp extends Component {
  render({ts}) {
    return <div>{ts}</div>
  }
}

class MessageLog extends Component {
  render({messages, onRetransmit}) {
    console.log(messages);

    return <div id="messageLog">
      { messages.slice(0).reverse().map(function(msg) {

      let directionIcon;
      let ackStatusIcon = '';
      if (msg.direction === 'outgoing') {
        if (msg.requestAck) {
          if (msg.acked) {
            ackStatusIcon = checkmarkCircleOutline;
          } else {
            ackStatusIcon = helpCircleOutline;
          }
        }  
        directionIcon = arrowUpCircleOutline;
      } else {
        directionIcon = arrowDownCircleOutline;
      }

       return <IonCard>
        <IonCardHeader>
          <IonCardTitle>
            {msg.sid}
            <IonIcon icon={directionIcon}></IonIcon>
            <IonIcon icon={ackStatusIcon}></IonIcon>
            <IonIcon
              icon={msg.encrypted ? lockClosedOutline : lockOpenOutline}
              color={msg.encrypted ? 'success' : 'medium'}
              title={msg.encrypted ? 'Encrypted' : 'Not encrypted'}
              aria-label={msg.encrypted ? 'Encrypted' : 'Not encrypted'}
            ></IonIcon>
          </IonCardTitle>

          <IonCardSubtitle>
            <Timestamp ts={msg.ts} label="Timestamp" />
            <Timestamp ts={msg.receivedAt} label="Received At"/>
          </IonCardSubtitle>
        </IonCardHeader>
        <IonCardContent>
          {msg.error
            ? <IonText color="danger"><p>{msg.error}</p></IonText>
            : <IonText color="primary"><h1>{msg.body}</h1></IonText>
          }
        </IonCardContent>
        {!msg.error &&
        <IonButton
          onClick={() => {
            onRetransmit(msg.body)
          }}
        >Retransmit</IonButton>}
       </IonCard>

      }) }
    </div>
  }
}

export default MessageLog;
