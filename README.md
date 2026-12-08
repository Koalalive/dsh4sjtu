# dsh4sjtu

把 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（`dsh`）接到
**上海交通大学「致远一号」模型网关**，并把每次任务的**模型请求数压到最低** ——
针对 `20 次/分钟` 的配额设计。

不是 fork，是一层配置 + 一个小 MCP 服务。升级 dsh 不会冲突。

## 解决什么

| 问题 | 做法 |
|---|---|
| 网关只允许 `deepseek-chat` / `deepseek-reasoner` / `qwen`，dsh 默认的 `deepseek-flash` 直接被拒 | `llm-deepseek` 适配器写死 `api.deepseek.com`，禁掉它，改用 `llm-pi-ai` 手写一条 `sjtu` 路由 |
| 每分钟只有 20 次请求 | PTC 代码模式合并多步工具调用；关掉会话标题的 LLM 调用；关遥测；砍掉 subagent/workflow |
| Windows 上每次调 `bash` 都命中 `system32\bash.exe`（WSL 启动器），白烧 3 轮 | win32 上禁用 `tool-bash`，只用 `tool-pwsh` |
| 自带 web search 后端是 DeepSeek 自家 API，交大 key 用不了 | 附带 `mcp-search.js`：零依赖 MCP 服务，走 Bing RSS |
| 官方 web fetch 的 UA 是 `deepseek-harness/...`，DuckDuckGo 直接重置连接 | 设成浏览器 UA |
| 被 429 后默认 500ms 重试，正好二次撞墙 | `retryPolicy` 起步 5 秒，指数退避到 60 秒 |

## 实测数据

同一任务（`echo t1`），headless 模式：

| | 工具轮次 | 模型请求 |
|---|---|---|
| 魔改前 | 4（3 轮在 WSL 探测上） | ~5 |
| 魔改后 | 1 | 2 |

信息检索实测（CLI）：给定问题不给定 URL → 自己搜索 → 打开结果页 → 答出
`deepseek-ai/deepseek-harness` 的 star 数与 URL。

## 用法

```powershell
$env:DSH_API_KEY = 'sk-your-sjtu-key'
.\dsh.ps1 web                 # 交互式，浏览器开 127.0.0.1:3080
.\dsh.ps1 headless "任务"      # 一次性，stdout 出结果
.\dsh.ps1 headless --json "任务"   # 数请求数用
```

首次需要 `mkdir $env:USERPROFILE\dsh-home`（dsh 会自己建）。

## 必须自己改的一处

`overlay.patch.yml` 第 10 节里 MCP 服务的绝对路径：

```yaml
args: ['C:\Users\29698\dsh-mcp-search.js']
```

改成你放 `mcp-search.js` 的实际路径。

## 依赖的环境

- Node.js ≥ 24.9（用到 `NODE_USE_ENV_PROXY`）
- 一个本地 HTTP 代理（默认 `127.0.0.1:7890`）—— 仅用于被墙站点
- **校园网或 VPN**：`models.sjtu.edu.cn` 只对校内开放

`NO_PROXY` 必须包含 `models.sjtu.edu.cn` 和 `github.com`：交大网关走代理会失败，
而 mihomo 等客户端的规则常把 github 分到死路径。

## 相对原版 dsh，这套配置**不具备**的功能

- ❌ 原生 `web_search` 工具（换成 MCP 的 `search`，只有标题+URL，没有摘要）
- ❌ subagent / agent-team / workflow（每个都有自己的循环，按次计费不划算）
- ❌ plan mode / goal / jobs / schedule
- ❌ 插件市场与插件管理工具
- ❌ DeepSeek 官方的会话搜索、遥测面板
- ⚠️ 需要 `danger-full-access` 才能跑 `read_image` / 文件读取（headless 无人应答审批）
- ⚠️ Web search 只在 web profile 挂载：MCP 的 stdio 探测没有超时预算，会把 headless 的启动挂住

## 已验证的能力（实测，非推测）

| 能力 | 状态 | 证据 |
|---|---|---|
| `deepseek-chat` tool_calls | ✅ | `finish_reason: tool_calls` |
| `deepseek-reasoner` tool_calls | ✅ | 1 轮 pwsh 调用 + thinking 事件 + 正确输出 |
| `qwen` 读图 | ✅ | 生成的图里写了 `dsh4sjtu 2026`，模型原样答出 |
| Web 检索 | ✅ | 无 URL 提问 → 搜索 → 抓页 → 答出 star 数与链接 |
| `sjtu-full` preset | ✅ | plan / goal / jobs / schedule / subagent / 插件管理 全部可挂，默认不启用 |

### 图像的关键点

模型条目必须声明多模态，否则 harness 会丢掉图片、模型反复调 `read_image`（表现为"卡死"）：

```yaml
          - id: qwen
            contextWindow: 262144
            input: [text, image]
```

## License

MIT
