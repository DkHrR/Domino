export type StageKeyAction = 'toggle_warning' | 'close_warning' | 'exit' | 'skip';

/**
 * Maps Stage Mode keyboard input to an action:
 * - "w" / "W": toggles the SIM signal warning overlay
 * - "Escape": closes the warning if open, otherwise exits Stage Mode
 * - "s" / "S": skips the theatre animation only when the theatre is showing
 * - anything else: null
 */
export function getStageKeyAction(
  key: string,
  warningOpen: boolean,
  isTheatreShowing = false
): StageKeyAction | null {
  if (key === 'w' || key === 'W') {
    return 'toggle_warning';
  }
  if (key === 'Escape') {
    return warningOpen ? 'close_warning' : 'exit';
  }
  if ((key === 's' || key === 'S') && !warningOpen && isTheatreShowing) {
    return 'skip';
  }
  return null;
}
