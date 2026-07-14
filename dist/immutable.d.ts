export declare function immutableSnapshot<T>(value: T): T;
export declare function deepFreeze<T>(value: T, seen?: WeakSet<object>): T;
export declare function assertUniqueIds(values: readonly string[], label: string): void;
