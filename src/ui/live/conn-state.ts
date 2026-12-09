// What the training view shows around the connection, as one word on <html data-conn> that training-layout.css reads:
//   fresh      never connected, or the person ended the connection: nothing but the connect panel on the stage (the module is hidden)
//   connected  everything
//   lost       the connection broke: the route's bar and the cards stay as they were, the connect panel is added under the alarm
// Display only: it follows what connection.ts already knows and never sends anything. Pure, no DOM.

export type ConnState = 'fresh' | 'connected' | 'lost';
export type ConnEvent = 'connect' | 'lost' | 'ended' | 'acknowledged';

export function nextConnState(from: ConnState, event: ConnEvent): ConnState {
  switch (event) {
    case 'connect': return 'connected';
    case 'lost': return 'lost';
    case 'ended': return 'fresh';
    case 'acknowledged': return from === 'lost' ? 'fresh' : from;
  }
}
