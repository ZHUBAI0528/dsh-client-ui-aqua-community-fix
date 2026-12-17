## Aqua v2.4.0 — 动效性能与独立开关、浮层/视图玻璃补齐

这一版聚焦**低配置设备性能**与**玻璃适配完整性**：新增可独立关闭的动效开关作为兜底，补齐会话视图、头部面板与军械库菜单的玻璃化，并修复字体选择器、新建会话壁纸与多处对齐细节。

### 1. 动效性能与独立开关

- **流体背景**：WebGL 加 240 万像素预算（4K / HiDPI 自动降低内部分辨率），切壁纸 / 隐藏 / 切后台停循环，销毁时释放 GL 资源
- **网格与装饰**：网状 canvas dpr 1.25 + 批量绘制；粒子鲸鱼 dpr 1.25 + 颜色量化 + 布局读取节流；环境呼吸移到 `::before`；壁纸小鱼去掉 `drop-shadow`
- **5 个独立开关**（设置页可单独关闭，重启保持）：
  - 背景与壁纸 → **流体波动**
  - 动效与装饰 → **环境呼吸 / 液态胶囊滑行 / 选中边缘流光 / 界面过渡动效**
- 移除「点击保持展开」

### 2. 设置页与导航

- 六个分类更名与重排：**外观与配色 / 玻璃与弹层 / 背景与壁纸 / 字体与排版 / 分区覆盖 / 动效与装饰**
- 「玻璃与弹层 → 页面与弹层」新增 **子菜单玻璃模糊度**（跟随总玻璃模糊度或自定义 0–40px）；子菜单不透明度默认值 96% → 60%（旧值自动迁移），修复菜单发白
- 顶部标题卡开启按钮左侧新增「**点 Star**」胶囊：星数取 GitHub 公开接口并缓存 6 小时，悬停星形转琥珀、点击有星屑回弹并新标签页打开仓库
- 「方案作用范围」改为只保留名称 + 勾选并与颜色方案四列对齐；装饰颜色预置 13 项；两个亮度滑条统一向右提亮、去掉双击还原；数值输入框缩短

### 3. 玻璃适配补齐

- 轨迹 / 上下文 / 人设 / 编队视图统一玻璃化；顶栏、输入框、统计栏、时间线输入卡片、代码块底色全部适配
- 会话头部三按钮打开的面板补齐玻璃：宿主会话面板、better-sidebar 底部工作台、上下文诊断（右侧栏过渡态）
- dsh-armory 快速调用菜单与二/三级子菜单统一为可读磨砂玻璃，不再透字或一透一白

### 4. 布局与问题修复

- 顶部 / 底部玻璃卡片采用 3px 缝隙并对齐左边界
- 修复设置页右侧裁切、导航列可拖动、一键还原按钮与账号按钮底部对齐且无流光、关闭边缘流光残留蓝线
- 修复设置对话框内字体选择下拉被 `backdrop-filter` 包含块偏移导致点不开
- 新建会话（hero 页）取消中心列模糊与蒙层，壁纸清晰显示；普通会话与菜单页仍跟随模糊度参数

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.0
```

刚发布 24 小时内 pnpm 的 `minimumReleaseAge` 可能让你装到旧版 —— 上面的命令带精确版本号，不会。

---

## Aqua v2.4.0 — motion performance & toggles, complete glass coverage

This release focuses on **low-end performance** and **complete glass coverage**: independent motion switches as a fallback, glass for conversation views, header panels and dsh-armory menus, plus fixes for the font picker, new-session wallpaper and alignment details.

### 1. Motion performance & independent switches

- **Fluid backdrop**: 2.4M-pixel WebGL budget (4K/HiDPI lowers internal resolution automatically); stops the loop when wallpaper / hidden / backgrounded; releases GL resources on dispose
- **Mesh & decorations**: mesh canvas dpr 1.25 + batched strokes; whale canvas dpr 1.25 + quantised colours + throttled layout reads; ambient breathing moved to `::before`; no `drop-shadow` on wallpaper fish
- **5 independent switches** (persisted, default on):
  - Backdrop & wallpaper → **Fluid motion**
  - Motion & decor → **Ambient breathing / Liquid capsule slide / Selection edge flow / UI transitions**

### 2. Settings & navigation

- Six renamed/re-grouped categories: **Appearance & colours / Glass & popups / Backdrop & wallpaper / Fonts & typography / Per-region overrides / Motion & decor**
- New **Submenu glass blur** (follow global glass blur or custom 0–40px); submenu opacity default 96% → 60% with one-time migration (fixes white menus)
- New **Star it** pill left of the master switch in the header card: real GitHub star count (6h cache), amber star on hover, sparkle burst on click, opens the repo in a new tab
- Scope cards simplified to name + check aligned with the colour scheme grid; 13 decor ink presets; both brightness sliders brighten to the right and no longer reset on double-click; shorter number inputs

### 3. Glass coverage

- Trajectory / Context / Persona / Fleet views unified under glass; header, composer, stats dock, timeline dock card and code blocks adapted
- Header-button panels: host session panel, better-sidebar bottom workbench and Context diagnostics (right sidebar opening state)
- dsh-armory quick-invoke menu and its sub-submenus share one readable frosted fill

### 4. Layout & fixes

- 3px gaps and aligned left edges between header and dock cards
- Fixed right-edge clipping, draggable nav column, reset-all alignment (no edge flow) and the blue line when edge flow is off
- Fixed font dropdowns in the settings dialog (backdrop-filter containing-block offset)
- New-session hero page clears centre blur and veil so the wallpaper shows cleanly; normal conversations and menu pages still follow the blur knobs

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.0
```

Within 24 hours of release pnpm's `minimumReleaseAge` may resolve to an older build — the command above pins the exact version, so it won't.
