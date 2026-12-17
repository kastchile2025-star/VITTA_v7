// Reminders while VITTA is open: each meal of today's menu at its time, and water when the day is behind.
// The page shows them as desktop notifications, or inside VITTA when the browser does not allow them.
// No DOM access.
import { WATER_GOAL_ML } from './data.js';
import { formatDateISO } from './dates.js';
import { getScaledDayMeals, getScheduledMeals } from './menu.js';
import { GLASS_ML } from './diary.js';
import { peekDayLog, state } from './state.js';

// Water checks: the glasses expected by then grow evenly from 8:00 to 21:00.
export const WATER_REMINDER_HOURS = [10, 12, 14, 16, 18, 20];

export function getReminderSettings() {
  const saved = state.reminders;
  return { meals: saved?.meals === true, water: saved?.water === true };
}

export function setReminder(kind, enabled) {
  if (!['meals', 'water'].includes(kind)) return false;
  state.reminders = { ...getReminderSettings(), [kind]: enabled === true };
  return true;
}

export function expectedWaterBy(hour) {
  const share = Math.min(1, Math.max(0, (hour - 8) / 13));
  return Math.floor((WATER_GOAL_ML * share) / GLASS_ML) * GLASS_ML;
}

const minuteOfDay = date => date.getHours() * 60 + date.getMinutes();
const minuteOfTime = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// The reminders whose time came after `since` and up to `now`, both on today. A page opened late does not
// show the ones it missed: it starts checking from when it was opened.
export function dueReminders(since, now) {
  const settings = getReminderSettings();
  const today = formatDateISO(now);
  const log = peekDayLog(today);
  if ((!settings.meals && !settings.water) || log.closed) return [];
  const from = formatDateISO(since) === today ? minuteOfDay(since) : -1;
  const to = minuteOfDay(now);
  const due = minute => minute > from && minute <= to;
  const reminders = [];
  if (settings.meals) {
    const dayIdx = (now.getDay() + 6) % 7;
    const meals = getScheduledMeals(dayIdx).filter(({ key, time }) => due(minuteOfTime(time))
      && !log.meals[key].length && !log.skippedMeals[key]);
    const dishes = meals.length ? getScaledDayMeals(dayIdx).meals : {};
    for (const { key, label, time } of meals) {
      reminders.push({ id: `${today}-${key}`, title: `${label} · ${time}`, body: `En tu menú: ${dishes[key].name}.` });
    }
  }
  if (settings.water) {
    for (const hour of WATER_REMINDER_HOURS) {
      if (!due(hour * 60) || log.waterMl >= expectedWaterBy(hour)) continue;
      reminders.push({ id: `${today}-agua-${hour}`, title: 'Agua', body: `Llevas ${log.waterMl} de ${WATER_GOAL_ML} ml hoy. A esta hora la meta es ${expectedWaterBy(hour)} ml.` });
    }
  }
  return reminders;
}
