import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { extractEmails, isValidEmail } from '../src/email.js';
import worker, {
  formatSaveReply,
  formatTelegramUser,
  handleUpdate,
  safeEqual
} from '../src/worker.js';

test('extractEmails: single bare email and normalization', () => {
  assert.deepEqual(extractEmails('hr@lenivins.ai'), ['hr@lenivins.ai']);
  assert.deepEqual(extractEmails('  HR.Team+2026@Sub.Lenivins.AI  '), [
    'hr.team+2026@sub.lenivins.ai'
  ]);
});

test('extractEmails: extracts emails from Russian prose and surrounding punctuation', () => {
  assert.deepEqual(extractEmails('Привет! Вот моя почта: (ivan.petrov@mail.ru).'), [
    'ivan.petrov@mail.ru'
  ]);
  assert.deepEqual(extractEmails('Пиши на mailto:test@example.com, спасибо!'), [
    'test@example.com'
  ]);
  assert.deepEqual(extractEmails('Контакты: <a@b.ru>; "c_d-1@company.co.uk"!'), [
    'a@b.ru',
    'c_d-1@company.co.uk'
  ]);
});

test('extractEmails: multiple emails preserve order and dedupe within one message', () => {
  assert.deepEqual(
    extractEmails('Первый: First@Test.ru, второй second@test.org, повтор first@test.ru'),
    ['first@test.ru', 'second@test.org']
  );
});

test('extractEmails: rejects malformed or non-email strings', () => {
  const invalid = [
    '',
    'просто текст без почты',
    '@example.com',
    'user@',
    'user@localhost',
    'user@.com',
    'user@domain..com',
    'bad..name@example.com',
    '.leading@example.com',
    'trailing.@example.com',
    'user@domain.c',
    'test@example.com.1',
    'тест@почта.рф'
  ];
  for (const sample of invalid) {
    assert.deepEqual(extractEmails(sample), [], `Expected empty for "${sample}"`);
  }
  assert.equal(isValidEmail('a@b.ru'), true);
  assert.equal(isValidEmail('a..b@c.ru'), false);
});

test('formatTelegramUser: handles username, full name, and missing fields', () => {
  assert.equal(formatTelegramUser({ username: 'hr_manager', id: 1 }), '@hr_manager');
  assert.equal(
    formatTelegramUser({ first_name: 'Иван', last_name: 'Иванов', id: 42 }),
    'Иван Иванов (id:42)'
  );
  assert.equal(formatTelegramUser({ id: 99 }), 'id:99');
  assert.equal(formatTelegramUser(undefined), 'unknown');
});

test('safeEqual: compares strings accurately', () => {
  assert.equal(safeEqual('secret123', 'secret123'), true);
  assert.equal(safeEqual('secret123', 'secret124'), false);
  assert.equal(safeEqual('short', 'longer'), false);
  assert.equal(safeEqual('', 'nonempty'), false);
});

test('formatSaveReply: formats single, duplicate, and multi-email responses', () => {
  const single = formatSaveReply(
    [{ email: 'a@b.ru', row: 2, duplicate: false }],
    'https://docs.google.com/spreadsheets/d/test'
  );
  assert.match(single, /строка #2/);
  assert.match(single, /• a@b\.ru/);
  assert.match(single, /Таблица: https:\/\/docs\.google\.com/);

  const dup = formatSaveReply([{ email: 'a@b.ru', row: 3, duplicate: true }]);
  assert.match(dup, /уже встречался/);
  assert.match(dup, /#3/);

  const multi = formatSaveReply([
    { email: 'a@b.ru', row: 4, duplicate: true },
    { email: 'c@d.com', row: 5, duplicate: false }
  ]);
  assert.match(multi, /Сохранил 2 email/);
  assert.match(multi, /a@b\.ru — строка #4 \(повтор/);
  assert.match(multi, /c@d\.com — строка #5$/m);
});

function createMockEnv() {
  return {
    TELEGRAM_BOT_TOKEN: '123:TEST_TOKEN',
    TELEGRAM_WEBHOOK_SECRET: 'hook-secret',
    GAS_WEBAPP_URL: 'https://script.google.com/macros/s/TEST/exec',
    GAS_SHARED_SECRET: 'gas-secret',
    SHEET_URL: 'https://docs.google.com/spreadsheets/d/1Nf2JKKWBQ-tr-N4Za-3dQLsWzJ_2lfVK5XfeZ5C1H4s/edit'
  };
}

test('handleUpdate: /start replies with onboarding and does not call GAS', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const res = await handleUpdate(
    { message: { chat: { id: 100 }, from: { username: 'tester' }, text: '/start' } },
    createMockEnv(),
    mockFetch
  );

  assert.equal(res.action, 'start');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /api\.telegram\.org\/bot123:TEST_TOKEN\/sendMessage$/);
  assert.match(calls[0].body.text, /Задача 2/);
});

test('handleUpdate: invalid text replies with hint and does not call GAS', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const res = await handleUpdate(
    { message: { chat: { id: 101 }, from: { username: 'tester' }, text: 'привет!' } },
    createMockEnv(),
    mockFetch
  );

  assert.equal(res.action, 'invalid_input');
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.text, /Не нашёл корректный email/);
});

