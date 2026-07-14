export declare const DOCUMENT_EDITOR_PACKAGE_NAME: "@agonist/document-editor";
export declare const DOCUMENT_EDITOR_PACKAGE_VERSION: "0.1.0";
export declare const DOCUMENT_EDITOR_RUNTIME_RECEIPT_VERSION: 1;
export declare const DOCUMENT_EDITOR_STATE_CONTRACT_VERSION: 1;
export interface DocumentEditorRuntimeReceipt {
    readonly receiptVersion: typeof DOCUMENT_EDITOR_RUNTIME_RECEIPT_VERSION;
    readonly packageName: typeof DOCUMENT_EDITOR_PACKAGE_NAME;
    readonly packageVersion: string;
    readonly stateContractVersion: typeof DOCUMENT_EDITOR_STATE_CONTRACT_VERSION;
}
export declare function getDocumentEditorRuntimeReceipt(): DocumentEditorRuntimeReceipt;
export declare function isDocumentEditorRuntimeReceiptCompatible(value: unknown): value is DocumentEditorRuntimeReceipt;
