import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';

import {
  EXPECTED_PACKAGE_NAME,
  assertExactRegistrySpec,
  verifyExternalConsumer,
  verifyReleaseArtifact,
} from './release-verifier.mjs';

const execFileAsync = promisify(execFile);
const VERSION = '0.1.0';
const ASTRO_VERSION = '5.18.1';
const SOURCE_REPOSITORY = 'https://github.com/agonist-ai/document-editor';
const SOURCE_WORKFLOW = '.github/workflows/publish-document-editor.yml';
const SOURCE_REF = `refs/tags/document-editor-v${VERSION}`;
const SOURCE_COMMIT = '0123456789abcdef0123456789abcdef01234567';
const SLSA_PROVENANCE_V1 = 'https://slsa.dev/provenance/v1';

function sourceExpectations(overrides = {}) {
  return {
    sourceRepository: SOURCE_REPOSITORY,
    sourceWorkflow: SOURCE_WORKFLOW,
    sourceRef: SOURCE_REF,
    sourceCommit: SOURCE_COMMIT,
    ...overrides,
  };
}

function provenanceAudit(overrides = {}) {
  const predicateType = overrides.predicateType ?? SLSA_PROVENANCE_V1;
  const repository = overrides.repository ?? SOURCE_REPOSITORY;
  const workflow = overrides.workflow ?? SOURCE_WORKFLOW;
  const ref = overrides.ref ?? SOURCE_REF;
  const commit = overrides.commit ?? SOURCE_COMMIT;
  const statement = {
    _type: 'https://in-toto.io/Statement/v1',
    subject: [{ name: `pkg:npm/%40agonist/document-editor@${VERSION}`, digest: { sha512: 'fixture' } }],
    predicateType,
    predicate: {
      buildDefinition: {
        buildType: 'https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1',
        externalParameters: { workflow: { repository, path: workflow, ref } },
        resolvedDependencies: [{
          uri: `git+${repository}@${ref}`,
          digest: { gitCommit: commit },
        }],
      },
      runDetails: { builder: { id: 'https://github.com/actions/runner/github-hosted' } },
    },
  };
  const payload = overrides.payload ?? Buffer.from(JSON.stringify(statement)).toString('base64');
  return {
    invalid: [],
    missing: [],
    verified: [{
      name: EXPECTED_PACKAGE_NAME,
      version: VERSION,
      attestations: { provenance: { predicateType } },
      attestationBundles: [{
        predicateType,
        bundle: {
          dsseEnvelope: {
            payloadType: 'application/vnd.in-toto+json',
            payload,
            signatures: [{ sig: 'verified-by-npm-fixture' }],
          },
        },
      }],
    }],
  };
}

function validPnpmLock() {
  return `lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n      '@agonist/document-editor':\n        specifier: ${VERSION}\n        version: ${VERSION}\n      astro:\n        specifier: ${ASTRO_VERSION}\n        version: ${ASTRO_VERSION}\n`;
}

async function writeAstroReceipt(directory) {
  await mkdir(join(directory, 'dist'), { recursive: true });
  await writeFile(join(directory, 'dist', 'receipt.json'), `${JSON.stringify({
    revisionId: 'document_1:rev_2',
    resultRevisionId: 'document_1:rev_2',
    skinId: 'agonist-document-editor-v1',
    text: 'Replacement.',
  })}\n`);
}

