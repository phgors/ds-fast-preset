# ds-fast-preset

ZCode 插件。会话启动时通过 SessionStart hook 注入一份「快速执行」行为契约，只在会话模型命中
配置规则时生效。目前只对 DeepSeek-V4.1-Flash-1017 生效，其它模型不受影响。

26 次运行、3 个模型的实测结果：DeepSeek 工具调用从 12.0 降到 2.4（−80%），GLM-5.3-Flash
从 2.0 降到 1.5（−25%）。GLM-5.4 那一组数据作废——实验目录在运行途中被一次无关的清理删掉，
其中一个 agent 花了 53 次工具调用反复重建文件。详见 `eval/results.jsonl` 和评估报告。

## 安装

**从 GitHub 安装：**

1. **插件市场 → 添加 → 添加插件市场**，粘贴 `phgors/ds-fast-preset`。
2. 打开 **个人 → ds-fast-preset → DeepSeek 快速执行契约 → 安装**。
3. 装完执行 `/ds-fast-preset:install-agents user`（或 `project`）安装配套子智能体，见下一节。
4. 新开一个会话。hook 在会话启动时解析，不会热重载。

**从本地源码安装：** 把本仓库根目录（含 `marketplace.json` 的那一级）粘贴进"添加插件市场"。

安装后 ZCode 会把插件复制到 `~/.zcode/cli/plugins/cache/ds-fast-preset/ds-fast-preset/<version>/`，
运行的是**那份副本**。改源码目录里的文件不会生效，需要刷新市场后在插件详情里点**更新**。
`version` 要在 `.zcode-plugin/plugin.json` 和 `marketplace.json` 里一起改，否则不会提示更新。

卸载走 **设置 → 插件**。删掉插件就是干净的回收方式，不需要改配置。
已通过命令装到 `~/.zcode/agents/` 的 agent 文件不会自动删除，需要手动清理。

## 安装子智能体

插件本身**不会**自动注册子智能体。要装就执行：

```
/ds-fast-preset:install-agents user replace
/ds-fast-preset:install-agents project replace
```

两个参数：第一个是 scope，第二个是命名方式。任一为空时命令会问你，不会自己猜。

**scope**

- `user` → 装到 `~/.zcode/agents/`，对所有项目生效。
- `project` → 装到**当前工作目录**下的 `.zcode/agents/`，只对这个仓库生效。

**命名方式**

- `replace` → 文件名和 `name` 都是 `general-purpose.md` / `Explore.md`，**替换内置 agent**。
  主对话委派时不传 `subagent_type`，落到的就是这套契约。详见「替换内置子智能体」。
- `side-by-side` → 用 `general-purpose-ds-fast.md` / `Explore-ds-fast.md`，内置保留，
  这两个是额外选项，调用时要显式指定。
- 不指定时默认 `side-by-side`——替换内置是有影响的动作，不该默认发生。

装完必须 `/reload`，agent 定义在会话启动时快照。

两个模板：

| 模板 | 用途 | 工具 |
|---|---|---|
| `general-purpose-ds-fast.md` | 多步实现、需要改文件的活 | `*` |
| `explore-ds-fast.md` | 只读搜索，返回结论 | 只读工具集 |

两者都内嵌裁剪过的 fast 契约。`Explore` 那份不含「开始编辑」类的条目——它不写文件；并且要求
彻底度服从调用方（调用方说 `very thorough` 就不能提前收手）。

模板放在 `agent-templates/`，**不叫** `agents/`。这是有意的：`agents/` 是 ZCode 的约定目录，
放那里会自动加载成 `ds-fast-preset:general-purpose-ds-fast` 这种带前缀的 agent，和本命令装到
用户/项目作用域的版本重复。用模板目录让安装完全由命令显式控制。

### 模板里没有 `model:`，安装时可选绑定

模板不写 `model:`，所以装出来的 agent 继承主会话当前模型——这样插件在谁的机器上都能用，
不绑定某个 provider 前缀。

