// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2
import { immutableSnapshot } from './immutable.js';
import { snapshotRuntimeCommand } from './runtime-validation.js';
export function snapshotCommand(state, command) {
    const snapshot = snapshotRuntimeCommand(command);
    const payloadId = commandPayloadId(snapshot);
    const commandId = snapshot.commandId ?? `${snapshot.type}:${payloadId}`;
    const legacyRevision = snapshot.type === 'block.replace' ? snapshot.revisionId : undefined;
    const baseRevisionId = snapshot.baseRevisionId ?? legacyRevision ?? state.revision.id;
    if (!commandId.trim() || !baseRevisionId.trim())
        throw new Error('Command identifiers must not be empty');
    return immutableSnapshot({ ...snapshot, commandId, baseRevisionId });
}
export function revisionConflict(state, command) {
    if (command.type === 'block.replace' &&
        command.baseRevisionId !== command.revisionId) {
        return {
            code: 'REVISION_CONFLICT',
            kind: 'compare_and_swap',
            message: 'Command revision aliases disagree.',
            expectedRevisionId: command.baseRevisionId,
            receivedRevisionId: command.revisionId,
        };
    }
    if (command.baseRevisionId === state.revision.id)
        return null;
    return {
        code: 'REVISION_CONFLICT',
        kind: 'stale_revision',
        message: 'Command targets a stale document revision.',
        expectedRevisionId: state.revision.id,
        receivedRevisionId: command.baseRevisionId,
    };
}
export function commandError(code, message) {
    return { code, message };
}
function commandPayloadId(command) {
    if (command.type === 'annotation.add')
        return command.annotation.id;
    if (command.type === 'suggestion.add')
        return command.suggestion.id;
    if (command.type === 'decision.record')
        return command.decision.id;
    return command.blockId;
}
