import { extractEmails } from './email.js';

const GAS_TIMEOUT_MS = 15000;
const TELEGRAM_TIMEOUT_MS = 10000;

/**
 * Constant-time string comparison for webhook secret verification.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

/**
 * Formats Telegram sender identifier for the "Telegram" column.
 * Prefers @username; falls back to display name + numeric id.
 * @param {object|undefined} from
 * @returns {string}
 */
export function formatTelegramUser(from) {
  if (!from || typeof from !== 'object') {
    return 'unknown';
  }
  if (typeof from.username === 'string' && from.username.trim()) {
    return '@' + from.username.trim();
  }
  const fullName = [from.first_name, from.last_name]
    .filter(part => typeof part === 'string' && part.trim())
    .join(' ')
    .trim();
  const idPart = from.id != null ? `id:${from.id}` : '';
  if (fullName && idPart) {
    return `${fullName} (${idPart})`;
  }
  return fullName || idPart || 'unknown';
}

/**
 * Builds the confirmation message sent back to the user after saving to Sheets.
 * @param {Array<{email: string, row: number, duplicate: boolean}>} saved
 * @param {string} [sheetUrl]
 * @returns {string}
 */
export function formatSaveReply(saved, sheetUrl) {
  const lines = [];
  if (saved.length === 1) {
    const item = saved[0];
    if (item.duplicate) {
      lines.push(`Email уже встречался в базе, но я всё равно записал его новой строкой (#${item.row}):`);
    } else {
      lines.push(`Готово! Сохранил email на лист «Задача 2» (строка #${item.row}):`);
    }
    lines.push(`• ${item.email}`);
  } else {
    lines.push(`Готово! Сохранил ${saved.length} email на лист «Задача 2»:`);
    for (const item of saved) {
      const note = item.duplicate ? ' (повтор, записан новой строкой)' : '';
      lines.push(`• ${item.email} — строка #${item.row}${note}`);
    }
  }

  if (sheetUrl) {
    lines.push('', `Таблица: ${sheetUrl}`);
  }
  return lines.join('\n');
}

