## Aqua v2.4.6 — DSH 0.4.0 状态栏对齐与会话切换左移修复

### 修复内容

- **底部状态栏宽度与输入框一致**：DSH 0.4.0 的 `InputBar.module.css` 在 `.dock` 与卡片控件行将 `--dsh-chat-content-width` / `--dsh-composer-card-max-width` 重置为 `initial`，使状态栏 `max-width` 失效并拉伸至整行宽度。现改用插件自有变量 `--dsh-aqua-composer-card-max-width`，状态栏与输入卡始终共用同一宽度轴
- **状态栏底部像素亮边恢复锐利**：底部缝带不再压进 dock 底边 1px（消除根层叠上下文缝带对底边高光的模糊摊散），并从 dock 玻璃外侧起画；dock 补回只画左/右/下三条外边缘的 rim，与输入卡亮边配方一致
- **切换会话偶发主界面整体左移**：修复从「右侧栏展开的会话」切到「右侧栏收起的会话」时，dockkit 收起态面板对活动标签调用 `scrollIntoView` 将 `.frame` 横向滚动、带着左侧栏一起向左偏移的问题。通过将 `[data-dsh-frame]` 横向溢出改为 `overflow-x: clip`（保持原裁切与纵向行为不变，取消横向滚动容器身份），彻底阻断该类横向滚动；不影响右侧栏滑入滑出动画与内部标签滚动

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.6
```

---

## Aqua v2.4.6 — DSH 0.4.0 dock alignment and session-switch shift fixes

### Fixes

- **Stats dock width matches the composer card**: DSH 0.4.0 resets `--dsh-chat-content-width` / `--dsh-composer-card-max-width` to `initial` on `.dock` and card control rows, breaking the dock's `max-width` and stretching it to the full input-bar width. The dock now consumes a plugin-owned `--dsh-aqua-composer-card-max-width` variable sharing the exact width axis of the composer card
- **Crisp bottom pixel edge on the stats dock**: the bottom seam band no longer overlaps the dock's bottom 1px (where its backdrop blur smeared the highlight into a ~4px band), and now starts at the dock's outer bottom edge. Restored the dock's left/right/bottom rim (same recipe as the composer card) for matching edge thickness
- **No more intermittent whole-window left shift when switching sessions**: switching from a session with the right sidebar open to one with it closed triggered dockkit's `scrollIntoView` on an off-canvas active tab chip, horizontally scrolling the `overflow: hidden` `.frame` and dragging the sidebar and centre column left. Setting `overflow-x: clip` on `[data-dsh-frame]` preserves the exact clipping box and vertical behaviour while removing `.frame`'s horizontal scroll-container capability; right-sidebar slide animations and inner tab-strip scrolling are unaffected

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.6
```
