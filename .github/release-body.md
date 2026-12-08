## Aqua v2.0.9 — 插件页顶栏有玻璃了，照片上的鱼回来了，点阵能看见了

这一版三个都是「以为有、其实没有」：顶栏一直没表面、装饰在照片上被一起隐藏、点阵在深色下等于隐形。每一条最后都是量像素量出来的，不是看出来的。

### 1. 插件页顶栏：一块真正的玻璃卡片

之前那个顶栏，标题和滚上来的卡片是叠在一起的。原因绕：菜单页为了不挡壁纸，把页面底色 token 设成了透明，而宿主顶栏的背衬恰好用的就是这个 token —— 于是标题条没有任何表面，也没有东西能让模糊参数作用。

现在卡片画在顶栏自己身上：20px 圆角、亮边、投影、玻璃底走「磨砂度」，模糊走「玻璃模糊」，宽度按页面内边距 + 960 上限与标题块对齐（实测 904 = 904）。

顺带修了三个坑，都写进注释了：

- **卡片曾经画不出来**：标题块没有层叠上下文，`z-index: -1` 的底层直接逃到页面背景后面
- **画出来却没有模糊**：宿主在滚动态给标题块加了 `clip-path`，而 clip-path 祖先会让后代 `backdrop-filter` 静默失效——同样是 42% 白底、同样一行 CSS，条纹底上实测卡内像素 sd 126.8（全锐利）vs 3.5（糊平）
- **模糊参数乘了一个 0**：第一版把「菜单页模糊度」（独立滑块，实测 0px）乘进了表达式，整条等于 `blur(0px)`

卡片下沿那条横线有两个来源，都去掉了：旧的 16% 白带底边是硬切口，整条删；宿主在收起态画的 `.5px` 分隔线正好压在卡片圆角边上、两端还从卡片左右露出来，用 `!important` 压掉（同特异性下组件样式后加载会赢）。

### 2. 照片和视频上的装饰回来了

壁纸改成三态那版，为防「鱼挡住照片」加了一条规则：只要当前不是流体背景，环境层里除流体画布外全部隐藏。但鱼、泡泡、浮游、点阵、鲸鱼都是同一个容器的子元素，一起被隐藏了。

现在只隐藏流体画布。壁纸态下把鱼提到 60% 并加一圈白色轮廓光，亮图暗图上都能看出轮廓；泡泡和浮游的透明度仍由关键帧驱动，没有改成静态值——那会让它们卡在「可见」状态，破坏循环。

### 3. 网状点阵：深色下能看见了

- 墨色原本只有一套写死的深蓝，只对浅色流体板调过。深色底上亮度差只有 12.6，基本隐形。现在浅/深两套墨色，并接上主题回调——之前 `mountMesh` 根本不接收 dark，切换深浅色它不跟随，要刷新页面才变
- 笔触本来就太细：连线 0.5px、透明度 0.10，节点 1.8px、透明度 0.20。现在 0.7px / 0.14 和 2px / 0.32，连线亮度差 15→21、节点 31→48。仍然只是背景纹理，没抢到内容前面
- 照片和视频上再 ×1.35：同样的透明度在真实画面上会被吃掉

### 说明

- 顶栏卡片和标题块有宿主给的 12px 垂直偏移（水平完全吻合）。卡片按顶边绘制，所以上方多一圈玻璃、下方短 12px，标签条仍在卡片内
- 卡片透明度跟着「磨砂度」走。磨砂度设 9% 时卡片只有约 7.6% 底色，看着会很淡——这是跟随设置的结果，不是又没生效

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.0.9
```

设置、壁纸、字体都不用重设。刚发布 24 小时内，pnpm 的 `minimumReleaseAge` 可能让你装到旧版——上面的命令带了精确版本号，不会。

---

## Aqua v2.0.9 — the plugin page header has glass, decorations are back over photos, the mesh is visible

Three things in this release share one shape: they looked present but were not. The header had no surface at all, decorations were hidden together with the fluid board, and the mesh was effectively invisible on dark. All three were pinned down by measuring pixels, not by eyeballing.

### 1. A real glass card on the plugin page header

The heading and the cards scrolling under it sat on top of each other. The cause is a chain: the menu-page rewrite sets the page background token to transparent (it has to, or the wallpaper gets covered), and the host's sticky bar is backed by that very token — so the strip had no surface, and nothing a blur knob could act on.

The card is now painted on the bar itself: 20px radius, rim, shadow, glass fill from 磨砂度, blur from 玻璃模糊, and the width follows the page inset with the 960 cap so it lines up with the heading block (measured 904 = 904).

Three traps fixed along the way, all documented in the CSS:

- **The card used to paint nothing**: the head had no stacking context, so a `z-index: -1` sheet escaped behind the page background
- **It painted but never blurred**: the host wraps the head in `clip-path` while the bar is sticky, and a clip-path ancestor silently drops every descendant `backdrop-filter`. Same 42% fill, same single line of CSS — measured on a stripe board: pixel sd 126.8 inside the clip (fully sharp) vs 3.5 outside it (flattened)
- **The blur was multiplied by zero**: the first cut fed it from the *menu-page* blur slider (a separate knob, measured 0px on a real profile), so the whole expression collapsed to `blur(0px)`

The hairline at the card's lower edge had two sources, both gone: the old 16% white band whose bottom cut was a hard edge, and the host's `.5px` divider drawn on the collapsed bar, which lands exactly on the card's rounded border and peeked out on both sides. The latter needed `!important` — at equal specificity the component's stylesheet wins on load order.

### 2. Decorations are back over photos and video

The three-way wallpaper release added a rule to keep the fish off a photo: whenever the backdrop is not the fluid board, hide everything in the ambient layer except the fluid canvas. Fish, bubbles, plankton, mesh and whale are all children of that one container, so they all went with it.

Only the fluid canvas is hidden now. On wallpapers the fish is lifted to 60% with a white rim glow so it reads on both bright and dark images; bubbles and plankton keep their keyframe-driven alpha untouched (pinning a static value would freeze them in the visible state and break the loop).

### 3. The mesh is visible on dark

- The ink was a single hard-coded deep blue, tuned only for the light fluid board. On dark the contrast was ΔL 12.6 — effectively invisible. There are now two inks, and `mountMesh` finally receives the scheme: it never took `dark` before, so switching schemes left it stale until a page refresh
- The strokes were simply too thin: 0.5px lines at 0.10 alpha and 1.8px nodes at 0.20. Now 0.7px / 0.14 and 2px / 0.32 — line contrast 15→21, node 31→48. Still a background texture, not foreground content
- On photo and video backdrops the alpha takes a further ×1.35, because the same value gets eaten by real imagery

### Notes

- The card and the heading block carry a 12px vertical offset from the host (the horizontal alignment is exact). The card is drawn from the bar's top edge, so it has a little extra glass above and ends 12px short at the bottom; the tab strip stays inside it
- Card opacity follows 磨砂度. At 9% the fill works out to about 7.6%, which reads very faint — that is the setting being honoured, not the blur failing again

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.0.9
```

Settings, wallpapers and fonts carry over. Within 24 hours of release pnpm's `minimumReleaseAge` may resolve to an older build — the command above pins the exact version, so it won't.
