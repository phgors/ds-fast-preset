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

## 报告

用中文报告，必须包含：

- 实际写入的目录绝对路径
- 命名方式：replace 还是 side-by-side
- 写入了哪几个文件、各多少字节、各自 `name:` 的值
- **replace 模式要说明效果**：内置 `general-purpose` / `Explore` 已被替换，主对话调用 Agent
  时默认落到的就是这套契约。恢复方式是删掉这两个文件再 `/reload`
- **side-by-side 模式要说明效果**：内置保留，这两个是额外选项，调用时要显式传
  `subagent_type`
- **说明模型与档位继承**：模板里没有 `model:`，所以继承主会话当前模型和档位。引擎解析
  frontmatter 时 `thoughtLevel` 与 `model` 绑定，没有 `model` 就不生效，所以模板也没写。
  想固定模型 + `max` 档，就在 frontmatter 里补 `model: <providerId>/<modelId>` 和
  `thoughtLevel: max`
- **提醒执行 `/reload`**

不要只报告「安装完成」，要给出上面每一项的具体值。
