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
    if (!view) return;
    // Pinch zoom also shrinks the visual viewport, so compare at scale 1.
    const height = () => view.height * view.scale;
    let width = window.innerWidth, tallest = height();
    const update = () => {
      if (window.innerWidth !== width) { width = window.innerWidth; tallest = 0; }
      tallest = Math.max(tallest, height());
      setOpen(keyboardOpen(editing(), tallest, height()));
    };
    view.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      view.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return open;
}
