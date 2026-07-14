// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

export const DOCUMENT_EDITOR_PACKAGE_NAME = '@agonist/document-editor' as const;
export const DOCUMENT_EDITOR_PACKAGE_VERSION = '0.1.0' as const;
export const DOCUMENT_EDITOR_RUNTIME_RECEIPT_VERSION = 1 as const;
export const DOCUMENT_EDITOR_STATE_CONTRACT_VERSION = 1 as const;

export interface DocumentEditorRuntimeReceipt {
  readonly receiptVersion: typeof DOCUMENT_EDITOR_RUNTIME_RECEIPT_VERSION;
  readonly packageName: typeof DOCUMENT_EDITOR_PACKAGE_NAME;
  readonly packageVersion: string;
  readonly stateContractVersion: typeof DOCUMENT_EDITOR_STATE_CONTRACT_VERSION;
}

const SEMVER_PATTERN =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const runtimeReceipt: DocumentEditorRuntimeReceipt = Object.freeze({
  receiptVersion: DOCUMENT_EDITOR_RUNTIME_RECEIPT_VERSION,
  packageName: DOCUMENT_EDITOR_PACKAGE_NAME,
  packageVersion: DOCUMENT_EDITOR_PACKAGE_VERSION,
  stateContractVersion: DOCUMENT_EDITOR_STATE_CONTRACT_VERSION,
});

export function getDocumentEditorRuntimeReceipt(): DocumentEditorRuntimeReceipt {
  return runtimeReceipt;
}

function ownDataValue(value: object, key: keyof DocumentEditorRuntimeReceipt): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor && 'value' in descriptor ? descriptor.value : undefined;
}

export function isDocumentEditorRuntimeReceiptCompatible(
  value: unknown,
): value is DocumentEditorRuntimeReceipt {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;

    const receiptVersion = ownDataValue(value, 'receiptVersion');
    const packageName = ownDataValue(value, 'packageName');
    const packageVersion = ownDataValue(value, 'packageVersion');
    const stateContractVersion = ownDataValue(value, 'stateContractVersion');

    return (
      receiptVersion === DOCUMENT_EDITOR_RUNTIME_RECEIPT_VERSION &&
      packageName === DOCUMENT_EDITOR_PACKAGE_NAME &&
      typeof packageVersion === 'string' &&
      SEMVER_PATTERN.test(packageVersion) &&
      stateContractVersion === DOCUMENT_EDITOR_STATE_CONTRACT_VERSION
    );
  } catch {
    return false;
  }
}