代价要说清：引擎解析 frontmatter 时 `thoughtLevel` 是跟 `model` 绑定解析的（`gie()` 第一行
「没 model 就返回」），所以只有 `thoughtLevel` 而没有 `model` 是无效配置。模板因此两个都没写。

要固定模型，安装命令的第 4 步会问你要不要绑。绑的话在 frontmatter 里补两行：

```yaml
model: <providerId>/<modelId>
thoughtLevel: max
```

`max` 的依据只在被测模型上成立（同一任务：max 是 2.4 次工具调用 / 23 秒，`high` 是
5.0 次 / 39 秒），别处没测过，所以没写进模板。

### 覆盖内置之后，模型的解析路径变了

这一点值得知道，因为它是覆盖的副作用：

| 情况 | `profile.source` | 模型怎么定 |
|---|---|---|
| 内置 agent | `built-in` | 走引擎默认规则，其中一条是「主会话为 GLM-5.3/5.4 时子智能体降级到 GLM-5.3-Flash」 |
| 你的同名覆盖 | `user` 或 `project` | 不走那条规则。有 `model:` 就用它，没有就继承主会话 |

所以覆盖掉内置 `general-purpose` 之后，那条自动降级不再发生。如果你本来就嫌它降级，这是好事；
如果你依赖它省钱，需要自己把 `model:` 写上。判断这一点的代码是 `bci()` 的
`applyDefaultModelRule: profile.source === "built-in" && inheritParentModel !== true`。

## 目录结构

```
.zcode-plugin/plugin.json   manifest（故意不写 hooks 字段：hooks/hooks.json 走约定发现）
hooks/hooks.json            SessionStart → sh hooks/run.sh
hooks/run.sh                找一个 Node 运行时，exec session-contract.js
hooks/session-contract.js   读配置、匹配模型、输出 additionalContext
config.default.json         基线规则与契约登记表
contracts/fast.md           契约正文（1.9KB）
commands/install-agents.md  子智能体安装命令
agent-templates/            子智能体模板（不放 agents/，避免被约定自动加载）
eval/                       产出上述数字的评估工具
```

manifest 故意省略 `hooks` 字段。加载器本来就会按约定查找 `hooks/hooks.json`；再显式声明同一个
文件会让它记一条重复警告并忽略第二份。官方 `design` 插件也是这么接的。

## 配置

`config.default.json` 是基线。要覆盖就往插件数据目录写 `config.json`——插件 id 是
`ds-fast-preset@ds-fast-preset`，对应路径
`~/.zcode/cli/plugins/data/ds-fast-preset@ds-fast-preset/config.json`。
hook 读的是 `CLAUDE_PLUGIN_DATA`，装好后看一眼 `inject.log` 落在哪里即可确认：

```json
{
  "enabled": true,
  "rules": [{ "model": "glm-5\\.3-flash", "contract": "fast" }]
}
```

- `rules` 一旦出现就**整体替换**默认列表。
- `contracts` 按 key 逐个合并。
- `model` 是大小写不敏感的正则，测试对象是 `providerId/modelId`。第一条命中的规则生效，
  所以窄匹配要写在兜底规则前面。
- `enabled: false` 可以关闭注入，不用卸载。

覆盖配置放在数据目录而不是安装缓存里，所以插件升级后不会丢。

## 添加模型

只在测量支持时才给一个模型加规则。建议门槛：基线至少有 8 次工具调用或 60 秒，且在 2–3 次
运行中稳定改善 15% 以上。加一条规则只是一行 JSON，保守列表很便宜；放宽不便宜，因为每个
多出来的模型都要读 1.9KB 上下文，而它未必受益。

## 子智能体

ZCode 的子会话不跑 hook——hook runner 需要 execution port，子会话没有——所以这个插件够不到
子智能体。覆盖靠单独安装的 agent 定义，安装方式见上一节。

两份都是内嵌契约而非从 `contracts/fast.md` 读取，因为子会话不跑 hook，没有别的注入通道。

