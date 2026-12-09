import { describe, expect, it } from 'vitest';
import { nextConnState, type ConnState } from './conn-state';

// What the training view shows around the connection (display only): `fresh` (never connected, or the person ended it) shows
// nothing but the connect panel; `connected` shows everything; `lost` (the connection broke) keeps the route's bar and the cards
// and adds the connect panel under the alarm.

describe('nextConnState', () => {
  it('a connection that is up is connected, from every state', () => {
    for (const from of ['fresh', 'connected', 'lost'] as ConnState[]) expect(nextConnState(from, 'connect')).toBe('connected');
  });
  it('a connection that broke is lost; one the person ended is fresh', () => {
    expect(nextConnState('connected', 'lost')).toBe('lost');
    expect(nextConnState('connected', 'ended')).toBe('fresh');
  });
  it('the person acknowledging the alarm ends the lost state, and nothing else', () => {
    expect(nextConnState('lost', 'acknowledged')).toBe('fresh');
    expect(nextConnState('connected', 'acknowledged')).toBe('connected');
    expect(nextConnState('fresh', 'acknowledged')).toBe('fresh');
  });
  it('a second loss, or a disconnect that arrives while already lost or fresh, changes nothing for the worse', () => {
    expect(nextConnState('lost', 'lost')).toBe('lost');
    expect(nextConnState('lost', 'ended')).toBe('fresh');
    expect(nextConnState('fresh', 'lost')).toBe('lost');
    expect(nextConnState('fresh', 'ended')).toBe('fresh');
  });
});
