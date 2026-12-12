import { useEffect } from 'react';

const opticalSurfaces = '.optical-window, .spatial-manage-menu, .profile-popover, .command-dialog';

export function useOpticalRelighting() {
  useEffect(() => {
    let surface: HTMLElement | null = null;
    const clear = () => {
      surface?.removeAttribute('data-relit');
      surface = null;
    };
    const move = (event: PointerEvent) => {
      const next = event.pointerType === 'mouse' && event.target instanceof Element
        ? event.target.closest<HTMLElement>(opticalSurfaces) : null;
      if (surface !== next) clear();
      if (!next) return;
      surface = next;
      const bounds = next.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      next.style.setProperty('--reflection-x', `${(event.clientX - bounds.left) / bounds.width * 100}%`);
      next.style.setProperty('--reflection-y', `${(event.clientY - bounds.top) / bounds.height * 100}%`);
      next.setAttribute('data-relit', '');
    };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', clear);
    window.addEventListener('blur', clear);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', clear);
      window.removeEventListener('blur', clear);
      clear();
    };
  }, []);
}
