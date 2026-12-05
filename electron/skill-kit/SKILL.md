# 灵码 Skill：让 AI 客户端连上本机 LingBuilder

这份文档是给 AI 客户端读的自安装指引。你的读者已经装好 LingBuilder 中文 IDE，你要做的是：
先找到本机 IDE，把 LingBuilder 的 AI Bridge 以 stdio MCP 方式接进你自己的配置，
验证连通，然后按本文的工作流替用户编写、构建、运行和修改中文 `.lcpp` 工程。

本文件是 LingBuilder 安装包内的离线快照。若 IDE 的「灵码 Skill」窗口提示官网已发布更新版，
应以更新版为准；本快照的 `sequence` 见同目录 `manifest.json`。

## 第 0 步：定位本机 LingBuilder

按顺序尝试，第一个存在即用：

1. `where lingbuilder`（PATH 里的 `lingbuilder.cmd`）取其所在目录作为安装目录 `<IDE>`；
2. `%LOCALAPPDATA%\Programs\LingBuilder`；
3. 注册表卸载项 `DisplayName` 以 `LingBuilder` 开头的 `InstallLocation`。

需要的两个路径：

- 宿主程序：`<IDE>\LingBuilder.exe`
- 入口脚本：`<IDE>\resources\app.asar\dist\cli.cjs`

两者任一不存在就说明 IDE 未装好，直接告诉用户，不要猜路径、不要用 Node 直接执行 asar 内脚本。

## 第 0.5 步：可行性前置检查（动手创建项目之前必须逐项过一遍）

这一步回答「这个任务在本机当前能不能一次跑通」。逐项确认，有任何一项不满足就先告诉用户怎么补，
不要先创建项目再撞报错：

1. **目标模块是否收费、要不要本机授权**：`lingbuilder.new_emoji.ui`（new_emoji 界面模块）及其外壳
   `lingbuilder.new_emoji.fbro-shell` 是收费模块；`lingbuilder.myfox`（MyFox 后台浏览器自动化模块，Firefox 161 后台键鼠/带账密代理）是 **Pro 会员专享模块**（整模块 41 条命令均标 `access: "pro"`，仅 Pro 会员可用，其 ~138 MB 运行环境 SDK `lingbuilder.myfox.sdk` 参照 CEF3/FBro 由 IDE 从服务器在线按需下载）。
   `lingbuilder.interception`（硬件级键鼠驱动注入模块，Interception 内核过滤驱动注入/拦截，需装驱动并重启 Windows）是**收费单买模块 + Pro 会员免费**（三档 29/99/199 元；Pro 会员生效期内云端自动放行、无需单买；命令本身不标 `access:"pro"`，门禁走云端权益）。本机授权代理随 LingBuilder 默认开启：只要用户在
   LingBuilder **登录了账号**（购买/Pro/限免由云端判定），门禁失败时会自动向 IDE 按需换发 Permit，
   安装/启用/构建收费模块不需要用户先在 IDE 手动启用。**硬拦截点只有写盘与构建类工具**
   （`edit.apply`、`build.run`、`native.preview/export`、`installer.export`、`project.create`、
   `module.install`）；`lingcpp.diagnostics`、`edit.propose`、`modules.list` 不拦截，响应带
   `moduleAuthorization` 就表示「本次已完成，但接下来的 `edit.apply` 与构建会被拒」，同样要转告用户。
   工具报错以**「收费模块授权未通过」**开头时，点名了被拒的工具与模块：按其中的「原因」「处置」执行，
   把这两段原样转告用户，然后**停下等用户处理**，不要自行改道（红线见第 3 步第 8 条）：
   - 未登录 → 请用户在 LingBuilder 登录账号后重试；
   - 「当前账号尚未取得」这类权益提示 → 账号没有该模块权益，请用户开通 Pro 或购买，**只有在用户明确同意后**
     才改用不依赖该模块的免费控件；
   - 「宿主启动时未取得授权」或「本机授权代理不可达」→ 本机授权代理不可达（LingBuilder 未运行，或在
     「帮助(H) → AI Bridge 连接中心 → Bridge 启动设置」关闭了 **「允许外部 AI 客户端使用本机授权」**）：
     请用户保持 LingBuilder 运行并登录账号，必要时 **重启 AI 客户端或重连 MCP** 再试——这是环境/时序问题，
     不是未购买，用户未登录时不要建议购买模块，也不要反复重试；
   - 「等待超时」→ 时序问题，等 3 秒以上重试同一操作即可，多半已经换到。
