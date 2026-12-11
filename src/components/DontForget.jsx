import { useEffect, useRef, useState } from 'react';
import { countInPeriod, stillToDo } from '../lib/activities';

// A small, quiet card on Today: the activities that haven't reached their
// target yet this week/month. Just names — tap one when you've done it. It
// counts, and once the target is reached the activity slips away until the
// next week/month. After a tap, a faint "undo" shows for a few seconds.
export default function DontForget({ activities, logActivity, unlogActivity }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const now = new Date();
  const remaining = stillToDo(activities, now);
  if (remaining.length === 0 && !toast) return null;

  function tap(a) {
    logActivity(a.id);
    setToast({ id: a.id, name: a.name });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 8000);
  }
  function undo() {
    unlogActivity(toast.id);
    setToast(null);
  }

  const month = remaining.filter((a) => a.per === 'month');
  const week = remaining.filter((a) => a.per === 'week');
  const both = month.length > 0 && week.length > 0;
  const title = both ? "Don't forget" : week.length > 0 ? "Don't forget this week" : month.length > 0 ? "Don't forget this month" : "Don't forget";

  const renderItems = (list) =>
    list.map((a) => (
      <button
        key={a.id}
        className="dont-forget-item"
        title={`${countInPeriod(a, now)} of ${a.target} this ${a.per}`}
        onClick={() => tap(a)}
      >
        <span className="dont-forget-dot" aria-hidden="true" />
        {a.name}
      </button>
    ));

  return (
    <div className="dont-forget">
      <div className="dont-forget-title">{title}</div>
      {both ? (
        <>
          <div className="dont-forget-sub">this month</div>
          {renderItems(month)}
          <div className="dont-forget-sub">this week</div>
          {renderItems(week)}
        </>
      ) : (
        renderItems(remaining)
      )}
      {toast && (
        <div className="dont-forget-toast">
          Logged {toast.name} ·{' '}
          <button className="dont-forget-undo" onClick={undo}>undo</button>
        </div>
      )}
    </div>
  );
}
