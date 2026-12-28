# 两倍象棋

这是一个正在开发的象棋变体项目。玩法与分阶段实施计划见 [设计框架](docs/设计框架.md)。

目前支持两倍象棋、四国 2v2 和四国混战，可在同一设备热座，也可通过房间联机。房间支持邀请链接、观战、断线恢复座位、求和和可选的 60 秒步时；所有走法由服务端裁定。

## 开发

需要 Node.js 和 Corepack。首次安装依赖后运行测试：

```sh
corepack pnpm install
corepack pnpm dev
```

浏览器打开命令输出的本地地址。运行自动检查：

```sh
corepack pnpm test
corepack pnpm typecheck
corepack pnpm build
```

Windows 上安装了默认路径的 Microsoft Edge 时，也可以在开发服务器启动后运行 `node scripts/smoke-web.mjs` 和 `node scripts/smoke-online.mjs`，检查浏览器中的基本操作和联机流程；`node scripts/smoke-server.mjs` 检查服务端权限，`node scripts/smoke-timer.mjs` 运行实际 60 秒超时测试。其他系统可以通过 `EDGE_PATH` 指定 Chromium 浏览器路径。

## 分享给朋友

构建后运行 `corepack pnpm start`，Node 会在一个端口上同时提供网页和联机服务，默认端口为 3001，可通过 `PORT` 环境变量修改。先停止使用该端口的开发服务器，再运行生产服务。

同一局域网的朋友需要使用这台电脑的局域网地址和端口，例如 `http://192.168.1.10:3001`，再从该地址创建并分享房间；`localhost` 和 `127.0.0.1` 只指向访问者自己的设备。若朋友不在同一局域网，需要将服务部署到他们可以访问的服务器，并配置支持 WebSocket 的 HTTPS 反向代理。

房间暂存在服务端内存中，服务重启会丢失房间；没有在线连接的房间会在一小时后清理。当前没有账号、数据库或持久化棋谱。

### Render 部署

仓库根目录的 `render.yaml` 为 Render Web Service 准备了构建和启动配置，默认选用新加坡地区的免费实例。将仓库连接到 Render 后，可使用该 Blueprint 创建服务；Render 提供公网 HTTPS 地址，朋友可以使用同一个地址进入房间。

免费实例在一段时间没有流量后会休眠，首次访问可能需要等待唤醒。服务休眠、重启或重新部署时，保存在内存中的房间和对局会丢失。该配置不需要数据库，不包含任何凭据。

引擎位于 `packages/engine`，状态是可 JSON 序列化的对象。主要接口包括 `createGame`、`legalMoves`、`allLegalMoves`、`applyMove`、`resign`、`generalStatus` 和 `getResult`。`applyMove` 返回新状态，不修改传入的原状态。
