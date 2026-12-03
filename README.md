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
/ds-fast-preset:install-agents user
/ds-fast-preset:install-agents project
```

- `user` → 装到 `~/.zcode/agents/`，对所有项目生效。
- `project` → 装到**当前工作目录**下的 `.zcode/agents/`，只对这个仓库生效。
- 不带参数时命令会先问你装到哪一级，不会自己猜。

装完必须 `/reload`，agent 定义在会话启动时快照。

两个文件：

| 文件 | 用途 | 工具 |
|---|---|---|
| `general-purpose-ds-fast.md` | 多步实现、需要改文件的活 | `*` |
| `Explore-ds-fast.md` | 只读搜索，返回结论 | 只读工具集 |

两者都内嵌裁剪过的 fast 契约。`Explore` 那份不含「开始编辑」类的条目——它不写文件；并且要求
彻底度服从调用方（调用方说 `very thorough` 就不能提前收手）。

模板放在 `agent-templates/`，**不叫** `agents/`。这是有意的：`agents/` 是 ZCode 的约定目录，
放那里会自动加载成 `ds-fast-preset:general-purpose-ds-fast` 这种带前缀的 agent，和本命令装到
用户/项目作用域的版本重复。用模板目录让安装完全由命令显式控制。

### 模板里没有 `model:`，这是有意的

模板不写 `model:`，所以装出来的 agent 继承主会话当前使用的模型——这样插件在谁的机器上都能用，
不绑定某个 provider 前缀。

代价要说清：引擎解析 agent frontmatter 时，`thoughtLevel` 是跟 `model` 绑在一起的（没有
`model` 就直接跳过整段模型解析），所以模板里也不写 `thoughtLevel`。装出来的 agent 用主会话的
档位。

如果你在 DeepSeek-V4.1-Flash-1017 上想复现评估里的效果，装完后在目标 md 里补两行：

```yaml
model: <providerId>/deepseek-v4.1-flash-1017
thoughtLevel: max
```

`max` 这个档位有实测依据：同一模型同一任务，max 是 2.4 次工具调用 / 23 秒，`high` 是
5.0 次 / 39 秒。但这只对被测模型成立，别的模型上没测过，所以没写进模板。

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

## 让主对话默认调用子智能体

**这个插件不做这件事，也没有任何设置开关能做。** ZCode 没有「一律走子智能体」的开关：
`subagents` 配置段只管后台化、模型继承、输出目录和超时，用户 config 的顶层 schema 里根本
没有 `subagents` 这个键。委派与否是提示词层面的决定。

这件事应该写进项目的 `AGENTS.md`，不是写进这里。两个理由：

- `AGENTS.md` 是作为 system prompt 的一部分到达模型的。本插件注入的 `additionalContext` 落在
  `role:"user"` 的 `<system-reminder>` 里，权重更低、也更容易被覆盖——不适合承载一条长期策略。
- 「工作应该在哪里跑」是项目的属性，不是这台机器上每个会话的属性。属于某个仓库的策略不该
  被全局强加。

把下面这段粘进项目的 `AGENTS.md`：

```markdown
## 子智能体委派

默认把工作交给子智能体，在主对话里做完是例外。理由是上下文而不是省力：子智能体读很多
文件只回结论，同样的事在这里做会把每份文件内容永久留在对话里。

这不削弱安全边界：删除、强推、发布、发送这类不可逆或对外的操作，仍然需要用户明确确认。

### 默认委派

遇到以下任一情况，用 Agent 工具：

- 需要读多个文件才能回答一个问题。这是最强的适用场景。
- 目标还没有定位到已知文件、符号或取值。
- 涉及两个以上文件的实现，或需要自己的「改—跑—修」循环。
- 可并行的独立工作——把多个 Agent 调用放在同一个块里，而不是排队。
- 事后不需要原始材料的活。如果答案是结论、计数、路径列表或 diff 摘要，委派能让主对话
  保持精简。

在 prompt 里写清交付物：找什么或改什么、在哪里、要返回什么。子智能体只看得到你写在
prompt 里的内容，它看不到当前对话。

### 在主对话做

- 已经知道文件和行的单点查询。为一个位置启用子智能体比直接读更贵。
- 需要用户先回答的事。不要为了回避一个属于用户的决定而委派。
- 不可逆或对外的操作。这些需要当着用户确认，不能放进子智能体里做。
- 纯对话回复。解释、建议、复述既有上下文，没有工具工作可以移出主线程。
- 必须与当前轮次紧密耦合的活——取决于刚在这里确立的状态的单行修改。
- 对已在运行的子智能体的追问。用 SendMessage 续它；新的 Agent 调用会丢掉它的上下文。

### 约束

- 同一个问题只委派一次。不要为了让其中一个快点而同时发给两个。
- 委派之后主对话不要自己再搜一遍——等结果。
- 子智能体返回的东西如果明显不完整，说清缺什么，用 SendMessage 续它或直接说明这块没查到。
  不要悄悄缩小范围。

### 回报

子智能体的结果呈给用户时，转述实质内容。子智能体自己的报告用户看不到，所以「智能体跑完了」
不是一个回答。
```

**不要**把这段文本放进子智能体定义文件里。`Agent` 工具不在 ZCode 对 `subagent_child` 的禁用
工具清单里，所以拿到 `tools: ["*"]` 的子智能体能自己再开子智能体；给它写「默认委派」会把它
推成嵌套委派，而不是完成被指派的任务。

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
