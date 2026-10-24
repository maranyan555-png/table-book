'use strict';
// Payment gateway — TEST MODE ONLY. No money moves and nothing leaves the browser.
// It simulates a card processor so the whole checkout flow can be built and tried.
// To go live, replace charge() with a call to your server, which talks to the bank / provider
// (Idram, Ameriabank vPOS, ArCa, Stripe…); card details must then go only to the provider's form.
(function (TB) {
  const TEST_MODE = true;

  // Test cards (any future expiry date and any CVC):
  const TEST_CARDS = {
    '4242424242424242': 'ok',
    '5555555555554444': 'ok',
    '4000000000000002': 'card_declined',
    '4000000000009995': 'insufficient_funds',
  };

  const digits = (s) => String(s || '').replace(/\D/g, '');

  function luhn(num) {
    let sum = 0;
    for (let i = 0; i < num.length; i++) {
      let d = Number(num[num.length - 1 - i]);
      if (i % 2) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return num.length >= 13 && sum % 10 === 0;
  }

  function brand(num) {
    if (/^9051/.test(num)) return 'arca';
    if (/^4/.test(num)) return 'visa';
    if (/^(5[1-5]|2[2-7])/.test(num)) return 'mastercard';
    if (/^3[47]/.test(num)) return 'amex';
    return 'card';
  }

  // "MM/YY" → true if the card has not expired
  function expiryOk(exp) {
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(exp || '').trim());
    if (!m) return false;
    const month = Number(m[1]);
    const year = 2000 + Number(m[2]);
    if (month < 1 || month > 12) return false;
    const now = new Date();
    return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1);
  }

  // Throws AppError('validation', { field }) for a malformed card
  function validate(card) {
    const fail = (field, msg) => { throw new TB.AppError('validation', { field, msg }); };
    const num = digits(card.number);
    if (!luhn(num) || num.length > 19) fail('number', 'card_number');
    if (!expiryOk(card.expiry)) fail('expiry', 'card_expiry');
    if (!/^\d{3,4}$/.test(digits(card.cvc)) || digits(card.cvc).length !== String(card.cvc || '').trim().length) fail('cvc', 'card_cvc');
    if (String(card.holder || '').trim().length < 2) fail('holder', 'card_holder');
    return { num, brand: brand(num), last4: num.slice(-4) };
  }

  // Simulated charge. Resolves { ok: true, txnId, brand, last4 } or { ok: false, code }.
  async function charge({ amount, card }) {
    const c = validate(card);
    if (!(amount > 0)) throw new TB.AppError('validation', { field: 'amount', msg: 'required' });
    await new Promise((r) => setTimeout(r, 1200)); // processing delay, like a real gateway
    // Test mode accepts only the test cards, so nobody is tempted to type a real card
    const result = TEST_CARDS[c.num] || 'test_card_only';
    if (result !== 'ok') return { ok: false, code: result, brand: c.brand, last4: c.last4 };
    return { ok: true, txnId: 'test_' + TB.util.randomId('tx').slice(3), brand: c.brand, last4: c.last4 };
  }

  TB.payments = { TEST_MODE, TEST_CARDS, charge, validate, brand, digits };
})(window.TB);
