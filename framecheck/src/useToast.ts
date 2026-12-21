import { useEffect, useState } from 'react';

export function useToast(durationMs = 4500) {
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs]);

  return { message, setMessage };
}
