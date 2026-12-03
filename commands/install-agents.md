---
description: Install the ds-fast subagent definitions into the user or project scope, optionally replacing the built-in general-purpose and Explore agents.
argument-hint: "[user|project] [replace|side-by-side]"
---

安装本插件自带的两个子智能体定义。

用户传入的参数：`$ARGUMENTS`（第一个词是 scope，第二个词是命名方式，都可能是空的）

## 第 1 步：确定 scope

- `project`（或 `项目`、`local`）→ 目标目录是**当前工作目录**下的 `.zcode/agents/`。
- `user`（或 `全局`、`global`）→ 目标目录是 `~/.zcode/agents/`。
- 为空或无法判断 → 用 AskUserQuestion 问一次，两个选项写清取舍：用户级全局生效；项目级只影响
  当前仓库但换项目要重装。

## 第 2 步：确定命名方式（这一步决定能不能替换内置 agent）

ZCode 内置两个子智能体：`general-purpose` 和 `Explore`。引擎合并 agent 定义时，先放内置的，
再按**名字**逐个覆盖（`JIe()` 里 `for (a of profiles) map.set(a.name, a)`）。所以只要用户级或
项目级有一个**同名**的 agent 文件，内置那个就被替换掉——主对话调用 Agent 不传 `subagent_type`
时默认落到 `general-purpose`，也就落到了你的版本。

两种命名方式：

| 方式 | 文件名 / `name` 字段 | 效果 |
|---|---|---|
| **replace**（替换内置） | `general-purpose.md`、`Explore.md` | 内置被替换。默认委派直接走你的契约 |
| **side-by-side**（并存） | `general-purpose-ds-fast.md`、`Explore-ds-fast.md` | 内置保留，你的版本是额外选项，调用时需显式指定 |

`Explore` 是**大小写敏感**的保留名，必须写成大写开头的 `Explore`。

参数里第二个词如果是 `replace`（或 `替换`、`覆盖`）就走 replace；如果是 `side-by-side`
（或 `并存`、`保留`）就走 side-by-side。**为空时不要猜**——用 AskUserQuestion 问一次，
把上面的取舍讲清楚，并说明 replace 是可逆的（删掉同名文件、`/reload` 就恢复内置）。

replace 模式下文件名的映射：

```
agent-templates/general-purpose-ds-fast.md  ->  general-purpose.md
agent-templates/explore-ds-fast.md          ->  Explore.md
```

## 源文件位置

`${CLAUDE_PLUGIN_ROOT}/agent-templates/`

> 该目录叫 `agent-templates` 而不是 `agents`，是有意为之：`agents/` 是 ZCode 的约定目录，
> 放在那里会自动加载成 `ds-fast-preset:general-purpose-ds-fast` 这类带前缀的 agent，与本命令
> 安装的版本重复。用模板目录让安装完全由本命令显式控制。

## 第 3 步：检查冲突，然后复制

先检查目标位置已有的同名文件。把 `<TARGET_DIR>` 换成上一步的绝对路径，`<NAMES>` 换成上一步
确定的那两个目标文件名：

```bash
for f in <NAMES>; do
  [ -e "<TARGET_DIR>/$f" ] && echo "EXISTS $f" || echo "MISSING $f"
done
```

- 全是 `MISSING` → 直接复制。
- 任一行 `EXISTS` → **停下来问用户**是否覆盖。用户可能改过 `model:` 或 `thoughtLevel:`。
  得到确认后再复制，并在报告里点明覆盖了哪些。

复制（把 `<SRC> <DST>` 换成上面对应关系，可以一次 cp 多个）：

```bash
mkdir -p "<TARGET_DIR>" \
  && cp "${CLAUDE_PLUGIN_ROOT}/agent-templates/general-purpose-ds-fast.md" "<TARGET_DIR>/<DST1>" \
  && cp "${CLAUDE_PLUGIN_ROOT}/agent-templates/explore-ds-fast.md" "<TARGET_DIR>/<DST2>" \
  && ls -l "<TARGET_DIR>"
```

**replace 模式必须同时改 frontmatter 的 `name` 字段**，否则文件名和 name 不一致，引擎按 name
注册，覆盖会失败。复制后立即用 Edit 或 sed 把两个文件的 `name:` 改成目标名：

```bash
sed -i 's/^name: "general-purpose-ds-fast"/name: "general-purpose"/' "<TARGET_DIR>/general-purpose.md"
sed -i 's/^name: "Explore-ds-fast"/name: "Explore"/' "<TARGET_DIR>/Explore.md"
grep '^name:' "<TARGET_DIR>/general-purpose.md" "<TARGET_DIR>/Explore.md"
```

最后一行 `grep` 的结果必须与文件名一致，不一致就停下来说明问题，不要报告成功。

## 第 4 步：可选，绑定固定模型和档位

模板里没有 `model:`，所以装出来的 agent **继承主会话的模型和档位**。引擎解析 frontmatter 时
`thoughtLevel` 是跟 `model` 绑定解析的（`gie()` 第一行就是「没 model 就返回」），所以只有
`thoughtLevel` 而没有 `model` 是无效配置。

如果用户想固定模型，问一句要不要绑。要绑就在 frontmatter 里补两行，`providerId/modelId` 用
用户给的，档位默认 `max`：

```bash
# 把 <PROVIDER>/<MODEL> 换成实际值；providerId 与 modelId 之间用一个斜杠
sed -i '/^color:/a model: <PROVIDER>/<MODEL>\nthoughtLevel: max' "<TARGET_DIR>/general-purpose.md"
sed -i '/^color:/a model: <PROVIDER>/<MODEL>\nthoughtLevel: max' "<TARGET_DIR>/Explore.md"
grep -E '^(name|model|thoughtLevel):' "<TARGET_DIR>/general-purpose.md" "<TARGET_DIR>/Explore.md"
```

三个 `name` / `model` / `thoughtLevel` 都要出现在 grep 结果里。缺 `model` 就说明插入失败，
不要报告成功。

**不要凭猜测填 providerId。** 如果用户没说，可以从他们当前会话的模型读（会话配置里的
`providerId` + `modelId`），或者直接问。填错会导致子智能体启动时报
`Cannot start subagent: selection-missing`。

一个已经踩过的坑：用同名文件覆盖内置 agent 后，那个 profile 的 `source` 是 `user` 而不是
`built-in`，因此引擎内置的「主会话是 GLM-5.3/5.4 时子智能体降级到 GLM-5.3-Flash」这条规则
**不会**再作用到它。这是覆盖带来的副作用，值得在报告里提一句——用户可能正是想避免这个降级。

## 报告

用中文报告，必须包含：

- 实际写入的目录绝对路径
- 命名方式：replace 还是 side-by-side
- 写入了哪几个文件、各多少字节、各自 `name:` 的值
- 是否绑定了固定模型；绑定了就写明 `model:` 和 `thoughtLevel:` 的实际值，没绑就写明「继承主会话」
- **replace 模式要说明效果**：内置 `general-purpose` / `Explore` 已被替换，主对话调用 Agent
  时默认落到的就是这套契约。恢复方式是删掉这两个文件再 `/reload`
- **side-by-side 模式要说明效果**：内置保留，这两个是额外选项，调用时要显式传
  `subagent_type`
- **提醒执行 `/reload`**

不要只报告「安装完成」，要给出上面每一项的具体值。