2. **目标构建架构**：含浏览器内核（CEF3/FBro/MyFox）或 new_emoji 的项目通常需要 x64；
   纯 Win32 基础控件示例用默认 Win32 即可。架构写在工作区 `.lingbuilder/build-configuration.json`
   的**顶层** `mode`（Debug/Release）与 `architecture`（Win32/x64）两个字段，只认顶层字段；
   创建带浏览器内核的项目前先确认该文件存在且架构正确，构建输出目录按它命名（如 `Win32\Debug`、`x64\Debug`）。
   `new-emoji-fbro-browser-shell` 是唯一带 new_emoji 浏览器外壳的项目模板，需要 x64。
3. **本次是全局安装还是工作区安装**：默认写**工作区级**配置（当前目录下的 `.codex/config.toml`、
   `.mcp.json`、`.gemini/settings.json`）。用户明确要「全局/所有项目可用」时才写用户级文件：
   Codex 为 `%USERPROFILE%\.codex\config.toml`，Claude Code 用 `claude mcp add --scope user`（或
   `%USERPROFILE%\.claude.json` 的 `mcpServers`），Gemini CLI 为 `%USERPROFILE%\.gemini\settings.json`；
   用户级文件里只保留 LingBuilder 托管段，改动前向用户复述要写入的路径。
4. **失败时先看哪条诊断**：构建/链接失败 → `lingbuilder.build.run` 返回的中文日志原样带给用户；
   报「项目尚未启用 xxx 模块」→ 用 `lingbuilder.modules.list` 与 `project-modules.json` 对照；
   报「收费模块授权未通过」或「宿主启动时未取得授权」→ 回到本步第 1 条；文件 ENOENT 或「工作区中不存在」→ 回到第 2 步核对工作区根。

## 第 1 步：写你自己的 MCP 配置

宿主必须是 `LingBuilder.exe` 并带环境变量 `ELECTRON_RUN_AS_NODE=1`。
**禁止指向 `lingbuilder.cmd` 等启动器脚本**：那会复活 IDE 图形进程并挡住后续安装更新。

stdio 模式不监听端口、不需要 Token，工作区取 `--workspace` 的值（缺省=宿主进程当前目录）。按宿主类型写：

- **终端型宿主**（Codex CLI、Claude Code、Gemini CLI 等，进程当前目录跟着用户项目走）：固定写 `.`，
  你启动 MCP 时的当前目录就是后续所有工作的工作区——先 `cd` 到用户项目目录再启动，不要在错误目录拉起宿主。
- **桌面宿主**（Qoder/灵码系 IDE 实测当前目录不跟项目走：`.` 会落到安装目录或起始工作区，
  项目级配置文件也不被读取）：写用户项目的**绝对路径**；换项目时必须同步改这个值并
  **完全退出重开宿主**（重连或 reload 不会重启进程）。

### Codex / ChatGPT 桌面版

写入当前工作区 `.codex/config.toml`，保留文件里其它内容；已存在同名 `[mcp_servers.lingbuilder_desktop]`
时先报告冲突、取得用户确认再替换，且只删除 LingBuilder 托管段。

```toml
# lingbuilder:managed-block:begin
[mcp_servers.lingbuilder_desktop]
command = "<IDE>\\LingBuilder.exe"
args = ["<IDE>\\resources\\app.asar\\dist\\cli.cjs", "ai-server", "--workspace", ".", "--permission", "preview", "--mcp", "--stdio-only"]
env = { ELECTRON_RUN_AS_NODE = "1" }
enabled = true
required = false
default_tools_approval_mode = "writes"
# lingbuilder:managed-block:end
```

### Claude Code

写入当前工作区 `.mcp.json`（项目级），不要把 Token 或配置写进用户全局文件。

