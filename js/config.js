'use strict';
// Site configuration.
// admin: the only administrator account: login + PBKDF2-SHA256 hash of its password.
// Set or change it with:  powershell -ExecutionPolicy Bypass -File set-admin-password.ps1
// null = not set, nobody can open the admin panel.
TB.config = {
  admin: { login: 'admin', hash: '3eVW9U59LudDKPB2mLaWNKkiTAfzQsTsUFp1FDlSIA0=', salt: '3i1npNzsbszNX6ICACEYjA==' },
  // true = test mode: the registration confirmation code is shown on screen, no email is sent.
  // Set to false once a real email/SMS service sends the codes.
  testCodes: true,
};