import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const ignoredDirectories = new Set([
  '.git',
  '.next',
  'coverage',
  'dist',
  'node_modules',
]);
const checkedExtensions = new Set([
  '.css',
  '.json',
  '.md',
  '.mjs',
  '.sh',
  '.sql',
  '.ts',
  '.tsx',
  '.yaml',
  '.yml',
]);
const ignoredFiles = new Set(['package-lock.json']);
const localizedFiles = new Set([
  'apps/web/src/lib/language.ts',
  'apps/web/src/components/language-provider.tsx',
  'apps/web/test/lib/language.test.ts',
  'apps/web/test/components/monthly-dashboard.test.tsx',
  'apps/web/test/components/account-transfer-manager.test.tsx',
  'tests/e2e/header-preferences.spec.ts',
]);

const forbiddenWords = [
  'bsOjbw==', 'bsOjbw==', 'ZmFzZQ==', 'dGFyZWZh', 'cmVzdWx0YWRv',
  'ZXNjb3Bv', 'ZW50cmFkYQ==', 'Z2FzdG8=', 'Y29mcmU=', 'YW1iaWVudGU=',
  'ZXhlY3XDp8Ojby', 'dXN1w6FyaW8=', 'YXBsaWNhw6fDo28=', 'cmVxdWlzaXRvcw==',
  'ZGVjaXPDtWVz', 'cGVyZ3VudGFz', 'cGVuZMqlbmNpYXM=', 'Y29tcGV0w6puY2lh',
  'bGFuw6dhbWVudG8=', 'cmVjZWl0YQ==', 'ZGVzcGVzYQ==', 'cGxhbmlsaGE=',
  'YW7DoWxpc2U=', 'cGFpbmVs', 'dmVyaWZpY2HDp8Ojby', 'bGltaXRhw6fDtWVz',
].map((value) => Buffer.from(value, 'base64').toString('utf8'));

const accentedPortuguese = /[\u00e0-\u00e3\u00e7\u00e9\u00ea\u00ed\u00f3-\u00f5\u00fa]/iu;
const forbiddenPattern = new RegExp(`\\b(?:${forbiddenWords.join('|')})\\b`, 'iu');
const forbiddenLocale = /\bpt-BR\b/iu;

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(path)));
    else if (
      !ignoredFiles.has(entry.name) &&
      checkedExtensions.has(extname(entry.name))
    ) {
      files.push(path);
    }
  }

  return files;
}

const violations = [];
for (const file of await collectFiles(root)) {
  if (localizedFiles.has(relative(root, file))) continue;
  const lines = (await readFile(file, 'utf8')).split('\n');
  lines.forEach((line, index) => {
    const englishSourceLine = line.replace(/pt[-_]br/giu, '');
    if (
      accentedPortuguese.test(englishSourceLine) ||
      forbiddenPattern.test(englishSourceLine) ||
      forbiddenLocale.test(englishSourceLine)
    ) {
      violations.push(`${relative(root, file)}:${index + 1}`);
    }
  });
}

if (violations.length > 0) {
  console.error(`Non-English repository text found:\n${violations.join('\n')}`);
  process.exitCode = 1;
} else {
  console.info('English-only repository check passed.');
}