```json
{
  "mcpServers": {
    "lingbuilder": {
      "command": "<IDE>\\LingBuilder.exe",
      "args": [
        "<IDE>\\resources\\app.asar\\dist\\cli.cjs",
        "ai-server",
        "--workspace",
        ".",
        "--permission",
        "preview",
        "--mcp",
        "--stdio-only"
      ],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

### Gemini CLI

写入当前工作区 `.gemini/settings.json`，字段形状同上：`command` 指主程序 exe，
`args` 与上列完全一致，`env` 只放 `ELECTRON_RUN_AS_NODE`。

### 其它支持 stdio MCP 的客户端

用同一组 `command` / `args` / `env`。参数集合不得增删改序；要换权限只改 `--permission` 一个值，
要换工作区只改 `--workspace` 一个值。

### 推荐：IDE 正在运行时优先用 HTTP 形态（工作区永远跟 IDE）

stdio 的工作区由启动参数决定，而 IDE 受管 Bridge 的工作区永远等于 IDE 当前打开的工作区，
用户在 IDE 里切换项目后自动跟手，没有目录错位问题。因此只要用户此刻开着 LingBuilder，
优先请用户在「帮助(H) → AI Bridge 连接中心」点**复制连接配置**，把那段 JSON 原样写进你的 MCP 配置
（Streamable HTTP 形态：`type` 为 `http`、`url` 为 `http://127.0.0.1:<端口>/api/ai-bridge/mcp`、
`headers.Authorization` 为 `Bearer <本机Token>`，端口与 Token 都以复制到的配置为准）。
写之前向用户复述要写入的路径；IDE 没在运行时该形态连接失败，此时再退回上面的 stdio 形态。

## 第 2 步：确认连通，并先确认工作区

重连或重启你的 MCP 会话后列工具，应当恰好看到 26 个 `lingbuilder.*` 工具，其中必有：
`lingbuilder.project.templates`、`lingbuilder.project.create`、`lingbuilder.edit.propose`、
`lingbuilder.edit.apply`、`lingbuilder.lingcpp.diagnostics`、`lingbuilder.build.run`、
`lingbuilder.run.wait`、`lingbuilder.run.log`、`lingbuilder.build.stop`、`lingbuilder.module.info`、
`lingbuilder.workspace.open`（为指定工作区另开独立 IDE 窗口，绝不关闭现有进程）。

然后**第一时间调一次 `lingbuilder.workspace.list`**：返回数组首项是 `type="workspace"` 的合成根条目，
其 `workspaceRoot` 字段是当前 Bridge 工作区根绝对路径。拿它与用户项目目录比对，一致才开始干活；
不一致就停止，按你在第 1 步写入的 `--workspace` 值分型处置，不要在错误工作区里继续生成任何提案：

- 写的是 `.`：宿主进程当前目录不是项目目录——终端型宿主先 `cd` 到项目目录再重启 MCP 宿主；
  桌面宿主的当前目录不可信，回到第 1 步改用户级配置为项目绝对路径。
- 写的是某个绝对路径：那是写死的旧项目路径——改成当前项目绝对路径。
- 桌面宿主必须**完全退出并重开**（发重连/reload 消息不会重启进程）；改完再调一次
  `lingbuilder.workspace.list` 复核 `workspaceRoot`，一致后才继续。
- 用户同意时，可先调 `lingbuilder.workspace.open`（传正确工作区绝对路径，preview 权限需 `approved=true`）
  为其另开一个独立 IDE 窗口作为过渡——它只开新窗口、不动任何现有进程；但宿主配置仍要按上面修法
  改好并完全重启，才能在正确工作区里继续编辑。

拿不到工具清单时先检查：exe 路径、`ELECTRON_RUN_AS_NODE` 是否生效、`cli.cjs` 是否在 asar 内该路径、
你的客户端是否真的重启了 MCP 宿主。不要用 HTTP 端口去猜——stdio 模式没有端口。

## 第 3 步：按这个顺序做窗口应用

1. `project.templates` 看模板；`hello-window` 起步最稳，`sqlite-crud-window` 是「表单 + 列表 + 增删改查」完整起点，
   `new-emoji-fbro-browser-shell` 是 new_emoji 浏览器外壳（收费模块 + 需要 x64，见第 0.5 步）。
2. `project.create`：先不带 `approved` 拿预览，用户确认后再带 `approved=true` 落盘；记住返回的 `project.id`，
   窗口项目还会返回 `designerProject`。新建项目默认落在 `src/<id>`、`config/<id>`，与默认项目嵌套是常态。
   注意：MCP 的 `project.create` 会做收费模块权益门禁（启用收费模块时必须有第 0.5 步的本机授权），
   而 CLI 的 `lingbuilder project build/run` 路径**不挂**该门禁——两条入口权限不一致是产品现状，
   遇到「创建被拒但构建放行」不要当成自己的配置错误。
3. 改代码用 `edit.propose` → `edit.apply`。`files[]` 三选一：优先 `updatedLines`（按行数组，换行不必转义）
   或 `edits`（行级增量），只有小文件才用 `updatedSource`。`workspaceFiles` 可以省略，服务端自己读盘。
   项目启用的收费模块缺本机授权时 `edit.propose` 照常创建提案，响应带 `moduleAuthorization`：先把其中的
   原因与处置转告用户，接下来的 `edit.apply` 与 `build.run` 会被硬拦。
