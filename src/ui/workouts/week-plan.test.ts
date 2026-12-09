import { describe, expect, it } from 'vitest';
import { todayPlanState } from './week-plan';

describe('todayPlanState: today\'s suggestion in the training view', () => {
  const free = { suggested: true, freeTraining: true, beltMayRun: false, programRunning: false };

  it('shows only in free training, and only when the plan has a suggestion that still exists', () => {
    expect(todayPlanState(free).shown).toBe(true);
    expect(todayPlanState({ ...free, freeTraining: false }).shown).toBe(false);
    expect(todayPlanState({ ...free, suggested: false }).shown).toBe(false);
  });

  it('its button can be pressed while nothing runs', () => {
    expect(todayPlanState(free).enabled).toBe(true);
  });

  it('its button waits while the belt may run: pressing it would choose another walk under a person who is walking', () => {
    expect(todayPlanState({ ...free, beltMayRun: true }).enabled).toBe(false);
  });

  it('its button waits while a program runs, and it is not enabled by a belt that stands still', () => {
    expect(todayPlanState({ ...free, programRunning: true }).enabled).toBe(false);
    expect(todayPlanState({ ...free, programRunning: true, beltMayRun: false }).enabled).toBe(false);
  });
});
