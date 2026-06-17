# bili_api

`bili_api` 是一个面向 Node.js 的 Bilibili API 封装库，提供 Bilibili Cookie 管理、WBI 签名、dm_img 参数、风控验证码和常用接口访问工具。

## 环境

- Node.js >= 20
- pnpm
- ESM：`"type": "module"`

## 开发命令

```bash
pnpm build
pnpm test:unit
pnpm lint
pnpm format:check
```

集成测试需要真实网络和登录态。先运行：

```bash
pnpm test:login
```

然后按需运行：

```bash
pnpm test:integration
```

Geetest / v_voucher 流程默认跳过，需要真实运行时使用：

```bash
BILI_API_RUN_GEETEST_INTEGRATION=manual pnpm test:integration -- tests/integration/v_voucher.test.ts
```

该命令会进入真实浏览器手动验证码流程；如果当前环境无法自动打开浏览器，需要按日志中的本地 URL 手动访问并完成点选，否则测试会一直等待到超时。

要跑内置 ONNX 自动化流程，使用：

```bash
BILI_API_RUN_GEETEST_INTEGRATION=auto pnpm test:integration -- tests/integration/v_voucher.test.ts
```

同一个环境变量也适用于 `tests/integration/find_password.test.ts`。

## 公开 API 概览

包入口为 `src/index.ts`，构建后通过包根导入。当前入口导出以下模块：

- `./risk.js`
- `./comment.js`
- `./cookie.js`
- `./error.js`
- `./gaia_vtoken.js`
- `./headers.js`
- `./geetest/index.js`
- `./find_password.js`
- `./img_sign.js`
- `./login.js`
- `./wbi_sign.js`
- `./relation.js`
- `./user_info.js`
- `./v_voucher.js`

`src/types.ts` 是内部共享模块，当前不从包入口导出。

### API 错误

`error.ts` 提供：

- `ApiErrorCode`
- `NeedCaptchaError`
- `ZodValidationError`
- `BilibiliApiError`
- `UnknownError`
- `ApiError`

### 登录与 Cookie

`CookieManager` 统一管理 `.bilibili.com` 下的 Cookie：

- `new CookieManager(cookieJar?)`：可包装已有 `CookieJar`，并通过公共只读成员 `cookieJar` 访问
- `set(name, value, expire?)`：写入 Cookie，`expire` 是相对过期秒数；省略时创建会话 Cookie
- `setMany(cookies)`：按顺序批量写入 Cookie，每项可独立指定 `expire`
- `get(name)`：读取 Cookie
- `delete(name)`：删除 Cookie
- `toJSON()` / `CookieManager.fromJSON()`：持久化和恢复 Cookie

`login.ts` 提供二维码登录、Cookie 管理器 got 绑定和 nav 接口：

- `createCookieGot`
- `requestLoginCaptcha`
- `LoginCaptcha`
- `requestRsaPubKey`
- `RsaPubKey`
- `loginWithPassword`
- `LoginParams`
- `UserLoginResponse`
- `requestQrCodeInfo`
- `checkQrCodeStatus`
- `requestNav`
- `QrCodeStatus`
- `QrCodeInfo`
- `CookieGot`
- `CookieBound`
- `Nav`

`createCookieGot` 接收 `CookieManager`，绑定后的客户端通过 `getCookieManager()` 访问管理器，不再暴露裸 `CookieJar`。

密码登录流程通常先调用 `requestLoginCaptcha` 获取 Geetest 信息，再调用 `requestRsaPubKey` 获取 RSA 公钥，完成验证码后把账号、密码、`rsaPubKey`、验证码信息和 `validate` 传给 `loginWithPassword`。该接口只封装登录请求本身，调用方仍需要自行处理验证码交互和 Cookie 持久化。

### 风控 Cookie

`risk.ts` 提供 B 站浏览器风控 Cookie 初始化相关工具：

- `_uuid`
- `b_lsid`
- `buvid_fp`
- `requestSpi`
- `requestSpiV2`
- `Spi`
- `initRiskCookies`
- `createRiskCookieGot`

`initRiskCookies` 会访问 B 站首页，写入 `lang`、`home_feed_column`、`browser_resolution`、`b_lsid`、`_uuid`、`buvid_fp` 等 Cookie，并通过 `spi_v2` 获取 `buvid4`。它要求传入已具备 `CookieGot` 能力的客户端；`createRiskCookieGot` 会在创建 `CookieGot` 后立即执行相同初始化。

已有 `CookieGot` 可直接调用 `initRiskCookies` 完成初始化；基础 `createCookieGot` 本身不会发起网络请求。

### 请求头

`headers.ts` 提供 B 站请求头构造：

- `apiHeaders`
- `documentHeaders`

### WBI 签名

`wbi_sign.ts` 提供 WBI 配置获取、签名和 got hook：

- `requestWbiConfig`
- `wbiSignWithRequest`
- `wbiSign`
- `createWbiSignGot`
- `WbiConfig`
- `WbiSignResult`
- `WbiSignGot`
- `WbiSignGotBound`

`createWbiSignGot` 需要已具备 `CookieGot` 的 got 实例。

### dm_img 参数

`img_sign.ts` 提供 `dm_img_*` 参数生成和 got hook：

- `ImgSigner`
- `imgSign`
- `createImgSignGot`
- `ImgSignResult`
- `ImgSignGot`
- `ImgSignGotBound`

### gaia_vtoken

