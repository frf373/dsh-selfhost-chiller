# dsh-selfhost-chiller — 自部署冷静器

> **它解决的问题**：在掏出几千块买本地推理硬件之前，先把「这台机器到底替你省了多少钱、多久回本」算清楚。
> 算完你通常会冷静下来 —— 这就是名字的由来（`chiller` = 工业冷水机组，把温度降下来）。

**当前状态：骨架（`0.0.1`）**。只保证装得上、加载不炸、有活口可探。业务逻辑与面板 UI 留待后续会话。

---

## 它要做什么（完整目标）

1. **枚举全部会话** —— 跨 `cwd`、跨子代理，把 DSH 里有过的会话都盘出来；
2. **每个会话的时间与速度** —— 起止时刻、轮数、LLM 耗时、工具耗时、TTFT、解码 tok/s；
3. **自部署运行时长** —— 这台机器实际上被这些会话用掉了多少小时（不是「开机多久」，是「真干活多久」）；
4. **回本周期提示** —— 硬件投入 ÷ 月省下的 API 费 = 回本月数，配一句促冷话术。

## 名字由来

| 层 | 含义 |
|---|---|
| `selfhost` | 自部署（self-hosting）；定语形态 `self-hosted` |
| `chiller` | 工业冷水机组 —— 功能就是制冷。插件做的事：算出真实账，把你想买硬件的热度降下来 |
| 中文名 | **自部署冷静器**（刻意用「冷静」不用「冷却」，锁死「对自部署这件事制冷」而非「给自部署设备制冷」） |

## 约定

| 项 | 值 |
|---|---|
| 包名 | `dsh-selfhost-chiller` |
| 插件 ID（cordis） | `selfhost-chiller` |
| 路由前缀 | `/selfhost-chiller` |
| 数据来源 | 宿主 API 优先（`ctx.sessionQuery` / `ctx.tokenMeter` / `sessionStats` 投影），不自己解压 zstd |
| 安装 | `node install.mjs`（file: tarball + pnpm 托管） |
| 暴露形态 | 暂定侧栏面板（`sidebar.panellist` 或 better-sidebar `registerTab`），未定 |

## 目录结构

```
dsh-selfhost-chiller/
├── package.json          # 包清单（含 dsh.bundle/client 字段）
├── cordis.patch.yml      # bundle patch：id=selfhost-chiller
├── lib/
│   ├── index.js          # Host 半侧（CJS，零构建手写）
│   └── client.js         # Client 半侧（__ModuleLoader__ 形状，骨架期空实现）
├── install.mjs           # 一键安装（幂等，不杀 DSH）
├── HANDOFF.md            # 交接文档（新会话从这里读）
└── README.md
```

## 验证（骨架期）

```bash
node install.mjs                    # 装到 ~/.dsh/profiles/desktop
# 手动重启 DSH Desktop（刷新浏览器不够，主进程要重载插件）
# 然后打诊断路由（注意：外部 curl 一律 403，要从面板 iframe 或 CDP 里打）
# GET http://127.0.0.1:<port>/selfhost-chiller/ping
```

预期返回 `{ok:true, plugin:"selfhost-chiller", skeleton:true, applyCount:1, ...}`。

## 与既有插件的关系

| 插件 | 关系 |
|---|---|
| `dsh-cost-meter` | **互补不重复**：它算「花了多少 API 钱」；本插件算「自己部署要多久回本」。它的账本（`~/.dsh/storages/cost-meter/ledger.json`）可直接作为「省下的 API 费」数据源 |
| `dsh-pulse` / `dsh-tps` / `dsh-speed-gauge` | 它们做 per-session 用量与速度展示；本插件消费同类数据但输出的是**跨会话的回本结论** |
| 市场 `usage` 分类（227 条） | **不建议归入**，会被 token 用量插件淹没。归类留待新会话 |

## 纪律（承 `pet-probe/`）

- 所有操作逐级 try/catch，错误只记内存数组并暴露在 ping 的 `errors` 字段，**绝不向宿主抛异常**；
- 卸载时清掉全部定时器；
- 不重启、不杀 DSH 进程，装完由人手动重启。
