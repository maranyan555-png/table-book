'use strict';
// Site configuration.
// admin: the only administrator account: login + PBKDF2-SHA256 hash of its password.
// The admin seeder (js/seed.js) creates this account on start and keeps it in sync with these values.
// Set or change it with:  npm run set-admin
// null = not set, nobody can open the admin panel.
TB.config = {
  admin: { login: 'admin', hash: '+811xQzz4doFfxiGgqr+QBQgIln+ehwdVYslzd/1dOc=', salt: 'kNwrasQtfckGuN7LmNrHGg==' },
  // true = test mode: the registration confirmation code is shown on screen, no email is sent.
  // Set to false once a real email/SMS service sends the codes.
  testCodes: true,
  // true = test mode for booking deposits: the "Pay" button confirms the booking without real money
  // or card details. Replace with a real payment provider before taking actual payments.
  testPayments: true,
};