import { beforeEach, describe, expect, it, vi } from 'vitest';

const choose = vi.fn();
vi.mock('../components/dialogs', () => ({ choose: (o: unknown) => choose(o), confirmDialog: vi.fn() }));

import { t } from '../../i18n/i18n';
import { makeConfirmResume } from './confirm-start';

// The one question after Stop (spec 0017): continue or start again. It replaces the start question, so it carries what that
// one carries, unless quiet mode drops the two safety questions; the choice is always asked.

beforeEach(() => { choose.mockReset(); });

describe('the question "continue or start again"', () => {
  it('carries the start question\'s safety lines and names what is left', async () => {
    choose.mockResolvedValue('continue');
    const r = await makeConfirmResume(() => false)('Walk “Lake” (3.0 km)?', '1.8 km');
    expect(r).toBe('continue');
    const o = choose.mock.calls[0]![0] as { paragraphs: string[]; buttons: { id: string; label: string }[] };
    expect(o.paragraphs).toEqual(['Walk “Lake” (3.0 km)?', t.start.sideRails, t.start.safetyKey]);
    expect(o.buttons.map(b => b.id)).toEqual(['continue', 'restart', 'cancel']);
    expect(o.buttons[0]!.label).toBe(t.start.resumeContinue('1.8 km'));
  });

  it('in quiet mode only the choice remains', async () => {
    choose.mockResolvedValue('restart');
    const r = await makeConfirmResume(() => true)('Walk?', '1.8 km');
    expect(r).toBe('restart');
    const o = choose.mock.calls[0]![0] as { paragraphs: string[] };
    expect(o.paragraphs).toEqual(['Walk?']);
  });

  it('Esc or Cancel is neither: nothing starts', async () => {
    choose.mockResolvedValue('cancel');
    expect(await makeConfirmResume(() => false)('Walk?', '1.8 km')).toBeNull();
  });
});
