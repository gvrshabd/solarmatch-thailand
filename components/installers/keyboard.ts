'use client';

import { useEffect, useState } from 'react';

/** An on-screen keyboard takes far more than a browser toolbar does when it hides or shows. */
const keyboardMinimum = 150;

/**
 * Focus alone is not enough: Android’s Back closes the keyboard and leaves the field focused,
 * and a desktop browser or hardware keyboard never covers anything.
 */
export function keyboardOpen(editing: boolean, tallest: number, visible: number) {
  return editing && tallest - visible > keyboardMinimum;
}

function editing() {
  return !!document.activeElement?.matches('textarea,input:not([type=checkbox],[type=radio],[type=button],[type=submit]),[contenteditable=true]');
}

/** True while the on-screen keyboard covers part of the page (Android resizes the page; iOS only the visual viewport). */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const view = window.visualViewport;
    // Pinch zoom also shrinks the visual viewport, so compare at scale 1.
    const height = () => view ? view.height * view.scale : window.innerHeight;
    let width = window.innerWidth, tallest = height();
    const update = () => {
      // The Android shell knows the actual IME inset, including when the page
      // mounts with it open. A resized split window is not a keyboard.
      const native = document.documentElement.dataset.nativeKeyboard;
      if (native === 'open' || native === 'closed') { setOpen(native === 'open'); return; }
      if (window.innerWidth !== width) { width = window.innerWidth; tallest = 0; }
      tallest = Math.max(tallest, height());
      setOpen(keyboardOpen(editing(), tallest, height()));
    };
    update();
    view?.addEventListener('resize', update);
    window.addEventListener('installer-keyboard-change', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      view?.removeEventListener('resize', update);
      window.removeEventListener('installer-keyboard-change', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return open;
}
