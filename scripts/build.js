'use strict';
// Builds a single self-contained HTML file (dist/table-book.html) from index.html:
// inlines css/styles.css and every <script src="js/..."> in order.
// Usage:  npm run build
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

let html = read('index.html');
const css = read('css/styles.css');
html = html.replace('<link rel="stylesheet" href="css/styles.css">', () => `<style>\n${css}\n</style>`);
html = html.replace(/<script src="(js\/[^"]+)"><\/script>/g, (_, src) => {
  // A literal "</script" inside code would end the inline block early
  const js = read(src).replace(/<\/script/gi, '<\\/script');
  return `<script>/* ${src} */\n${js}\n</script>`;
});

const out = path.join(root, 'dist', 'table-book.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`Built ${out} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