function consumerRunner({
  integrity,
  resolved = `https://registry.npmjs.org/@agonist/document-editor/-/document-editor-${VERSION}.tgz`,
  audit = provenanceAudit(),
  lockText = validPnpmLock(),
} = {}) {
  return async (command, args, options) => {
    if (command === 'pnpm' && args.includes('--lockfile-only')) {
      await writeFile(join(options.cwd, 'pnpm-lock.yaml'), lockText);
    }
    if (command === 'pnpm' && args[0] === 'exec' && args[1] === 'astro') {
      const endpoint = await readFile(join(options.cwd, 'src/pages/receipt.json.js'), 'utf8');
      for (const symbol of [
        'buildDocumentEditorState',
        'resolveDocumentEditorSkin',
        'applyDocumentEditorCommand',
      ]) assert.match(endpoint, new RegExp(`\\b${symbol}\\b`));
      assert.match(endpoint, /nextRevisionId: 'document_1:rev_2'/);
      assert.match(endpoint, /result\.event\.resultRevisionId/);
      await writeAstroReceipt(options.cwd);
    }
    if (command === 'npm' && args[0] === 'install') {
      await writeFile(join(options.cwd, 'package-lock.json'), `${JSON.stringify({
        name: 'document-editor-release-provenance',
        lockfileVersion: 3,
        packages: {
          '': { dependencies: { [EXPECTED_PACKAGE_NAME]: VERSION } },
          [`node_modules/${EXPECTED_PACKAGE_NAME}`]: {
            version: VERSION,
            resolved,
            integrity,
          },
        },
      })}\n`);
    }
    if (command === 'npm' && args[0] === 'audit') {
      return { stdout: JSON.stringify(audit), stderr: '' };
    }
    return { stdout: '', stderr: '' };
  };
}

function validManifest(overrides = {}) {
  return {
    name: EXPECTED_PACKAGE_NAME,
    version: VERSION,
    description: 'Shared immutable document editor contracts.',
    type: 'module',
    main: './dist/index.js',
    types: './dist/index.d.ts',
    exports: {
      '.': {
        types: './dist/index.d.ts',
        import: './dist/index.js',
        default: './dist/index.js',
      },
    },
    license: 'EUPL-1.2',
    ...overrides,
  };
}

async function fixture(overrides = {}) {
  const root = await mkdtemp(join(tmpdir(), 'document-editor-release-test-'));
  const packageRoot = join(root, 'package');
  await mkdir(join(packageRoot, 'dist'), { recursive: true });
  const manifest = validManifest(overrides.manifest);
  const files = {
    'package.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'README.md': '# @agonist/document-editor\n\nExternal ESM usage and compatibility notes.\n',
    LICENSE: 'European Union Public Licence (EUPL), version 1.2\n',
    'dist/index.js': 'export const documentEditorContract = "v1";\n',
    'dist/index.d.ts': 'export declare const documentEditorContract: "v1";\n',
    ...(overrides.files ?? {}),
  };
  for (const removed of overrides.removeFiles ?? []) delete files[removed];
  for (const [relativePath, contents] of Object.entries(files)) {
    const destination = join(packageRoot, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, contents);
  }
  const tarballPath = join(root, 'agonist-document-editor-0.1.0.tgz');
  await execFileAsync('tar', ['-czf', tarballPath, '-C', root, 'package']);
  const bytes = await readFile(tarballPath);
  const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  const packReceipt = [{
    name: manifest.name,
    version: manifest.version,
    integrity,
    filename: basename(tarballPath),
    files: Object.keys(files).sort().map((path) => ({ path })),
  }];
  const registryReceipt = {
    name: manifest.name,
    version: manifest.version,
    dist: {
      integrity,
      tarball: `https://registry.npmjs.org/@agonist/document-editor/-/document-editor-${VERSION}.tgz`,
      signatures: [{ keyid: 'SHA256:fixture', sig: 'fixture-signature' }],
    },
  };
  return {
    root,
    tarballPath,
    integrity,
    packReceipt,
    registryReceipt,
    async cleanup() { await rm(root, { recursive: true, force: true }); },
  };
}

test('a valid npm pack artifact is accepted only as local-tarball preflight', async (t) => {
  const release = await fixture();
  t.after(release.cleanup);

  const report = await verifyReleaseArtifact({
    receipt: release.packReceipt,
    tarballPath: release.tarballPath,
    expectedVersion: VERSION,
  });

  assert.deepEqual(report, {
    ok: true,
    package: EXPECTED_PACKAGE_NAME,
    version: VERSION,
    integrity: release.integrity,
    fileCount: 5,
    mode: 'local-tarball-preflight',
    registryAccepted: false,
    provenanceVerified: false,
  });
});

