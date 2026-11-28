export const signupAmount = 25;
export const dailyAmount = 10;
const day = 86400;
// 00:05 UTC+3 is 21:05 UTC on the preceding calendar date.
const utcOffset = 21 * 3600 + 5 * 60;

export function dailyWindow(now) {
  const start = Math.floor((now - utcOffset) / day) * day + utcOffset;
  return { start, end: start + day };
}

export function signupCredit(db, userId, now) {
  return db.prepare(`
    INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
    SELECT ?,id,?,NULL,? FROM users WHERE id=?
  `).bind('promo:signup:' + userId, signupAmount, now, userId);
}

export function dailyCredit(db, userId, now) {
  const { start, end } = dailyWindow(now);
  // Materialize only the current refill, the first time the wallet is used in its window.
  return db.prepare(`
    INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
    SELECT ?,id,?,?,? FROM users WHERE id=? AND created_at<?
  `).bind('promo:daily:' + start + ':' + userId, dailyAmount, end, start, userId, start);
}
