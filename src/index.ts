import 'dotenv/config';
import { Telegraf, Context } from 'telegraf';
import { message } from 'telegraf/filters';
import {
  generatePost,
  generateVariants,
  rewriteDraft,
  generateHooks,
  generateRandomPost,
  generatePostInStyle,
  GeneratedPost,
} from './claude';
import { isAuthorized, authorize } from './auth';
import { initReminder, markDone, markNotYet, startReminderLoop } from './reminders';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ACCESS_PASSWORD = process.env.ACCESS_PASSWORD;

if (!BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is not set');
if (!ACCESS_PASSWORD) throw new Error('ACCESS_PASSWORD is not set');
if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const bot = new Telegraf(BOT_TOKEN);

// Пользователи, ожидающие ввода пароля
const awaitingPassword = new Set<number>();
// Пользователи в режиме переписывания черновика
const awaitingRewrite = new Set<number>();
// Пользователи, от которых ждём сэмплы постов для указанного профиля (userId -> URL профиля)
const awaitingProfilePosts = new Map<number, string>();

// ===== MIDDLEWARE: проверка авторизации =====
async function requireAuth(ctx: Context, next: () => Promise<void>): Promise<void> {
  const userId = ctx.from?.id;
  if (!userId) return;

  if (isAuthorized(userId)) {
    return next();
  }

  await ctx.reply(
    '🔒 Требуется доступ.\n\nОтправь пароль, чтобы разблокировать бота, или используй /start.',
  );
  awaitingPassword.add(userId);
}

// ===== /start =====
bot.command('start', async (ctx) => {
  const userId = ctx.from.id;

  if (isAuthorized(userId)) {
    await ctx.reply(
      `👋 С возвращением, ${ctx.from.first_name}!\n\n` +
        `Доступные команды:\n` +
        `/post <тема> — сгенерировать LinkedIn-пост\n` +
        `/variants <тема> — 3 разных угла подачи\n` +
        `/hooks <тема> — 5 кликбейтных хуков\n` +
        `/rewrite — переписать черновик (черновик пришли следующим сообщением)\n` +
        `/random — пост на случайную тему в твоём стиле\n` +
        `/profile <url> — пост в стиле указанного автора (по сэмплам его постов)\n` +
        `/help — показать это сообщение`,
    );
    return;
  }

  awaitingPassword.add(userId);
  await ctx.reply(
    `👋 Привет, ${ctx.from.first_name}!\n\n` +
      `Это приватный генератор LinkedIn-постов.\n` +
      `Отправь пароль, чтобы продолжить.`,
  );
});

// ===== /help =====
bot.command('help', requireAuth, async (ctx) => {
  await ctx.reply(
    `📚 Команды:\n\n` +
      `/post <тема> — сгенерировать полный LinkedIn-пост\n` +
      `Пример: /post Why AI is making senior devs lazy\n\n` +
      `/variants <тема> — 3 разных угла подачи для одной темы\n\n` +
      `/hooks <тема> — 5 вариантов кликбейтных хуков\n\n` +
      `/rewrite — затем пришли текст черновика; перепишу его в твоём стиле\n\n` +
      `/random — пост на случайную тему (бот сам выберет угол)\n\n` +
      `/profile <url> — пост в стиле другого автора. После команды пришли 3–5 его постов одним сообщением (разделяй "---" или пустой строкой).\n\n` +
      `💡 Совет: чем подробнее тема, тем лучше результат. Опиши тезис, а не просто ключевое слово.`,
  );
});

// ===== /post =====
bot.command('post', requireAuth, async (ctx) => {
  const topic = ctx.message.text.replace(/^\/post(@\w+)?\s*/, '').trim();

  if (!topic) {
    await ctx.reply(
      '📝 Укажи тему.\n\nПример:\n/post Why Cursor is overrated compared to Claude Code',
    );
    return;
  }

  await ctx.reply('✍️ Пишу твой пост и генерирую картинку...');
  try {
    const generated = await generatePost(topic);
    await sendPostWithImage(ctx, generated);
  } catch (err) {
    console.error('Ошибка generatePost:', err);
    await ctx.reply('❌ Что-то пошло не так. Проверь логи и попробуй снова.');
  }
});

// ===== /variants =====
bot.command('variants', requireAuth, async (ctx) => {
  const topic = ctx.message.text.replace(/^\/variants(@\w+)?\s*/, '').trim();

  if (!topic) {
    await ctx.reply('📝 Укажи тему.\n\nПример:\n/variants The real reason I left Cursor');
    return;
  }

  await ctx.reply('✍️ Генерирую 3 варианта с картинками (это займёт ~30 секунд)...');
  try {
    const variants = await generateVariants(topic);
    for (let i = 0; i < variants.length; i++) {
      const header = `===== ВАРИАНТ ${i + 1} =====`;
      await sendPostWithImage(ctx, variants[i], header);
    }
  } catch (err) {
    console.error('Ошибка generateVariants:', err);
    await ctx.reply('❌ Что-то пошло не так. Проверь логи и попробуй снова.');
  }
});

// ===== /hooks =====
bot.command('hooks', requireAuth, async (ctx) => {
  const topic = ctx.message.text.replace(/^\/hooks(@\w+)?\s*/, '').trim();

  if (!topic) {
    await ctx.reply('📝 Укажи тему.\n\nПример:\n/hooks AI replacing junior devs');
    return;
  }

  await ctx.reply('🎣 Генерирую хуки...');
  try {
    const hooks = await generateHooks(topic);
    await ctx.reply(hooks);
  } catch (err) {
    console.error('Ошибка generateHooks:', err);
    await ctx.reply('❌ Что-то пошло не так. Проверь логи и попробуй снова.');
  }
});

// ===== /rewrite =====
bot.command('rewrite', requireAuth, async (ctx) => {
  const userId = ctx.from.id;
  awaitingRewrite.add(userId);
  await ctx.reply('📝 Пришли текст черновика следующим сообщением — перепишу его в твоём стиле.');
});

// ===== /profile =====
bot.command('profile', requireAuth, async (ctx) => {
  const url = ctx.message.text.replace(/^\/profile(@\w+)?\s*/, '').trim();

  if (!url) {
    await ctx.reply(
      '📝 Пришли ссылку на профиль.\n\nПример:\n/profile https://www.linkedin.com/in/alexleus/',
    );
    return;
  }

  if (!/^https?:\/\//i.test(url)) {
    await ctx.reply('❌ Это не похоже на ссылку. Пришли полный URL, начиная с https://');
    return;
  }

  awaitingProfilePosts.set(ctx.from.id, url);
  await ctx.reply(
    `🔗 Профиль принят:\n${url}\n\n` +
      `Теперь пришли 3–5 постов этого человека ОДНИМ сообщением. ` +
      `Разделяй их строкой "---" или пустой строкой. ` +
      `Я проанализирую стиль и напишу новый пост (и картинку) в этом стиле.`,
  );
});

// ===== /random =====
bot.command('random', requireAuth, async (ctx) => {
  await ctx.reply('🎲 Сам выбираю тему и пишу пост с картинкой...');
  try {
    const generated = await generateRandomPost();
    await sendPostWithImage(ctx, generated);
  } catch (err) {
    console.error('Ошибка generateRandomPost:', err);
    await ctx.reply('❌ Что-то пошло не так. Проверь логи и попробуй снова.');
  }
});

// ===== ОБРАБОТЧИК ТЕКСТА (пароль, переписывание, fallback) =====
bot.on(message('text'), async (ctx) => {
  const userId = ctx.from.id;
  const text = ctx.message.text;

  // Пропускаем команды — они обрабатываются выше
  if (text.startsWith('/')) return;

  // 1. Поток ввода пароля
  if (awaitingPassword.has(userId)) {
    if (text.trim() === ACCESS_PASSWORD) {
      authorize(userId);
      initReminder(userId);
      awaitingPassword.delete(userId);
      await ctx.reply(
        '✅ Доступ открыт!\n\n' +
          'Команды:\n' +
          '/post <тема> — полный пост\n' +
          '/variants <тема> — 3 угла подачи\n' +
          '/hooks <тема> — 5 хуков\n' +
          '/rewrite — переписать черновик\n' +
          '/random — пост на случайную тему\n' +
          '/profile <url> — пост в стиле другого автора\n' +
          '/help — полная справка\n\n' +
          '📌 Буду напоминать каждые 4 дня о постах.',
      );
    } else {
      await ctx.reply('❌ Неверный пароль. Попробуй ещё раз.');
    }
    return;
  }

  // 2. Поток генерации в стиле чужого профиля (сэмплы постов)
  if (awaitingProfilePosts.has(userId)) {
    const profileUrl = awaitingProfilePosts.get(userId)!;
    awaitingProfilePosts.delete(userId);
    if (!isAuthorized(userId)) {
      await ctx.reply('🔒 Нет доступа.');
      return;
    }
    await ctx.reply('🔍 Анализирую стиль автора и пишу пост в нём...');
    try {
      const generated = await generatePostInStyle(text, profileUrl);
      await sendPostWithImage(ctx, generated);
    } catch (err) {
      console.error('Ошибка generatePostInStyle:', err);
      await ctx.reply('❌ Что-то пошло не так. Проверь логи и попробуй снова.');
    }
    return;
  }

  // 3. Поток переписывания черновика
  if (awaitingRewrite.has(userId)) {
    awaitingRewrite.delete(userId);
    if (!isAuthorized(userId)) {
      await ctx.reply('🔒 Нет доступа.');
      return;
    }
    await ctx.reply('✍️ Переписываю в твоём стиле и генерирую картинку...');
    try {
      const rewritten = await rewriteDraft(text);
      await sendPostWithImage(ctx, rewritten);
    } catch (err) {
      console.error('Ошибка rewriteDraft:', err);
      await ctx.reply('❌ Что-то пошло не так. Проверь логи и попробуй снова.');
    }
    return;
  }

  // 4. Fallback для авторизованных — воспринимаем сообщение как тему для /post
  if (isAuthorized(userId)) {
    await ctx.reply('✍️ Воспринимаю сообщение как тему и пишу пост...');
    try {
      const generated = await generatePost(text);
      await sendPostWithImage(ctx, generated);
    } catch (err) {
      console.error('Ошибка generatePost:', err);
      await ctx.reply('❌ Что-то пошло не так. Проверь логи и попробуй снова.');
    }
    return;
  }

  // 5. Fallback для неавторизованных
  await ctx.reply('🔒 Сначала используй /start и введи пароль.');
});

// ===== Отправка поста с картинкой =====
async function sendPostWithImage(
  ctx: Context,
  generated: GeneratedPost,
  header?: string,
): Promise<void> {
  const fullText = header ? `${header}\n\n${generated.post}` : generated.post;
  const chunks = splitMessage(fullText, 4000);
  for (const chunk of chunks) {
    await ctx.reply(chunk);
  }

  if (!generated.imagePrompt) return;

  try {
    const image = await fetchPollinationsImage(generated.imagePrompt);
    await ctx.replyWithPhoto({ source: image });
  } catch (err) {
    console.error('Ошибка генерации картинки:', err);
    await ctx.reply('⚠️ Не удалось сгенерировать картинку, но пост готов.');
  }
}

// ===== Скачивание картинки с Pollinations =====
async function fetchPollinationsImage(prompt: string): Promise<Buffer> {
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=1024&height=1024&nologo=true&model=flux`;

  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) {
    throw new Error(`Pollinations responded ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

// ===== Утилита: разбиение длинных сообщений =====
function splitMessage(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let current = '';
  for (const line of text.split('\n')) {
    if ((current + '\n' + line).length > maxLen) {
      chunks.push(current);
      current = line;
    } else {
      current = current ? current + '\n' + line : line;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// ===== Кнопки напоминаний =====
bot.action('reminder_done', async (ctx) => {
  const userId = ctx.from?.id;
  if (!userId) return;
  markDone(userId);
  await ctx.answerCbQuery('🎉 Красавчик! Напомню через 4 дня.');
  try {
    await ctx.editMessageText('✅ Отлично! Следующее напоминание через 4 дня.');
  } catch {
    // Сообщение могло быть удалено/устареть — молча игнорируем
  }
});

bot.action('reminder_notyet', async (ctx) => {
  const userId = ctx.from?.id;
  if (!userId) return;
  markNotYet(userId);
  await ctx.answerCbQuery('Напомню через 3 часа.');
  try {
    await ctx.editMessageText('⏳ Ок, напомню через 3 часа.');
  } catch {
    // То же — игнорируем ошибку редактирования
  }
});

// ===== ОБРАБОТКА ОШИБОК =====
bot.catch((err, ctx) => {
  console.error(`Ошибка при обработке update ${ctx.update.update_id}:`, err);
});

// ===== ЗАПУСК =====
bot.launch(() => {
  console.log('🤖 Бот запущен...');
  startReminderLoop(bot);
});

// Корректное завершение работы
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
