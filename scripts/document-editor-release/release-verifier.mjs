import { execFile } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { TextDecoder } from 'node:util';

export const EXPECTED_PACKAGE_NAME = '@agonist/document-editor';
export const PUBLIC_NPM_REGISTRY = 'https://registry.npmjs.org/';
export const EXPECTED_SOURCE_REPOSITORY = 'https://github.com/agonist-ai/document-editor';
export const EXPECTED_SOURCE_WORKFLOW = '.github/workflows/publish-document-editor.yml';

const MAX_TARBALL_BYTES = 50 * 1024 * 1024;
const MAX_ARCHIVE_FILES = 4_096;
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_SCANNED_TEXT_BYTES = 20 * 1024 * 1024;
const MAX_ATTESTATION_BYTES = 1024 * 1024;
const ASTRO_VERSION = '5.18.1';
const INTOTO_STATEMENT_V1 = 'https://in-toto.io/Statement/v1';
const INTOTO_PAYLOAD_TYPE = 'application/vnd.in-toto+json';
const SLSA_PROVENANCE_V1 = 'https://slsa.dev/provenance/v1';
const GITHUB_ACTIONS_BUILD_TYPE = 'https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1';
const SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const ABSOLUTE_PATH_PATTERNS = Object.freeze([
  /(?:^|["'`\s=(])\/(?:Users|home|root|private\/var\/folders|tmp|var\/tmp|opt\/(?:build|runner|workspace)|builds|workspace)\/[A-Za-z0-9._/-]+/m,
  /(?:^|["'`\s=(])[A-Za-z]:\\(?:Users|Documents and Settings|build|workspace|runner|agent)\\[^\s"'`]+/m,
  /\bfile:\/{2,3}[^\s"'`]+/i,
]);
const SECRET_PATTERNS = Object.freeze([
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\bnpm_[A-Za-z0-9]{30,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/,
  /(?:_authToken|api[_-]?key|client[_-]?secret|password)\s*[=:]\s*["']?[A-Za-z0-9_./+~-]{12,}/i,
]);
const PRIVATE_BASENAME_PATTERNS = Object.freeze([
  /^\.env(?:\..+)?$/i,
  /^\.npmrc$/i,
  /^\.yarnrc(?:\.yml)?$/i,
  /^\.pnpmfile\.cjs$/i,
  /\.(?:pem|key|p12|pfx|jks|keystore|mobileprovision)$/i,
]);
const PUBLIC_TEXT_FILE_RE = /(?:\.(?:[cm]?[jt]sx?|json|md|txt|map|ya?ml|css|html|svg)|(?:^|\/)(?:LICENSE|NOTICE)(?:\.[A-Za-z0-9]+)?)$/i;
const DEPENDENCY_FIELDS = Object.freeze([
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
]);
const INSTALL_SCRIPT_NAMES = Object.freeze(['preinstall', 'install', 'postinstall']);
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

const ERROR_MESSAGES = Object.freeze({
  ABSOLUTE_PATH_FOUND: 'Release artifact contains a build-machine path',
  ARCHIVE_PATH_INVALID: 'Release archive contains an unsafe path',
  ASTRO_BUILD_FAILED: 'External Astro production build failed',
  ASTRO_RECEIPT_INVALID: 'External Astro revision receipt is invalid',
  CLI_ARGUMENT_INVALID: 'Release verifier arguments are invalid',
  CONSUMER_COMMAND_FAILED: 'External consumer verification command failed',
  CONSUMER_LOCKFILE_INVALID: 'External consumer lockfile was not created safely',
  ESM_METADATA_INVALID: 'Release package ESM metadata is invalid',
  EXPORT_TARGET_MISSING: 'Release package export target is missing',
  INSTALL_SCRIPT_FOUND: 'Release package contains an install lifecycle script',
  INTEGRITY_INVALID: 'Release receipt sha512 integrity is invalid',
  INTEGRITY_MISMATCH: 'Release tarball does not match receipt sha512 integrity',
  LICENSE_FILE_MISSING: 'Release package license file is missing',
  LICENSE_METADATA_INVALID: 'Release package license metadata is invalid',
  NON_REGISTRY_DEPENDENCY: 'Release package contains a non-registry dependency',
  PACKAGE_IDENTITY_MISMATCH: 'Release package name or version does not match',
  PACKAGE_JSON_INVALID: 'Release package.json is invalid',
  PACKAGE_PRIVATE: 'Release package is marked private',
  PRIVATE_FILE_FOUND: 'Release archive contains a private file type',
  PROVENANCE_EXPECTATION_INVALID: 'Expected source provenance coordinates are invalid',
  PROVENANCE_NOT_VERIFIED: 'Registry provenance attestation was not verified',
  README_MISSING: 'Release package README is missing',
  RECEIPT_INVALID: 'Release receipt is invalid',
  REGISTRY_INTEGRITY_MISMATCH: 'Installed registry package does not match release integrity',
  REGISTRY_RECEIPT_INVALID: 'Registry receipt is invalid',
  REGISTRY_SPEC_NOT_EXACT: 'Registry package spec must pin the exact package version',
  SECRET_FOUND: 'Release archive contains secret-like material',
  TARBALL_INVALID: 'Release tarball is invalid',
  TARBALL_TOO_LARGE: 'Release tarball exceeds the verification size limit',
  TYPES_METADATA_INVALID: 'Release package type metadata is invalid',
  UNEXPECTED_FILE_EXTENSION: 'Release archive contains an unexpected file extension',
});

export class ReleaseVerificationError extends Error {
  constructor(code) {
    super(ERROR_MESSAGES[code] ?? 'Release verification failed');
    this.name = 'ReleaseVerificationError';
    this.code = code;
  }
}

function fail(code) {
  throw new ReleaseVerificationError(code);
}

function dataObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function safeJson(text, code) {
  try {
    const value = JSON.parse(text);
    if (!dataObject(value)) fail(code);
    return value;
  } catch (error) {
    if (error instanceof ReleaseVerificationError) throw error;
    fail(code);
  }
}

function sha512Bytes(value) {
  if (typeof value !== 'string') fail('INTEGRITY_INVALID');
  const match = /^sha512-([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) fail('INTEGRITY_INVALID');
  let bytes;
  try { bytes = Buffer.from(match[1], 'base64'); } catch { fail('INTEGRITY_INVALID'); }
  if (bytes.length !== 64 || bytes.toString('base64') !== match[1]) fail('INTEGRITY_INVALID');
  return bytes;
}

function normalizeReceipt(input) {
  const value = Array.isArray(input)
    ? input.length === 1 ? input[0] : null
    : input;
  if (!dataObject(value)) fail('RECEIPT_INVALID');
  const registry = dataObject(value.dist);
  const integrity = registry ? value.dist.integrity : value.integrity;
  sha512Bytes(integrity);
  if (typeof value.name !== 'string' || typeof value.version !== 'string') fail('RECEIPT_INVALID');
  if (!registry && value.filename !== undefined) {
    if (typeof value.filename !== 'string' || basename(value.filename) !== value.filename) fail('RECEIPT_INVALID');
  }
  return Object.freeze({
    raw: value,
    name: value.name,
    version: value.version,
    integrity,
    registry,
    receiptFiles: Array.isArray(value.files) ? value.files : null,
  });
}

function assertPublicRegistryUrl(value, failureCode = 'REGISTRY_RECEIPT_INVALID') {
  let parsed;
  try { parsed = new URL(value); } catch { fail(failureCode); }
  if (
    parsed.protocol !== 'https:'
    || parsed.hostname !== 'registry.npmjs.org'
    || parsed.port
    || parsed.username
    || parsed.password
    || parsed.search
    || parsed.hash
  ) fail(failureCode);
}

export function assertExactRegistrySpec(value, expectedVersion) {
  if (!SEMVER_RE.test(expectedVersion ?? '')) fail('REGISTRY_SPEC_NOT_EXACT');
  const expected = `${EXPECTED_PACKAGE_NAME}@${expectedVersion}`;
  if (value !== expected) fail('REGISTRY_SPEC_NOT_EXACT');
  return Object.freeze({ name: EXPECTED_PACKAGE_NAME, version: expectedVersion, spec: expected });
}

function execBuffer(command, args, { cwd, env = process.env, maxBuffer = 8 * 1024 * 1024 } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(command, args, {
      cwd,
      encoding: 'buffer',
      env,
      maxBuffer,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      if (error) {
        rejectPromise(error);
        return;
      }
      resolvePromise({ stdout, stderr });
    });
  });
}

async function tarCommand(args, maxBuffer) {
  try {
    return await execBuffer('tar', args, { maxBuffer });
  } catch {
    fail('TARBALL_INVALID');
  }
}

function safeArchivePath(path) {
  if (
    typeof path !== 'string'
    || path.length === 0
    || path.length > 512
    || path.includes('\0')
    || path.includes('\r')
    || path.includes('\n')
    || path.includes('\\')
    || path.startsWith('/')
    || /^[A-Za-z]:/.test(path)
  ) fail('ARCHIVE_PATH_INVALID');
  const parts = path.split('/');
  if (parts.some((part) => part === '..' || part === '.')) fail('ARCHIVE_PATH_INVALID');
  if (parts[0] !== 'package') fail('ARCHIVE_PATH_INVALID');
  return path;
}

function archiveBasename(path) {
  const parts = path.replace(/\/$/, '').split('/');
  return parts.at(-1) ?? '';
}

function assertSafeArchiveFile(path) {
  const name = archiveBasename(path);
  const hiddenSegment = path.split('/').slice(1).some((part) => part.startsWith('.'));
  if (hiddenSegment || PRIVATE_BASENAME_PATTERNS.some((pattern) => pattern.test(name))) {
    fail('PRIVATE_FILE_FOUND');
  }
  if (!PUBLIC_TEXT_FILE_RE.test(path)) fail('UNEXPECTED_FILE_EXTENSION');
}

function assertNoAbsolutePath(text) {
  if (ABSOLUTE_PATH_PATTERNS.some((pattern) => pattern.test(text))) fail('ABSOLUTE_PATH_FOUND');
}

function assertNoSecret(text) {
  if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) fail('SECRET_FOUND');
}

function assertDependencies(manifest) {
  for (const field of DEPENDENCY_FIELDS) {
    const dependencies = manifest[field];
    if (dependencies === undefined) continue;
    if (!dataObject(dependencies)) fail('PACKAGE_JSON_INVALID');
    for (const spec of Object.values(dependencies)) {
      if (typeof spec !== 'string') fail('PACKAGE_JSON_INVALID');
      assertNoAbsolutePath(spec);
      if (/^(?:\/|~\/|[A-Za-z]:\\)/.test(spec)) fail('ABSOLUTE_PATH_FOUND');
      if (
        /^(?!npm:)[A-Za-z][A-Za-z0-9+.-]*:/i.test(spec)
        || /^[^@\s]+@[^:\s]+:[^\s]+$/.test(spec)
        || /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:#\S*)?$/.test(spec)
        || /^(?:github\.com|gitlab\.com|bitbucket\.org)[/:]/i.test(spec)
        || (/^npm:/i.test(spec) && !/^npm:(?:@[A-Za-z0-9_.~-]+\/[A-Za-z0-9_.~-]+|[A-Za-z0-9_.~-]+)(?:@[^\s]+)?$/i.test(spec))
      ) fail('NON_REGISTRY_DEPENDENCY');
    }
  }
}

function assertRegistryOnlyLock(lockText) {
  if (
    /(?:^|[\s'"{\[])\s*(?:workspace|file|link|portal|git(?:\+[A-Za-z0-9+.-]+)?|ssh|https?|github|gitlab|bitbucket|gist):/im.test(lockText)
    || /(?:^|\s)git@[A-Za-z0-9.-]+:[^\s]+/im.test(lockText)
    || /(?:github\.com|gitlab\.com|bitbucket\.org)[/:]/i.test(lockText)
    || /^\s*(?:specifier|version|resolution):\s*['"]?[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:#\S*)?['"]?\s*$/im.test(lockText)
  ) fail('CONSUMER_LOCKFILE_INVALID');
}

function assertManifest(manifest, expectedVersion, archiveFiles) {
  if (manifest.name !== EXPECTED_PACKAGE_NAME || manifest.version !== expectedVersion) {
    fail('PACKAGE_IDENTITY_MISMATCH');
  }
  if (manifest.private === true) fail('PACKAGE_PRIVATE');
  if (manifest.type !== 'module' || manifest.main !== './dist/index.js') fail('ESM_METADATA_INVALID');
  const rootExport = dataObject(manifest.exports) ? manifest.exports['.'] : null;
  if (!dataObject(rootExport) || rootExport.import !== './dist/index.js' || rootExport.default !== './dist/index.js') {
    fail('ESM_METADATA_INVALID');
  }
  if (manifest.types !== './dist/index.d.ts' || rootExport.types !== './dist/index.d.ts') {
    fail('TYPES_METADATA_INVALID');
  }
  if (manifest.license !== 'EUPL-1.2') fail('LICENSE_METADATA_INVALID');
  if (dataObject(manifest.scripts)) {
    if (INSTALL_SCRIPT_NAMES.some((name) => Object.hasOwn(manifest.scripts, name))) fail('INSTALL_SCRIPT_FOUND');
  } else if (manifest.scripts !== undefined) {
    fail('PACKAGE_JSON_INVALID');
  }
  assertDependencies(manifest);
  assertNoAbsolutePath(JSON.stringify(manifest));
  for (const target of ['package/dist/index.js', 'package/dist/index.d.ts']) {
    if (!archiveFiles.has(target)) fail('EXPORT_TARGET_MISSING');
  }
}

function assertReceiptFiles(receiptFiles, archiveFiles) {
  if (!receiptFiles) return;
  const paths = [];
  for (const entry of receiptFiles) {
    if (!dataObject(entry) || typeof entry.path !== 'string') fail('RECEIPT_INVALID');
    const path = safeArchivePath(`package/${entry.path}`);
    if (path.endsWith('/')) fail('RECEIPT_INVALID');
    paths.push(path);
  }
  const unique = new Set(paths);
  if (
    unique.size !== paths.length
    || unique.size !== archiveFiles.size
    || [...unique].some((path) => !archiveFiles.has(path))
  ) fail('RECEIPT_INVALID');
}

async function readArchiveEntry(tarballPath, path, maxBuffer = MAX_TEXT_FILE_BYTES) {
  const { stdout } = await tarCommand(['-xOzf', tarballPath, '--', path], maxBuffer);
  return stdout;
}

async function inspectTarball(tarballPath, expectedVersion, receiptFiles) {
  let details;
  try { details = await stat(tarballPath); } catch { fail('TARBALL_INVALID'); }
  if (!details.isFile() || details.size <= 0) fail('TARBALL_INVALID');
  if (details.size > MAX_TARBALL_BYTES) fail('TARBALL_TOO_LARGE');

  const [{ stdout: namesBuffer }, { stdout: verboseBuffer }] = await Promise.all([
    tarCommand(['-tzf', tarballPath], 8 * 1024 * 1024),
    tarCommand(['-tvzf', tarballPath], 8 * 1024 * 1024),
  ]);
  const names = namesBuffer.toString('utf8').split('\n').filter(Boolean).map(safeArchivePath);
  if (names.length === 0 || names.length > MAX_ARCHIVE_FILES || new Set(names).size !== names.length) {
    fail('TARBALL_INVALID');
  }
  for (const line of verboseBuffer.toString('utf8').split('\n').filter(Boolean)) {
    if (!['-', 'd'].includes(line[0])) fail('TARBALL_INVALID');
  }
  const archiveFiles = new Set(names.filter((path) => !path.endsWith('/')));
  if (archiveFiles.size === 0) fail('TARBALL_INVALID');
  for (const path of archiveFiles) assertSafeArchiveFile(path);
  assertReceiptFiles(receiptFiles, archiveFiles);
  if (!archiveFiles.has('package/package.json')) fail('PACKAGE_JSON_INVALID');

  const readmePath = [...archiveFiles].find((path) => /^package\/README\.md$/i.test(path));
  if (!readmePath) fail('README_MISSING');
  const licensePath = [...archiveFiles].find((path) => /^package\/LICENSE(?:\.[A-Za-z0-9]+)?$/i.test(path));
  if (!licensePath) fail('LICENSE_FILE_MISSING');

  let scannedBytes = 0;
  const textByPath = new Map();
  for (const path of [...archiveFiles].sort()) {
    const contents = await readArchiveEntry(tarballPath, path);
    scannedBytes += contents.length;
    if (scannedBytes > MAX_SCANNED_TEXT_BYTES || contents.length > MAX_TEXT_FILE_BYTES || contents.includes(0)) {
      fail('TARBALL_INVALID');
    }
    let text;
    try { text = UTF8_DECODER.decode(contents); } catch { fail('TARBALL_INVALID'); }
    assertNoAbsolutePath(text);
    assertNoSecret(text);
    textByPath.set(path, text);
  }
  const readme = textByPath.get(readmePath);
  if (typeof readme !== 'string' || readme.trim().length < 20) fail('README_MISSING');
  const license = textByPath.get(licensePath);
  if (typeof license !== 'string' || !/(?:EUPL|European Union Public Licen[cs]e)/i.test(license)) {
    fail('LICENSE_METADATA_INVALID');
  }
  const manifest = safeJson(textByPath.get('package/package.json') ?? '', 'PACKAGE_JSON_INVALID');
  assertManifest(manifest, expectedVersion, archiveFiles);
  return Object.freeze({ fileCount: archiveFiles.size });
}

export async function verifyReleaseArtifact({
  receipt,
  tarballPath,
  expectedVersion,
  registrySpec = null,
}) {
  if (!SEMVER_RE.test(expectedVersion ?? '')) fail('PACKAGE_IDENTITY_MISMATCH');
  const normalizedReceipt = normalizeReceipt(receipt);
  if (
    normalizedReceipt.name !== EXPECTED_PACKAGE_NAME
    || normalizedReceipt.version !== expectedVersion
  ) fail('PACKAGE_IDENTITY_MISMATCH');

  const mode = registrySpec === null ? 'local-tarball-preflight' : 'registry-artifact';
  if (registrySpec !== null) {
    assertExactRegistrySpec(registrySpec, expectedVersion);
    if (!normalizedReceipt.registry) fail('REGISTRY_RECEIPT_INVALID');
    assertPublicRegistryUrl(normalizedReceipt.raw.dist.tarball);
  } else if (normalizedReceipt.registry) {
    fail('REGISTRY_SPEC_NOT_EXACT');
  }

  const absoluteTarball = resolve(tarballPath);
  let bytes;
  try { bytes = await readFile(absoluteTarball); } catch { fail('TARBALL_INVALID'); }
  if (bytes.length > MAX_TARBALL_BYTES) fail('TARBALL_TOO_LARGE');
  const actual = createHash('sha512').update(bytes).digest();
  const expected = sha512Bytes(normalizedReceipt.integrity);
  if (!timingSafeEqual(actual, expected)) fail('INTEGRITY_MISMATCH');

  const inspected = await inspectTarball(absoluteTarball, expectedVersion, normalizedReceipt.receiptFiles);
  return Object.freeze({
    ok: true,
    package: EXPECTED_PACKAGE_NAME,
    version: expectedVersion,
    integrity: normalizedReceipt.integrity,
    fileCount: inspected.fileCount,
    mode,
    registryAccepted: false,
    provenanceVerified: false,
  });
}

async function defaultRunCommand(command, args, options) {
  const { stdout, stderr } = await execBuffer(command, args, {
    cwd: options.cwd,
    env: options.env,
    maxBuffer: 8 * 1024 * 1024,
  });
  return Object.freeze({ stdout: stdout.toString('utf8'), stderr: stderr.toString('utf8') });
}

function consumerManifest(expectedVersion, name, includeAstro = false) {
  const dependencies = { [EXPECTED_PACKAGE_NAME]: expectedVersion };
  if (includeAstro) dependencies.astro = ASTRO_VERSION;
  return Object.freeze({
    name,
    version: '0.0.0',
    private: true,
    type: 'module',
    dependencies: Object.freeze(dependencies),
  });
}

async function writeManifest(directory, expectedVersion, name, includeAstro = false) {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, 'package.json'),
    `${JSON.stringify(consumerManifest(expectedVersion, name, includeAstro), null, 2)}\n`,
  );
}

async function writeAstroFixture(directory) {
  await mkdir(join(directory, 'src', 'pages'), { recursive: true });
  await writeFile(join(directory, 'astro.config.mjs'), [
    "import { defineConfig } from 'astro/config';",
    '',
    "export default defineConfig({ output: 'static' });",
    '',
  ].join('\n'));
  await writeFile(join(directory, 'src', 'pages', 'receipt.json.js'), [
    "import { applyDocumentEditorCommand, buildDocumentEditorState, resolveDocumentEditorSkin } from '@agonist/document-editor';",
    '',
    'export const prerender = true;',
    '',
    'export function GET() {',
    '  const skin = resolveDocumentEditorSkin({ productId: \'neutral\' });',
    '  const state = buildDocumentEditorState({',
    "    scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },",
    "    revisionId: 'document_1:rev_1',",
    '    document: {',
    "      id: 'document_1',",
    "      filename: 'fixture.txt',",
    "      kind: 'text',",
    "      sectionId: 'section_1',",
    "      title: 'Fixture',",
    "      text: 'Original paragraph.',",
    '    },',
    '  });',
    '  const result = applyDocumentEditorCommand(state, {',
    "    type: 'block.replace',",
    "    commandId: 'command_replace_1',",
    "    baseRevisionId: 'document_1:rev_1',",
    "    revisionId: 'document_1:rev_1',",
    "    blockId: 'section_1:0',",
    "    nextText: 'Replacement.',",
    "    nextRevisionId: 'document_1:rev_2',",
    '  });',
    "  if (!result.ok) throw new Error('document editor command failed');",
    '  const receipt = {',
    '    revisionId: result.state.revision.id,',
    '    resultRevisionId: result.event.resultRevisionId,',
    '    skinId: skin.id,',
    '    text: result.state.revision.content,',
    '  };',
    "  return new Response(`${JSON.stringify(receipt)}\\n`, { headers: { 'content-type': 'application/json' } });",
    '}',
    '',
  ].join('\n'));
}

async function assertAstroReceipt(directory) {
  let receipt;
  try {
    const text = await readFile(join(directory, 'dist', 'receipt.json'), 'utf8');
    if (text.length === 0 || text.length > 16 * 1024) fail('ASTRO_RECEIPT_INVALID');
    receipt = safeJson(text, 'ASTRO_RECEIPT_INVALID');
  } catch (error) {
    if (error instanceof ReleaseVerificationError) throw error;
    fail('ASTRO_RECEIPT_INVALID');
  }
  const expected = {
    revisionId: 'document_1:rev_2',
    resultRevisionId: 'document_1:rev_2',
    skinId: 'agonist-document-editor-v1',
    text: 'Replacement.',
  };
  if (
    Object.keys(receipt).length !== Object.keys(expected).length
    || Object.entries(expected).some(([key, value]) => receipt[key] !== value)
  ) fail('ASTRO_RECEIPT_INVALID');
}

async function callConsumerCommand(runCommand, command, args, cwd, env, failureCode = 'CONSUMER_COMMAND_FAILED') {
  try {
    const result = await runCommand(command, args, { cwd, env });
    return dataObject(result) ? result : { stdout: '', stderr: '' };
  } catch {
    fail(failureCode);
  }
}

function assertRegistryLock(lock, expectedVersion, expectedIntegrity) {
  const entry = lock?.packages?.[`node_modules/${EXPECTED_PACKAGE_NAME}`];
  if (!dataObject(entry) || entry.version !== expectedVersion) fail('REGISTRY_INTEGRITY_MISMATCH');
  sha512Bytes(entry.integrity);
  if (entry.integrity !== expectedIntegrity) fail('REGISTRY_INTEGRITY_MISMATCH');
  assertPublicRegistryUrl(entry.resolved, 'REGISTRY_INTEGRITY_MISMATCH');
}

function isolatedRegistryEnvironment(environment, userConfig, globalConfig) {
  if (environment === null || typeof environment !== 'object' || Array.isArray(environment)) {
    fail('CONSUMER_COMMAND_FAILED');
  }
  const isolated = {};
  for (const [key, value] of Object.entries(environment)) {
    if (
      typeof value !== 'string'
      || /^(?:npm_config_|pnpm_|yarn_|corepack_)/i.test(key)
      || /(?:token|password|secret|auth)/i.test(key)
    ) continue;
    isolated[key] = value;
  }
  return Object.freeze({
    ...isolated,
    NPM_CONFIG_REGISTRY: PUBLIC_NPM_REGISTRY,
    NPM_CONFIG_USERCONFIG: userConfig,
    NPM_CONFIG_GLOBALCONFIG: globalConfig,
    NPM_CONFIG_UPDATE_NOTIFIER: 'false',
    NPM_CONFIG_IGNORE_SCRIPTS: 'true',
  });
}

function assertProvenanceExpectations({
  sourceRepository,
  sourceWorkflow,
  sourceRef,
  sourceCommit,
}, expectedVersion) {
  if (
    sourceRepository !== EXPECTED_SOURCE_REPOSITORY
    || sourceWorkflow !== EXPECTED_SOURCE_WORKFLOW
    || sourceRef !== `refs/tags/document-editor-v${expectedVersion}`
    || !/^[0-9a-f]{40}$/.test(sourceCommit ?? '')
  ) fail('PROVENANCE_EXPECTATION_INVALID');
  return Object.freeze({ sourceRepository, sourceWorkflow, sourceRef, sourceCommit });
}

function decodeAttestationPayload(value) {
  if (
    typeof value !== 'string'
    || value.length === 0
    || value.length > Math.ceil(MAX_ATTESTATION_BYTES * 4 / 3) + 4
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  ) fail('PROVENANCE_NOT_VERIFIED');
  const bytes = Buffer.from(value, 'base64');
  if (
    bytes.length === 0
    || bytes.length > MAX_ATTESTATION_BYTES
    || bytes.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, '')
  ) fail('PROVENANCE_NOT_VERIFIED');
  let text;
  try { text = UTF8_DECODER.decode(bytes); } catch { fail('PROVENANCE_NOT_VERIFIED'); }
  return safeJson(text, 'PROVENANCE_NOT_VERIFIED');
}

function statementMatchesSource(statement, expected) {
  if (
    statement._type !== INTOTO_STATEMENT_V1
    || statement.predicateType !== SLSA_PROVENANCE_V1
    || !dataObject(statement.predicate)
    || !dataObject(statement.predicate.buildDefinition)
  ) return false;
  const definition = statement.predicate.buildDefinition;
  const workflow = definition.externalParameters?.workflow;
  const dependencies = definition.resolvedDependencies;
  if (
    definition.buildType !== GITHUB_ACTIONS_BUILD_TYPE
    || !dataObject(workflow)
    || workflow.repository !== expected.sourceRepository
    || workflow.path !== expected.sourceWorkflow
    || workflow.ref !== expected.sourceRef
    || !Array.isArray(dependencies)
    || dependencies.length !== 1
  ) return false;
  const source = dependencies[0];
  return dataObject(source)
    && source.uri === `git+${expected.sourceRepository}@${expected.sourceRef}`
    && dataObject(source.digest)
    && source.digest.gitCommit === expected.sourceCommit;
}

function assertProvenanceAudit(value, expectedVersion, expectedSource) {
  if (
    !dataObject(value)
    || !Array.isArray(value.invalid)
    || !Array.isArray(value.missing)
    || value.invalid.length > 0
    || value.missing.length > 0
    || !Array.isArray(value.verified)
  ) fail('PROVENANCE_NOT_VERIFIED');
  const verified = value.verified.find((entry) => {
    if (
      !dataObject(entry)
      || entry.name !== EXPECTED_PACKAGE_NAME
      || entry.version !== expectedVersion
      || !dataObject(entry.attestations)
      || !dataObject(entry.attestations.provenance)
      || entry.attestations.provenance.predicateType !== SLSA_PROVENANCE_V1
      || !Array.isArray(entry.attestationBundles)
    ) return false;
    return entry.attestationBundles.some((attestation) => {
      if (
        !dataObject(attestation)
        || attestation.predicateType !== SLSA_PROVENANCE_V1
        || !dataObject(attestation.bundle)
        || !dataObject(attestation.bundle.dsseEnvelope)
        || attestation.bundle.dsseEnvelope.payloadType !== INTOTO_PAYLOAD_TYPE
      ) return false;
      const statement = decodeAttestationPayload(attestation.bundle.dsseEnvelope.payload);
      return statementMatchesSource(statement, expectedSource);
    });
  });
  if (!verified) fail('PROVENANCE_NOT_VERIFIED');
}

export async function verifyExternalConsumer({
  registrySpec,
  expectedVersion,
  expectedIntegrity,
  sourceRepository,
  sourceWorkflow,
  sourceRef,
  sourceCommit,
  runCommand = defaultRunCommand,
  environment = process.env,
}) {
  assertExactRegistrySpec(registrySpec, expectedVersion);
  sha512Bytes(expectedIntegrity);
  const expectedSource = assertProvenanceExpectations({
    sourceRepository,
    sourceWorkflow,
    sourceRef,
    sourceCommit,
  }, expectedVersion);
  if (typeof runCommand !== 'function') fail('CONSUMER_COMMAND_FAILED');

  const root = await mkdtemp(join(tmpdir(), 'document-editor-registry-consumer-'));
  const resolutionDirectory = join(root, 'resolution');
  const frozenDirectory = join(root, 'frozen');
  const provenanceDirectory = join(root, 'provenance');
  const userConfig = join(root, 'user.npmrc');
  const globalConfig = join(root, 'global.npmrc');
  try {
    await Promise.all([writeFile(userConfig, ''), writeFile(globalConfig, '')]);
    const isolatedEnvironment = isolatedRegistryEnvironment(environment, userConfig, globalConfig);
    const pnpmRegistryArguments = [
      `--config.registry=${PUBLIC_NPM_REGISTRY}`,
      `--config.userconfig=${userConfig}`,
      `--config.globalconfig=${globalConfig}`,
    ];
    const npmRegistryArguments = [
      `--registry=${PUBLIC_NPM_REGISTRY}`,
      `--userconfig=${userConfig}`,
      `--globalconfig=${globalConfig}`,
    ];
    await writeManifest(resolutionDirectory, expectedVersion, 'document-editor-release-resolution', true);
    await callConsumerCommand(runCommand, 'pnpm', [
      'install', '--lockfile-only', '--ignore-scripts', '--reporter=silent',
      '--no-frozen-lockfile',
      ...pnpmRegistryArguments,
    ], resolutionDirectory, isolatedEnvironment);
    const sourceLock = join(resolutionDirectory, 'pnpm-lock.yaml');
    let lockText;
    try { lockText = await readFile(sourceLock, 'utf8'); } catch { fail('CONSUMER_LOCKFILE_INVALID'); }
    if (lockText.length === 0 || lockText.length > 5 * 1024 * 1024) fail('CONSUMER_LOCKFILE_INVALID');
    assertNoAbsolutePath(lockText);
    assertRegistryOnlyLock(lockText);

    await writeManifest(frozenDirectory, expectedVersion, 'document-editor-release-frozen', true);
    await writeAstroFixture(frozenDirectory);
    await copyFile(sourceLock, join(frozenDirectory, 'pnpm-lock.yaml'));
    await callConsumerCommand(runCommand, 'pnpm', [
      'install', '--frozen-lockfile', '--ignore-scripts', '--reporter=silent',
      ...pnpmRegistryArguments,
    ], frozenDirectory, isolatedEnvironment);
    await callConsumerCommand(runCommand, 'pnpm', [
      'exec', 'astro', 'build',
    ], frozenDirectory, isolatedEnvironment, 'ASTRO_BUILD_FAILED');
    await assertAstroReceipt(frozenDirectory);

    await writeManifest(provenanceDirectory, expectedVersion, 'document-editor-release-provenance');
    await callConsumerCommand(runCommand, 'npm', [
      'install', '--ignore-scripts', '--save-exact', '--no-audit', '--no-fund', '--silent',
      ...npmRegistryArguments,
    ], provenanceDirectory, isolatedEnvironment);
    let packageLock;
    try {
      packageLock = safeJson(await readFile(join(provenanceDirectory, 'package-lock.json'), 'utf8'), 'REGISTRY_INTEGRITY_MISMATCH');
    } catch (error) {
      if (error instanceof ReleaseVerificationError) throw error;
      fail('REGISTRY_INTEGRITY_MISMATCH');
    }
    assertRegistryLock(packageLock, expectedVersion, expectedIntegrity);

    const auditResult = await callConsumerCommand(runCommand, 'npm', [
      'audit', 'signatures', '--json', '--include-attestations',
      ...npmRegistryArguments,
    ], provenanceDirectory, isolatedEnvironment);
    let audit;
    try { audit = JSON.parse(String(auditResult.stdout ?? '')); } catch { fail('PROVENANCE_NOT_VERIFIED'); }
    assertProvenanceAudit(audit, expectedVersion, expectedSource);
    return Object.freeze({
      frozenLockfileInstall: true,
      astroProductionBuild: true,
      revisionReceiptVerified: true,
      registryIntegrityVerified: true,
      provenanceVerified: true,
      sourceProvenanceVerified: true,
    });
  } finally {
    await rm(root, { recursive: true, force: true }).catch(() => {});
  }
}