`gaia_vtoken.ts` 提供风控 token 的 cookie 写入和请求参数注入：

- `createGaiaVtokenGot`
- `GaiaVtokenGot`
- `GaiaVtokenGotBound`

`createGaiaVtokenGot` 需要已具备 `CookieGot` 的 got 实例。它提供 `setGaiaVtoken`、`clearGaiaVtoken`、`getGaiaVtoken`，会把 `grisk_id` 写入 `.bilibili.com` 下的 `x-bili-gaia-vtoken` cookie，并在 token 有效期内向带 `URLSearchParams` 的请求注入 `gaia_vtoken` 参数。

需要让 `gaia_vtoken` 参与 WBI 签名时，应先调用 `createGaiaVtokenGot`，再在其结果上调用 `createWbiSignGot`。

### 用户信息

`user_info.ts` 提供用户信息接口：

- `requestUserInfo`
- `requestUserInfos`
- `UserInfo`

`requestUserInfo` 需要同时具备 `CookieGot`、`ImgSignGot` 与 `WbiSignGot` 能力的 got 实例。遇到风控验证码时会通过 `ApiErrorCode.NeedCaptcha` 返回 `v_voucher`。

`requestUserInfos` 调用私信域批量用户信息接口，只要求 `CookieGot`。

### 关注关系

`relation.ts` 提供关注关系接口：

- `requestRelations`
- `Relationship`
- `UserRelationship`

`requestRelations` 需要同时具备 `CookieGot` 与 `WbiSignGot` 能力的 got 实例。遇到风控验证码时会通过 `ApiErrorCode.NeedCaptcha` 返回 `v_voucher`。

### 评论

`comment.ts` 提供评论接口：

- `requestAllComments`
- `Reply`

`requestAllComments` 返回异步生成器，调用方需要传入同时具备 `CookieGot` 与 `WbiSignGot` 能力的 got 实例。遇到风控验证码时会通过 `ApiErrorCode.NeedCaptcha` 返回 `v_voucher`。

### v_voucher / Geetest 风控

`v_voucher.ts` 提供 B 站风控 Geetest 注册与校验接口：

- `v_voucherSchema`
- `VVoucher`
- `VVoucherErrorCode`
- `catchVoucherError`
- `requestGtRegister`
- `GtRegisterResponse`
- `GtRegisterInfo`
- `requestGtValidate`
- `GtValidateInfo`
- `GtValidateParameters`

`requestGtRegister` / `requestGtValidate` 需要真实登录态、`csrf` 与 `v_voucher`。

### 找回密码

`find_password.ts` 提供找回密码流程中使用的验证码预请求和用户检查接口：

- `requestFindPasswordCaptchaPre`
- `FindPasswordCaptchaPre`
- `requestFindPasswordUserStatus`
- `FindPasswordParameters`
- `FindPasswordUserStatus`

`requestFindPasswordCaptchaPre` 请求 passport 找回密码页面的 Geetest 参数；完成 Geetest 后，调用方可把 `identify`、`recaptcha_token`、`gee_challenge` 和 `validate` 传给 `requestFindPasswordUserStatus`。

### Geetest 工具

`geetest/index.ts` 统一导出：

- `api.ts`
- `backend.ts`
- `click.ts`
- `crypto.ts`
- `error.ts`
- `events.ts`
- `gct.ts`
- `geetest.ts`
- `mouse_utility.ts`
- `risk.ts`
- `simulator/index.ts`

主要能力包括 Geetest 请求、编码、RSA/AES、位置计算、鼠标轨迹模拟和风控 payload 组装。

`Geetest` 默认使用 `BrowserGeetestSimulator`。它会启动本地 Node HTTP 后端，渲染静态 Geetest UI 并尝试打开系统浏览器；`noOpen` 可改为只输出手动访问 URL。点位使用 0 到 1 的归一化坐标。

如果要走纯 Node 自动化流程，也可以显式注入 `AutoGeetestSimulator`。它用 `onnxruntime-node` 加载仓库内置的 YOLO + Siamese ONNX 模型，再用 `sharp` 完成验证码图片解码、裁剪和缩放。模型资产位于 `src/geetest/simulator/onnx/`，构建时会复制到 `build/geetest/simulator/onnx/`。调用方不需要传模型路径；如果要替换识别逻辑，可以改为注入自定义 `solver`。

当前拆分边界：

- `crypto.ts`：Geetest AES/RSA、自定义编码和 `md5Hex`
- `events.ts`：鼠标事件类型、绝对事件到相对事件转换、`GeetestMouseEventCodec`
- `click.ts`：点击验证码面板位置、归一化点位转换和点击轨迹模拟
- `risk.ts`：浏览器环境、性能时间、challenge salt 和风控 payload 组装
- `gct.ts`：Geetest 动态 `gct_path` 脚本参数解析
- `backend.ts`：Geetest API 流程编排、payload 加密和提交
- `simulator/types.ts`：`GeetestSimulator` 接口与 browser/auto 共享类型
- `simulator/browser.ts`：`BrowserGeetestSimulator`、浏览器 UI 路由类型与默认 Node 后端
- `simulator/auto.ts`：`AutoGeetestSimulator`
- `simulator/onnx_solver.ts`：基于 ONNX Runtime Node 的自动点选 solver
  静态页面资源位于 `src/geetest/simulator/ui/`；构建时会复制到 `build/geetest/simulator/ui/`。
