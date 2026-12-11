import { useState, useEffect } from 'react';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useCloudSync } from './hooks/useCloudSync';
import Header from './components/Header';
import TodayView from './views/TodayView';
import ManageHabitsView from './views/ManageHabitsView';
import TodoView from './views/TodoView';
import ChoresView from './views/ChoresView';
import InsightsView from './views/InsightsView';
import { localDateKey, monthKeyOf } from './lib/officeDays';
import { weekKeyFor, monthIndexFor, daysBetween } from './lib/cycles';
import { DEFAULT_TODO_CATEGORIES, defaultCategory } from './lib/todoCategories';
import { descendantIds, tabOfGroup, tabOfItem } from './lib/groupTree';
import { DEFAULT_TODAY_TABS, PROTECTED_TAB_IDS, periodOfTab } from './lib/todayTabs';
import { planDays, isWeekendKey, dayKeyOfDate } from './lib/weekPlan';
import { parseActivity, logsInPeriod } from './lib/activities';
import ActivitiesView from './views/ActivitiesView';
import './App.css';

const DEFAULT_TAB_ORDER = ['habits', 'manage', 'todo', 'activities', 'chores', 'insights'];

const DEFAULT_WEEKLY_HABITS = [];

const DEFAULT_HABITS = [
  { id: 'h1', name: 'Walk in the garden', completed: false, count: 0, targetCount: 1, groupId: null },
  { id: 'h2', name: 'Sip tea', completed: false, count: 0, targetCount: 1, groupId: null },
  { id: 'h3', name: 'Read a chapter', completed: false, count: 0, targetCount: 1, groupId: null },
];

const DEFAULT_TODOS = [
  { id: 't1', name: 'Submit project proposal', dueDate: '', isFocus: true, completed: false, completedAt: null, skipOnHoliday: false, weekendOnly: false, isWork: true },
  { id: 't2', name: 'Send follow-up email', dueDate: '', isFocus: false, completed: false, completedAt: null, skipOnHoliday: false, weekendOnly: false, isWork: true },
  { id: 't3', name: 'Pick up dry-cleaning', dueDate: '', isFocus: false, completed: false, completedAt: null, skipOnHoliday: false, weekendOnly: false, isWork: false },
];

const DEFAULT_CHORES = [
  { id: 1, name: 'Vacuum room', group: 'house', freqVal: 3, freqUnit: 'days', lastDone: Date.now() - 1.5 * 24 * 60 * 60 * 1000 },
  { id: 2, name: 'Mop kitchen floor', group: 'house', freqVal: 1, freqUnit: 'weeks', lastDone: Date.now() - 5 * 24 * 60 * 60 * 1000 },
  { id: 3, name: 'Cut hair', group: 'beauty', freqVal: 6, freqUnit: 'months', lastDone: Date.now() - 60 * 24 * 60 * 60 * 1000 },
  { id: 4, name: 'Replace toothbrush head', group: 'health', freqVal: 3, freqUnit: 'months', lastDone: Date.now() - 89 * 24 * 60 * 60 * 1000 },
];

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// Lines written into the week plan have ids starting "pi_" and live apart from the to-do bank.
const isPlanNoteId = (id) => typeof id === 'string' && id.startsWith('pi_');

