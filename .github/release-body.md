## Aqua v2.0.10 — 设置页终于真的糊了，亮度滑条能往两边调了

这一版修两件事：设置页「看着有玻璃、其实一点没糊」，以及亮度滑条「只有半边能用」。
还原也从按钮改成了滑条自己的手势。

### 1. 设置页的模糊一直是 0

设置页那个小窗口，之前正文和底下的页面叠在一起、细笔画几乎看不清。原因很具体：它的
模糊写的是 `blur(calc(菜单页模糊度 × 玻璃模糊倍率))`，而「菜单页模糊度」是另一个独立
滑块——某台真实机器上它是 **0px**，整条表达式就变成 `blur(0px)`。窗口照旧铺了一层
半透明白，但背后一点没糊。

- 模糊改成直接跟「玻璃模糊」走，和卡片、顶栏、输入框同一套参数
- 填充改成「可读底板 + 磨砂度 + 亮度提亮」。原来是纯 `42% × 磨砂度`，磨砂度设 9% 时
  只有 7.6% 的白，模态等于没铺底——这是"看不清"的另一半原因
- 其它弹窗原来写死 50px 模糊，任何滑块都够不着，这回一并交出来

### 2. 新增「玻璃亮度」

在【玻璃主题】→【玻璃材质】里，位置在磨砂度下面：

- **默认 0 居中**，向左向右都有用
- **方向随外观**：浅色向右提亮，深色向右压暗（往右永远是"这个模式下更强"）
- 压暗是把玻璃基调往墨色里混，提亮是抬高填充的不透明度；一处调节，卡片、菜单、
  设置页一起变
- 默认值下卡片颜色和旧版逐像素相同，不会一更新就变样

### 3. 「背景亮度」改成同一套规则

它原来是 0-100、中点在 50，而且按外观分半：浅色只能提亮、深色只能压暗。现在和玻璃
亮度一样是 -100..100、0 居中，两种外观都能双向调。

旧值会自动迁移（50→0、100→+100、0→−100），**不用你重设**，存储位置也没变。

### 4. 还原改成双击滑条

两个亮度滑条不再各自挂一个还原按钮——双击滑条轨道就回到 0，说明文字里已经写了。
行宽因此和别的滑条完全一致（按钮那版会把滑条挤短 34px，已经去掉了）。

### 说明

- 玻璃亮度在「玻璃材质」组，背景亮度在「背景」页
- 背景亮度浅色、深色各记一份，双击只清当前这一份
- 这个版本只动了玻璃面板与设置页，字体、壁纸、装饰都没碰

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.0.10
```

设置会自动迁移。刚发布 24 小时内，pnpm 的 `minimumReleaseAge` 可能让你装到旧版——
上面的命令带了精确版本号，不会。

---

## Aqua v2.0.10 — the settings sheet finally blurs, and the brightness knobs work both ways

Two fixes: the settings sheet looked like glass but never blurred, and the brightness knobs
only offered half their range. Reset moved from a button to a gesture on the slider itself.

### 1. The settings sheet's blur was always zero

The sheet's backdrop filter read `blur(calc(menu-page blur × glass edge))`, and the
menu-page blur is a **separate slider** — on a real machine it sat at **0px**, collapsing
the whole expression to `blur(0px)`. The sheet still painted its translucent white, but
nothing behind it was blurred, so the copy and the page underneath overlapped badly.

- The blur now follows 玻璃模糊 directly, the same knob the cards, header and composer use
- The fill is now "readable floor + frost + brightness lift". It used to be a pure
  `42% × frost`, which at 9% frost worked out to 7.6% white — the dialog barely covered
  anything, which was the other half of "can't read it"
- Other dialogs were pinned at a literal 50px that no slider could reach; they follow the
  knob too now

### 2. New 玻璃亮度 (glass brightness)

Lives in 玻璃主题 → 玻璃材质, right under frost:

- **0 in the middle by default**, both directions do something
- **Direction follows the scheme**: right brightens in light mode, dims in dark mode —
  right always means "stronger for the mode you're in"
- Dimming mixes ink into the glass tone, brightening lifts the fill opacity; one knob moves
  cards, menus and the settings sheet together
- At the default the card fill is pixel-identical to the previous build, so updating does
  not change the look

### 3. 背景亮度 follows the same rule

It used to be 0-100 with the middle at 50, and split by scheme: light could only brighten,
dark could only dim. It is now -100..100 with 0 in the middle, both directions in both
appearances.

Existing values migrate automatically (50→0, 100→+100, 0→−100); nothing to redo, and the
storage keys are unchanged.

### 4. Reset is a double-click on the slider

Neither brightness knob carries a reset button any more — double-clicking the track puts it
back to 0, and the hint under each knob says so. That also gives the row back its width: the
button version had been shortening the slider by 34px.

### Notes

- Glass brightness sits in 玻璃材质; background brightness in 背景
- Background brightness keeps one value per appearance; the double-click clears only the
  current one
- This release only touches the glass panel and the settings sheet — fonts, wallpapers and
  decorations are untouched

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.0.10
```

Settings migrate on their own. Within 24 hours of release pnpm's `minimumReleaseAge` may
resolve to an older build — the command above pins the exact version, so it won't.
