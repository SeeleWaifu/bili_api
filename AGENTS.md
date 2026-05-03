## 项目背景

`bili_api` 是一个纯 Bilibili API 封装层，目标是提供一个可复用的 `TypeScript + Node.js + pnpm` 库项目，供社区在各种项目中调用 B 站接口时使用。它不包含任何特定业务逻辑，仅专注于对 B 站接口的访问和相关工具的提供。

---

## 技术栈

- TypeScript / Node.js >= 20 / pnpm
- ESM 包：`"type": "module"`，源码使用 NodeNext 模块解析
- 运行时依赖：`got`、`tough-cookie`、`neverthrow`、`zod`、`cac`
- 构建：`tsc` + `scripts/copy-geetest-assets.mjs`
- 检查与测试：ESLint、Prettier、Vitest

---

## 项目结构

```text
src/
├─ *.ts                   # Bilibili API 封装、签名工具与共享类型
├─ bin/                   # CLI 入口
└─ geetest/               # Geetest 请求、编码、浏览器交互 UI 与相关资源

tests/
├─ unit/                  # 单元测试
├─ integration/           # 需要真实网络/登录态的集成测试
├─ helpers/               # 测试辅助
└─ scripts/login.ts       # 登录辅助脚本

scripts/
└─ copy-geetest-assets.mjs # build 后复制 Geetest 静态资源
```

公开 API、模块用途和调用示例放在 `README.md`；`AGENTS.md` 不维护逐项导出清单，避免和源码不同步。

---

## 开发约定

- 优先保持库边界清晰：不要加入具体业务流程，只提供可复用的 API 访问封装、签名工具和风控辅助。
- 新增公开 API 时，从 `src/index.ts` 导出，并同步更新 `README.md` 的公开 API 概览。
- `src/types.ts` 是内部共享模块，默认不从包入口导出；只有确认是稳定公共契约时才提升为公开 API。
- got 能力通过 `create*Got` 组合，注意已有类型顺序约束，例如 CookieJar、ImgSign、WbiSign、GaiaVtoken 的组合顺序。
- 遇到 B 站风控响应时，优先复用 `v_voucher.ts` 中的错误处理和 Geetest 流程，不要在各模块里分散解析同一种错误。
- Geetest 依赖 `src/geetest/ui/` `src/geetest/onnx/` 静态资源；构建产物依赖 `scripts/copy-geetest-assets.mjs` 复制这些资源
- `tests/.auth/cookie-jar.json` 是 `pnpm test:login` 生成的本地登录态，集成测试使用；不要把真实登录态作为源码逻辑的一部分。

---

## 构建、检查与测试

- `pnpm build`
- `pnpm lint`
- `pnpm lint:fix`
- `pnpm format`
- `pnpm format:check`
- `pnpm test`
- `pnpm test:unit`
- `pnpm test:integration`
- `pnpm test:login`

集成测试依赖真实网络和可用登录态；普通改动优先运行 `pnpm test:unit`，发布或改动接口行为前再按需要运行集成测试。

Geetest / v_voucher 手动流程默认跳过；需要真实运行时使用：

- `BILI_API_RUN_GEETEST_INTEGRATION=1 pnpm test:integration -- tests/integration/v_voucher.test.ts`
