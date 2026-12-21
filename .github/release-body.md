## Aqua v2.4.3 — 设置页玻璃模糊度独立设置项

- 新增 **设置页玻璃模糊度**（`dsh.ui-aqua.blurSettings`，默认跟随总玻璃模糊度）：设置弹窗的 `backdrop-filter` 改走独立变量 `--dsh-aqua-blur-settings`，不再随「玻璃模糊度」联动；调高总模糊度时设置页不再被一起糊白，可与主页面分别设定（0–40px，0.5 步进）
- 入口：设置 → 玻璃与弹层 → 页面与弹层 → 「子菜单玻璃模糊度」下方，支持跟随 / 自定义切换与行重置
- 其它弹窗、面板、菜单的玻璃规则不变

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.3
```

---

## Aqua v2.4.3 — independent blur for the settings dialog

- New **Settings dialog glass blur** knob (`dsh.ui-aqua.blurSettings`, default: follow the global glass blur): the settings dialog's `backdrop-filter` now reads `--dsh-aqua-blur-settings`, so raising the global glass blur no longer washes the settings page out; it can be set separately (0–40px, 0.5 step)
- Entry: Settings → Glass & popups → Page & popups, right below the submenu blur row; follow / custom toggle and per-row reset
- All other dialogs, panels and menus are unchanged

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.3
```
