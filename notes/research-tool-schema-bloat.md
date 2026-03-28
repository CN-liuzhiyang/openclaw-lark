# Tool Schema Context Bloat — Research Notes

> 记录时间：2026-03-28

## 背景

注册工具时，name + description + parameters schema 全部作为 tool definitions 发给 LLM。schema 部分（TypeBox 序列化为 JSON Schema）是最大的 token 消耗。

## 这个项目的量化数据

- 工具总数：~30 个
- schema 总 JSON 大小：~40,750 chars（≈10,200 tokens）
- description 总大小：~26,000 chars（≈6,500 tokens）
- 当前总 context（每次请求）：~68,250 chars ≈ **17,000 tokens**

**最重的 5 个工具（占 schema 总量 43%）：**

| 工具 | schema JSON | 占比 |
|---|---|---|
| feishu_sheet | ~3,140 chars | 7.7% |
| feishu_calendar_event | ~3,060 chars | 7.5% |
| feishu_drive_file | ~2,970 chars | 7.3% |
| feishu_bitable_app_table_record | ~2,720 chars | 6.7% |
| feishu_im_user_message | ~2,350 chars | 5.8% |

## 方案一：Progressive Schema Disclosure（推荐近期落地）

**原理：** name + description 默认加载，schema 仅在工具被调用时才注入。

**预期收益：**
- schema 部分：40,750 → ~2,100 chars，节省 95%
- 整体 context：68,250 → ~29,600 chars，节省 **~57%**
- token：~17,000 → ~7,400，节省 ~9,600 token
- 同预算可支持工具数量：30 → **100+**

**实现切入点：** `src/tools/helpers.ts:278` 的 `registerTool` wrapper，加 `lazy: true` 选项统一控制。

**机制：**
1. 注册时用 stub schema（仅含 `action: string`）
2. `execute` 检测首次调用（参数不完整）→ 返回完整 schema + 提示重新调用
3. 利用现有所有工具都有 `action` 字段的特性做判断

**代价：** 首次调用多一次 round-trip（仅低频/复杂工具，值得）

## MCP 协议层的同类问题

- `tools/list` 响应强制包含 `inputSchema`，无法只拿 name + description
- 需要在 MCP host 层拦截：剥 schema → LLM 选工具 → 填回 schema → 正式调用
- 本项目的 MCP doc 工具（create/fetch/update）hardcode schema，绕过了 tools/list，反而规避了部分问题
- 协议层改进（`tools/list?includeSchema=false`）社区有讨论，未标准化

## 业内其他方案对比

| 方案 | 核心 | token 节省 | 代价 |
|---|---|---|---|
| **Progressive Disclosure / DCL** | 按需加载 schema | ~57% | 首次调用多一轮 |
| **RAG-MCP** | embedding 召回相关工具，只注入命中 schema | >50% | 需向量库，多一次检索 |
| **Code Mode** | 3 个元工具，LLM 写代码调用 | ~85% | 需沙箱环境 |
| **Tool Groups** | 按工作流分组，只注册当前组 | 按场景 | 需分组配置 |
| **平台硬截断** | Cursor 限 40，Copilot 限 128 | 依工具数量 | 治标不治本 |

## Code Mode 详细数据（参考）

来源：Cloudflare 提出（2025），Anthropic/Goose 跟进，Goose v1.17（2025-12）正式发布。

| 指标 | 传统 tool calling | Code Mode |
|---|---|---|
| 初始 context token | ~55k–134k | ~2k |
| token 节省 | baseline | **~85%** |
| 工具选择准确率（Opus 4） | 49% | **74%** |
| 每任务成本（Goose 测） | 更高 | **$0.101/task** |
| 任务耗时 | 更快 | 更慢（代码生成开销） |

额外收益：中间结果不进 LLM context（隐私保护）；batching 减少 round-trip。

**对本项目适配性：** openclaw 目前无沙箱执行环境，中长期方向；近期优先 progressive disclosure。

## 参考链接

- [RAG-MCP 论文](https://arxiv.org/html/2505.03275v1)
- [Code Mode - Cloudflare](https://blog.cloudflare.com/code-mode/)
- [Code execution with MCP - Anthropic](https://www.anthropic.com/engineering/code-execution-with-mcp)
- [Goose Code Mode](https://block.github.io/goose/blog/2025/12/21/code-mode-doesnt-replace-mcp/)
- [Dynamic Context Loading](https://cefboud.com/posts/dynamic-context-loading-llm-mcp/)