export async function callTelegramApi(env, method, payload, fetchImpl = fetch) {
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`;
  const response = await fetchImpl(url, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS)
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) {
    throw new Error(`Telegram ${method} failed (${response.status}): ${JSON.stringify(data)}`);
  }
  return data.result;
}

/**
 * Calls Telegram Bot API sendMessage.
 * @param {object} env
 * @param {number|string} chatId
 * @param {string} text
 * @param {typeof fetch} fetchImpl
 */
export async function sendTelegramMessage(env, chatId, text, fetchImpl = fetch) {
  await callTelegramApi(
    env,
    'sendMessage',
    {
      chat_id: chatId,
      text,
      disable_web_page_preview: true
    },
    fetchImpl
  );
}

/**
 * Appends one or more emails to the "Задача 2" sheet via Google Apps Script Web App.
 * Follows Google's 302 redirect automatically.
 * @param {object} env
 * @param {string[]} emails
 * @param {string} telegramUser
 * @param {typeof fetch} fetchImpl
 * @returns {Promise<Array<{email: string, row: number, duplicate: boolean}>>}
 */
export async function appendEmailsToSheet(env, emails, telegramUser, fetchImpl = fetch) {
  const response = await fetchImpl(env.GAS_WEBAPP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      secret: env.GAS_SHARED_SECRET || '',
      emails,
      telegram: telegramUser
    }),
    signal: AbortSignal.timeout(GAS_TIMEOUT_MS)
  });

  const rawText = await response.text();
  if (!response.ok) {
    throw new Error(`Apps Script HTTP ${response.status}: ${rawText.slice(0, 300)}`);
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`Apps Script returned non-JSON: ${rawText.slice(0, 300)}`);
  }

  if (!data || data.ok !== true || !Array.isArray(data.saved)) {
    throw new Error(`Apps Script error: ${data?.error || 'invalid response'}`);
  }

  return data.saved;
}

/**
 * Processes a single Telegram Update object.
 * @param {object} update
 * @param {object} env
 * @param {typeof fetch} [fetchImpl]
 */
export async function handleUpdate(update, env, fetchImpl = fetch) {
  const message = update?.message;
  if (!message || !message.chat?.id) {
    return { handled: false, reason: 'no_message' };
  }

  const chatId = message.chat.id;
  const text = (message.text ?? message.caption ?? '').trim();

  if (/^\/start(?:@\w+)?(?:\s|$)/i.test(text)) {
    const lines = [
      'Привет! Отправьте мне любой email (можно прямо внутри текста) — я сразу запишу его в Google Таблицу на лист «Задача 2».',
      '',
      'Например: hr@lenivins.ai'
    ];
    if (env.SHEET_URL) {
      lines.push('', `Таблица: ${env.SHEET_URL}`);
    }
    await sendTelegramMessage(env, chatId, lines.join('\n'), fetchImpl);
    return { handled: true, action: 'start' };
  }

  if (/^\/help(?:@\w+)?(?:\s|$)/i.test(text)) {
    const lines = [
      'Как пользоваться ботом:',
      '1. Отправьте один или несколько email в сообщении (можно вместе с обычным текстом).',
      '2. Бот проверит формат и добавит каждую почту новой строкой на лист «Задача 2» с датой/временем по МСК и вашим Telegram.',
      '3. Если email уже был в базе, он всё равно добавится новой строкой с отметкой о повторе в ответе.'
    ];
    if (env.SHEET_URL) {
      lines.push('', `Таблица: ${env.SHEET_URL}`);
    }
    await sendTelegramMessage(env, chatId, lines.join('\n'), fetchImpl);
    return { handled: true, action: 'help' };
  }

  const emails = extractEmails(text);
  if (emails.length === 0) {
    await sendTelegramMessage(
      env,
      chatId,
      'Не нашёл корректный email в сообщении. Отправьте адрес в формате name@example.com — я сразу добавлю его на лист «Задача 2».',
      fetchImpl
    );
    return { handled: true, action: 'invalid_input' };
  }

  const telegramUser = formatTelegramUser(message.from);
  try {
    const saved = await appendEmailsToSheet(env, emails, telegramUser, fetchImpl);
    const reply = formatSaveReply(saved, env.SHEET_URL);
    await sendTelegramMessage(env, chatId, reply, fetchImpl);
    return { handled: true, action: 'saved', count: saved.length };
  } catch (err) {
    console.error('Failed to save email to Google Sheet:', err);
    await sendTelegramMessage(
      env,
      chatId,
      'Не удалось сохранить email в Google Таблицу. Попробуйте отправить сообщение ещё раз через несколько секунд.',
      fetchImpl
    );
    return { handled: true, action: 'gas_error', error: String(err) };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return Response.json({ ok: true, service: 'lenivins-email-bot' });
    }

    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    if (url.pathname !== '/' && url.pathname !== '/webhook' && url.pathname !== '/setup') {
      return new Response('Not Found', { status: 404 });
    }

    if (env.TELEGRAM_WEBHOOK_SECRET) {
      const incomingSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
      if (!safeEqual(incomingSecret, env.TELEGRAM_WEBHOOK_SECRET)) {
        return new Response('Unauthorized', { status: 401 });
      }
    }

    if (url.pathname === '/setup') {
      if (!env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response('Forbidden: TELEGRAM_WEBHOOK_SECRET required', { status: 403 });
      }
      try {
        const webhookUrl = `${url.origin}/webhook`;
        await callTelegramApi(env, 'setWebhook', {
          url: webhookUrl,
          secret_token: env.TELEGRAM_WEBHOOK_SECRET,
          allowed_updates: ['message']
        });
        await callTelegramApi(env, 'setMyCommands', {
          commands: [
            { command: 'start', description: 'Начать работу с ботом' },
            { command: 'help', description: 'Как отправить email в таблицу' }
          ]
        });
        await callTelegramApi(env, 'setMyShortDescription', {
          short_description: 'Сохраняет отправленные email в Google Таблицу (лист «Задача 2»).'
        });
        const me = await callTelegramApi(env, 'getMe');
        const info = await callTelegramApi(env, 'getWebhookInfo');
        return Response.json({
          ok: true,
          bot: '@' + me.username,
          webhook: {
            url: info.url,
            pending_update_count: info.pending_update_count,
            last_error_message: info.last_error_message || null
          }
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 500 });
      }
    }

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response('Bad Request', { status: 400 });
    }

    try {
      await handleUpdate(update, env, fetch);
    } catch (err) {
      console.error('Unhandled webhook error:', err);
    }

    // Always return 200 OK to Telegram after auth so Telegram never loops retries.
    return Response.json({ ok: true });
  }
};
