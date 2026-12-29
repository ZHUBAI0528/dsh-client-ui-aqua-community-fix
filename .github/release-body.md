## Aqua v2.4.7 — 切会话左移热修（Chromium 152 `overflow: clip` 修正）

### 修复内容

- **热修 2.4.6 会话切换左移未真正生效的问题**：2.4.6 为 `.frame` 设置的 `overflow-x: clip` 在 DSH 内置 Chromium 152 中，因跨轴配对 `overflow-y: hidden` 触发旧版 CSS Overflow 计算规则，计算值退化为 `hidden`，容器仍可被右侧栏收起态活动标签的 `scrollIntoView` 横向滚动（真机实测 10 次复现 `scrollLeft` 偏移）。本版改为两轴同时 **`overflow: clip`**（`overflow: clip`），彻底取消 `.frame` 的横向滚动容器身份，裁切盒、右栏滑入滑出动画与内部标签滚动均不受影响。

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.7
```

---

## Aqua v2.4.7 — Session-switch left-shift hotfix (Chromium 152 overflow: clip fix)

### Fixes

- **Hotfix for the incomplete session-switch left-shift fix in 2.4.6**: in DSH's bundled Chromium 152, `overflow-x: clip` paired with `overflow-y: hidden` is computed back to `hidden` under the legacy cross-axis CSS Overflow rule, leaving `.frame` horizontally scrollable by the off-screen right-sidebar active tab's `scrollIntoView` (10 reproduced episodes on live probes). This release sets two-axis **`overflow: clip`** on `[data-dsh-frame]`, removing its scroll-container capability on both axes while keeping the identical clipping box, sidebar slide animations and inner tab-strip scrolling intact.

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.7
```