test('registry artifact mode requires exact name, version, HTTPS receipt, and matching sha512', async (t) => {
  const release = await fixture();
  t.after(release.cleanup);

  const report = await verifyReleaseArtifact({
    receipt: release.registryReceipt,
    tarballPath: release.tarballPath,
    expectedVersion: VERSION,
    registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
  });
  assert.equal(report.mode, 'registry-artifact');
  assert.equal(report.registryAccepted, false);

  await assert.rejects(
    verifyReleaseArtifact({
      receipt: { ...release.registryReceipt, name: '@agonist/another-package' },
      tarballPath: release.tarballPath,
      expectedVersion: VERSION,
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
    }),
    { code: 'PACKAGE_IDENTITY_MISMATCH' },
  );
  await assert.rejects(
    verifyReleaseArtifact({
      receipt: { ...release.registryReceipt, version: '0.1.1' },
      tarballPath: release.tarballPath,
      expectedVersion: VERSION,
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
    }),
    { code: 'PACKAGE_IDENTITY_MISMATCH' },
  );
  await assert.rejects(
    verifyReleaseArtifact({
      receipt: {
        ...release.registryReceipt,
        dist: { ...release.registryReceipt.dist, tarball: 'file:///tmp/document-editor.tgz' },
      },
      tarballPath: release.tarballPath,
      expectedVersion: VERSION,
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
    }),
    { code: 'REGISTRY_RECEIPT_INVALID' },
  );
  await assert.rejects(
    verifyReleaseArtifact({
      receipt: {
        ...release.registryReceipt,
        dist: {
          ...release.registryReceipt.dist,
          tarball: 'https://registry.example.invalid/@agonist/document-editor/-/document-editor-0.1.0.tgz',
        },
      },
      tarballPath: release.tarballPath,
      expectedVersion: VERSION,
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
    }),
    { code: 'REGISTRY_RECEIPT_INVALID' },
  );
});

test('sha512 integrity mismatch is rejected before package contents are trusted', async (t) => {
  const release = await fixture();
  t.after(release.cleanup);
  const receipt = structuredClone(release.packReceipt);
  receipt[0].integrity = `sha512-${Buffer.alloc(64, 7).toString('base64')}`;

  await assert.rejects(
    verifyReleaseArtifact({ receipt, tarballPath: release.tarballPath, expectedVersion: VERSION }),
    { code: 'INTEGRITY_MISMATCH' },
  );
});

test('required ESM, types, EUPL, README, and LICENSE metadata fail closed', async (t) => {
  const cases = [
    ['private package', { manifest: { private: true } }, 'PACKAGE_PRIVATE'],
    ['CommonJS package', { manifest: { type: 'commonjs' } }, 'ESM_METADATA_INVALID'],
    ['missing types export', {
      manifest: { exports: { '.': { import: './dist/index.js', default: './dist/index.js' } } },
    }, 'TYPES_METADATA_INVALID'],
    ['wrong license', { manifest: { license: 'MIT' } }, 'LICENSE_METADATA_INVALID'],
    ['missing README', { removeFiles: ['README.md'] }, 'README_MISSING'],
    ['missing LICENSE', { removeFiles: ['LICENSE'] }, 'LICENSE_FILE_MISSING'],
    ['missing exported JavaScript', { removeFiles: ['dist/index.js'] }, 'EXPORT_TARGET_MISSING'],
    ['missing exported declarations', { removeFiles: ['dist/index.d.ts'] }, 'EXPORT_TARGET_MISSING'],
  ];

  for (const [name, fixtureOptions, code] of cases) {
    await t.test(name, async (subtest) => {
      const release = await fixture(fixtureOptions);
      subtest.after(release.cleanup);
      await assert.rejects(
        verifyReleaseArtifact({
          receipt: release.packReceipt,
          tarballPath: release.tarballPath,
          expectedVersion: VERSION,
        }),
        { code },
      );
    });
  }
});

