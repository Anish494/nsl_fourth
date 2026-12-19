import { useCallback, useEffect, useRef, useState } from 'react';

// Private sentence review: a queue of recognized sentences, a countdown on the first one,
// and Accept now / Edit / Reject. Countdown 0 means manual accept only.
export function useSentenceReview({ countdown, onAccept }) {
  const [queue, setQueue] = useState([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [remaining, setRemaining] = useState(countdown);
  const accepted = useRef(onAccept);
  accepted.current = onAccept;
  const head = queue[0];
  const auto = countdown > 0;

  useEffect(() => { setRemaining(countdown); setEditing(false); }, [head?.id, countdown]);

  useEffect(() => {
    if (!head || editing || !auto) return undefined;
    const t = setInterval(() => setRemaining((r) => Math.max(0, +(r - 0.1).toFixed(1))), 100);
    return () => clearInterval(t);
  }, [head?.id, editing, auto]);

  const shift = () => setQueue((q) => q.slice(1));
  const acceptNow = useCallback(() => {
    if (!head) return;
    accepted.current({ text: head.text, confidence: head.confidence, edited: false });
    shift();
  }, [head]);

  useEffect(() => { if (head && auto && !editing && remaining <= 0) acceptNow(); }, [remaining]); // eslint-disable-line

  return {
    head, pending: Math.max(0, queue.length - 1), remaining, editing, draft, auto,
    progress: auto && countdown ? remaining / countdown : 1,
    push: useCallback((s) => setQueue((q) => [...q, { id: `${Date.now()}-${Math.random()}`, ...s }]), []),
    setDraft,
    acceptNow,
    startEdit: () => { setDraft(head.text); setEditing(true); },
    saveEdit: () => {
      const text = draft.trim();
      if (!text) return;
      accepted.current({ text, confidence: head.confidence, edited: true });
      shift();
    },
    cancelEdit: () => setEditing(false),
    reject: () => { shift(); },
  };
}
