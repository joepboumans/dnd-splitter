---
type: object
cluster: combat
universe: live
status: verified: 2027-01-02 da906386
title: Health and Wounds
entity: src/core/combat.ts
description: "Monster HP, the Health Description players see, and Wounds drawn on a Token."
---

# Health and Wounds

A monster's HP (`Hp`), the Health Description players see instead of numbers, and the Wounds drawn on its Token.

## Why this shape

Players never see numbers: they see Healthy, Hurt, Bloodied, Looking Rough or Dead, compared as whole percentages so
9 of 10 is exactly 90%. HP lives in `MapState.tokenHp` apart from `tokens`, so Send and Revert never touch it. In
Combat the Health a player sees follows live HP (`followLiveHealth`); outside it, the HP as last Sent. The DM can hide a
Token's Health from players (`healthHidden`). Only monsters have HP: players track their own.

## Shape

- `Hp`: `current`, `max`, `temp`; Tokens without a change use their Stat Block's HP (`tokenHp`).
- `healthDescription`; `applyHpChange` (temp HP soaks damage first); `parseHpChange` (`5` or `-5` is damage, only `+5` heals).
- Commands: `changeHp`, `setHp` (undo on the Token's Map), `setHealthHidden`.
- Wounds: `sentHealthMark` / `healthMark`; drawn by `src/renderer/src/render/wounds.ts` and `woundArt.ts`. `TokenLayer` bakes them once per
  Health Description (`woundTexture`), and again for their size on the screen once a zoom is at rest (`bakeNextWounds`), one Token in each
  frame, 512 px at most and 256 px for a Token out of sight (#502).

Citations: `src/core/combat.ts:284`, `:290`, `:297`, `:308`, `:319`; `src/core/session/state.ts:173`, `:259`, `:397`;
`src/core/session/combat.ts:258`, `:264`, `:272`; `src/core/session/combatViews.ts:179`, `:242`; `src/core/session/index.ts:208`, `:836`;
`src/renderer/src/render/tokens.ts:31`, `:265`, `:281`; `src/renderer/src/render/wounds.ts:42`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md) (`tokenHp`).
- **joins:** [Token](../tokens/token.md), [Stat Block](../library/stat-block.md) (max HP), [Concentration](concentration.md).
- **looks-like-but-is-not:** a [Condition](condition.md).

## If you change this

- **Hits:** `combatView`, `stripView`, Token marks, `src/renderer/src/render/wounds.ts` and `tokens.ts`, `src/core/healthOutsideCombat.test.ts`,
  `src/renderer/src/render/wounds.test.ts`, `e2e/sharpTokens.spec.ts`.
- **Hits also:** [Unsent Changes](../screens/unsent-changes.md) outside Combat: a Token whose Wounds changed is unsent
  (#269, `src/core/session/index.ts:1452`); in Combat the last Send follows live HP instead.
- **Does not hit:** a Token's place or Label.

## Surfaces

| Surface | Role |
|---|---|
| DM View | HP box, hide Health |
| Table View window | Health Description on the Strip, Wounds on Tokens |

## See

- Source: [`src/core/combat.ts`](../../../../src/core/combat.ts)
