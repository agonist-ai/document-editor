# @agonist/document-editor

Framework-neutral canonical document editing for Agonist product consoles.

The package owns lossless document revisions, stable block IDs and ranges,
validated anchors, findings, annotations, suggestion variants, decisions,
compare-and-swap commands, and audit events. Returned canonical state,
revisions, command snapshots, and events are detached and deeply frozen.

Presentation is deliberately separate. Canonical models and persisted state do
not contain skins, copy, class names, or design tokens. Product Editions supply
their own constrained presets to `resolveDocumentEditorSkin`; no product-owned
preset ships in this package.

## Install

The public artifact is ESM-only and contains committed compiled JavaScript,
TypeScript declarations, and release documentation. Pin a reviewed public Git
commit by its full 40-character SHA in production consumers:

```sh
pnpm add --save-exact \
  "https://codeload.github.com/agonist-ai/document-editor/tar.gz/<reviewed-40-character-commit>"
```

No product skins, product adapters, credentials, or private documentation are
part of the artifact. The committed `dist` is the consumer runtime; dependency
installation does not need to build or publish the package.

## Runtime version receipt

Persist a runtime receipt beside derived editor state or audit evidence so a
consumer can record exactly which package version interpreted that state:

```ts
import {
  getDocumentEditorRuntimeReceipt,
  isDocumentEditorRuntimeReceiptCompatible,
} from '@agonist/document-editor/version';

const receipt = getDocumentEditorRuntimeReceipt();
// {
//   receiptVersion: 1,
//   packageName: '@agonist/document-editor',
//   packageVersion: '0.1.0',
//   stateContractVersion: 1
// }

if (!isDocumentEditorRuntimeReceiptCompatible(storedReceipt)) {
  throw new Error('Unsupported document-editor state contract');
}
```

The receipt is frozen. Compatibility is based on the explicit state-contract
version rather than an exact package version, so a later package can remain
compatible without rewriting persisted evidence. Malformed, foreign,
accessor-backed, and hostile proxied receipts fail closed.

Package versions follow Semantic Versioning. The full Git commit SHA is the
immutable artifact and rollback identity. A state-contract increment means the
current runtime must not interpret the stored state until a documented
migration or compatible runtime is selected. Rollback means restoring the
consumer's previous reviewed commit SHA; branches and tags are not dependency
authorities.

## Commands and revisions

New commands should include `commandId` and `baseRevisionId`. A replacement may
also provide `nextRevisionId`. Legacy `block.replace.revisionId` remains accepted
as the compare-and-swap base, but new integrations should send both canonical
fields. Successful events expose `commandId`, `idempotencyKey`,
`baseRevisionId`, and `resultRevisionId`.

Block replacement uses stored text ranges instead of joining normalized
paragraphs. This preserves leading/trailing whitespace, mixed separators, and
CRLF exactly while retaining block IDs and shifting later ranges by the edit
delta.

The JavaScript boundary validates the command discriminant and every allowed
field before compare-and-swap or mutation. Unknown fields, invalid enum values,
non-finite numbers, accessors, proxies, cycles, and non-JSON values return the
typed `INVALID_COMMAND` result. A structurally valid stale command still returns
`REVISION_CONFLICT`. Canonical state builders reject the same non-JSON values
and non-plain metadata instead of persisting data that cannot be serialized.
Relevant `PASS` findings remain evidence in canonical model/state; consumers
may derive an actionable-only view without deleting that evidence.

## Skin ID migration

Preset IDs are canonical deployment artifacts and must end in `-vN`, for
example `editorial-review-v1`. The preset ID and `skin.id` must match.

Old IDs are supported only through caller-supplied input aliases:

```ts
resolveDocumentEditorSkin({
  productId: 'editorial-app',
  skinId: 'legacy-editor',
  presets: [editorialPreset],
  aliases: { 'legacy-editor': 'editorial-review-v1' },
});
```

The resolver always returns the canonical versioned ID. Consumers should rewrite
persisted bindings after successful resolution; aliases are migration input and
are never emitted into state, events, or resolved skins.

Explicit, bound, and fallback preset IDs are product-scoped. A known preset
owned by a different product, or an unknown requested ID, fails closed instead
of selecting another product's design or silently falling back.

Preset class names, regions, semantic color tokens, and plain copy are validated
before resolution. Arbitrary CSS, remote URLs, executable content, and unknown
token keys are rejected.
