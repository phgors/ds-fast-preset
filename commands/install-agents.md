---
description: Install the ds-fast subagent definitions into the user or project scope.
argument-hint: "user | project"
---

安装本插件自带的两个子智能体定义（`general-purpose-ds-fast`、`Explore-ds-fast`）。

用户传入的 scope：`$ARGUMENTS`

## 先确定目标目录

- 参数为 `project`（或 `项目`、`local`）→ 目标目录是**当前工作目录**下的 `.zcode/agents/`。
  仅对这个项目生效，适合项目自带模型配置的情况。
- 参数为 `user`（或 `全局`、`global`）→ 目标目录是 `~/.zcode/agents/`。
  对所有项目生效。
- 参数为空或无法判断 → **不要猜**，用 AskUserQuestion 问一次：装到用户级还是当前项目。
  两个选项要写清取舍：用户级全局生效但会覆盖同类项目的选择；项目级只影响当前仓库但换项目要重装。

插件里的源文件位置：`${CLAUDE_PLUGIN_ROOT}/agent-templates/`

> 该目录叫 `agent-templates` 而不是 `agents`，是有意为之：`agents/` 是 ZCode 的约定目录，
> 放在那里会自动加载成 `ds-fast-preset:general-purpose-ds-fast` 这类带前缀的 agent，与本命令
> 安装到用户/项目作用域的版本重复。用模板目录可以让安装完全由本命令显式控制。

## 执行

**第一步，检查目标位置已有的同名文件。** 用 Bash 工具执行，把 `<TARGET_DIR>` 换成上一步确定的
目标目录绝对路径：

```bash
for f in general-purpose-ds-fast.md Explore-ds-fast.md; do
  [ -e "<TARGET_DIR>/$f" ] && echo "EXISTS $f" || echo "MISSING $f"
done
```

- 两行都是 `MISSING` → 直接进第二步。
- 任一行是 `EXISTS` → **停下来问用户**是否覆盖那几个文件，不要直接覆盖。用户可能在其中做过
  本地修改（比如改过 `model:` 或 `thoughtLevel:`）。得到确认后再进第二步，并在报告里点明
  覆盖了哪些。

**第二步，复制。** 把 `<TARGET_DIR>` 换成同一个绝对路径：

```bash
mkdir -p "<TARGET_DIR>" && cp "${CLAUDE_PLUGIN_ROOT}/agent-templates/"*.md "<TARGET_DIR>/" && ls -l "<TARGET_DIR>"
```

## 报告

用中文报告，必须包含：

- 实际写入的目录绝对路径
- 写入了哪几个文件、各多少字节
- **说明模型与档位继承行为**：模板里没有 `model:`，所以这些 agent 继承主会话当前模型和档位。
  引擎解析 frontmatter 时 `thoughtLevel` 是跟 `model` 绑定的，没有 `model` 就不生效，所以模板
  也没写 `thoughtLevel`。如果用户想固定用某模型 + `max` 档，告诉他在对应 md 的 frontmatter 里
  补两行 `model: <providerId>/<modelId>` 和 `thoughtLevel: max`，再 `/reload`
- **提醒用户执行 `/reload`**——agent 定义在会话启动时快照，不 reload 不会出现在子智能体列表里

不要只报告「安装完成」，要给出上面每一项的具体值。