`Explore` 那份的契约是裁剪版，不是完整四节。`fast.md` 里的「知道第一处改动就开始编辑」「编辑前先
读文件」对它没有意义（它不写文件），照搬只会让它执行不通的动作。并且它的「停止条件」写成了
服从调用方的彻底度要求——否则与基础 prompt 里「按调用方指定的 thoroughness 调整搜索方式」直接
冲突。

## 验证注入是否生效

每次注入都会往插件数据目录的 `inject.log` 追加一行：

```json
{"at":"...","session_id":"...","model":"new-provider-2/deepseek-v4.1-flash-1017","rule":{...},"contract":"fast","bytes":1882}
```

模型不匹配的会话什么都不写。同一个 `session_id` + 同一份契约会跳过一次，所以即使还残留一个
指向同一脚本的配置级 hook，也不会注入两遍。要确认契约真的进了请求体而不只是日志里有记录，
去读 `~/.zcode/cli/db/db.sqlite` 里 `model_usage` 表的请求体，搜 `Fast-execution contract`。

## 关于「让主对话默认委派」

不少人会想在这里加一段「默认用子智能体」的策略。**不建议**，两个原因：

- ZCode 的 system prompt 里已经有委派判据（跨多文件读、可并行的独立工作、通读才能回答的问题）。
  再贴一份更激进的策略去覆盖它，结果是模型为琐碎任务也开子智能体，反而更慢更贵。
- 委派频率是项目的属性。写进某个仓库的 `AGENTS.md` 是合理的；由全局插件强加不是。

如果你真正想要的是「委派发生时用我的契约」，用下面这个机制，它比改提示词直接得多。

## 替换内置子智能体

本插件的安装命令支持把内置的 `general-purpose` / `Explore` 直接替换掉：

```
/ds-fast-preset:install-agents user replace
```

原理：引擎合并 agent 定义时先放内置的，再按 `name` 逐个覆盖。所以只要在用户级或项目级放一个
**同名**的 agent 文件（`general-purpose.md`、`Explore.md`），内置那个就被顶替。主对话调用
Agent 不传 `subagent_type` 时默认落到 `general-purpose`，也就落到了你的版本。

| 模式 | 文件名 | 效果 |
|---|---|---|
| `replace` | `general-purpose.md`、`Explore.md` | 内置被替换，默认委派就走你的契约 |
| `side-by-side` | `general-purpose-ds-fast.md`、`Explore-ds-fast.md` | 内置保留，你的版本是额外选项 |

`Explore` 是大小写敏感的保留名，必须大写开头。

注意保留名限制只作用于**插件** agent（引擎会给它们加 `plugin:` 前缀并跳过保留名）。用户级和
项目级的同名文件走另一条合并路径，可以正常覆盖。

**这一层管的是「委派时用谁」，不是「是否委派」。** 后者仍由模型自己的判断决定。

恢复内置：删掉那两个同名文件，`/reload`。

## 评估工具

- `eval/collect-db.js` —— 从持久的 `model_usage` 表按会话取指标。优先用它，别用 `rollout/`，
  那里只保留最近三个文件。
- `eval/report.js` —— 从 `results.jsonl` 出分组统计。
- `eval/results.jsonl` —— 26 次运行，分组 A/B/C（DeepSeek）、G/H（GLM-5.3-Flash）、
  V/W（GLM-5.4，作废）。
- `eval/task.md` —— 每次运行使用的固定任务文本。

重跑时的注意事项：agent 还在跑的时候，`model_usage` 的行就会出现并持续增长。只在 agent 完全
结束后采集，否则拿到的是残缺数字，下次读又会变。各组要串行跑、用独立目录——并发运行若共享
或删除同一个目录，两边数据都会坏。

## 失败行为

所有错误路径都以 0 退出且不输出内容：没有 Node 运行时、配置读不了、正则非法、契约文件缺失、
stdin 是坏 JSON。hook 条目上的 `onError: "allow"` 保证即使 shell 包装脚本本身出错，会话启动
也不会被卡住。

脚本只设 `process.exitCode`，不调用 `process.exit`：stdout 指向管道时写入是异步的，
提前退出可能在 JSON 尚未 flush 时截断输出，使注入静默失效。
