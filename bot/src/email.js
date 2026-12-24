const EMAIL_CANDIDATE_RE =
  /[a-zA-Z0-9_%+-](?:[a-zA-Z0-9._%+-]{0,62}[a-zA-Z0-9_%+-])?@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,24}/g;

const INVALID_PREFIX_CHAR = /[a-zA-Z0-9._%+@\-]/;
const INVALID_SUFFIX_CHAR = /[a-zA-Z0-9_@\-]/;

/**
 * Validates a standalone normalized email address.
 * @param {string} email
 * @returns {boolean}
 */
export function isValidEmail(email) {
  if (typeof email !== 'string' || email.length < 6 || email.length > 254) {
    return false;
  }
  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) {
    return false;
  }
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (local.length > 64 || domain.length > 253) {
    return false;
  }
  if (local.includes('..') || domain.includes('..')) {
    return false;
  }
  const labels = domain.split('.');
  if (labels.length < 2) {
    return false;
  }
  const tld = labels[labels.length - 1];
  if (!/^[a-zA-Z]{2,24}$/.test(tld)) {
    return false;
  }
  return labels.every(
    label =>
      label.length >= 1 &&
      label.length <= 63 &&
      /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label)
  );
}

/**
 * Extracts all unique valid lowercase email addresses from arbitrary text.
 * Preserves first-seen order within the message.
 * @param {string} text
 * @returns {string[]}
 */
export function extractEmails(text) {
  if (typeof text !== 'string' || !text.includes('@')) {
    return [];
  }

  const seen = new Set();
  const result = [];
  EMAIL_CANDIDATE_RE.lastIndex = 0;

  let match;
  while ((match = EMAIL_CANDIDATE_RE.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;

    const prevChar = start > 0 ? text[start - 1] : '';
    const nextChar = end < text.length ? text[end] : '';
    const nextNextChar = end + 1 < text.length ? text[end + 1] : '';

    if (prevChar && INVALID_PREFIX_CHAR.test(prevChar)) {
      continue;
    }
    if (nextChar && INVALID_SUFFIX_CHAR.test(nextChar)) {
      continue;
    }
    // Reject trailing malformed domain fragment like test@example.com.1 or test@example.com.a
    if (nextChar === '.' && nextNextChar && /[a-zA-Z0-9-]/.test(nextNextChar)) {
      continue;
    }

    const normalized = raw.toLowerCase();
    if (!isValidEmail(normalized)) {
      continue;
    }

    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }

  return result;
}
