## Aqua v2.4.2 — 修复侧边栏选中胶囊与流光环错位

- 宿主会话行带左右各 2.4px 的透明 `border-inline`（`--dsh-sidebar-paint-inset`），并用 `background-clip: padding-box` 裁剪填充；插件原先的 `background` 简写把 `background-clip` 重置回 `border-box`，导致胶囊底比 `::after` 光环（位于 padding box）每侧宽 2.4px，看起来胶囊边缘与流光边缘错位
- 修复：在 `background` 简写之后重新声明 `background-clip: padding-box`（浅色 / 深色两套），胶囊底与光环落在同一盒
- 液态胶囊滑行（`liquid-pill.ts`）与设置页导航也改为按 padding box 量取矩形，滑行终点与静态胶囊/光环对齐，不再跳位

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.2
```

---

## Aqua v2.4.2 — fix sidebar capsule vs edge-flow ring misalignment

- Host session rows carry 2.4px transparent `border-inline` on each side (`--dsh-sidebar-paint-inset`) and clip their fill with `background-clip: padding-box`; our `background` shorthand reset `background-clip` to `border-box`, so the capsule fill was 2.4px wider per side than the `::after` edge-flow ring (which sits in the padding box) — the capsule edge and the ring edge looked misaligned
- Fix: re-declare `background-clip: padding-box` after the `background` shorthand (light and dark), so the fill and the ring share one box
- The travelling capsule (`liquid-pill.ts`) and the settings nav now measure the padding box too, so the travel settles on the static capsule/ring without a jump

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.2
```
