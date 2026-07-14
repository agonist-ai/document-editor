// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('package metadata pins a public provenance-enabled npm release', async () => {
  const runtime = await import('../dist/version.js');

  assert.equal(packageJson.private, undefined);
  assert.equal(packageJson.version, runtime.DOCUMENT_EDITOR_PACKAGE_VERSION);
  assert.equal(packageJson.license, 'EUPL-1.2');
  assert.deepEqual(packageJson.repository, {
    type: 'git',
    url: 'git+https://github.com/agonist-ai/document-editor.git',
  });
  assert.deepEqual(packageJson.publishConfig, {
    access: 'public',
    registry: 'https://registry.npmjs.org/',
    provenance: true,
  });
  assert.deepEqual(packageJson.files, ['dist', 'README.md', 'LICENSE', 'CHANGELOG.md']);
  assert.equal(packageJson.main, './dist/index.js');
  assert.equal(packageJson.types, './dist/index.d.ts');
  assert.equal(packageJson.exports['.'].import, './dist/index.js');
  assert.equal(packageJson.exports['.'].types, './dist/index.d.ts');
  assert.equal(packageJson.exports['./version'].import, './dist/version.js');
  assert.equal(packageJson.exports['./version'].types, './dist/version.d.ts');
});

test('npm tarball exposes only compiled ESM, declarations, and public release files', () => {
  const packed = JSON.parse(
    execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
      cwd: new URL('..', import.meta.url),
      encoding: 'utf8',
    }),
  )[0];
  const paths = packed.files.map(({ path }) => path);

  for (const required of [
    'package.json',
    'README.md',
    'LICENSE',
    'CHANGELOG.md',
    'dist/index.js',
    'dist/index.d.ts',
    'dist/version.js',
    'dist/version.d.ts',
  ]) {
    assert.ok(paths.includes(required), `missing ${required}`);
  }

  assert.equal(paths.some((path) => path.startsWith('src/')), false);
  assert.equal(paths.some((path) => path.startsWith('test/')), false);
  assert.equal(
    paths.every(
      (path) =>
        ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md'].includes(path) ||
        /^dist\/.+\.(?:js|d\.ts)$/.test(path),
    ),
    true,
  );
});
