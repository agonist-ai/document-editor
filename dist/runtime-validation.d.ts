import type { ApplyDocumentEditorCommandOptions, DocumentEditorCommand } from './command-types.js';
import type { BuildDocumentEditorModelInput, BuildDocumentEditorStateInput } from './state-types.js';
export declare function snapshotRuntimeCommand(value: unknown): DocumentEditorCommand;
export declare function snapshotCommandOptions(value: unknown): ApplyDocumentEditorCommandOptions;
export declare function assertBuildDocumentEditorModelInput(value: unknown): asserts value is BuildDocumentEditorModelInput;
export declare function assertBuildDocumentEditorStateInput(value: unknown): asserts value is BuildDocumentEditorStateInput;
