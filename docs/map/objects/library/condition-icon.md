---
type: object
cluster: library
universe: live
status: verified: 2027-01-02 da906386
title: Condition Icon
entity: src/main/libraryStore.ts
description: "The picture drawn for a Condition; uploads kept with the Library (ADR-0032)."
---

# Condition Icon

The picture drawn for a [Condition](../combat/condition.md) on the Strip and Token marks: a built-in icon for each 5e
condition, or an uploaded 128 px WebP for a 5e or [Custom Condition](../combat/custom-condition.md).

## Why this shape

Uploads belong to the DM, not one Project, so they live in the Library's `condition-icons/` folder named by content
hash (ADR-0032). A Project also saves the icons its Combatants use, so it opens elsewhere with them. Where both have
one, this computer's Library wins (`iconOf`). Unused images are deleted from the folder after each change.

## Shape

- Built-ins: `src/renderer/src/assets/condition-icons/*.svg`, one per 5e condition.
- Look: `conditionIconLook` in `src/renderer/src/render/conditionIcons.ts`, a rounded square described without any
  drawing library; `TokenLayer` draws it on both screens (`conditionIcon`, `turnsLeftBadge`): the square and the badge with `SmoothShapes`, the
  symbol or letters and the turns left with `TokenText`, and an upload with mipmaps (#502).
- `ConditionIconTarget` (a 5e condition or a Custom Condition name), `conditionIconKey`, `conditionIconId`,
  `CONDITION_ICONS_DIR`, `CONDITION_ICON_SIZE` (least diameter on a Token, as a share of a Square, #206).
- Library: `setConditionIcon`, `conditionIcons`, `dropUnusedConditionIcons`; `fiveEIcons` and `icon` fields in `library.json`.
- Session: `libraryIcons`, `projectIcons`, `iconOf`, `setConditionIcon`, `useLibraryConditionIcons`; saved as
  `fiveEIcons` plus files in the Project.

Citations: `src/core/conditions.ts:31`, `:106`, `:109`, `:114`, `:119`; `src/main/libraryStore.ts:482`, `:492`, `:509`;
`src/core/session/index.ts:315`, `:316`, `:704`, `:715`, `:757`; `src/core/session/state.ts:316`; `src/renderer/src/render/conditionIcons.ts:20`, `:88`;
`src/renderer/src/render/tokens.ts:523`, `:566`, `:610`; `src/renderer/src/render/tokenText.ts:55`.

## Connected to

- **owns:** its image file.
- **owned-by:** [Library](library.md); copied into the [Project file](../project/project-file.md).
- **joins:** [Condition](../combat/condition.md), [Custom Condition](../combat/custom-condition.md).
- **looks-like-but-is-not:** a Token Image.

## If you change this

- **Hits:** `src/renderer/src/render/conditionIcons.ts`, `conditionIconLayout.ts`, `tokens.ts` and `tokenText.ts`, `ConditionIconPreview.tsx`,
  `ConditionCard.tsx`, `src/core/conditionIconsSession.test.ts`, `e2e/conditionIcons.spec.ts`, `e2e/sharpTokens.spec.ts`.
- **Does not hit:** a Condition's name or duration.

## Surfaces

| Surface | Role |
|---|---|
| DM View | uploads, crops, previews |
| Table View window | draws them |

## See

- Source: [`src/main/libraryStore.ts`](../../../../src/main/libraryStore.ts)
- As built: [ADR-0032](../../../adr/0032-condition-icons.md)
