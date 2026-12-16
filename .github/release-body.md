## Aqua v2.3.0 — 设置页改版、液态玻璃选中、全尺寸宽度自适应

这一版把玻璃主题面板从横排标签重做成**两栏分类导航**，并把左右侧栏、菜单与中心列的玻璃体系补齐：
选中项变成会滑动的液态玻璃胶囊，整个中间区（顶栏、输入框、统计栏、会话正文、设置项）随宽度一起伸缩，
同时修掉一串实测出来的模糊与裁切问题。

### 1. 设置页：固定分类导航 + 统一设置行

- 左侧固定 6 个分类：**外观 / 玻璃材质 / 背景 / 文字 / 分区调整 / 装饰与动效**；只滚动右侧详情，
  导航列不拖拽、不跟着页面滚
- 导航列底部固定「已修改 N 项」提示与玻璃「一键还原」按钮；一键还原会把主题设置恢复默认，
  包括字体/字号/字重/配色/分区覆盖/装饰/背景，保留开启状态和你的壁纸、视频文件目录
- 每行统一为「标题 + 说明 | 右侧自适应控件列」；窄窗自动换行堆叠，不再挤到显示不全
- **外观**里首行标题改为「模式」；**字体色彩方案**更名为「主题颜色方案」；
  「方案作用范围」6 个卡只保留名称和勾选，改为四列并与上方颜色方案网格列线对齐
- 玻璃材质页顶部新增**实时玻璃预览**，调模糊 / 磨砂 / 亮度 / 子菜单不透明度时即时变化
- 装饰颜色预置从 7 项扩到 13 项，与字体颜色选项数量对齐；鼠标辉光可二选一：
  跟随流体色调（默认）或跟随配色方案强调色

### 2. 液态玻璃胶囊选中（设置导航 + 左侧边栏）

- 静止选中项是透底玻璃胶囊（不再是不透明白块），带沿边持续流动的细流光
- 切换时胶囊保持尺寸滑向目标，不会放大再缩小；经过的文字会被背景折射（SVG 位移滤镜）
- 目标位置逐帧跟随；页面滚动或导航吸顶移动时胶囊也不会落错位置或空一下
- 支持系统「减弱动效」：直接切换，不播放动画

### 3. 全尺寸宽度自适应与对齐

- 设置页不再锁 1080px 上限，顶部标题卡与内容随中心列伸缩；修复右侧被裁切的问题
- 会话区统一宽度轴：正文随列宽伸缩并保留两侧留白（保住历史轮次条）；
  顶栏玻璃卡片、输入框、统计栏宽度一致；小窗口下一起收缩，不再被最小宽度顶出显示范围
- 配色方案 / 方案作用范围 / 壁纸等分栏网格改为自动列数：默认 4 / 4 / 3 栏，
  窗口变宽自动 4→5→6、3→4→5，小窗自动降栏，下方内容紧跟不留空
- 中间列玻璃底板上下各留 12px，与左侧边栏卡片上下边界对齐

### 4. 模糊、材质与亮度修正

- **玻璃模糊度归零时，菜单页模糊度 / 会话详情模糊度不再失效**：三者改为各自独立生效
- **中心区底色玻璃现在受对应模糊度滑条控制**：会话页跟会话详情模糊度、菜单页跟菜单页模糊度；
  滑条同时控制模糊与蒙层浓度，14px 保持原来的观感，0px 完全清透
- **右侧栏**（better-sidebar）的页签内容与面板玻璃化；菜单 / 下拉统一单层玻璃，
  不再被内层实底盖住，子菜单不透明度生效；页面、设置弹窗与插件页的底色跟随磨砂度与亮度旋钮
- **玻璃亮度 / 背景亮度方向统一**：两种明暗模式下都是「向右提亮、向左压暗」，亮度值各记一份
- 两个亮度滑条去掉双击还原（旁边的 ↺ 还原按钮保留），说明文字同步更新
- 参数条数值输入框缩短为原来的约 2/3，把空间让给滑块，右侧仍保持对齐
- 修复左/右侧栏投影圆角、边缘淡出条方角、右栏页签实底、菜单双层材质、页面列底色冻结等问题

### 说明

