## Aqua v2.4.4 — 小鱼装饰修复与环境呼吸收窄

- 修复 **小鱼颜色** 不生效：小鱼 svg 的 `color` 改为读取 `--dsh-aqua-critter-ink`（未选色时保留默认蓝），选中的墨色会真正应用到鱼身上
- 修复 **小鱼密度** 变化不明显：装饰场景从 12 个元素扩容到 **48 个**（12 鱼 + 16 气泡 + 20 浮游），密度改为鱼、气泡、浮游三类等比例显隐（鱼保底 1 条）；默认 60% 约 30 个，100% 48 个
- **环境呼吸** 收窄为流体模式专用：图片与视频模式下自动停用；面板里的开关在这两种模式下置灰不可点，说明文案改为「仅在流体模式下生效；图片与视频模式下自动停用」

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.4
```

---

## Aqua v2.4.4 — fish decoration fixes and fluid-only ambient breathing

- Fixed **critter ink** not applying: the fish svg `color` now reads `--dsh-aqua-critter-ink` (ship-blue fallback when unset), so the picked ink actually reaches the glyphs
- Fixed **critter density** feeling inert: the scene grew from 12 to **48** entries (12 fish, 16 bubbles, 20 plankton) and density now reveals each group proportionally (at least one fish stays); 60% ≈ 30 entries, 100% = 48
- **Ambient breathing** is now fluid-only: disabled automatically on image and video backdrops, its switch is greyed out there, and the hint reads "only available on the fluid backdrop; disabled automatically on image and video backdrops"

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.4
```
