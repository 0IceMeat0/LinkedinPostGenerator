import fs from 'fs';
import path from 'path';
import { Telegraf, Markup } from 'telegraf';
import { listAuthorized } from './auth';

const STORAGE_PATH = path.join(process.cwd(), 'reminders.json');

// Интервал между успешными "сделал" и следующим напоминанием — 4 дня
const CYCLE_MS = 4 * 24 * 60 * 60 * 1000;
// Интервал повторного напоминания, если юзер нажал "ещё нет" или проигнорил — 3 часа
const NAG_MS = 3 * 60 * 60 * 1000;
// Частота тикера — раз в минуту достаточно для такой точности
const TICK_MS = 60 * 1000;

interface Reminder {
  userId: number;
  nextReminderAt: number; // unix ms
  mode: 'cycle' | 'nagging';
}

interface RemindersStore {
  items: Reminder[];
}

function readStore(): RemindersStore {
  try {
    if (!fs.existsSync(STORAGE_PATH)) return { items: [] };
    const raw = fs.readFileSync(STORAGE_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { items: [] };
  }
}

function writeStore(store: RemindersStore): void {
  fs.writeFileSync(STORAGE_PATH, JSON.stringify(store, null, 2));
}

// Создаёт запись напоминания для юзера, если её ещё нет
export function initReminder(userId: number): void {
  const store = readStore();
  if (store.items.some((r) => r.userId === userId)) return;
  store.items.push({
    userId,
    nextReminderAt: Date.now() + CYCLE_MS,
    mode: 'cycle',
  });
  writeStore(store);
}

// Юзер подтвердил "сделал" — перезапускаем цикл на 4 дня
export function markDone(userId: number): void {
  const store = readStore();
  const existing = store.items.find((r) => r.userId === userId);
  const next: Reminder = {
    userId,
    nextReminderAt: Date.now() + CYCLE_MS,
    mode: 'cycle',
  };
  if (existing) {
    Object.assign(existing, next);
  } else {
    store.items.push(next);
  }
  writeStore(store);
}

// Юзер нажал "ещё нет" — напомним через 3 часа
export function markNotYet(userId: number): void {
  const store = readStore();
  const existing = store.items.find((r) => r.userId === userId);
  const next: Reminder = {
    userId,
    nextReminderAt: Date.now() + NAG_MS,
    mode: 'nagging',
  };
  if (existing) {
    Object.assign(existing, next);
  } else {
    store.items.push(next);
  }
  writeStore(store);
}

const REMINDER_TEXT =
  '⏰ Время для постов!\n\nТы уже сделал пост и 2 варианта на этой неделе?';

const REMINDER_KEYBOARD = Markup.inlineKeyboard([
  [
    Markup.button.callback('✅ Сделал', 'reminder_done'),
    Markup.button.callback('⏳ Ещё нет', 'reminder_notyet'),
  ],
]);

// Один проход: находим юзеров, у которых наступило время, шлём напоминание и двигаем таймер на 3 часа
async function tick(bot: Telegraf): Promise<void> {
  const now = Date.now();
  const store = readStore();
  let changed = false;

  for (const r of store.items) {
    if (r.nextReminderAt > now) continue;
    try {
      await bot.telegram.sendMessage(r.userId, REMINDER_TEXT, REMINDER_KEYBOARD);
    } catch (err) {
      // Юзер мог заблокировать бота — логируем, но не крашимся
      console.error(`Не удалось отправить напоминание userId=${r.userId}:`, err);
    }
    // Если юзер не отреагирует, повторим через 3 часа
    r.nextReminderAt = now + NAG_MS;
    r.mode = 'nagging';
    changed = true;
  }

  if (changed) writeStore(store);
}

// Запускает цикл напоминаний. Синхронизирует записи с уже авторизованными юзерами.
export function startReminderLoop(bot: Telegraf): void {
  for (const userId of listAuthorized()) {
    initReminder(userId);
  }
  setInterval(() => {
    tick(bot).catch((err) => console.error('Ошибка тикера напоминаний:', err));
  }, TICK_MS);
}
