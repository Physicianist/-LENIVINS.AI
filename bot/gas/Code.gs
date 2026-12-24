/**
 * Google Apps Script Web App for LENIVINS.AI Task 2.
 * Bound to the Google Sheet with sheets "Задание №1" and "Задача 2".
 *
 * Setup:
 * 1. Open the Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this file into Code.gs and save.
 * 3. Project Settings -> Script Properties -> add SHARED_SECRET = <strong random string>.
 * 4. Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec) into Cloudflare Worker secret GAS_WEBAPP_URL.
 */

var SHEET_NAME = 'Задача 2';
var HEADERS = ['Email', 'Дата и время (МСК)', 'Telegram'];
var TIMEZONE = 'Europe/Moscow';

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getOrInitSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function sanitizeCellValue(value) {
  var text = String(value == null ? '' : value).trim();
  // Prevent accidental formula evaluation in Sheets if display name starts with =, +, or -
  if (/^[=+\-]/.test(text)) {
    return "'" + text;
  }
  return text;
}

function doGet() {
  return jsonResponse({ ok: true, sheet: SHEET_NAME });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonResponse({ ok: false, error: 'Sheet is busy, please retry' });
  }

  try {
    var rawBody = (e && e.postData && e.postData.contents) || '';
    if (!rawBody) {
      return jsonResponse({ ok: false, error: 'Empty request body' });
    }

    var payload = JSON.parse(rawBody);
    var expectedSecret = PropertiesService.getScriptProperties().getProperty('SHARED_SECRET');
    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }

    var emails = Array.isArray(payload.emails)
      ? payload.emails
      : payload.email
        ? [payload.email]
        : [];
    if (emails.length === 0) {
      return jsonResponse({ ok: false, error: 'No emails provided' });
    }

    var telegramUser = sanitizeCellValue(payload.telegram || 'unknown');
    var timestamp = Utilities.formatDate(new Date(), TIMEZONE, 'dd.MM.yyyy HH:mm:ss');

    var sheet = getOrInitSheet();
    var lastRow = sheet.getLastRow();
    var existing = {};

    if (lastRow > 1) {
      var existingValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < existingValues.length; i++) {
        var cell = String(existingValues[i][0] || '').trim().toLowerCase();
        if (cell) {
          existing[cell] = true;
        }
      }
    }

    var startRow = lastRow + 1;
    var rowsToWrite = [];
    var saved = [];

    for (var j = 0; j < emails.length; j++) {
      var email = String(emails[j] || '').trim().toLowerCase();
      if (!email) {
        continue;
      }
      var isDuplicate = Boolean(existing[email]);
      existing[email] = true;

      rowsToWrite.push([sanitizeCellValue(email), timestamp, telegramUser]);
      saved.push({
        email: email,
        row: startRow + rowsToWrite.length - 1,
        duplicate: isDuplicate
      });
    }

    if (rowsToWrite.length === 0) {
      return jsonResponse({ ok: false, error: 'No valid emails provided' });
    }

    var targetRange = sheet.getRange(startRow, 1, rowsToWrite.length, HEADERS.length);
    targetRange.setNumberFormat('@');
    targetRange.setValues(rowsToWrite);

    return jsonResponse({ ok: true, saved: saved });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