function reorderById(list, draggedId, targetId) {
  const arr = [...list];
  const fromIdx = arr.findIndex((x) => x.id === draggedId);
  const toIdx = arr.findIndex((x) => x.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return list;
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(toIdx, 0, moved);
  return arr;
}

export default function PlannerApp({ user, signOut }) {
  const [activeTab, setActiveTab] = useState('habits');
  const [tabOrder, setTabOrder] = useLocalStorage('planner_tab_order', DEFAULT_TAB_ORDER);
  const [coverImage, setCoverImage] = useLocalStorage('planner_cover_image', null);
  const [coverPosition, setCoverPosition] = useLocalStorage('planner_cover_position', { x: 50, y: 50 });
  const [currentDate, setCurrentDate] = useLocalStorage('planner_current_date', new Date().toISOString());
  const [title, setTitle] = useLocalStorage('planner_title', "isabella's planner");

  const [habits, setHabits] = useLocalStorage('planner_habits', DEFAULT_HABITS);
  const [habitHistory, setHabitHistory] = useLocalStorage('planner_habit_history', []);
  const [weeklyGoalHistory, setWeeklyGoalHistory] = useLocalStorage('planner_weekly_goal_history', []);
  const [monthlyGoalHistory, setMonthlyGoalHistory] = useLocalStorage('planner_monthly_goal_history', []);
  const [weeklyHabits, setWeeklyHabits] = useLocalStorage('planner_weekly_habits', DEFAULT_WEEKLY_HABITS);
  const [groups, setGroups] = useLocalStorage('planner_habit_groups', []);
  const [todoSectionCollapsed, setTodoSectionCollapsed] = useLocalStorage('planner_todo_section_collapsed', false);

  const [todos, setTodos] = useLocalStorage('planner_todos', DEFAULT_TODOS);
  const [isHolidayMode, setIsHolidayMode] = useLocalStorage('planner_holiday_mode', false);
  const [holidayStartedAt, setHolidayStartedAt] = useLocalStorage('planner_holiday_started_at', null);
  // Whether the day currently open was begun as a holiday. Holiday mode is
  // "sticky": switching it off mid-day doesn't un-pause today — it takes
  // effect when you next begin a new day, so the day you were away for stays
  // recorded as a holiday in your insights.
  const [dayIsHoliday, setDayIsHoliday] = useLocalStorage('planner_day_is_holiday', false);
  const holidayActive = isHolidayMode || dayIsHoliday;
  const [scratchpad, setScratchpad] = useLocalStorage('planner_scratchpad', '');
  const [notes, setNotes] = useLocalStorage('planner_notes', []);
  const [activeNoteId, setActiveNoteId] = useLocalStorage('planner_active_note_id', null);
  const [dailyNoteText, setDailyNoteText] = useLocalStorage('planner_daily_note_text', '');
  const [dailyNoteImage, setDailyNoteImage] = useLocalStorage('planner_daily_note_image', null);

  const [chores, setChores] = useLocalStorage('planner_chores', DEFAULT_CHORES);
  const [officeDays, setOfficeDays] = useLocalStorage('planner_office_days', []);
  // Old "daily priorities" box contents — only read once, to carry any lines
  // you'd typed into the new priorities field on the daily note.
  const [priorityOrder, setPriorityOrder] = useLocalStorage('planner_priority_order', []);
  // Up to three hand-written priorities, shown on the daily note.
  const [dailyPriorities, setDailyPriorities] = useLocalStorage('planner_daily_priorities', []);
  // "Just today" lines under the habit list — cleared on New day, never in Insights.
  const [todayLines, setTodayLines] = useLocalStorage('planner_today_lines', []);
  // To-do lists (tabs) and their sections.
  const [todoCategories, setTodoCategories] = useLocalStorage('planner_todo_categories', DEFAULT_TODO_CATEGORIES);
  // Tabs for the Today view / Manage (Today, This week, Other, plus your own).
  const [todayTabs, setTodayTabs] = useLocalStorage('planner_today_tabs', DEFAULT_TODAY_TABS);
  // When the current Monday–Sunday week was begun (the "Begin a new week" button).
  const [weekStartedAt, setWeekStartedAt] = useLocalStorage('planner_week_started_at', null);
  // Days of the week plan marked as holiday (e.g. ['fri', 'weekend']): "Fill blank days" skips them.
  const [planHolidayDays, setPlanHolidayDays] = useLocalStorage('planner_plan_holiday_days', []);
  // Lines written straight into the week plan. They live here, separate from the
  // to-do bank, so they never show up there as duplicates. Cleared on a new week.
  const [planNotes, setPlanNotes] = useLocalStorage('planner_plan_notes', []);
  // Things to do now and then, with a per-week/month target (the Activities tab and Today's reminder card).
  const [activities, setActivities] = useLocalStorage('planner_activities', []);

  // A tab added in a newer version slots in next to its neighbour instead of landing at the end.
  const withNewTabs = [...tabOrder];
  if (!withNewTabs.includes('activities')) withNewTabs.splice(withNewTabs.indexOf('todo') >= 0 ? withNewTabs.indexOf('todo') + 1 : withNewTabs.length, 0, 'activities');
  const safeTabOrder = [...withNewTabs, ...DEFAULT_TAB_ORDER.filter((k) => !withNewTabs.includes(k))].filter((k) => k !== 'weekend' && k !== 'schedule');

  // Every piece of the app's data, collected into one object — this is what
  // gets synced to Supabase and what a backup file contains.
  const appState = {
    tabOrder, coverImage, coverPosition, currentDate, title,
    habits, habitHistory, weeklyGoalHistory, monthlyGoalHistory, weeklyHabits, groups,
    todoSectionCollapsed, todos, isHolidayMode, holidayStartedAt, dayIsHoliday,
    scratchpad, notes, activeNoteId, dailyNoteText, dailyNoteImage, chores, officeDays, priorityOrder,
    dailyPriorities, todayLines, todoCategories, todayTabs, weekStartedAt, planHolidayDays, planNotes, activities,
  };

  // Applies a full state blob (from the cloud or a restored backup file) —
  // falls back to each field's current value if a key is missing, so older
  // or partial backups don't wipe out newer fields.
  function applyFullState(data) {
    if (!data || typeof data !== 'object') return;
    if (data.tabOrder !== undefined) setTabOrder(data.tabOrder);
    if (data.coverImage !== undefined) setCoverImage(data.coverImage);
    if (data.coverPosition !== undefined) setCoverPosition(data.coverPosition);
    if (data.currentDate !== undefined) setCurrentDate(data.currentDate);
    if (data.title !== undefined) setTitle(data.title);
    if (data.habits !== undefined) setHabits(data.habits);
    if (data.habitHistory !== undefined) setHabitHistory(data.habitHistory);
    if (data.weeklyGoalHistory !== undefined) setWeeklyGoalHistory(data.weeklyGoalHistory);
    if (data.monthlyGoalHistory !== undefined) setMonthlyGoalHistory(data.monthlyGoalHistory);
    if (data.weeklyHabits !== undefined) setWeeklyHabits(data.weeklyHabits);
    if (data.groups !== undefined) setGroups(data.groups);
    if (data.todoSectionCollapsed !== undefined) setTodoSectionCollapsed(data.todoSectionCollapsed);
    if (data.todos !== undefined) setTodos(data.todos);
    if (data.isHolidayMode !== undefined) setIsHolidayMode(data.isHolidayMode);
    if (data.holidayStartedAt !== undefined) setHolidayStartedAt(data.holidayStartedAt);
    if (data.dayIsHoliday !== undefined) setDayIsHoliday(data.dayIsHoliday);
    if (data.scratchpad !== undefined) setScratchpad(data.scratchpad);
    if (data.notes !== undefined) setNotes(data.notes);
    if (data.activeNoteId !== undefined) setActiveNoteId(data.activeNoteId);
    if (data.dailyNoteText !== undefined) setDailyNoteText(data.dailyNoteText);
    if (data.dailyNoteImage !== undefined) setDailyNoteImage(data.dailyNoteImage);
    if (data.chores !== undefined) setChores(data.chores);
    if (data.officeDays !== undefined) setOfficeDays(data.officeDays);
    if (data.priorityOrder !== undefined) setPriorityOrder(data.priorityOrder);
    if (data.dailyPriorities !== undefined) setDailyPriorities(data.dailyPriorities);
    if (data.todayLines !== undefined) setTodayLines(data.todayLines);
    if (data.todoCategories !== undefined) setTodoCategories(data.todoCategories);
    if (data.todayTabs !== undefined) setTodayTabs(data.todayTabs);
    if (data.weekStartedAt !== undefined) setWeekStartedAt(data.weekStartedAt);
    if (data.planHolidayDays !== undefined) setPlanHolidayDays(data.planHolidayDays);
    if (data.planNotes !== undefined) setPlanNotes(data.planNotes);
    if (data.activities !== undefined) setActivities(data.activities);
  }

  const { status: syncStatus, errorMessage: syncError } = useCloudSync(user, appState, applyFullState);

  function downloadBackup() {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().split('T')[0];
    a.href = url;
    a.download = `isabellas-planner-backup-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function restoreFromFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!confirm('This replaces everything currently in the app with the contents of this backup. Continue?')) return;
        applyFullState(parsed);
      } catch {
        alert("That file couldn't be read — make sure it's a backup exported from this app.");
      }
    };
    reader.readAsText(file);
  }


  // One-time migration: fold the old single scratchpad into the new
  // multi-note system as its first note, so existing notes aren't lost.
  useEffect(() => {
    if (notes.length === 0) {
      const id = 'note_' + Date.now();
      setNotes([{ id, title: 'Notes', content: scratchpad || '' }]);
      setActiveNoteId(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The old priorities box held a mix of pulled-in tasks and typed lines. The
  // pulled-in tasks now live in the Today to-do section; any lines you'd typed
  // move up into the daily note's priorities (first three), then this empties.
  useEffect(() => {
    if (priorityOrder.length === 0) return;
    if (dailyPriorities.length === 0) {
      const lines = priorityOrder
        .filter((e) => e.kind === 'line' && e.text && e.text.trim())
        .slice(0, 3)
        .map((e) => ({ id: e.id, text: e.text.trim(), done: !!e.done }));
      if (lines.length > 0) setDailyPriorities(lines);
    }
    setPriorityOrder([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priorityOrder]);

  // One-time migration: fold any existing separate weekend tasks into
  // day-specific habits tagged for Saturday + Sunday, then retire the old data.
  useEffect(() => {
    try {
      const raw = localStorage.getItem('planner_weekend');
      const alreadyMigrated = localStorage.getItem('planner_weekend_migrated');
      if (raw && !alreadyMigrated) {
        const oldWeekend = JSON.parse(raw);
        if (Array.isArray(oldWeekend) && oldWeekend.length > 0) {
          setWeeklyHabits((prev) => {
            const existingNames = new Set(prev.map((w) => w.name));
            const additions = oldWeekend
              .filter((w) => w && w.name && !existingNames.has(w.name))
              .map((w, i) => ({ id: Date.now() + i, name: w.name, days: ['sat', 'sun'] }));
            return [...prev, ...additions];
          });
        }
        localStorage.setItem('planner_weekend_migrated', 'true');
      }
      // eslint-disable-next-line no-empty
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep habit history clean: if a name no longer belongs to any current
  // habit or day-specific habit definition, it was deleted — drop it from
  // history too (including any stragglers left over from before this existed).
  useEffect(() => {
    const validNames = new Set([...habits.map((h) => h.name), ...weeklyHabits.map((w) => w.name)]);
    function pruneWith(setter) {
      setter((prev) => {
        let changed = false;
        const next = prev.map((entry) => {
          const filtered = (entry.snapshot || []).filter((item) => validNames.has(item.name));
          if (filtered.length !== (entry.snapshot || []).length) changed = true;
          return { ...entry, snapshot: filtered };
        });
        return changed ? next : prev;
      });
    }
    pruneWith(setHabitHistory);
    pruneWith(setWeeklyGoalHistory);
    pruneWith(setMonthlyGoalHistory);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habits, weeklyHabits]);

  function resetChore(id) {
    setChores(chores.map((c) => (c.id === id ? { ...c, lastDone: Date.now(), snoozeUntil: null } : c)));
  }

  function isWeekendOrHoliday(date = new Date(), holiday = holidayActive) {
    const day = date.getDay();
    return day === 0 || day === 6 || holiday;
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Picks one random task from the bank for a day of the week plan. Tasks with a
  // deadline, overdue chores and anything already planned or in Today are left
  // alone (the first two wait in "Needs attention"). Weekend-only tasks are only
  // offered for Saturday/Sunday, holiday-paused ones are skipped while on
  // holiday, and work tasks are preferred on weekdays (personal ones on weekends).
  function poolForDay(list, day) {
    const weekend = isWeekendKey(day.key);
    return list.filter(
      (t) =>
        t.name.trim() && !t.isFocus && !t.weekFocus && !t.completed && !t.longTerm && !t.dueDate && !t.choreId &&
        !(holidayActive && t.skipOnHoliday) && !(t.weekendOnly && !weekend) &&
        !(t.snoozeUntil && t.snoozeUntil > day.dateKey)
    );
  }
  function drawForDay(list, day) {
    const weekend = isWeekendKey(day.key);
    const pool = poolForDay(list, day);
    const preferred = pool.filter((t) => (weekend ? !t.isWork : t.isWork));
    const pickFrom = preferred.length > 0 ? preferred : pool;
    return pickFrom.length > 0 ? shuffle(pickFrom)[0] : null;
  }

  function beginNewDay() {
    const target = new Date();
    const closingDateKey = localDateKey(currentDate);
    const nowIso = target.toISOString();

    // Daily habits are logged every day. Weekly/monthly goals only get a
    // history entry on the day THEIR OWN cycle closes (each can have its own
    // reset day — e.g. journaling resets Sundays, laundry resets Tuesdays),
    // so consistency reflects "how often the whole cycle got done" rather
    // than punishing every day it wasn't finished yet.
    const toSnapshotItem = (h) => ({ name: h.name, completed: h.completed, count: h.count || 0, target: h.targetCount || 1 });
    // The day being closed uses whether IT was a holiday (sticky), not the
    // toggle's current position — so unticking Holiday before pressing New
    // day doesn't bring yesterday's paused habits back into its record.
    const notPaused = (h) => !(holidayActive && h.skipOnHoliday);

    // Day-specific habits that were due that day are part of the day's record too.
    // daySpecificTracked marks this as the full record, so a habit that's absent
    // from it is known not to have been due.
    // Habits on a weekly tab are reset by "Begin a new week" instead, so they're
    // not part of any day's record and "New day" leaves them alone.
    const tabIdSet = new Set(todayTabs.map((t) => t.id));
    const periodOfHabit = (h) => periodOfTab(todayTabs, tabOfItem(h, groups, tabIdSet));
    const dailySnapshot = habits
      .filter((h) => notPaused(h) && h.cadence !== 'week' && h.cadence !== 'month' && periodOfHabit(h) !== 'week')
      .map(toSnapshotItem);
    const closingEntry = { date: closingDateKey, snapshot: dailySnapshot, daySpecificTracked: true };
    if (holidayActive) closingEntry.holiday = true;
    setHabitHistory([closingEntry, ...habitHistory].slice(0, 14));

    const weeklyClosing = [];
    const monthlyClosing = [];

    // Day-specific habits: each has its own weekday(s) and an optional
    // "every Nth occurrence" (e.g. every 2nd Thursday). On a matching day we
    // bump its occurrence counter and, if this occurrence is the trigger,
    // spawn a fresh instance — it simply doesn't appear on non-matching days.
    const todaysWeekday = WEEKDAY_KEYS[target.getDay()];
    const nowMs = Date.now();
    const freshlyTriggered = [];
    const nextWeeklyHabits = weeklyHabits.map((w) => {
      const isScheduledDay = w.days.includes(todaysWeekday);
      let occurrenceCount = w.occurrenceCount || 0;
      let shouldTrigger = false;
      if (isScheduledDay) {
        occurrenceCount += 1;
        shouldTrigger = occurrenceCount % (w.everyNth || 1) === 0;
      }
      if (shouldTrigger && !(isHolidayMode && w.skipOnHoliday)) {
        freshlyTriggered.push({
          id: 'wh_' + w.id + '_' + nowMs,
          name: w.name,
          completed: false,
          count: 0,
          targetCount: 1,
          groupId: w.groupId || null,
          tabId: w.tabId || null,
          fromWeekly: true,
          weeklyHabitId: w.id,
          skipOnHoliday: !!w.skipOnHoliday,
        });
      }
      return { ...w, occurrenceCount };
    });
    setWeeklyHabits(nextWeeklyHabits);

    const baseHabits = habits
      .filter((h) => !h.fromWeekly)
      .map((h) => {
        if (periodOfHabit(h) === 'week') return h; // weekly-tab habits wait for "Begin a new week"
        if (h.cadence === 'week') {
          const resetDay = h.resetDay ?? 1;
          const everyWeeks = h.resetEvery || 1;
          // The most recent occurrence of this habit's reset weekday (as a
          // timestamp). It resets once that anchor is at least N weeks past
          // the last one it reset on — so it catches up on the next "New
          // day" even if the actual reset day was missed.
          const currentAnchor = weekKeyFor(nowIso, resetDay);
          if (h.cycleKey == null) {
            return { ...h, cycleKey: currentAnchor }; // older habit: start tracking, keep progress
          }
          const daysSince = daysBetween(currentAnchor, h.cycleKey);
          if (daysSince >= 7 * everyWeeks) {
            weeklyClosing.push({ ...toSnapshotItem(h), cycleStart: h.cycleKey });
            return { ...h, completed: false, count: 0, cycleKey: currentAnchor };
          }
          return h; // same cycle — carry over untouched
        }
        if (h.cadence === 'month') {
          const resetDay = h.resetDay ?? 1;
          const everyMonths = h.resetEvery || 1;
          const currentIndex = monthIndexFor(nowIso, resetDay);
          if (h.cycleKey == null) {
            return { ...h, cycleKey: currentIndex }; // older habit: start tracking, keep progress
          }
          if (currentIndex - h.cycleKey >= everyMonths) {
            monthlyClosing.push({ ...toSnapshotItem(h), cycleStart: h.cycleKey });
            return { ...h, completed: false, count: 0, cycleKey: currentIndex };
          }
          return h;
        }
        return { ...h, completed: false, count: 0 };
      });

    if (weeklyClosing.length > 0) {
      setWeeklyGoalHistory([{ date: closingDateKey, snapshot: weeklyClosing }, ...weeklyGoalHistory].slice(0, 12));
    }
    if (monthlyClosing.length > 0) {
      setMonthlyGoalHistory([{ date: closingDateKey, snapshot: monthlyClosing }, ...monthlyGoalHistory].slice(0, 12));
    }

    setHabits([...baseHabits, ...freshlyTriggered]);
    setCurrentDate(nowIso);
    // Daily-note priorities: ticked-off ones clear with the day, unfinished
    // ones carry over. One-off items on daily tabs are for that day only, so
    // they clear (ones on a weekly tab last until the week is begun anew).
    // Office days only matter for the current month.
    setDailyPriorities((prev) => prev.filter((p) => !p.done));
    setTodayLines((prev) => prev.filter((l) => periodOfTab(todayTabs, tabOfItem(l, groups, tabIdSet)) === 'week'));
    const thisMonth = monthKeyOf(nowIso);
    setOfficeDays((prev) => prev.filter((d) => d.startsWith(thisMonth)));

    // Nothing pulled in from the bank carries over: yesterday's items go back to the
    // list and a fresh three are drawn below. Tasks typed straight into the Today
    // list stay until they're done.
    let nextTodos = todos.map((t) => (t.isFocus && (t.completed || !t.addedHere) ? { ...t, isFocus: false } : t));
    if (isHolidayMode) {
      // Tasks (and chore reminders) set to pause on holiday don't carry over.
      const pausedChoreIds = new Set(chores.filter((c) => c.skipOnHoliday).map((c) => c.id));
      nextTodos = nextTodos.map((t) =>
        t.isFocus && (t.skipOnHoliday || (t.choreId && pausedChoreIds.has(t.choreId))) ? { ...t, isFocus: false } : t
      );
    }
    // Weekend-only tasks only carry over into a weekend (or holiday) day.
    // Anything still in Today from before drops back to the list on a weekday
    // and will be pulled in again when the next weekend comes round.
    if (!isWeekendOrHoliday(target, isHolidayMode)) {
      nextTodos = nextTodos.map((t) => (t.isFocus && t.weekendOnly ? { ...t, isFocus: false } : t));
    }

    const fourteenDays = 14 * 24 * 60 * 60 * 1000;
    nextTodos = nextTodos.filter((t) => !(t.completed && t.completedAt && Date.now() - t.completedAt >= fourteenDays));

    // The new day takes the toggle's current position. If the holiday has
    // just ended, chores that were paused get their clocks shifted forward
    // by however long it lasted, so they don't all come due at once.
    let nextChores = chores;
    if (!isHolidayMode && holidayStartedAt) {
      const pausedMs = Date.now() - holidayStartedAt;
      nextChores = chores.map((c) => (c.skipOnHoliday ? { ...c, lastDone: c.lastDone + pausedMs } : c));
      setChores(nextChores);
      setHolidayStartedAt(null);
    }
    setDayIsHoliday(isHolidayMode);

    setTodos(nextTodos);
  }

  // ---- Habit actions ----
  function addHabit({ name, targetCount = 1, groupId = null, tabId = null, cadence = 'day', skipOnHoliday = false, resetDay = null, resetEvery = 1 }) {
    const effectiveResetDay = resetDay ?? 1;
    const cycleKey =
      cadence === 'week' ? weekKeyFor(new Date().toISOString(), effectiveResetDay)
      : cadence === 'month' ? monthIndexFor(new Date().toISOString(), effectiveResetDay)
      : undefined;
    const newHabit = {
      id: 'h_' + Date.now(),
      name,
      completed: false,
      count: 0,
      targetCount: Math.max(1, targetCount),
      groupId: groupId || null,
      tabId: tabId || null,
      cadence,
      skipOnHoliday,
      resetDay: effectiveResetDay,
      resetEvery: Math.max(1, resetEvery || 1),
      cycleKey,
    };
    setHabits((prev) => [...prev, newHabit]);
  }

  // Used when a habit is converted to a different kind (e.g. weekly goal →
  // day-specific): removes the old entry without touching its history.
  function removeHabitOnly(id) {
    setHabits((prev) => prev.filter((h) => h.id !== id));
  }
  function removeInjectedInstances(weeklyHabitId) {
    setHabits((prev) => prev.filter((h) => !(h.fromWeekly && h.weeklyHabitId === weeklyHabitId)));
  }

  // Click on the Nth mark: if it's already at that count, step back to just
  // before it (uncheck); otherwise jump forward to fill through it.
  function setHabitCount(id, newCount) {
    setHabits(
      habits.map((h) => {
        if (h.id !== id) return h;
        const target = h.targetCount || 1;
        const clamped = Math.max(0, Math.min(target, newCount));
        return { ...h, count: clamped, completed: clamped >= target };
      })
    );
  }

  function editHabit(id, updates) {
    const habit = habits.find((h) => h.id === id);
    if (!habit) return;
    const trimmedName = (updates.name || '').trim();
    if (!trimmedName) return;
    const nextTarget = Math.max(1, updates.targetCount || 1);
    const nextCadence = updates.cadence || 'day';
    const nextResetDay = updates.resetDay ?? 1;
    // Recompute the cycle key whenever the cadence or reset day changes, so
    // switching to "resets on Sunday" doesn't immediately look like a stale
    // cycle and force an unwanted reset.
    const cadenceOrResetChanged = nextCadence !== habit.cadence || nextResetDay !== (habit.resetDay ?? 1);
    const cycleKey =
      nextCadence === 'week' ? (cadenceOrResetChanged ? weekKeyFor(new Date().toISOString(), nextResetDay) : habit.cycleKey)
      : nextCadence === 'month' ? (cadenceOrResetChanged ? monthIndexFor(new Date().toISOString(), nextResetDay) : habit.cycleKey)
      : undefined;
    setHabits(
      habits.map((h) =>
        h.id === id
          ? { ...h, name: trimmedName, targetCount: nextTarget, count: Math.min(h.count || 0, nextTarget), groupId: updates.groupId || null, tabId: updates.tabId || h.tabId || null, cadence: nextCadence, skipOnHoliday: !!updates.skipOnHoliday, resetDay: nextResetDay, resetEvery: Math.max(1, updates.resetEvery || 1), cycleKey }
          : h
      )
    );
    if (trimmedName !== habit.name) {
      const renameIn = (history) =>
        history.map((entry) => ({
          ...entry,
          snapshot: (entry.snapshot || []).map((item) => (item.name === habit.name ? { ...item, name: trimmedName } : item)),
        }));
      setHabitHistory(renameIn(habitHistory));
      setWeeklyGoalHistory(renameIn(weeklyGoalHistory));
      setMonthlyGoalHistory(renameIn(monthlyGoalHistory));
    }
    if (habit.fromWeekly) {
      const weeklyId = id.replace(/^wh_/, '');
      setWeeklyHabits((prev) => prev.map((w) => (String(w.id) === weeklyId ? { ...w, groupId: updates.groupId || null } : w)));
    }
  }

  function deleteHabit(id) {
    const habit = habits.find((h) => h.id === id);
    setHabits(habits.filter((h) => h.id !== id));
    if (habit) {
      const purgeFrom = (history) =>
        history.map((entry) => ({
          ...entry,
          snapshot: (entry.snapshot || []).filter((item) => item.name !== habit.name),
        }));
      setHabitHistory(purgeFrom(habitHistory));
      setWeeklyGoalHistory(purgeFrom(weeklyGoalHistory));
      setMonthlyGoalHistory(purgeFrom(monthlyGoalHistory));
    }
  }

  function reorderHabits(draggedId, targetId, targetGroupId, targetTabId = null) {
    const dragged = habits.find((h) => h.id === draggedId);
    // A habit in a group lives on the group's tab; a loose one lives on the tab
    // it was dropped on. (Not updating this used to leave a stale tab behind, so
    // a habit could jump to another tab or vanish from Today.)
    const tabIdSet = new Set(todayTabs.map((t) => t.id));

    setHabits((prev) => {
      const draggedIdx = prev.findIndex((h) => h.id === draggedId);
      if (draggedIdx === -1) return prev;
      const list = [...prev];
      const [removed] = list.splice(draggedIdx, 1);
      const destTab = targetGroupId ? tabOfGroup(groups, targetGroupId, tabIdSet) : targetTabId || removed.tabId || 'today';
      const updatedDragged = { ...removed, groupId: targetGroupId || null, tabId: destTab };

      if (targetId) {
        const toIdx = list.findIndex((h) => h.id === targetId);
        if (toIdx === -1) {
          list.push(updatedDragged);
        } else {
          list.splice(toIdx, 0, updatedDragged);
        }
      } else {
        // No specific target row — drop was on the group's empty space, so
        // append after the last habit already in that group.
        let insertAt = list.length;
        for (let i = list.length - 1; i >= 0; i--) {
          if ((list[i].groupId || null) === (targetGroupId || null)) {
            insertAt = i + 1;
            break;
          }
        }
        list.splice(insertAt, 0, updatedDragged);
      }
      return list;
    });

    // Recurring day-specific habits remember whichever group they were last
    // dragged into, so they respawn there each time they're injected.
    if (dragged && dragged.fromWeekly) {
      const weeklyId = draggedId.replace(/^wh_/, '');
      setWeeklyHabits((prev) => prev.map((w) => (String(w.id) === weeklyId ? { ...w, groupId: targetGroupId || null } : w)));
    }
  }

  // ---- Group actions ----
  // parentId makes it a subgroup inside another group (null = top level). A
  // top-level group lives on a tab; subgroups follow their parent's tab.
  function addGroup(name, parentId = null, tabId = 'today') {
    if (!name.trim()) return;
    const newGroup = { id: 'g_' + Date.now(), name: name.trim(), collapsed: false, parentId: parentId || null };
    if (!parentId) newGroup.tabId = tabId || 'today';
    setGroups((prev) => [...prev.map((g) => (g.id === parentId ? { ...g, collapsed: false } : g)), newGroup]);
  }
  function toggleGroupCollapsed(id) {
    setGroups(groups.map((g) => (g.id === id ? { ...g, collapsed: !g.collapsed } : g)));
  }
  // Removing a group never removes what's inside it: its subgroups and habits
  // move up into whatever it was sitting in (or to the top level / ungrouped,
  // staying on the same tab).
  function deleteGroup(id) {
    const target = groups.find((g) => g.id === id);
    if (!target) return;
    const parent = target.parentId || null;
    const tabIdSet = new Set(todayTabs.map((t) => t.id));
    const tab = tabOfGroup(groups, id, tabIdSet);
    setGroups((prev) =>
      prev
        .filter((g) => g.id !== id)
        .map((g) => {
          if (g.parentId !== id) return g;
          return parent ? { ...g, parentId: parent } : { ...g, parentId: null, tabId: tab };
        })
    );
    setHabits((prev) => prev.map((h) => (h.groupId === id ? { ...h, groupId: parent, tabId: tab } : h)));
    setWeeklyHabits((prev) => prev.map((w) => (w.groupId === id ? { ...w, groupId: parent, tabId: tab } : w)));
    setTodayLines((prev) => prev.map((l) => (l.groupId === id ? { ...l, groupId: parent, tabId: tab } : l)));
  }
  // Moves a group (with everything in it) inside another group, back to the
  // top level, or onto another tab (newTabId). A group can't go inside itself
  // or one of its own subgroups.
  function moveGroup(id, newParentId, newTabId = null) {
    const tabIdSet = new Set(todayTabs.map((t) => t.id));
    setGroups((prev) => {
      if (newParentId && (newParentId === id || descendantIds(prev, id).has(newParentId))) return prev;
      const currentTab = tabOfGroup(prev, id, tabIdSet);
      return prev.map((g) => {
        if (g.id === id) {
          if (newParentId) {
            const { tabId: _dropped, ...rest } = g;
            return { ...rest, parentId: newParentId };
          }
          return { ...g, parentId: null, tabId: newTabId || currentTab };
        }
        if (g.id === newParentId) return { ...g, collapsed: false };
        return g;
      });
    });
  }

  // ---- Day-specific habits (the ones with their own weekday schedule) ----
  // They normally appear when "New day" reaches a matching weekday, which made a
  // freshly-added one look like it hadn't worked. So if it's due on the day
  // that's open right now, its copy is put on the list straight away, and edits
  // (name, group, tab) carry over to today's copy.
  function instanceFor(w) {
    return {
      id: 'wh_' + w.id + '_' + Date.now(),
      name: w.name,
      completed: false,
      count: 0,
      targetCount: 1,
      groupId: w.groupId || null,
      tabId: w.tabId || null,
      fromWeekly: true,
      weeklyHabitId: w.id,
      skipOnHoliday: !!w.skipOnHoliday,
    };
  }
  function addDaySpecific(w) {
    const scheduled = w.days.includes(WEEKDAY_KEYS[new Date(currentDate).getDay()]);
    const occurrenceCount = scheduled ? 1 : 0;
    const due = scheduled && occurrenceCount % (w.everyNth || 1) === 0 && !(holidayActive && w.skipOnHoliday);
    setWeeklyHabits((prev) => [...prev, { ...w, occurrenceCount }]);
    if (due) setHabits((prev) => [...prev, instanceFor(w)]);
  }
  function updateDaySpecific(id, patch) {
    const w = weeklyHabits.find((x) => x.id === id);
    if (!w) return;
    const next = { ...w, ...patch };
    setWeeklyHabits((prev) => prev.map((x) => (x.id === id ? next : x)));
    if (habits.some((h) => h.fromWeekly && h.weeklyHabitId === id)) {
      setHabits((prev) =>
        prev.map((h) =>
          h.fromWeekly && h.weeklyHabitId === id
            ? { ...h, name: next.name, groupId: next.groupId || null, tabId: next.tabId || null, skipOnHoliday: !!next.skipOnHoliday }
            : h
        )
      );
    } else {
      const scheduled = next.days.includes(WEEKDAY_KEYS[new Date(currentDate).getDay()]);
      if (scheduled && (next.everyNth || 1) === 1 && !(holidayActive && next.skipOnHoliday)) {
        setHabits((prev) => [...prev, instanceFor(next)]);
      }
    }
  }

  // Dropping a habit on a tab in Manage: it leaves any group and lands on that tab.
  function moveHabitToTab(id, tabId) {
    setHabits((prev) => prev.map((h) => (h.id === id ? { ...h, groupId: null, tabId } : h)));
  }

  // ---- Tabs ----
  // Deleting a tab never deletes habits: everything on it moves to Today.
  function deleteTab(id) {
    if (PROTECTED_TAB_IDS.includes(id)) return;
    setGroups((prev) => prev.map((g) => (!g.parentId && g.tabId === id ? { ...g, tabId: 'today' } : g)));
    setHabits((prev) => prev.map((h) => (h.tabId === id ? { ...h, tabId: 'today' } : h)));
    setWeeklyHabits((prev) => prev.map((w) => (w.tabId === id ? { ...w, tabId: 'today' } : w)));
    setTodayLines((prev) => prev.map((l) => (l.tabId === id ? { ...l, tabId: 'today' } : l)));
    setTodayTabs((prev) => prev.filter((t) => t.id !== id));
  }
  function renameGroup(id, newName) {
    if (!newName.trim()) return;
    setGroups(groups.map((g) => (g.id === id ? { ...g, name: newName.trim() } : g)));
  }
  // Dropping a group on another group puts it right before that group, as a
  // sibling of it — so a group can be reordered, lifted out of its parent, or
  // moved to another level by dropping it where you want it. A group can't be
  // dropped onto one of its own subgroups.
  function placeGroup(draggedId, targetId) {
    const tabIdSet = new Set(todayTabs.map((t) => t.id));
    setGroups((prev) => {
      const dragged = prev.find((g) => g.id === draggedId);
      const target = prev.find((g) => g.id === targetId);
      if (!dragged || !target || draggedId === targetId) return prev;
      if (descendantIds(prev, draggedId).has(targetId)) return prev;
      const newParent = target.parentId && prev.some((g) => g.id === target.parentId) ? target.parentId : null;
      const destTab = tabOfGroup(prev, targetId, tabIdSet);
      const moved = { ...dragged, parentId: newParent };
      if (newParent) delete moved.tabId;
      else moved.tabId = destTab;
      const arr = prev.filter((g) => g.id !== draggedId);
      arr.splice(arr.findIndex((g) => g.id === targetId), 0, moved);
      return arr;
    });
  }

  // ---- Todo actions (lifted so both Today and To-do tabs share one source of truth) ----
  // Marks/unmarks the app's current day (the one that advances on "New day")
  // as an office day.
  function toggleOfficeDay() {
    const key = localDateKey(currentDate);
    setOfficeDays((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function toggleTodo(id) {
    if (isPlanNoteId(id)) {
      setPlanNotes((prev) => prev.map((n) => (n.id === id ? { ...n, done: !n.done } : n)));
      return;
    }
    setTodos((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const nextDone = !t.completed;
        if (nextDone && t.choreId) resetChore(t.choreId);
        return { ...t, completed: nextDone, completedAt: nextDone ? Date.now() : null, isFocus: false };
      })
    );
  }

  function editTodo(id, newName) {
    if (!newName || !newName.trim()) return;
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, name: newName.trim() } : t)));
  }

  function deleteTodo(id) {
    if (isPlanNoteId(id)) {
      setPlanNotes((prev) => prev.filter((n) => n.id !== id));
      return;
    }
    setTodos((prev) => prev.filter((t) => t.id !== id));
  }

  function toggleTodoSkipHoliday(id) {
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, skipOnHoliday: !t.skipOnHoliday } : t)));
  }

  function toggleTodoWeekendOnly(id) {
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, weekendOnly: !t.weekendOnly } : t)));
  }

  // Typing straight into a Today to-do line.
  function updateTodoName(id, name) {
    if (isPlanNoteId(id)) {
      setPlanNotes((prev) => prev.map((n) => (n.id === id ? { ...n, name } : n)));
      return;
    }
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, name } : t)));
  }

  // A task typed on the Today (or This week) tab: a real to-do, already in
  // that list.
  function newTodoFor(name, flags) {
    const cat = defaultCategory(todoCategories);
    return {
      id: 't_' + Date.now() + Math.random().toString(36).slice(2, 6),
      name,
      dueDate: '',
      isFocus: false,
      weekFocus: false,
      completed: false,
      completedAt: null,
      skipOnHoliday: false,
      weekendOnly: false,
      longTerm: false,
      isWork: !!cat.isWork,
      categoryId: cat.id,
      subId: null,
      ...flags,
    };
  }
  function addFocusTodo(name) {
    setTodos((prev) => [...prev, newTodoFor(name, { isFocus: true, addedHere: true })]);
  }

  // The "pull a random task" button on Today: one random task from the bank goes
  // into today's list (same rules as the week plan's random fill, for today).
  const todayPlanDay = { key: dayKeyOfDate(new Date()), dateKey: localDateKey(new Date().toISOString()) };
  const canPullRandom = poolForDay(todos, todayPlanDay).length > 0;
  function pullRandomForToday() {
    setTodos((prev) => {
      const pick = drawForDay(prev, todayPlanDay);
      return pick ? prev.map((t) => (t.id === pick.id ? { ...t, isFocus: true } : t)) : prev;
    });
  }

  // ---- The week plan (Monday–Sunday, one section per day) ----
  const weekPlanDays = planDays(weekStartedAt || currentDate);
  const todayDayKey = dayKeyOfDate(new Date());

  // Saturday and Sunday are now one "Weekend" day: move anything planned for
  // either of them there.
  useEffect(() => {
    if (todos.some((t) => t.planDay === 'sat' || t.planDay === 'sun')) {
      setTodos((prev) => prev.map((t) => (t.planDay === 'sat' || t.planDay === 'sun' ? { ...t, planDay: 'weekend' } : t)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos]);

  // Something you wrote straight into a day of the plan.
  // A line written into a day of the plan. It's kept apart from the to-do bank.
  function addPlanTodo(name, dayKey) {
    const id = 'pi_' + Date.now() + Math.random().toString(36).slice(2, 6);
    setPlanNotes((prev) => [...prev, { id, name, done: false, dayKey }]);
  }
  function moveToDay(id, dayKey) {
    if (isPlanNoteId(id)) {
      setPlanNotes((prev) => prev.map((n) => (n.id === id ? { ...n, dayKey } : n)));
      return;
    }
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, weekFocus: true, planDay: dayKey, isFocus: false } : t)));
  }
  // Dropping a task onto another task: it joins that task's day, just before it
  // (when both are the same kind — bank tasks or lines you wrote).
  function dropOnRow(draggedId, targetId) {
    const targetNote = planNotes.find((n) => n.id === targetId);
    const targetTodo = todos.find((t) => t.id === targetId);
    const day = targetNote ? targetNote.dayKey : targetTodo && targetTodo.planDay;
    if (!day) return;
    moveToDay(draggedId, day);
    if (isPlanNoteId(draggedId) && isPlanNoteId(targetId)) setPlanNotes((prev) => reorderById(prev, draggedId, targetId));
    else if (!isPlanNoteId(draggedId) && !isPlanNoteId(targetId)) setTodos((prev) => reorderById(prev, draggedId, targetId));
  }
  // ---- Activities ----
  function addActivity(text) {
    const p = parseActivity(text);
    if (!p.name) return;
    setActivities((prev) => [...prev, { id: 'ac_' + Date.now() + Math.random().toString(36).slice(2, 6), name: p.name, target: p.target || 1, per: p.per || 'month', logs: [] }]);
  }
  // Editing the text re-reads any target typed into it ("Cinema 3 a month").
  function renameActivity(id, text) {
    const p = parseActivity(text);
    setActivities((prev) =>
      prev.map((a) => (a.id === id ? { ...a, name: p.name || a.name, ...(p.target ? { target: p.target, per: p.per } : {}) } : a))
    );
  }
  function setActivityTarget(id, target, per) {
    setActivities((prev) => prev.map((a) => (a.id === id ? { ...a, target, per } : a)));
  }
  function deleteActivity(id) {
    setActivities((prev) => prev.filter((a) => a.id !== id));
  }
  function logActivity(id) {
    setActivities((prev) => prev.map((a) => (a.id === id ? { ...a, logs: [...(a.logs || []), new Date().toISOString()] } : a)));
  }
  // Takes back the most recent one from this week/month.
  function unlogActivity(id) {
    setActivities((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const last = logsInPeriod(a).slice(-1)[0];
        if (!last) return a;
        const logs = [...(a.logs || [])];
        logs.splice(logs.lastIndexOf(last), 1);
        return { ...a, logs };
      })
    );
  }

  // Mark / unmark a day of the plan as a holiday day.
  function togglePlanHoliday(dayKey) {
    setPlanHolidayDays((prev) => (prev.includes(dayKey) ? prev.filter((k) => k !== dayKey) : [...prev, dayKey]));
  }
  // Takes a task out of the plan: bank tasks go back to the bank; a line you wrote is deleted.
  function removeFromWeekFocus(id) {
    if (isPlanNoteId(id)) {
      setPlanNotes((prev) => prev.filter((n) => n.id !== id));
      return;
    }
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, weekFocus: false, planDay: null, snoozeUntil: null } : t)));
  }
  // Earlier versions saved lines written into the plan as to-do items (which
  // put them in the bank). Move any of those over to the plan's own list.
  useEffect(() => {
    const legacy = todos.filter((t) => t.weekFocus && t.addedHere);
    if (legacy.length === 0) return;
    setPlanNotes((prev) => {
      const have = new Set(prev.map((n) => n.id));
      const added = legacy
        .map((t) => ({ id: 'pi_' + t.id, name: t.name, done: !!t.completed, dayKey: t.planDay || dayKeyOfDate(new Date()) }))
        .filter((n) => !have.has(n.id));
      return [...prev, ...added];
    });
    setTodos((prev) => prev.filter((t) => !(t.weekFocus && t.addedHere)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos]);
  // The little calendar icon on the To-do tab: puts a task on today's day of the
  // plan (or takes it off again).
  function toggleWeekFocus(id) {
    setTodos((prev) =>
      prev.map((t) => {
        if (t.id !== id || !t.name.trim()) return t;
        return t.weekFocus
          ? { ...t, weekFocus: false, planDay: null }
          : { ...t, weekFocus: true, planDay: todayDayKey, isFocus: false };
      })
    );
  }
  // Plans a chore or task onto a day of the week — the way to clear it from
  // "Needs attention" without doing it today. A chore gets a to-do of its own
  // (found or created in one step) so ticking it off resets the chore.
  function sendToDay(kind, id, dayKey) {
    if (kind === 'chore') {
      const chore = chores.find((c) => c.id === id);
      setTodos((prev) => {
        const existing = prev.find((t) => t.choreId === id && !t.completed);
        if (existing) return prev.map((t) => (t.id === existing.id ? { ...t, weekFocus: true, planDay: dayKey, isFocus: false } : t));
        if (!chore) return prev;
        return [...prev, { ...newTodoFor(chore.name, { weekFocus: true, planDay: dayKey }), choreId: id }];
      });
    } else {
      moveToDay(id, dayKey);
    }
  }
  // Swaps a randomly-pulled task for a different random one (the old one goes
  // back to the bank).
  function rerollPlanItem(id) {
    setTodos((prev) => {
      const current = prev.find((t) => t.id === id);
      if (!current || current.addedHere || current.dueDate || current.choreId || !current.planDay) return prev;
      const day = weekPlanDays.find((d) => d.key === current.planDay);
      if (!day) return prev;
      const without = prev.map((t) => (t.id === id ? { ...t, weekFocus: false, planDay: null } : t));
      const pick = drawForDay(without.filter((t) => t.id !== id), day);
      if (!pick) return prev;
      return without.map((t) => (t.id === pick.id ? { ...t, weekFocus: true, planDay: day.key, isFocus: false } : t));
    });
  }
  // The manual random fill: one random bank task for every day that's still
  // blank — today and the days ahead only, never days that have gone by.
  function fillBlankDays() {
    const todayKey = localDateKey(new Date().toISOString());
    setTodos((prev) => {
      let list = [...prev];
      for (const day of weekPlanDays) {
        if (day.lastDateKey < todayKey) continue; // days gone by (the weekend counts until Sunday ends)
        if (planHolidayDays.includes(day.key)) continue; // marked as a holiday day
        if (list.some((t) => t.weekFocus && t.planDay === day.key)) continue;
        if (planNotes.some((n) => n.dayKey === day.key)) continue; // you've written something there
        const pick = drawForDay(list, day);
        if (pick) list = list.map((t) => (t.id === pick.id ? { ...t, weekFocus: true, planDay: day.key, isFocus: false } : t));
      }
      return list;
    });
  }

  // "Begin a new week" (Monday–Sunday): the weekly-tab counterpart of New day.
  // Files the week that's ending in the weekly history, resets the habits on
  // weekly tabs, clears this week's one-off items, and starts the new week.
  function beginNewWeek() {
    const nowIso = new Date().toISOString();
    const closingDateKey = localDateKey(nowIso);
    const closingWeekStart = weekKeyFor(weekStartedAt || currentDate, 1);
    const tabIdSet = new Set(todayTabs.map((t) => t.id));
    const isWeekly = (h) => !h.fromWeekly && periodOfTab(todayTabs, tabOfItem(h, groups, tabIdSet)) === 'week';

    const closing = habits
      .filter((h) => isWeekly(h) && !(holidayActive && h.skipOnHoliday))
      .map((h) => ({ name: h.name, completed: h.completed, count: h.count || 0, target: h.targetCount || 1, cycleStart: closingWeekStart }));
    if (closing.length > 0) {
      setWeeklyGoalHistory([{ date: closingDateKey, snapshot: closing }, ...weeklyGoalHistory].slice(0, 12));
    }
    setHabits(
      habits.map((h) =>
        isWeekly(h) ? { ...h, completed: false, count: 0, ...(h.cadence === 'week' ? { cycleKey: weekKeyFor(nowIso, 1) } : {}) } : h
      )
    );
    setTodayLines((prev) => prev.filter((l) => periodOfTab(todayTabs, tabOfItem(l, groups, tabIdSet)) !== 'week'));
    // The week plan starts clean so nothing piles up: whatever you wrote into it is
    // deleted, finished tasks are filed away, and unfinished tasks pulled from
    // the bank go back there.
    setTodos((prev) =>
      prev
        .filter((t) => !(t.weekFocus && t.addedHere))
        .map((t) => (t.weekFocus ? { ...t, weekFocus: false, planDay: null, snoozeUntil: null } : t))
    );
    setPlanHolidayDays([]);
    setPlanNotes([]);
    setWeekStartedAt(nowIso);
  }


  // No hard cap — focus is now just "what I've chosen to work on today."
  function makeFocus(id) {
    setTodos((prev) => prev.map((t) => (t.id === id && t.name.trim() ? { ...t, isFocus: true, weekFocus: false, planDay: null, snoozeUntil: null } : t)));
  }


  // Atomically find-or-create a todo for a chore, then focus it — avoids the
  // stale-state bug where creating and focusing in two steps could drop the item.
  function focusChore(chore) {
    setTodos((prev) => {
      const existing = prev.find((t) => t.choreId === chore.id && !t.completed);
      if (existing) {
        if (existing.isFocus) return prev;
        return prev.map((t) => (t.id === existing.id ? { ...t, isFocus: true, weekFocus: false, planDay: null } : t));
      }
      return [
        ...prev,
        { id: 't_' + Date.now(), choreId: chore.id, name: chore.name, dueDate: '', isFocus: true, completed: false, completedAt: null, skipOnHoliday: false, weekendOnly: false, isWork: false },
      ];
    });
  }

  function removeFromFocus(id) {
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, isFocus: false } : t)));
  }

  function reorderFocusTodos(draggedId, targetId) {
    setTodos((prev) => reorderById(prev, draggedId, targetId));
  }

  function toggleHolidayMode() {
    const next = !isHolidayMode;
    setIsHolidayMode(next);
    if (next) {
      setTodos(todos.map((t) => (t.isFocus && t.skipOnHoliday ? { ...t, isFocus: false } : t)));
      if (!holidayStartedAt) setHolidayStartedAt(Date.now());
    } else if (!dayIsHoliday && holidayStartedAt) {
      // Holiday was only switched on during today (e.g. by mistake), so
      // switching it off undoes it straight away. If today was begun as a
      // holiday, it stays one until the next New day instead — see beginNewDay.
      const pausedMs = Date.now() - holidayStartedAt;
      setChores((prev) => prev.map((c) => (c.skipOnHoliday ? { ...c, lastDone: c.lastDone + pausedMs } : c)));
      setHolidayStartedAt(null);
    }
  }


  return (
    <div className="app">
      <Header
        coverImage={coverImage}
        setCoverImage={setCoverImage}
        coverPosition={coverPosition}
        setCoverPosition={setCoverPosition}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        tabOrder={safeTabOrder}
        setTabOrder={setTabOrder}
        currentDate={currentDate}
        title={title}
        setTitle={setTitle}
        user={user}
        signOut={signOut}
        syncStatus={syncStatus}
        syncError={syncError}
        downloadBackup={downloadBackup}
        restoreFromFile={restoreFromFile}
      />

      {activeTab === 'habits' && (
        <TodayView
          habits={habits}
          setHabitCount={setHabitCount}
          groups={groups}
          toggleGroupCollapsed={toggleGroupCollapsed}
          onBeginNewDay={beginNewDay}
          todos={todos}
          toggleTodo={toggleTodo}
          removeFromFocus={removeFromFocus}
          makeFocus={makeFocus}
          focusChore={focusChore}
          isHolidayMode={holidayActive}
          holidayModeOn={isHolidayMode}
          holidayEndsAtNewDay={dayIsHoliday && !isHolidayMode}
          toggleHolidayMode={toggleHolidayMode}
          chores={chores}
          resetChore={resetChore}
          notes={notes}
          setNotes={setNotes}
          activeNoteId={activeNoteId}
          setActiveNoteId={setActiveNoteId}
          dailyNoteText={dailyNoteText}
          setDailyNoteText={setDailyNoteText}
          dailyNoteImage={dailyNoteImage}
          setDailyNoteImage={setDailyNoteImage}
          officeDays={officeDays}
          setOfficeDays={setOfficeDays}
          toggleOfficeDay={toggleOfficeDay}
          currentDate={currentDate}
          weeklyHabits={weeklyHabits}
          habitHistory={habitHistory}
          setHabitHistory={setHabitHistory}
          weeklyGoalHistory={weeklyGoalHistory}
          setWeeklyGoalHistory={setWeeklyGoalHistory}
          monthlyGoalHistory={monthlyGoalHistory}
          setMonthlyGoalHistory={setMonthlyGoalHistory}
          dailyPriorities={dailyPriorities}
          setDailyPriorities={setDailyPriorities}
          todayLines={todayLines}
          setTodayLines={setTodayLines}
          todayTabs={todayTabs}
          weekStartedAt={weekStartedAt}
          onBeginNewWeek={beginNewWeek}
          addPlanTodo={addPlanTodo}
          moveToDay={moveToDay}
          dropOnRow={dropOnRow}
          removeFromWeekFocus={removeFromWeekFocus}
          rerollPlanItem={rerollPlanItem}
          fillBlankDays={fillBlankDays}
          planHolidayDays={planHolidayDays}
          togglePlanHoliday={togglePlanHoliday}
          planNotes={planNotes}
          activities={activities}
          logActivity={logActivity}
          unlogActivity={unlogActivity}
          canPullRandom={canPullRandom}
          pullRandomForToday={pullRandomForToday}
          onOpenTodo={() => setActiveTab('todo')}
          updateTodoName={updateTodoName}
          deleteTodo={deleteTodo}
          addFocusTodo={addFocusTodo}
          reorderFocusTodos={reorderFocusTodos}
          sendToDay={sendToDay}
        />
      )}
      {activeTab === 'manage' && (
        <ManageHabitsView
          habits={habits}
          addHabit={addHabit}
          editHabit={editHabit}
          deleteHabit={deleteHabit}
          removeHabitOnly={removeHabitOnly}
          removeInjectedInstances={removeInjectedInstances}
          reorderHabits={reorderHabits}
          groups={groups}
          todayTabs={todayTabs}
          setTodayTabs={setTodayTabs}
          deleteTab={deleteTab}
          moveHabitToTab={moveHabitToTab}
          addDaySpecific={addDaySpecific}
          updateDaySpecific={updateDaySpecific}
          placeGroup={placeGroup}
          addGroup={addGroup}
          deleteGroup={deleteGroup}
          moveGroup={moveGroup}
          renameGroup={renameGroup}
          weeklyHabits={weeklyHabits}
          setWeeklyHabits={setWeeklyHabits}
        />
      )}
      {activeTab === 'todo' && (
        <TodoView
          todos={todos}
          setTodos={setTodos}
          toggleTodo={toggleTodo}
          editTodo={editTodo}
          deleteTodo={deleteTodo}
          makeFocus={makeFocus}
          removeFromFocus={removeFromFocus}
          toggleTodoSkipHoliday={toggleTodoSkipHoliday}
          toggleTodoWeekendOnly={toggleTodoWeekendOnly}
          toggleWeekFocus={toggleWeekFocus}
          chores={chores}
          resetChore={resetChore}
          focusChore={focusChore}
          sendToDay={sendToDay}
          planDays={weekPlanDays}
          todoCategories={todoCategories}
          setTodoCategories={setTodoCategories}
          isHolidayMode={holidayActive}
        />
      )}
      {activeTab === 'activities' && (
        <ActivitiesView
          activities={activities}
          addActivity={addActivity}
          renameActivity={renameActivity}
          setActivityTarget={setActivityTarget}
          deleteActivity={deleteActivity}
          logActivity={logActivity}
          unlogActivity={unlogActivity}
        />
      )}

      {activeTab === 'chores' && (
        <ChoresView chores={chores} setChores={setChores} resetChore={resetChore} isHolidayMode={holidayActive} />
      )}
      {activeTab === 'insights' && (
        <InsightsView
          habits={habits}
          habitHistory={habitHistory}
          weeklyGoalHistory={weeklyGoalHistory}
          monthlyGoalHistory={monthlyGoalHistory}
          todos={todos}
          groups={groups}
          todayTabs={todayTabs}
          weeklyHabits={weeklyHabits}
          officeDays={officeDays}
          currentDate={currentDate}
        />
      )}
    </div>
  );
}
