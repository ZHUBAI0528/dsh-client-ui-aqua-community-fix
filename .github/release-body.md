## Aqua v2.0.8 — 字重真的分了六档，壁纸能管了，面板是一套皮

从 2.0.6 直接到 2.0.8。中间那个号只在本机迭代时用过，没发过包——这一轮四块改动（字体、壁纸、面板皮肤、默认字色）互相咬着，拆两次发只会让你拿到半截状态的版本。

### 1. 字重终于不是「加粗 / 不加粗」

之前滑块有六档，看上去也在动，实际只有两档。原因很具体：字体栈首位的 Space Grotesk 只有拉丁字形，中文回落到系统雅黑，而 `msyh.ttc` 是 400、`msyhbd.ttc` 是 700 —— 两份独立文件，没有 500 和 600。浏览器遇到不存在的字重就往上贴，500 变 400、600 变 700。

现在内嵌了一份子集化的可变字体 **`Aqua Sans SC`**（wght 100–900 连续轴，覆盖 GB2312 全部 7562 字 + 符号 + 西文）。400 / 500 / 600 / 700 现在逐档能看出来。超出 GB2312 的生僻字仍回落系统字体。

代价是包变大了：`client.js` 从约 412 KB 到约 3.4 MB（字体 2.5 MB + 6 张预置壁纸 0.42 MB）。实测样式注入解析 20.5 ms、首次布局 5.1 ms，感知不到。

### 2. 背景拆成三份，壁纸能管了

流体 / 图片 / 视频三个标签，各自参数独立，切来切去不会互相串：

- **壁纸是列表了**：6 张预置（不可删，带「预置」角标）＋你自己的图，三列正方形栅格
- **能批量删**：红色删除按钮进选择态 → 勾选 → 确认。全选只覆盖自定义项
- **视频最多 3 条**，自动截首帧当封面
- 设置里只存短标记，图片和视频本体进 IndexedDB；2.0.6 及更早的壁纸会自动迁过去，不用你动手

### 3. 面板统一成一套玻璃胶囊

主标签条、背景子标签、外观三选项、开关、17 个还原按钮、导入 / 删除按钮 —— 现在是同一套配方：玻璃底 + 镜面渐变 + 700 字重 + 果冻弹动。分类标签紧挨成一条（只有两端有圆角），不是六颗小方块排队。

参数条也换了：原生蓝色实心改成 6px 渐变发光进度条，末端一颗光点，数值框一起玻璃化。22 个旋钮共用一条样式。

顺带修掉一个存在很久的问题：**果冻动效其实一直是死的**。CSS Modules 会把动画名哈希化，而关键帧定义在全局样式里，名字对不上，所以只有静态放大生效——看着也像「选中了」，一直没人发现。现在侧边栏选中和开关弹动是真的在动。

### 4. 默认字色不再泛蓝

浅色和深色两套墨色都从「深海冷白蓝」换成中性灰阶，蓝偏移从 40–58 降到 3–6。侧边栏、顶栏、正文、设置页同时生效。深色底和语义蓝（`label-primary-bluish`）没动。

### 5. 修的 bug

