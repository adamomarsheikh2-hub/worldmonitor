import { useEffect, useState } from 'react';

/**
 * Live HH:MM:SS Gulf Standard Time (UTC+4, Asia/Dubai) clock, updating every
 * second. The zone is explicit: without it the browser's local time was shown
 * under the "GST" label.
 */
export function useClock(): string {
  const [clock, setClock] = useState('');
  useEffect(() => {
    const tick = () => {
      setClock(
        new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'Asia/Dubai',
        }) + ' GST',
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return clock;
}
