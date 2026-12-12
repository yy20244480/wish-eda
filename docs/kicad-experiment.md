# Wish EDA：早期 KiCad 探索（非嘉立创参赛实现）

本文件保留早期探索记录。补充赛事要求后，主后端改为嘉立创 EDA，当前进度请看仓库根目录 README。下述命令和代码针对 KiCad 探索原型，不能用于证明接入嘉立创 EDA。

把产品需求转成可追踪、可增量修改的硬件设计。本仓库包含参赛方案和一个可运行的命令行原型，当前电路范围为**直流红色 LED 指示板**。

当前实现是早期工程骨架：能生成 KiCad 格式原理图、PCB、项目内符号/封装库及 BOM；能够保留元件标识、固定位置和板框约束。**生成文件尚未在本机经过 KiCad 加载、ERC/DRC 或实物验证。**自然语言模型适配器已实现，但本次未配置密钥，未完成真实模型联调。

## 参赛定位与可行性

推荐围绕“可验证的需求变更”设计参赛作品：从一句需求创建电路后，用户追加需求，系统给出影响分析、保留约束、修改记录和对应版本的检查证据。

KiCad 的官方 CLI 支持原理图 ERC、PCB DRC、Gerber 和钻孔导出，适合承担确定性的检查与输出。原理图和 PCB 使用公开的 S 表达式文件格式。本原型按 KiCad 8 格式生成文件，目标在 KiCad 9/10 上联调；该兼容性目前仍待实测。