- **图片壁纸和流体同时显示**：互斥规则还在判旧值 `wallpaper`，三值化后永不匹配
- **视频切走再切回不见了**：切走时没清 blob 引用，切回命中「已挂载」直接跳过重挂，顺带每次泄漏几十 MB
- **切深浅色流体不变色**，要拖一下色相才刷新：`dark` 缓存值落后一档
- **浅色下整块白板挡住流体**：宿主给 `<section>` 刷了 surface 底色，单分组时被 grid 拉满整行
- **滑块顶出面板约 90px**：漏了 `min-width: 0`
- 6 个还原按钮串项：点正文字重会把标题字重一起清掉。现在每个 ↺ 只管自己

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.0.8
```

设置、壁纸、导入的字体都会自动迁移，不需要重设。刚发布 24 小时内，pnpm 的 `minimumReleaseAge` 可能让你装到旧版——上面的命令带了精确版本号，不会。

---

## Aqua v2.0.8 — six real weight steps, managed wallpapers, one visual language

Jumping from 2.0.6 straight to 2.0.8. The skipped number only ever existed on a local machine — the four areas in this release (type, wallpapers, panel skin, ink colour) lean on each other, and shipping them as two patch releases would only hand you a half-finished state.

### 1. Font weights are no longer just "bold / not bold"

Six stops were on the slider, and it looked like it moved, but only two weights existed. The reason is concrete: Space Grotesk at the head of the stack carries Latin only, so Chinese fell back to the system YaHei, where `msyh.ttc` is 400 and `msyhbd.ttc` is 700 — two separate files, no 500 or 600. The browser snaps a missing weight to the nearest one: 500 became 400, 600 became 700.

A subsetted variable face, **`Aqua Sans SC`**, is now embedded (continuous wght 100–900 axis, all 7562 GB2312 characters plus symbols and Latin). 400 / 500 / 600 / 700 are visibly distinct. Rare characters outside GB2312 still fall back to the system font.

The cost is size: `client.js` goes from ~412 KB to ~3.4 MB (2.5 MB of font, 0.42 MB of six built-in wallpapers). Measured cost is 20.5 ms for style injection and 5.1 ms for first layout — imperceptible.

### 2. The backdrop splits three ways, and wallpapers are manageable

Fluid / image / video are now separate tabs with independent parameters, so switching between them no longer bleeds settings:

- **Wallpapers are a grid**: six built-in presets (not deletable, badged) plus your own images, three square columns
- **Batch delete**: the red delete button enters select mode → tick items → confirm. Select-all only covers your own images
- **Up to three videos**, each with an auto-captured cover frame
- Only short markers live in settings; images and videos go to IndexedDB. Wallpapers from 2.0.6 and earlier migrate automatically

### 3. One visual language across the panel

The main tab strip, backdrop sub-tabs, three appearance chips, toggles, all 17 reset buttons and the import/delete buttons now share one recipe: glass fill, specular gradient, weight 700, jelly bounce. The category tabs sit flush as a single strip (rounded only at the two ends), not six little blocks in a row.

Sliders were rebuilt too: the native blue fill became a 6px gradient glowing track with a tip light, and the number box went glass. All 22 knobs share a single rule.

This also fixed something long-standing: **the jelly animation never actually ran**. CSS Modules hashes `animation-name` while the keyframes were defined globally, so the names never matched — only the static scale applied, which still looked "selected". Sidebar selection and toggles now really bounce.

### 4. Default ink is no longer blue

Both light and dark ink ramps moved from "deep-sea cool white-blue" to a neutral grey scale — blue offset drops from 40–58 to 3–6. Sidebar, header, body copy and the settings page all inherit the change. The dark base and the semantic blue (`label-primary-bluish`) are untouched.

### 5. Fixes

- **Image wallpaper and fluid visible at the same time**: the mutual-exclusion rule still tested the old `wallpaper` value, which never matches once the setting went three-valued
- **Video disappearing after switching away and back**: the blob reference was never cleared, so the "already mounted" branch skipped re-attaching it — and leaked tens of MB each time
- **Fluid not recolouring on scheme switch** until a hue knob was nudged: the cached `dark` flag lagged one step
- **A white slab covering the fluid canvas in light mode**: the host paints a surface on `<section>`, and with a single visible group the grid stretched it across the row
- **Sliders overflowing the panel by ~90px**: a missing `min-width: 0`
- Six reset buttons were cross-wired — resetting body weight also cleared heading weight. Each ↺ now resets only its own knob

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.0.8
```

Settings, wallpapers and imported fonts migrate on their own. Within 24 hours of release, pnpm's `minimumReleaseAge` may resolve to an older build — the command above pins the exact version, so it won't.
