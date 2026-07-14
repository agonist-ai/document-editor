# Changelog

All notable changes to `@agonist/document-editor` are recorded here. Versions
follow Semantic Versioning and published artifacts are immutable.

## 0.1.0 - 2026-07-14

- Added the framework-neutral canonical document and review state model.
- Added immutable revisions, typed anchors, commands, events, conflict handling,
  findings, annotations, suggestions, and decisions.
- Added constrained data-only skin contracts without product-owned presets.
- Added a frozen runtime version receipt and fail-closed state-contract
  compatibility check.
- Prepared a public EUPL-1.2 artifact containing only compiled ESM, TypeScript
  declarations, and public release documentation.
- Made exact public Git commit consumption the bootstrap distribution path;
  committed `dist` removes the need for consumer-side packaging.

Registry publication remains an optional later promotion operation.
