#!/usr/bin/env node

import { readFile } from 'node:fs/promises';

import {
  ReleaseVerificationError,
  verifyExternalConsumer,
  verifyReleaseArtifact,
} from './release-verifier.mjs';

const SOURCE_FLAGS = [
  '--source-repository',
  '--source-workflow',
  '--source-ref',
  '--source-commit',
];
const VALUE_FLAGS = new Set([
  '--receipt',
  '--tarball',
  '--version',
  '--registry-spec',
  ...SOURCE_FLAGS,
]);

function invalidArguments() {
  throw new ReleaseVerificationError('CLI_ARGUMENT_INVALID');
}

function parseArguments(argv) {
  const values = new Map();
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (!VALUE_FLAGS.has(flag) || typeof value !== 'string' || value.length === 0 || values.has(flag)) {
      invalidArguments();
    }
    values.set(flag, value);
  }
  if (!values.has('--receipt') || !values.has('--tarball') || !values.has('--version')) invalidArguments();
  const registryMode = values.has('--registry-spec');
  const sourceFlagCount = SOURCE_FLAGS.filter((flag) => values.has(flag)).length;
  if ((registryMode && sourceFlagCount !== SOURCE_FLAGS.length) || (!registryMode && sourceFlagCount !== 0)) {
    invalidArguments();
  }
  return Object.freeze({
    receiptPath: values.get('--receipt'),
    tarballPath: values.get('--tarball'),
    expectedVersion: values.get('--version'),
    registrySpec: values.get('--registry-spec') ?? null,
    sourceRepository: values.get('--source-repository') ?? null,
    sourceWorkflow: values.get('--source-workflow') ?? null,
    sourceRef: values.get('--source-ref') ?? null,
    sourceCommit: values.get('--source-commit') ?? null,
  });
}

async function readReceipt(path) {
  let text;
  try { text = await readFile(path, 'utf8'); } catch { throw new ReleaseVerificationError('RECEIPT_INVALID'); }
  if (text.length === 0 || text.length > 5 * 1024 * 1024) throw new ReleaseVerificationError('RECEIPT_INVALID');
  try { return JSON.parse(text); } catch { throw new ReleaseVerificationError('RECEIPT_INVALID'); }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const receipt = await readReceipt(options.receiptPath);
  const artifact = await verifyReleaseArtifact({
    receipt,
    tarballPath: options.tarballPath,
    expectedVersion: options.expectedVersion,
    registrySpec: options.registrySpec,
  });
  if (options.registrySpec === null) return artifact;

  const consumer = await verifyExternalConsumer({
    registrySpec: options.registrySpec,
    expectedVersion: options.expectedVersion,
    expectedIntegrity: artifact.integrity,
    sourceRepository: options.sourceRepository,
    sourceWorkflow: options.sourceWorkflow,
    sourceRef: options.sourceRef,
    sourceCommit: options.sourceCommit,
  });
  return Object.freeze({
    ok: true,
    package: artifact.package,
    version: artifact.version,
    integrity: artifact.integrity,
    fileCount: artifact.fileCount,
    mode: 'registry-acceptance',
    registryAccepted: true,
    provenanceVerified: consumer.provenanceVerified,
    sourceProvenanceVerified: consumer.sourceProvenanceVerified,
    frozenLockfileInstall: consumer.frozenLockfileInstall,
    astroProductionBuild: consumer.astroProductionBuild,
    revisionReceiptVerified: consumer.revisionReceiptVerified,
    registryIntegrityVerified: consumer.registryIntegrityVerified,
  });
}

main()
  .then((report) => {
    process.stdout.write(`${JSON.stringify(report)}\n`);
  })
  .catch((error) => {
    const safe = error instanceof ReleaseVerificationError
      ? error
      : new ReleaseVerificationError('CONSUMER_COMMAND_FAILED');
    process.stderr.write(`${JSON.stringify({
      ok: false,
      error: { code: safe.code, message: safe.message },
    })}\n`);
    process.exitCode = 1;
  });
