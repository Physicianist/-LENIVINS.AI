#!/usr/bin/env node
/**
 * Registers (or checks) the Telegram bot webhook for the deployed Cloudflare Worker.
 *
 * Required environment variables:
 *   TELEGRAM_BOT_TOKEN      - Bot token from @BotFather
 *   WEBHOOK_URL             - Deployed Worker URL, e.g. https://lenivins-email-bot.<subdomain>.workers.dev/webhook
 *   TELEGRAM_WEBHOOK_SECRET - Same secret configured in Cloudflare Worker
 */

const token = process.env.TELEGRAM_BOT_TOKEN;
const webhookUrl = process.env.WEBHOOK_URL;
const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token) {
  console.error('Missing TELEGRAM_BOT_TOKEN environment variable.');
  process.exit(1);
}

async function callTelegram(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(`${method} failed: ${JSON.stringify(data)}`);
  }
  return data.result;
}

if (webhookUrl) {
  const payload = {
    url: webhookUrl,
    allowed_updates: ['message']
  };
  if (secretToken) {
    payload.secret_token = secretToken;
  }
  await callTelegram('setWebhook', payload);
  console.log('Webhook registered:', webhookUrl);
}

const me = await callTelegram('getMe');
const info = await callTelegram('getWebhookInfo');
console.log('Bot:', '@' + me.username, `(${me.first_name})`);
console.log('Webhook info:', JSON.stringify({
  url: info.url,
  pending_update_count: info.pending_update_count,
  last_error_date: info.last_error_date || null,
  last_error_message: info.last_error_message || null
}, null, 2));
