# Telegram-бот сбора email (`@iloyou739bot`, Задача №2)

Serverless-бот для задания №2 LENIVINS.AI ([`@iloyou739bot`](https://t.me/iloyou739bot)): принимает email в Telegram (отдельно или внутри текста, включая несколько адресов в одном сообщении) и записывает каждую почту новой строкой в Google Таблицу на лист **«Задача 2»**.

## Архитектура

```text
Telegram (@iloyou...)
   │  Webhook POST + X-Telegram-Bot-Api-Secret-Token
   ▼
Cloudflare Worker (bot/src/worker.js)
   │  Извлекает/валидирует email, проверяет команды /start и /help
   │  Всегда отвечает Telegram HTTP 200 OK (без повторов из-за 302 GAS)
   ▼  POST JSON + SHARED_SECRET (redirect: follow)
Google Apps Script Web App (bot/gas/Code.gs)
   │  LockService (защита от гонок), проверка дублей, время МСК
   ▼
Google Таблица → лист «Задача 2» (Email | Дата и время (МСК) | Telegram)
```

## Структура файлов

- `src/email.js` — извлечение и валидация email из произвольного текста.
- `src/worker.js` — Cloudflare Worker (Telegram Webhook + вызов Apps Script + ответ пользователю).
- `gas/Code.gs` — Google Apps Script Web App, привязанный к Google Таблице.
- `scripts/set-webhook.mjs` — регистрация и проверка Telegram webhook.
- `test/worker.test.js` — модульные и интеграционные тесты (`node --test`).

## Проверка локально

```bash
cd bot
npm test
```

## Деплой

1. **Google Apps Script:** откройте Google Таблицу → `Расширения → Apps Script` → вставьте `gas/Code.gs` → в `Настройки проекта → Свойства скрипта` добавьте `SHARED_SECRET` → `Начать развертывание → Веб-приложение` (Выполнять от имени: `Меня`, Доступ: `Все`) → скопируйте URL `/exec`.
2. **Cloudflare Workers:**
   ```bash
   cd bot
   npx wrangler login
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   npx wrangler secret put GAS_WEBAPP_URL
   npx wrangler secret put GAS_SHARED_SECRET
   npx wrangler deploy
   ```
3. **Регистрация webhook:**
   ```bash
   TELEGRAM_BOT_TOKEN=... WEBHOOK_URL=https://<worker>.workers.dev/webhook TELEGRAM_WEBHOOK_SECRET=... npm run set-webhook
   ```