资料：[KiCad CLI](https://docs.kicad.org/9.0/en/cli/cli.html)、[原理图格式](https://dev-docs.kicad.org/en/file-formats/sexpr-schematic/)、[PCB 格式](https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/)。

| 工程环节 | 当前原型 | 参赛版需要补齐 |
| --- | --- | --- |
| 需求理解 | Chat Completions 兼容接口 → JSON；确定性字段校验 | 真实模型联调、需求澄清、器件数据表引用、多模型评测 |
| 电路设计 | 固定 LED 串联限流电阻模板，E24 选值和功耗计算 | 经验证模块库、容差/温升分析、仿真 |
| 原理图 / PCB | 生成原生文件，固定布局与走线，项目本地库 | KiCad 实测，扩展模块组合、布局与布线算法 |
| 增量修改 | 稳定 UUID、锁定字段、版本快照、文件指纹 | 导入并合并用户在 KiCad 中的手工编辑，依赖图与影响范围控制 |
| 规则闭环 | 调用真实 ERC/DRC，失败时阻止制造导出 | 规则错误分类、有限次修复、重检及无法修复时的退出条件 |
| 制造交付 | 条件满足后调用 Gerber/钻孔导出，生成文件指纹清单 | 指定料号、封装核对、采购 BOM、制板与实物测试 |

任意产品的一句话全自动设计，难点集中在元件选型可靠性、跨域约束、布局布线及电路功能验证。适合先完成低压、两层板、经验证模块组合的限定范围。ERC/DRC 通过也不能替代功能验证和器件规格核对。

## 参赛版架构

```mermaid
flowchart LR
    A[用户需求或追加需求] --> B[模型提出结构化规格或补丁]
    B --> C[字段校验与锁定约束检查]
    C --> D[依赖图与设计变更计划]
    D --> E[EDA 文件更新与版本记录]
    E --> F[ERC / DRC / 仿真]
    F --> G{检查结果}
    G -->|通过| H[制造文件与证据清单]
    G -->|可修复| I[受限修复候选]
    I --> C
    G -->|超限或冲突| J[保留已有版本并解释原因]
```

图中的依赖图、仿真和自动修复属于后续设计。当前代码只实现固定模板、规格补丁、文件生成、版本记录、规则检查和导出门禁。

建议按以下顺序完善：

1. 用真实 KiCad 跑通本模板的加载、网络一致性、ERC/DRC、制造导出，并选定真实器件验证封装与电气假设。
2. 接入实际模型，积累正常、歧义、越界、冲突和不支持需求集，评估模型拒绝与澄清能力。
3. 增加稳压供电、MCU、I²C 传感器等经验证模块，支持依赖图驱动的局部变更。
4. 将 KiCad 错误转成受限修复动作，每次修复重新检查；达到次数上限时报告未解决问题。
5. 完成一个真实板卡及演示界面，提供从需求、变更到测量结果的完整证据。

演示可围绕“5V 指示灯 → 改成 3.3V 且保持板框 → 尝试违反锁定约束 → 检查并导出”展开。衡量指标建议包括约束保留率、非预期文件变化、首次规则检查通过率、修复成功率、需求满足率；这些指标尚未采集比赛级数据。

## 运行

需要 Node.js 22 或更新版本，无第三方依赖。无需 npm，可以直接运行：

```powershell
node --test
node scripts/demo.mjs
```

演示在 `out/demo-时间戳` 下创建独立项目，**使用结构化输入，不调用大模型**。它验证创建、变更、约束拒绝和检查状态记录。

也可逐步运行：

```powershell
node src/cli.mjs init --project out/led --spec examples/led.json
node src/cli.mjs change --project out/led --patch examples/change.json
node src/cli.mjs inspect --project out/led
node src/cli.mjs check --project out/led
node src/cli.mjs export --project out/led
```

`check` 缺少 KiCad 时记录 `blocked_missing_tool`，退出码为 2。检查出现违规、报告缺失或格式不匹配时不能通过。`export` 每次重新检查当前文件，只有 ERC、DRC（包括未连接项和原理图一致性）均通过才调用导出。检查报告保存在各版本目录的 `verification.json` 和 `checks/` 下。

KiCad 可放入 PATH，也可指定：

```powershell
$env:KICAD_CLI = 'C:\Program Files\KiCad\9.0\bin\kicad-cli.exe'
node src/cli.mjs check --project out/led
```

### 接入大模型

配置兼容 Chat Completions 的服务，基础地址应包含服务要求的 API 前缀，例如 `/v1`。程序在其后追加 `/chat/completions`。通过环境变量提供密钥，不要把密钥写入仓库。

```powershell
$env:EDA_LLM_BASE_URL = 'https://your-provider.example/v1'
$env:EDA_LLM_MODEL = 'your-model-id'
# 在本机环境中设置 EDA_LLM_API_KEY 后执行：
node src/cli.mjs request --project out/ai-led --text '做一个5V、5mA的红色LED指示板，40×30毫米，锁定板宽和板高'
node src/cli.mjs request --project out/ai-led --text '电源改成3.3V，其他要求保持不变'
```

自然语言和当前规格会发给所配置的模型服务。模型仅提供 JSON 规格或补丁，程序校验后执行固定动作，不执行模型生成的命令。此边界可以防止模型执行任意工具，但不能证明模型完整理解了自然语言：模型遗漏需求仍需通过真实测试和需求回显机制处理。版本记录会保存原始需求及模型标识。

## 当前规格与修改规则

| 字段 | 默认 | 支持范围 |
| --- | --- | --- |
| `supply_v` | 5V | 2.5–12V |
| `current_ma` | 5mA | 1–15mA，标称目标上限 |
| `width_mm` | 40mm | 35–100mm |
| `height_mm` | 30mm | 25–100mm |
| `locked` | 空列表 | 创建时指定上述字段名，后续补丁不能解除锁定 |

红色 LED 的正向压降暂按标称 2.0V 假设，向上选择 E24 电阻，并按两倍标称耗散选择功率等级。未计入 LED 压降范围、电源与电阻容差；这些结果不构成器件选型保证。

J1、R1、D1 的位置及连线固定；电压/电流变更会更新电阻值和 BOM。每次变更写入新版本目录，保留旧文件；原理图、焊盘、走线和元件标识稳定。这个版本通过结构化状态重新生成模板文件，尚无通用 KiCad 文件增量编辑器。

检测到手工编辑后，后续变更会停止，避免覆盖手工工作。若保存中断，当前状态指针仍指向旧版本；可能留下未完成的新目录。程序会拒绝覆盖该目录，需要人工核对恢复。`.workflow.lock` 用于阻止同一项目的并发写入。

## 文件与验证边界

每个版本包含 `board.kicad_pro`、`board.kicad_sch`、`board.kicad_pcb`、本地符号与封装库、`bom.csv`、`engineering.json` 和 `revision.json`。请打开项目文件以使用项目本地库。

本机验证已覆盖：电压变更的电阻/BOM 联动、元件和 PCB 几何保留、锁定冲突、无效输入、手工编辑保护、并发与过期模型补丁、模型协议适配和失败处理、ERC/DRC 报告分类、导出失败门禁。模型协议测试使用测试响应，未调用真实模型；报告分类测试也不代替真实 KiCad 检查。

当前 BOM 没有采购料号，通用封装尚未与实际器件核对，也未完成仿真、制板及实物功能验证。当前交付应作为参赛项目的开发起点。
