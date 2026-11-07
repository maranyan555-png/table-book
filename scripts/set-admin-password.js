'use strict';
// Sets the admin login and password: stores the login and a PBKDF2-SHA256 hash of the password
// (never the password itself) in js/config.js, then rebuilds dist/table-book.html.
// Running it again changes them and signs out the current admin.
// Usage:  npm run set-admin                      (asks for login and password)
//         npm run set-admin -- <login> <password>
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const root = path.join(__dirname, '..');
const configFile = path.join(root, 'js', 'config.js');

function ask(question, hidden) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    if (hidden) rl._writeToOutput = (s) => { if (s.startsWith(question) || s.includes('\n')) process.stdout.write(s.startsWith(question) ? question : '\n'); };
    rl.question(question, (answer) => { rl.close(); resolve(answer); });
  });
}

(async () => {
  let [login, password] = process.argv.slice(2);
  if (!login) login = await ask('Admin login: ');
  login = String(login).trim().toLowerCase();
  if (!/^[^'\\\s]+$/.test(login)) { console.log('Login must be one word without quotes or spaces.'); process.exit(1); }
  if (!password) {
    password = await ask('Admin password (8+ characters): ', true);
    if (password !== await ask('Repeat the password: ', true)) { console.log('Passwords do not match.'); process.exit(1); }
  }
  if (password.length < 8) { console.log('Password must be at least 8 characters.'); process.exit(1); }

  // Same parameters as hashPassword() in js/api.js
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(password, salt, 150000, 32, 'sha256').toString('base64');

  // Replace only the admin line, keeping the rest of the config
  const config = fs.readFileSync(configFile, 'utf8');
  const line = `  admin: { login: '${login}', hash: '${hash}', salt: '${salt.toString('base64')}' },`;
  if (!/^ {2}admin: .*,\r?$/m.test(config)) { console.log("Couldn't find the admin line in js/config.js"); process.exit(1); }
  fs.writeFileSync(configFile, config.replace(/^ {2}admin: .*,(?=\r?$)/m, () => line));
  console.log(`Admin login '${login}' saved to js/config.js`);
  require('./build.js');
})();
