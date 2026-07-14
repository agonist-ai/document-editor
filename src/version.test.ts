// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_EDITOR_PACKAGE_NAME,
  DOCUMENT_EDITOR_PACKAGE_VERSION,
  DOCUMENT_EDITOR_STATE_CONTRACT_VERSION,
  getDocumentEditorRuntimeReceipt,
  isDocumentEditorRuntimeReceiptCompatible,
} from './version.js';

describe('document editor runtime receipt', () => {
  it('records the exact package and state-contract versions in an immutable receipt', () => {
    const receipt = getDocumentEditorRuntimeReceipt();

    expect(receipt).toEqual({
      receiptVersion: 1,
      packageName: DOCUMENT_EDITOR_PACKAGE_NAME,
      packageVersion: DOCUMENT_EDITOR_PACKAGE_VERSION,
      stateContractVersion: DOCUMENT_EDITOR_STATE_CONTRACT_VERSION,
    });
    expect(Object.isFrozen(receipt)).toBe(true);
    expect(getDocumentEditorRuntimeReceipt()).toBe(receipt);
    expect(() => {
      (receipt as { packageVersion: string }).packageVersion = '9.9.9';
    }).toThrow(TypeError);
  });

  it('uses the state contract, not an exact package version, for compatibility', () => {
    expect(
      isDocumentEditorRuntimeReceiptCompatible({
        receiptVersion: 1,
        packageName: '@agonist/document-editor',
        packageVersion: '0.2.0',
        stateContractVersion: 1,
      }),
    ).toBe(true);

    expect(
      isDocumentEditorRuntimeReceiptCompatible({
        receiptVersion: 1,
        packageName: '@agonist/document-editor',
        packageVersion: '0.2.0',
        stateContractVersion: 2,
      }),
    ).toBe(false);
  });

  it('fails closed for malformed, foreign, accessor-backed, or proxied receipts', () => {
    expect(isDocumentEditorRuntimeReceiptCompatible(null)).toBe(false);
    expect(
      isDocumentEditorRuntimeReceiptCompatible({
        receiptVersion: 1,
        packageName: '@foreign/document-editor',
        packageVersion: '0.1.0',
        stateContractVersion: 1,
      }),
    ).toBe(false);
    expect(
      isDocumentEditorRuntimeReceiptCompatible({
        receiptVersion: 1,
        packageName: '@agonist/document-editor',
        packageVersion: 'not-semver',
        stateContractVersion: 1,
      }),
    ).toBe(false);
    expect(
      isDocumentEditorRuntimeReceiptCompatible({
        receiptVersion: 1,
        packageName: '@agonist/document-editor',
        packageVersion: '0.2.0-01',
        stateContractVersion: 1,
      }),
    ).toBe(false);
    expect(
      isDocumentEditorRuntimeReceiptCompatible({
        receiptVersion: 1,
        packageName: '@agonist/document-editor',
        get packageVersion() {
          throw new Error('must not invoke accessors');
        },
        stateContractVersion: 1,
      }),
    ).toBe(false);

    const hostile = new Proxy(
      {},
      {
        getOwnPropertyDescriptor() {
          throw new Error('hostile proxy');
        },
      },
    );
    expect(isDocumentEditorRuntimeReceiptCompatible(hostile)).toBe(false);

    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    expect(isDocumentEditorRuntimeReceiptCompatible(revocable.proxy)).toBe(false);
  });
});