test('handleUpdate: extracts multiple emails from caption, posts to GAS, replies to Telegram', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    const parsed = JSON.parse(init.body);
    calls.push({ url, init, body: parsed });
    if (url.includes('script.google.com')) {
      return new Response(
        JSON.stringify({
          ok: true,
          saved: [
            { email: 'one@lenivins.ai', row: 2, duplicate: false },
            { email: 'two@lenivins.ai', row: 3, duplicate: true }
          ]
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const res = await handleUpdate(
    {
      message: {
        chat: { id: 202 },
        from: { username: 'reviewer' },
        caption: 'Тест: One@Lenivins.ai и two@lenivins.ai.'
      }
    },
    createMockEnv(),
    mockFetch
  );

  assert.equal(res.action, 'saved');
  assert.equal(res.count, 2);
  assert.equal(calls.length, 2);

  assert.equal(calls[0].init.redirect, 'follow');
  assert.deepEqual(calls[0].body, {
    secret: 'gas-secret',
    emails: ['one@lenivins.ai', 'two@lenivins.ai'],
    telegram: '@reviewer'
  });

  assert.match(calls[1].body.text, /Сохранил 2 email/);
  assert.match(calls[1].body.text, /one@lenivins\.ai — строка #2/);
  assert.match(calls[1].body.text, /two@lenivins\.ai — строка #3 \(повтор/);
});

test('handleUpdate: GAS error sends polite fallback reply instead of throwing', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (url.includes('script.google.com')) {
      return new Response('Internal Server Error', { status: 500 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const res = await handleUpdate(
    { message: { chat: { id: 303 }, from: { id: 7 }, text: 'hr@lenivins.ai' } },
    createMockEnv(),
    mockFetch
  );

  assert.equal(res.action, 'gas_error');
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.text, /Не удалось сохранить email/);
});

test('worker.fetch: health check and webhook secret validation', async () => {
  const env = createMockEnv();

  const healthRes = await worker.fetch(new Request('https://bot.example/health'), env);
  assert.equal(healthRes.status, 200);
  assert.deepEqual(await healthRes.json(), { ok: true, service: 'lenivins-email-bot' });

  const unauthRes = await worker.fetch(
    new Request('https://bot.example/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ update_id: 1 })
    }),
    env
  );
  assert.equal(unauthRes.status, 401);

  const authRes = await worker.fetch(
    new Request('https://bot.example/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Api-Secret-Token': 'hook-secret'
      },
      body: JSON.stringify({ update_id: 2 })
    }),
    env
  );
  assert.equal(authRes.status, 200);
  assert.deepEqual(await authRes.json(), { ok: true });
});

test('Apps Script Code.gs: writes rows, detects duplicates, prevents formula injection, checks secret', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const code = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Code.gs'), 'utf8');

  const grid = [['Email', 'Дата и время (МСК)', 'Telegram']];
  let lastFormat = null;
  let lockReleased = false;

  const mockSheet = {
    getLastRow: () => grid.length,
    getRange: (row, col, numRows, numCols) => ({
      getValues: () => {
        const out = [];
        for (let r = row - 1; r < row - 1 + numRows; r++) {
          out.push((grid[r] || []).slice(col - 1, col - 1 + numCols));
        }
        return out;
      },
      setValues: values => {
        for (let i = 0; i < values.length; i++) {
          grid[row - 1 + i] = values[i].slice();
        }
      },
      setNumberFormat: fmt => {
        lastFormat = fmt;
      }
    }),
    setFrozenRows: () => {}
  };

  const sandbox = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: name => (name === 'Задача 2' ? mockSheet : null),
        insertSheet: () => mockSheet
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {
          lockReleased = true;
        }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => (key === 'SHARED_SECRET' ? 'super-secret' : null)
      })
    },
    Utilities: {
      formatDate: () => '24.12.2026 13:00:00'
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: text => ({
        setMimeType: () => ({ text })
      })
    }
  };

  vm.runInNewContext(code, sandbox);

  // Wrong secret -> Unauthorized
  const badRes = JSON.parse(
    sandbox.doPost({
      postData: { contents: JSON.stringify({ secret: 'wrong', emails: ['a@b.ru'], telegram: '@u' }) }
    }).text
  );
  assert.equal(badRes.ok, false);
  assert.equal(badRes.error, 'Unauthorized');

  // First write + formula-like Telegram name
  const firstRes = JSON.parse(
    sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          secret: 'super-secret',
          emails: ['HR@Lenivins.ai', 'second@test.ru'],
          telegram: '=HYPERLINK("bad")'
        })
      }
    }).text
  );
  assert.equal(firstRes.ok, true);
  assert.deepEqual(firstRes.saved, [
    { email: 'hr@lenivins.ai', row: 2, duplicate: false },
    { email: 'second@test.ru', row: 3, duplicate: false }
  ]);
  assert.equal(lastFormat, '@');
  assert.equal(grid[1][0], 'hr@lenivins.ai');
  assert.equal(grid[1][2], '\'=HYPERLINK("bad")');
  assert.equal(lockReleased, true);

  // Second write with duplicate email -> appended as new row with duplicate: true
  const dupRes = JSON.parse(
    sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          secret: 'super-secret',
          emails: ['hr@lenivins.ai'],
          telegram: '@reviewer'
        })
      }
    }).text
  );
  assert.equal(dupRes.ok, true);
  assert.deepEqual(dupRes.saved, [{ email: 'hr@lenivins.ai', row: 4, duplicate: true }]);
  assert.equal(grid.length, 4);
  assert.equal(grid[3][2], '@reviewer');
});