test('all non-registry dependency specs plus install hooks are rejected', async (t) => {
  const cases = [
    ['workspace dependency', { dependencies: { unsafe: 'workspace:*' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['file dependency', { dependencies: { unsafe: 'file:../unsafe' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['link dependency', { optionalDependencies: { unsafe: 'link:../unsafe' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['git+ssh dependency', { dependencies: { unsafe: 'git+ssh://git@github.com/owner/repo.git' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['git+https dependency', { dependencies: { unsafe: 'git+https://github.com/owner/repo.git' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['SSH shorthand dependency', { dependencies: { unsafe: 'git@github.com:owner/repo.git' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['HTTP tarball dependency', { dependencies: { unsafe: 'https://example.invalid/repo.tgz' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['GitHub protocol dependency', { dependencies: { unsafe: 'github:owner/repo#main' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['GitHub shorthand dependency', { dependencies: { unsafe: 'owner/repo#main' } }, 'NON_REGISTRY_DEPENDENCY'],
    ['absolute dependency', { devDependencies: { unsafe: '/Users/pedro/saas/private' } }, 'ABSOLUTE_PATH_FOUND'],
    ['postinstall', { scripts: { postinstall: 'node setup.mjs' } }, 'INSTALL_SCRIPT_FOUND'],
  ];

  for (const [name, manifest, code] of cases) {
    await t.test(name, async (subtest) => {
      const release = await fixture({ manifest });
      subtest.after(release.cleanup);
      await assert.rejects(
        verifyReleaseArtifact({
          receipt: release.packReceipt,
          tarballPath: release.tarballPath,
          expectedVersion: VERSION,
        }),
        { code },
      );
    });
  }
});

test('private extensions, embedded secrets, and build-machine paths are rejected', async (t) => {
  const cases = [
    ['private key extension', { files: { 'secrets/signing.key': 'not-even-a-real-key' } }, 'PRIVATE_FILE_FOUND'],
    ['npm credential file', { files: { '.npmrc': '//registry.npmjs.org/:_authToken=npm_fixture_secret' } }, 'PRIVATE_FILE_FOUND'],
    ['hidden private directory', { files: { '.secrets/config.json': '{"fixture":true}\n' } }, 'PRIVATE_FILE_FOUND'],
    ['unexpected binary extension', { files: { 'dist/editor.bin': 'opaque-binary-fixture' } }, 'UNEXPECTED_FILE_EXTENSION'],
    ['binary payload disguised as JavaScript', { files: { 'dist/disguised.js': Buffer.from([0xff, 0xfe, 0xfd]) } }, 'TARBALL_INVALID'],
    ['private key contents', { files: { 'dist/key.txt': '-----BEGIN PRIVATE KEY-----\nfixture\n' } }, 'SECRET_FOUND'],
    ['GitHub token contents', { files: { 'dist/token.txt': 'github_pat_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' } }, 'SECRET_FOUND'],
    ['macOS absolute path', { files: { 'dist/index.js': 'export const root = "/Users/pedro/saas";\n' } }, 'ABSOLUTE_PATH_FOUND'],
    ['Linux absolute path', { files: { 'dist/index.js': 'export const root = "/home/build/saas";\n' } }, 'ABSOLUTE_PATH_FOUND'],
    ['Linux build root', { files: { 'dist/index.js': 'export const root = "/opt/build/saas";\n' } }, 'ABSOLUTE_PATH_FOUND'],
    ['local file URL', { files: { 'dist/index.js': 'export const root = "file:///tmp/saas";\n' } }, 'ABSOLUTE_PATH_FOUND'],
  ];

  for (const [name, fixtureOptions, code] of cases) {
    await t.test(name, async (subtest) => {
      const release = await fixture(fixtureOptions);
      subtest.after(release.cleanup);
      await assert.rejects(
        verifyReleaseArtifact({
          receipt: release.packReceipt,
          tarballPath: release.tarballPath,
          expectedVersion: VERSION,
        }),
        { code },
      );
    });
  }
});

test('only an immutable exact registry package spec is accepted', () => {
  assert.deepEqual(assertExactRegistrySpec(`${EXPECTED_PACKAGE_NAME}@${VERSION}`, VERSION), {
    name: EXPECTED_PACKAGE_NAME,
    version: VERSION,
    spec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
  });
  for (const value of [
    EXPECTED_PACKAGE_NAME,
    `${EXPECTED_PACKAGE_NAME}@latest`,
    `${EXPECTED_PACKAGE_NAME}@^${VERSION}`,
    `${EXPECTED_PACKAGE_NAME}@${VERSION} || 1.0.0`,
    'file:./document-editor.tgz',
    'workspace:*',
    'https://registry.npmjs.org/package.tgz',
  ]) {
    assert.throws(() => assertExactRegistrySpec(value, VERSION), { code: 'REGISTRY_SPEC_NOT_EXACT' });
  }
});

test('generated lockfiles reject Git, SSH, HTTP tarball, and GitHub shorthand sources', async (t) => {
  const integrity = `sha512-${Buffer.alloc(64, 3).toString('base64')}`;
  const cases = [
    ['git+ssh', 'specifier: git+ssh://git@github.com/owner/repo.git'],
    ['git+https', 'version: git+https://github.com/owner/repo.git'],
    ['SSH shorthand', 'resolution: git@github.com:owner/repo.git'],
    ['HTTP tarball', 'specifier: https://example.invalid/repo.tgz'],
    ['GitHub protocol', 'version: github:owner/repo#main'],
    ['GitHub shorthand', 'specifier: owner/repo#main'],
  ];

  for (const [name, source] of cases) {
    await t.test(name, async () => {
      const lockText = `lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n      unsafe:\n        ${source}\n`;
      await assert.rejects(
        verifyExternalConsumer({
          registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
          expectedVersion: VERSION,
          expectedIntegrity: integrity,
          ...sourceExpectations(),
          runCommand: consumerRunner({ integrity, lockText }),
        }),
        { code: 'CONSUMER_LOCKFILE_INVALID' },
      );
    });
  }
});

test('registry verification requires immutable expected public source coordinates', async () => {
  const integrity = `sha512-${Buffer.alloc(64, 3).toString('base64')}`;
  const invalid = [
    { sourceRepository: 'https://github.com/other/document-editor' },
    { sourceWorkflow: '.github/workflows/other.yml' },
    { sourceRef: 'refs/heads/main' },
    { sourceCommit: 'ABCDEF0123456789ABCDEF0123456789ABCDEF01' },
    { sourceCommit: 'short' },
  ];
  for (const override of invalid) {
    await assert.rejects(
      verifyExternalConsumer({
        registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
        expectedVersion: VERSION,
        expectedIntegrity: integrity,
        ...sourceExpectations(override),
        runCommand: async () => { throw new Error('must validate before child command'); },
      }),
      { code: 'PROVENANCE_EXPECTATION_INVALID' },
    );
  }
});

test('clean registry consumer builds Astro from a copied frozen lock and verifies exact source provenance', async () => {
  const integrity = `sha512-${Buffer.alloc(64, 3).toString('base64')}`;
  const calls = [];
  const manifests = [];
  const delegate = consumerRunner({ integrity });
  async function runCommand(command, args, options) {
    calls.push({ command, args: [...args], cwd: options.cwd, env: options.env });
    manifests.push(JSON.parse(await readFile(join(options.cwd, 'package.json'), 'utf8')));
    if (command === 'pnpm' && args.includes('--frozen-lockfile')) {
      assert.equal(await readFile(join(options.cwd, 'pnpm-lock.yaml'), 'utf8'), validPnpmLock());
    }
    return delegate(command, args, options);
  }

  const report = await verifyExternalConsumer({
    registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
    expectedVersion: VERSION,
    expectedIntegrity: integrity,
    ...sourceExpectations(),
    runCommand,
    environment: {
      PATH: process.env.PATH ?? '',
      SAFE_FIXTURE_MARKER: 'preserved',
      NPM_CONFIG_REGISTRY: 'https://registry.example.invalid/',
      npm_config_userconfig: '/tmp/untrusted-user.npmrc',
      NPM_TOKEN: 'redacted-fixture-token',
      NODE_AUTH_TOKEN: 'redacted-fixture-auth',
    },
  });

  assert.deepEqual(report, {
    frozenLockfileInstall: true,
    astroProductionBuild: true,
    revisionReceiptVerified: true,
    registryIntegrityVerified: true,
    provenanceVerified: true,
    sourceProvenanceVerified: true,
  });
  assert.deepEqual(calls.map(({ command, args }) => [command, args.slice(0, 4)]), [
    ['pnpm', ['install', '--lockfile-only', '--ignore-scripts', '--reporter=silent']],
    ['pnpm', ['install', '--frozen-lockfile', '--ignore-scripts', '--reporter=silent']],
    ['pnpm', ['exec', 'astro', 'build']],
    ['npm', ['install', '--ignore-scripts', '--save-exact', '--no-audit']],
    ['npm', ['audit', 'signatures', '--json', '--include-attestations']],
  ]);
  for (const call of calls.filter(({ command, args }) => command === 'pnpm' && args[0] === 'install')) {
    assert.ok(call.args.includes('--config.registry=https://registry.npmjs.org/'));
    assert.ok(call.args.some((arg) => arg.startsWith('--config.userconfig=')));
    assert.ok(call.args.some((arg) => arg.startsWith('--config.globalconfig=')));
  }
  assert.ok(calls[0].args.includes('--no-frozen-lockfile'));
  assert.equal(calls[1].args.includes('--no-frozen-lockfile'), false);
  for (const call of calls.filter(({ command }) => command === 'npm')) {
    assert.ok(call.args.includes('--registry=https://registry.npmjs.org/'));
    assert.ok(call.args.some((arg) => arg.startsWith('--userconfig=')));
    assert.ok(call.args.some((arg) => arg.startsWith('--globalconfig=')));
  }
  for (const { env } of calls) {
    assert.equal(env.NPM_CONFIG_REGISTRY, 'https://registry.npmjs.org/');
    assert.equal(env.NPM_TOKEN, undefined);
    assert.equal(env.NODE_AUTH_TOKEN, undefined);
    assert.ok(env.NPM_CONFIG_USERCONFIG);
    assert.ok(env.NPM_CONFIG_GLOBALCONFIG);
    assert.equal(env.SAFE_FIXTURE_MARKER, 'preserved');
    assert.equal(env.npm_config_userconfig, undefined);
  }
  assert.notEqual(calls[0].cwd, calls[1].cwd);
  assert.equal(calls[1].cwd, calls[2].cwd);
  assert.notEqual(calls[1].cwd, calls[3].cwd);
  assert.ok(manifests.every((manifest) => manifest.dependencies[EXPECTED_PACKAGE_NAME] === VERSION));
  assert.equal(manifests[0].dependencies.astro, ASTRO_VERSION);
  assert.equal(manifests[1].dependencies.astro, ASTRO_VERSION);
  assert.equal(manifests[2].dependencies.astro, ASTRO_VERSION);
  assert.equal(manifests[3].dependencies.astro, undefined);
});

test('consumer verification rejects registry byte drift and never relays credential-bearing child errors', async () => {
  const expectedIntegrity = `sha512-${Buffer.alloc(64, 3).toString('base64')}`;
  const wrongIntegrity = `sha512-${Buffer.alloc(64, 4).toString('base64')}`;
  const driftingRunner = consumerRunner({ integrity: wrongIntegrity });
  await assert.rejects(
    verifyExternalConsumer({
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
      expectedVersion: VERSION,
      expectedIntegrity,
      ...sourceExpectations(),
      runCommand: driftingRunner,
    }),
    { code: 'REGISTRY_INTEGRITY_MISMATCH' },
  );

  const remappedRegistryRunner = consumerRunner({
    integrity: expectedIntegrity,
    resolved: 'https://registry.example.invalid/package.tgz',
  });
  await assert.rejects(
    verifyExternalConsumer({
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
      expectedVersion: VERSION,
      expectedIntegrity,
      ...sourceExpectations(),
      runCommand: remappedRegistryRunner,
    }),
    { code: 'REGISTRY_INTEGRITY_MISMATCH' },
  );

  async function credentialErrorRunner() {
    throw new Error('https://user:npm_secret_token@registry.example.invalid/private');
  }
  await assert.rejects(
    verifyExternalConsumer({
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
      expectedVersion: VERSION,
      expectedIntegrity,
      ...sourceExpectations(),
      runCommand: credentialErrorRunner,
    }),
    (error) => error.code === 'CONSUMER_COMMAND_FAILED'
      && !error.message.includes('npm_secret_token')
      && !error.message.includes('user:'),
  );
});

test('a signature-only audit is not enough to claim provenance', async () => {
  const integrity = `sha512-${Buffer.alloc(64, 3).toString('base64')}`;
  const runCommand = consumerRunner({
    integrity,
    audit: { invalid: [], missing: [], verified: [] },
  });

  await assert.rejects(
    verifyExternalConsumer({
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
      expectedVersion: VERSION,
      expectedIntegrity: integrity,
      ...sourceExpectations(),
      runCommand,
    }),
    { code: 'PROVENANCE_NOT_VERIFIED' },
  );
});

test('a non-SLSA attestation is not accepted as npm provenance', async () => {
  const integrity = `sha512-${Buffer.alloc(64, 3).toString('base64')}`;
  const runCommand = consumerRunner({
    integrity,
    audit: provenanceAudit({ predicateType: 'https://example.invalid/not-slsa' }),
  });

  await assert.rejects(
    verifyExternalConsumer({
      registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
      expectedVersion: VERSION,
      expectedIntegrity: integrity,
      ...sourceExpectations(),
      runCommand,
    }),
    { code: 'PROVENANCE_NOT_VERIFIED' },
  );
});

test('verified SLSA payload must bind the exact repository, workflow, ref, and commit', async () => {
  const integrity = `sha512-${Buffer.alloc(64, 3).toString('base64')}`;
  const invalidAudits = [
    provenanceAudit({ repository: 'https://github.com/other/document-editor' }),
    provenanceAudit({ workflow: '.github/workflows/other.yml' }),
    provenanceAudit({ ref: 'refs/heads/main' }),
    provenanceAudit({ commit: 'abcdefabcdefabcdefabcdefabcdefabcdefabcd' }),
    provenanceAudit({ payload: 'not-canonical-base64!' }),
  ];
  for (const audit of invalidAudits) {
    await assert.rejects(
      verifyExternalConsumer({
        registrySpec: `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
        expectedVersion: VERSION,
        expectedIntegrity: integrity,
        ...sourceExpectations(),
        runCommand: consumerRunner({ integrity, audit }),
      }),
      { code: 'PROVENANCE_NOT_VERIFIED' },
    );
  }
});

test('registry CLI mode requires all explicit provenance coordinate flags', async () => {
  await assert.rejects(
    execFileAsync(process.execPath, [
      new URL('./verify-release.mjs', import.meta.url).pathname,
      '--receipt', '/does/not/exist.json',
      '--tarball', '/does/not/exist.tgz',
      '--version', VERSION,
      '--registry-spec', `${EXPECTED_PACKAGE_NAME}@${VERSION}`,
    ]),
    (error) => JSON.parse(error.stderr).error.code === 'CLI_ARGUMENT_INVALID',
  );
});

test('local CLI mode rejects every source provenance claim', async () => {
  const sourceFlags = [
    ['--source-repository', SOURCE_REPOSITORY],
    ['--source-workflow', SOURCE_WORKFLOW],
    ['--source-ref', SOURCE_REF],
    ['--source-commit', SOURCE_COMMIT],
  ];
  for (const [flag, value] of sourceFlags) {
    await assert.rejects(
      execFileAsync(process.execPath, [
        new URL('./verify-release.mjs', import.meta.url).pathname,
        '--receipt', '/does/not/exist.json',
        '--tarball', '/does/not/exist.tgz',
        '--version', VERSION,
        flag, value,
      ]),
      (error) => JSON.parse(error.stderr).error.code === 'CLI_ARGUMENT_INVALID',
    );
  }
});

test('CLI emits deterministic JSON and labels local tarball verification as preflight-only', async (t) => {
  const release = await fixture();
  t.after(release.cleanup);
  const receiptPath = join(release.root, 'npm-pack-receipt.json');
  await writeFile(receiptPath, `${JSON.stringify(release.packReceipt)}\n`);

  const { stdout, stderr } = await execFileAsync(process.execPath, [
    new URL('./verify-release.mjs', import.meta.url).pathname,
    '--receipt', receiptPath,
    '--tarball', release.tarballPath,
    '--version', VERSION,
  ]);

  assert.equal(stderr, '');
  assert.deepEqual(JSON.parse(stdout), {
    ok: true,
    package: EXPECTED_PACKAGE_NAME,
    version: VERSION,
    integrity: release.integrity,
    fileCount: 5,
    mode: 'local-tarball-preflight',
    registryAccepted: false,
    provenanceVerified: false,
  });
  assert.equal(stdout, `${JSON.stringify(JSON.parse(stdout))}\n`);
});