4. 改窗口布局必须在同一个提案里传 `updatedDesignerProject`（完整设计器模型对象）。
   **只写 `.lcpp` 不会产生界面**：画布空白、exe 里没有控件，就是因为控件从未进入设计器模型。
5. 每轮改完跑 `lingcpp.diagnostics`（传 `projectId` 即可）。它的 `designerInventory` 是组件表唯一权威入口，
   `codeOrganization` 给拆分处方；出现 `lingcpp-designer-controls-empty` 就是零控件，先补控件再构建。
6. 构建运行用 `build.run`，只传 `projectId` + `run`，不要重发整份模型。`preview` 权限下写盘与构建必须显式
   `approved=true`，一次调用只做一次批准，不要把 `approved` 常开。
7. 运行观测：`run.wait` 等退出拿退出码，`run.log` 读输出，`build.stop` 停掉本 Bridge 启动的进程。
   图形界面程序按 `run.wait` 会超时返回 `running=true`，属正常，别当失败。
8. **禁止绕过红线**：LingBuilder 工具因收费模块门禁或权限模式被拒绝后，禁止自行改道去达成同一件事——
   不要改用你自带的文件工具去写 `.lcpp`、`window-designer.json`、`project-modules.json`、`solution.json`，
   也不要未经用户确认就把项目已依赖的收费控件换成别的控件；把报错里的「原因」与「处置」告诉用户，停下等用户决定。
   唯一例外：用户明确要求 Bridge 保持只读、并明确同意由你直接改文件，这时才可直接写盘，且写完必须跑
   `lingcpp.diagnostics` 复核。

模块相关的查法：`modules.list` 只给摘要；某个模块的完整命令签名、参数说明、公开常量、设计器控件表、
真实调用示例和界面配方，全部用 `module.info`（`query` 过滤，`control` 取单控件契约——唯一命中时会内联
组件卡正文与人工红线，`example` 取配方正文）。不要把整表命令清单塞进上下文。

## 第 4 步：中文源码红线

`.lcpp` 是中文源码，运行前先确定性生成真实 C++。以下语法没有例外：

- 控件引用参数写**裸控件名，不带引号**：`控件_设置文本(操作结果, "完成")`。写成 `"操作结果"` 会被诊断拦下。
- 事件、回调、完成等处理器参数必须 `&处理器名`，前缀 `&` 不可省，也不要用引号包住。
- 模块公开常量与项目常量用 `#常量名` 引用（裸名不带引号）。
- 行首 `@` 是内嵌 C++ 行；多行文本块用 `变量 = """` 开始、单独一行 `"""` 结束。
- 独立一行的 `结束` 是块结束标记，不是退出命令；要退出窗口或程序写 `结束()`。
  生成独立演示窗口时不要把 `结束()` 当收尾，否则表现为启动后闪退。
- 不认识的中文命令一律先查 `module.info`，**禁止编造命令名或参数顺序**；模块未启用就按诊断提示启用，
  不要改成"等价写法"绕门禁。
- 高频刷新界面不属于工作线程：界面更新排到界面线程，工作线程只推进计数或进度，禁止逐条刷 UI。

## 第 5 步：交付口径

- 任何写入与构建都限定在当前工作区内；改前给预览、改后可撤销，不静默批量改写。
- 报告改动时给：改了哪些文件、提案 ID、构建产物 exe 路径、运行退出码或 `run.log` 摘要。
- 生成结果必须可阅读、可复制、可迁移：用户要能把导出的 C++ / Visual Studio 工程拿出去编译运行。
- 构建失败时把中文日志原样带给用户，再给修法，不要只说"编译失败"。
- **接入过程会产生这些工作区文件，它们是项目工件，不是垃圾，收尾时不要清理**：
  `.lingbuilder/solution.json`（解决方案与项目登记）、`.lingbuilder/build-configuration.json`（构建配置）、
  `.lingbuilder/project-modules.json`（默认项目启用模块）、`.lingbuilder/modules/<moduleId>/`（已安装模块）、
  `.lingbuilder/projects/<projectId>/window-designer.json`（设计器模型）、`src/<id>` 与 `config/<id>`（项目源码）。
  你的客户端配置文件（`.codex/config.toml`、`.mcp.json`、`.gemini/settings.json` 中的 LingBuilder 段）
  是长期接入配置，同样不要删；只有用户明确要求断开时才移除 LingBuilder 托管段。
