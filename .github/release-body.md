## Aqua v2.4.5 — 适配 DSH 0.4.0

- 版本声明上限取消：`package.json` 的 `engines.dsh` 由 `>=0.2.1-0 <0.4.0-0` 放宽为 `>=0.2.1-0`，6 个 `@deepseek-ai/dsh-*` peerDependencies 同步去掉 `<0.4.0-0` 上限
- 已在 **DSH 0.4.0-rc.1** 桌面端验证可正常加载；0.2.x / 0.3.x / 0.4.x 整条版本线均放行（超过已实测版本的新大版本属未验证，升级前建议备份 profile）
- README 兼容性说明与 `tests/package.test.ts` 断言同步更新

### 升级

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.5
```

---

## Aqua v2.4.5 — DSH 0.4.0 compatibility

- Lifted the version ceiling: `package.json` `engines.dsh` relaxed from `>=0.2.1-0 <0.4.0-0` to `>=0.2.1-0`, and the six `@deepseek-ai/dsh-*` peerDependencies drop their `<0.4.0-0` upper bound as well
- Confirmed loading on **DSH 0.4.0-rc.1** desktop; the 0.2.x / 0.3.x / 0.4.x lines are now all admitted (versions newer than the tested ones are untested — keep a profile backup before upgrading)
- README compatibility notes and the `tests/package.test.ts` contract updated to match

### Upgrade

```
dsh plugin --profile desktop add @zhubai0528/dsh-client-ui-aqua-community-fix@2.4.5
```
