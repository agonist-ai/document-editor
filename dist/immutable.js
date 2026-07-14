// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2
export function immutableSnapshot(value) {
    return deepFreeze(structuredClone(value));
}
export function deepFreeze(value, seen = new WeakSet()) {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null)
        return value;
    const object = value;
    if (seen.has(object))
        return value;
    seen.add(object);
    for (const key of Reflect.ownKeys(object)) {
        const descriptor = Object.getOwnPropertyDescriptor(object, key);
        if (descriptor && 'value' in descriptor)
            deepFreeze(descriptor.value, seen);
    }
    return Object.freeze(value);
}
export function assertUniqueIds(values, label) {
    const seen = new Set();
    for (const value of values) {
        if (!value || seen.has(value))
            throw new Error(`Duplicate ${label} id: ${value || '<empty>'}`);
        seen.add(value);
    }
}
