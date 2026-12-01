import { describe, expect, it } from 'vitest';
import { keyboardOpen } from '@/components/installers/keyboard';

describe('on-screen keyboard detection', () => {
  it('needs both a text field and a much shorter page', () => {
    expect(keyboardOpen(true, 839, 527)).toBe(true);
    expect(keyboardOpen(true, 839, 839)).toBe(false); // Back closed the keyboard; the field keeps focus.
    expect(keyboardOpen(false, 839, 527)).toBe(false); // Split screen, not typing.
    expect(keyboardOpen(true, 839, 783)).toBe(false); // Browser toolbar.
  });
});
