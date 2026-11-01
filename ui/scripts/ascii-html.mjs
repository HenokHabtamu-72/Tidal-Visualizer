// Makes the single-file build pure ASCII, so every web view reads it the same way whatever text
// encoding it assumes (WebKitGTK, for one, reads the plug-in's page as windows-1252).
//
//   inside <script>: \uXXXX escapes (strings, templates and regexes decode to the same text)
//   inside <style>:  CSS escapes (\XXXXXX)
//   elsewhere:       HTML character references (&#xXXXX;)
//
// Usage: node scripts/ascii-html.mjs dist-portable/index.html
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('usage: ascii-html.mjs <file.html>');
const html = readFileSync(file, 'utf8');

const hex = (n, width) => n.toString(16).toUpperCase().padStart(width, '0');
const escapeJs = (s) => s.replace(/[^\x00-\x7f]/g, (c) => `\\u${hex(c.charCodeAt(0), 4)}`); // per UTF-16 unit
const escapeCss = (s) => s.replace(/[^\x00-\x7f]/gu, (c) => `\\${hex(c.codePointAt(0), 6)}`);
const escapeHtml = (s) => s.replace(/[^\x00-\x7f]/gu, (c) => `&#x${hex(c.codePointAt(0), 1)};`);

let out = '';
let at = 0;
const block = /<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi;
for (let m; (m = block.exec(html)); ) {
  out += escapeHtml(html.slice(at, m.index));
  const open = m[0].slice(0, m[0].indexOf('>') + 1);
  const body = m[2];
  const close = `</${m[1]}>`;
  out += escapeHtml(open) + (m[1].toLowerCase() === 'script' ? escapeJs(body) : escapeCss(body)) + close;
  at = m.index + m[0].length;
}
out += escapeHtml(html.slice(at));

const bad = out.match(/[^\x00-\x7f]/);
if (bad) throw new Error(`non-ASCII character left: U+${hex(bad[0].codePointAt(0), 4)}`);
writeFileSync(file, out);
console.log(`ascii-html: ${file} is pure ASCII (${(out.length / 1024 / 1024).toFixed(2)} MB)`);
