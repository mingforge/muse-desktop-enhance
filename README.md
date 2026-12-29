# Muse Enhance Desktop（Windows 桌面端 MVP）

> Built by Lisa — ming's Muse. 本项目由 Lisa（ming 的 Muse）设计与构建。

非官方桌面壳：Electron 窗口加载 https://muse.ai ，并在页面加载前注入
[RainbowRain9/muse-enhance](https://github.com/RainbowRain9/muse-enhance)（MIT），
这样就能换主题了（官方 Windows 版不能换）。内置 9 套浅/深双模主题：
点标题栏右侧的**「主题」按钮**（自动审批按钮左边）就打开外观主题设置，
点一张主题卡即换；也可以在 Muse 设置里的「美化设置」里换，或按
`Alt+B`（外观主题）/ `Alt+,`（美化设置）。托盘菜单里也有「切换主题」。

## 下载（Windows 便携版）

去本仓库的 **Releases** 页下载 `MuseEnhanceDesktop-Portable-<版本>.zip`，
解压到有写权限的目录（别放 Program Files），双击
`Muse Enhance Desktop.exe` 即用。未做代码签名，SmartScreen 弹提示时
点「更多信息 → 仍要运行」。缓存/登录/主题都在 exe 旁的 `data`
文件夹里，删掉整个文件夹即清干净。自动审批按钮默认关闭。

## 自动审批按钮（默认关闭）

- 自动审批用的是 muse-enhance **原有功能，原样未改**（规则、可信清单、冷却都在它里面）。
- 壳只加了一个按钮：标题栏右侧「自动审批 关/开」，托盘菜单里也有同一开关。
- **新装默认关闭**：首次启动会在 enhance 启动前把它的 `approvalMode` 预置为 `off`
  （覆盖上游默认的 `trusted`），不自动点任何审批卡。
- 点按钮开启 = `approvalMode: 'trusted'`（只放行可信清单，原有默认档）；
  再点关闭 = `'off'`。切换即时生效，不用刷新。你的选择会记住，重启后保持。
- 注意：如果你还在跑 muse-guardian 的自动审批，两套会重复处理同一张卡，
  开这个之前先想好只留一套。
- 在「美化设置」里手动改审批模式会被按钮状态覆盖（下次刷新/重启时按按钮为准），
  请用按钮开关。

## 便携数据目录（缓存跟着 exe 走）

- 打包版是真便携：缓存、登录 Cookie、Local Storage、IndexedDB、主题设置、
  自动审批开关和窗口状态，全部存在 **exe 旁边的 `data` 文件夹**里，
  不写 AppData。整个程序文件夹拷到哪台电脑、哪个盘都能用。
- 想清干净：退出程序后删掉整个文件夹（或只删 `data`），缓存/登录/主题
  就全没了，C 盘不留残留。
- **不要把程序放进 Program Files** 之类不可写的目录：`data` 建不了时
  程序不会崩，会自动回退到默认 AppData 目录，并在标题栏提示一句；
  托盘菜单里也能看到当前数据目录在哪。放 D 盘、桌面、移动硬盘都行。
- 开发模式（`npm start`）不走便携目录，用 Electron 默认 userData，
  免得把数据写进仓库。

## 桌面功能

- 登录状态持久保存（独立 session 分区，存在 exe 旁 `data` 里），
  窗口大小/位置/最大化状态记住
- 无边框标题栏（拖动、最小化/最大化/关闭），关闭隐藏到托盘，托盘可打开/退出；
  标题栏颜色跟随当前 enhance 主题（浅色奶油 / 深色深底自动切换，按钮文字随之适配），
  上次的主题色会记住，启动时不再闪黑条；左侧栏与右侧状态面板也跟随主题着色，
  不再是原生纯黑
- 外链用系统浏览器打开；登录弹窗（Google 等）在应用内完成
- 右键菜单：输入框剪切/复制/粘贴/全选，选中文字复制，链接/图片也有对应操作
- 换主题只换配色：气泡材质/字体排版/MD风格/布局导航里你调过的值会保留，
  不会被主题预设重置（手动恢复默认不受影响）
- 下载保存到系统「下载」文件夹并通知；`Ctrl+R` / `F5` 刷新，`Ctrl+Shift+R` 强刷
- 单实例运行，重复启动会唤起已有窗口

## 官方版还要留着

这个壳替代不了官方 Windows 版的电脑配对、文件访问、听写、computer use 等原生能力。
建议：官方版留着后台跑配对，日常聊天用这个换主题的版本。

## 构建 Windows 便携版 / 安装包

便携版 zip 已在 Linux 上交叉构建验证过（未签名，首次运行 SmartScreen
点「更多信息 → 仍要运行」）：

```bash
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --win zip --x64 --config.win.signAndEditExecutable=false
```

产物在 `dist/`，解压后双击 exe 即用，数据落在 exe 旁 `data` 文件夹。
NSIS 安装包请用 GitHub Actions 或在 Windows 本机构建。

### 方式一：GitHub Actions（推荐，自动发 Release）

推 `main` 分支、推 `v*` 标签或手动运行 **Build Windows portable and
Release** 工作流，Actions 会在 Windows 环境跑测试、构建便携 zip，
并自动创建/更新对应版本的 GitHub Release（资产
`MuseEnhanceDesktop-Portable-<版本>.zip`），直接在 Releases 页下载。
仓库里图标以 base64 文本存（`assets/icon.png.b64`），CI 构建前解码成
`assets/icon.png`；运行时无 png 时也会直接解码 base64。muse-enhance
原包（748 KB）以 gzip+base64 三分片存（`assets/muse-enhance.web.js.gz.b64.part*`），
构建前先 `npm run assemble` 组装并校验 sha256，生成
`assets/muse-enhance.web.js`（不进仓库）。

### 方式二：Windows 本机构建

需要 Node.js 24：

```powershell
npm ci
npm run assemble
npm test
npm run dist:win
```

安装包生成在 `dist\MuseEnhanceDesktop-Setup-0.1.0.exe`。
本地直接跑开发版：`npm start`。

## 首次使用要验证的事

- **登录**：内嵌窗口里走 OAuth（Google 等）有可能被服务方拦截，这是 MVP 最大的
  不确定点，装好后请先真登一次。登不上就把报错截图发回来再换方案。
- 主题切换、自动审批按钮开关、下载、托盘行为都请在真机上过一遍。

## 更新 muse-enhance

`assets/muse-enhance.web.js` 是固定版本（见 `assets/muse-enhance.provenance.json`：
v0.24.1，commit e7228fe，含 sha256）。更新时在 muse-enhance 仓库执行
`pnpm build:web`，用新的 `dist/muse-enhance.web.js` 覆盖，并同步更新
provenance 里的版本/commit/sha256，然后跑 `npm run check` 校验哈希一致。

## 致谢与许可

- muse-enhance © 2026 RainbowRain9，MIT 协议，原文见
  `third-party/muse-enhance-LICENSE.txt`。其自动审批功能移植自
  homieyangg/muse-auto-approve（MIT），署名见上游仓库。
- 本壳代码 MIT。本项目与 Muse 官方无关，Muse 名称归其权利人所有。
