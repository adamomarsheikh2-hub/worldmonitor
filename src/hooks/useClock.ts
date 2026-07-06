import { useEffect, useState } from 'react';

/** Live HH:MM:SS GST clock, updating every second. */
export function useClock(): string {
  const [clock, setClock] = useState('');
  useEffect(() => {
    const tick = () => {
      setClock(
        new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }) + ' GST',
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return clock;
}
