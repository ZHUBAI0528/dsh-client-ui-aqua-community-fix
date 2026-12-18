## Aqua v2.4.1 — 修复 npm 包失效导出

- 移除 `package.json` 中 `"./src/*": "./src/*"` 导出：npm 发布包只包含 `lib/*`、`cordis.patch.yml` 与 `assets`，不包含源码目录，该导出指向不存在的文件
- 无功能改动，等同于 2.4.0 的运行行为

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.1
```

---

## Aqua v2.4.1 — fix dangling npm export

- Removed `"./src/*": "./src/*"` from `package.json` exports: the npm package only ships `lib/*`, `cordis.patch.yml` and `assets` (no `src/`), so that export pointed at missing files
- No behavioural changes; identical runtime to 2.4.0

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.1
```
