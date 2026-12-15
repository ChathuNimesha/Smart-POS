import { useEffect, useState } from 'react';

const listeners = new Set();

export const toast = {
  success: (message) => listeners.forEach((fn) => fn({ id: Date.now() + Math.random(), kind: 'ok', message })),
  error: (message) => listeners.forEach((fn) => fn({ id: Date.now() + Math.random(), kind: 'err', message })),
  info: (message) => listeners.forEach((fn) => fn({ id: Date.now() + Math.random(), kind: 'info', message })),
};

export function ToastContainer() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const handler = (item) => {
      setItems((prev) => [...prev.slice(-3), item]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== item.id));
      }, 3600);
    };
    listeners.add(handler);
    return () => listeners.delete(handler);
  }, []);

  if (!items.length) return null;

  return (
    <div className="toast-stack" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span className="toast-dot" />
          <span>{t.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