- 设置页分类记忆键改为 `dsh.ui-aqua.panelSection`；旧 `panelTab` 会自动映射（玻璃材质/背景/字体/颜色/区域/装饰 → 六个新分类）
- 兼容 DSH 0.2.x / 0.3.x；已在 0.3.0-rc.3 上核对页面、右栏、菜单与弹层钩子均保留
- 其余设置与数据保持不变，无需重设

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.3.0
```

刚发布 24 小时内 pnpm 的 `minimumReleaseAge` 可能让你装到旧版 —— 上面的命令带了精确版本号，不会。

---

## Aqua v2.3.0 — settings redesign, liquid glass selection, full-size adaptive width

This release rebuilds the glass-theme panel from a horizontal tab strip into a **two-column category nav**,
and completes the glass treatment for both sidebars, menus and the centre column: the selection is now a
sliding liquid glass capsule, every part of the centre area (header, composer, stats bar, transcript,
settings rows) scales together, and a list of measured blur / clipping bugs is fixed.

### 1. Settings page: fixed category nav + uniform rows

- Six fixed categories on the left: **Appearance / Glass / Backdrop / Typography / Per-region tuning / Decor & motion**;
  only the right-hand detail pane scrolls, the nav column cannot be dragged
- Fixed "N modified" tip and glass **Reset all** button at the bottom of the nav column; Reset all restores
  theme settings to defaults (fonts, sizes, weights, palettes, region overrides, decor, backdrop) while keeping
  the enabled flag and your wallpaper / video catalogues
- Every row is "title + one-line hint | adaptive control column"; narrow windows wrap and stack cleanly
- The first row in **Appearance** is renamed **Mode**; **Font colour scheme** is renamed **Theme colour scheme**;
  the six **What the scheme paints** cards keep only name + check mark, in four columns aligned with the scheme grid
- New **live glass preview** at the top of Glass: reacts to blur / frost / brightness / submenu opacity
- Decor ink presets expanded from 7 to 13 to match the text-colour presets; cursor glow can follow the fluid hue
  (default) or the scheme accent

### 2. Liquid glass capsule selection (settings nav + left sidebar)

- The selected item at rest is a translucent glass capsule (no longer an opaque white block) with a continuous
  light flowing around its border
- On switching, the capsule slides at constant size (no swell-in / swell-out) and bends the labels it passes
  through via an SVG displacement backdrop filter
- The destination is tracked every frame, so scrolling or sticky movement can never leave the capsule behind
- Respects `prefers-reduced-motion`

### 3. Full-size adaptive width and alignment

- The settings page drops its 1080px cap; the title card and content follow the centre column, and the right-edge
  clipping from `width: 100%` + padding is fixed
- One shared chat axis: the transcript scales with the column while keeping side gutters (turn navigator rail
  stays visible); the header card, composer and stats bar share the same width; small windows shrink together
  instead of being clipped by a minimum width
- Scheme / scope / wallpaper grids now auto-fill columns: 4 / 4 / 3 at the default width, growing to 5–6 / 5–6 / 4–5
  as the pane widens and dropping columns in a small window; following content flows directly underneath
- The centre glass sheet gains 12px top/bottom insets, aligning its boundary with the left sidebar card

### 4. Blur, material and brightness fixes

- **Menu-page / conversation-detail blur no longer die when glass blur is 0** — the three knobs are independent
- **The centre glass sheet now follows the active route's blur knob** (conversation page → conversation blur,
  menu page → menu-page blur); the knob drives both blur and veil density; 14px preserves the previous look,
  0px is fully clear
- **Right sidebar** (better-sidebar) tabs and panes are glass; menus and dropdowns share one glass layer, so the
  inner opaque material no longer covers the glass and submenu opacity works; page / settings-dialog / plugin
  surfaces follow frost and brightness knobs
- **Glass brightness and background brightness share one direction**: right brightens, left dims in both light
  and dark mode; each appearance keeps its own value
- Double-click reset removed from the two brightness sliders (the ↺ reset button stays); hints updated
- Number input boxes beside sliders trimmed to about two thirds so the slider gets the space; right edge aligned
- Fixes for dock/header shadow radii, square edge-fade ends, opaque rightbar tab surfaces, double menu material
  layers and frozen page column fills

### Notes

- The settings section key is now `dsh.ui-aqua.panelSection`; the old `panelTab` value maps automatically
- Supports DSH 0.2.x / 0.3.x; verified against 0.3.0-rc.3 page, rightbar, menu and popup hooks
- User data and other settings are untouched

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.3.0
```

Within 24 hours of release pnpm's `minimumReleaseAge` may resolve to an older build — the command above pins
the exact version, so it won't.
