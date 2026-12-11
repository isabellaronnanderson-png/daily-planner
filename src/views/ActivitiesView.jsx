import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import OneOffAdd from '../components/OneOffAdd';
import { countInPeriod, parseActivity } from '../lib/activities';

// A plain, chill list of things you'd like to do now and then. Write them like
// a note — "Cinema 2 a month" sets the target. The dots are the counter: tap one
// when you've done it (tap a filled one to take it back). Counts follow the
// calendar, so each week/month starts fresh by itself.
const TARGET_CHOICES = [
  ...[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => `month:${n}`),
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => `week:${n}`),
];

function ActivityRow({ a, now, renameActivity, setActivityTarget, deleteActivity, logActivity, unlogActivity }) {
  const [draft, setDraft] = useState(a.name);
  useEffect(() => setDraft(a.name), [a.name]);
  const count = countInPeriod(a, now);
  const current = `${a.per}:${a.target}`;
  const choices = TARGET_CHOICES.includes(current) ? TARGET_CHOICES : [current, ...TARGET_CHOICES];

  function commit() {
    if (draft.trim() === '') {
      deleteActivity(a.id);
      return;
    }
    // Also understands a target typed in ("Cinema 3 a month"): the line then shows just the name.
    const p = parseActivity(draft);
    renameActivity(a.id, draft);
    setDraft(p.name || a.name);
  }

  return (
    <div className="day-row activity-row">
      <input
        type="text"
        className="today-line-input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.target.blur();
          if (e.key === 'Backspace' && draft === '') deleteActivity(a.id);
        }}
      />
      <span className="icon-tooltip-wrap">
        <span className="activity-chip">{a.target} / {a.per}</span>
        <select
          className="move-select"
          aria-label="How often"
          value={current}
          onChange={(e) => {
            const [per, n] = e.target.value.split(':');
            setActivityTarget(a.id, Number(n), per);
          }}
        >
          {choices.map((c) => {
            const [per, n] = c.split(':');
            return <option key={c} value={c}>{n} / {per}</option>;
          })}
        </select>
      </span>
      {a.target <= 8 ? (
        <span className="activity-dots">
          {Array.from({ length: a.target }, (_, i) => (
            <button
              key={i}
              className={`activity-dot ${i < count ? 'on' : ''}`}
              aria-label={i < count ? 'Take one back' : 'Done once'}
              onClick={() => (i < count ? unlogActivity(a.id) : logActivity(a.id))}
            />
          ))}
        </span>
      ) : (
        <button className="activity-count" onClick={() => (count < a.target ? logActivity(a.id) : unlogActivity(a.id))}>
          {count} / {a.target}
        </button>
      )}
      <button className="chore-remove oneoff-remove" onClick={() => deleteActivity(a.id)} aria-label="Delete" title="Delete">
        <X size={14} />
      </button>
    </div>
  );
}

export default function ActivitiesView({ activities, addActivity, ...handlers }) {
  const now = new Date();
  return (
    <div className="view">
      <div className="section-row">
        <h2 className="section-title">Activities</h2>
      </div>
      <div className="day-list-outer">
        <div className="day-section">
          <div className="day-section-body">
            {activities.map((a) => (
              <ActivityRow key={a.id} a={a} now={now} {...handlers} />
            ))}
            <OneOffAdd onAdd={addActivity} label="Add an activity, e.g. Cinema 2 a month" />
          </div>
        </div>
      </div>
    </div>
  );
}
