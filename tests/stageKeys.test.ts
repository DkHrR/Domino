import { describe, expect, it } from 'vitest';
import { getStageKeyAction } from '../src/utils/stageKeys';

describe('getStageKeyAction', () => {
  it('toggles warning on w or W regardless of warningOpen or theatre state', () => {
    expect(getStageKeyAction('w', false, false)).toBe('toggle_warning');
    expect(getStageKeyAction('W', false, true)).toBe('toggle_warning');
    expect(getStageKeyAction('w', true, false)).toBe('toggle_warning');
    expect(getStageKeyAction('W', true, true)).toBe('toggle_warning');
  });

  it('closes warning on Escape when warningOpen is true, and exits when warningOpen is false', () => {
    expect(getStageKeyAction('Escape', true)).toBe('close_warning');
    expect(getStageKeyAction('Escape', false)).toBe('exit');
  });

  it('skips on s or S only when theatre is showing and warning is closed', () => {
    expect(getStageKeyAction('s', false, true)).toBe('skip');
    expect(getStageKeyAction('S', false, true)).toBe('skip');
    expect(getStageKeyAction('s', false, false)).toBeNull();
    expect(getStageKeyAction('S', true, true)).toBeNull();
  });

  it('returns null for unrelated keys', () => {
    expect(getStageKeyAction('Enter', false, true)).toBeNull();
    expect(getStageKeyAction(' ', true, false)).toBeNull();
    expect(getStageKeyAction('a', false, false)).toBeNull();
  });
});
