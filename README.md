# Wish EDA · 支持约束保留与增量改版的硬件开发 Agent

参赛话题：#嘉立创EDA AI生态热身赛

通过自然语言创建真实的嘉立创 EDA 工程，追加需求后保留板框及元件位置，重新检查原理图和 PCB，输出 BOM、网表及制造文件。

当前 v0.2 支持三个经实际运行验证的电路族：**红色 LED 指示板、电阻分压板、RC 低通板**。执行器采用受约束的器件与电路模块，模型提出结构化规格；超出范围、违反锁定或未通过检查的需求会明确失败。当前没有通用任意电路生成、SPICE 仿真或实物功能验证。

## 已验证的完整流程

- 本地 Qwen2.5-1.5B-Instruct Q4_K_M 真实推理，无需 API 密钥；也支持配置兼容 Chat Completions 的模型服务。
- 通过嘉立创 EDA 4.1.93 的 CLI 和扩展 API 创建、修改原生 `.eprj3` 工程。
- 从实际器件库选择有制造商料号和数据表引用的器件，读取引脚几何并连接网络。
- 原理图规则检查、独立网表核对、PCB 网络核对、自动布线及完整 PCB DRC。
- 检查通过后导出 Gerber/钻孔 ZIP、BOM、网表、可编辑 `.epro2` 工程及真实截图。
- 独立解析制造 ZIP，校验 CRC、文件指纹、铜层/钻孔存在及板框尺寸。
- 5V → 3.3V 增量改版，以及锁定板宽变更的安全拒绝；原版本保留。
- 浏览器操作的五个实际验收场景已录制，三个电路族均使用了真实模型及真实 EDA。

验收表见 [ACCEPTANCE.md](ACCEPTANCE.md)，当前可提交材料见 [SUBMISSION.md](SUBMISSION.md)。

公开仓库：[yy20244480/wish-eda](https://github.com/yy20244480/wish-eda)。提交包和视频见 [v0.2.0 预览版发布页](https://github.com/yy20244480/wish-eda/releases/tag/v0.2.0)。作品已于 2026-12-12 在赛事页面提交，刷新页面后确认状态为“作品审核中”，审核结果尚未公布。

## 快速开始

已验证环境：Windows、Node.js 24、嘉立创 EDA 专业版 4.1.93 半离线模式，约 16GB 内存。其他版本以安装客户端的 `--help` 和 `doc api` 为准。

1. 安装 Node.js 24 或更新版本、嘉立创 EDA 专业版，客户端选择半离线模式。
2. 首次使用双击 `setup-local-model.cmd`，下载约 1.1GB 模型和约 24MB 推理运行时。下载有 SHA256 校验，支持中断续传；请保留 `out/local-model/`。
3. 以后双击 `start-wish-eda.cmd`。默认启动本地模型和工作台，并打开 `http://127.0.0.1:3210`。
4. 选择示例或输入需求，点击“生成设计”。生成成功后可下载资料，或打开嘉立创 EDA 工程。
5. 在工程下拉框中选择已有工程，输入追加需求，再点击“执行增量改版”。

本机模型和运行时已经准备好，可直接启动工作台。若 CLI 不在 PATH，可在启动前设置 `JLCEDA_CLI` 为客户端可执行文件的完整路径。

其他电脑可下载发布包解压，或先克隆源码：

```powershell
git clone https://github.com/yy20244480/wish-eda.git
cd wish-eda
```

```powershell
$env:JLCEDA_CLI = 'D:\嘉立创EDA\lceda-pro\lceda-pro.exe'
node src/server.mjs
```

原生工程保存在 `out/app/projects/<项目>/revisions/<版本>/native/`，每次修改使用独立工程副本。下载的 `.epro2` 文件可直接在嘉立创 EDA 打开；`.eprj3` 索引必须连同整个原生工程目录保存。

## 可复现案例

模型服务启动后，可分别执行三个完整案例：

```powershell
$env:EDA_LLM_CONFIG = 'config/model.local.json'
node scripts/acceptance.mjs led
node scripts/acceptance.mjs divider
node scripts/acceptance.mjs rc
```

`led` 案例还包含供电改版及锁定冲突测试。也可一次运行全部：

```powershell
node scripts/acceptance.mjs all
```

结果写入 `out/acceptance-时间戳/acceptance.json` 及对应工程版本。真实验收需要客户端和模型，不能用普通单元测试替代。

| 案例 | 输入 | 验证内容 |
| --- | --- | --- |
| LED 指示板 | 5V、最大电流 5mA、40×30mm | 实际选料、LED 极性、限流与功耗、原理图/PCB/制造输出 |
| 增量改版 | 供电改成 3.3V | 替换限流电阻，保留原理图元件标识及 PCB 位置，重新检查 |
| 约束冲突 | 板宽改成 50mm | 拒绝违反锁定的请求，已提交状态和原工程不变 |
| 电阻分压板 | 5V、上下电阻均 10kΩ | 空载输出标称 2.5V、实际网络及制造输出 |
| RC 低通板 | 3.3V 信号、1kΩ、100nF | 标称截止频率约 1591.55Hz、实际网络及制造输出 |

普通自动化测试无需启动 EDA 或模型：

```powershell
node --test
```

当前 15 项通过，覆盖数值边界、锁定、无效模型输出、外部编辑保护、并发、图连接/LED 极性及失败门禁。

## 命令行操作

```powershell
# 真实模型需求解析和原生 EDA 工程生成
$env:EDA_LLM_CONFIG = 'config/model.local.json'
node src/wish.mjs request --project out/my-board --text '做一块5V、最大电流5mA的红色LED板，40×30毫米，锁定板宽和板高'
node src/wish.mjs request --project out/my-board --text '供电改成3.3V，其他保持不变'

# 结构化输入，用于诊断工程执行器，不作为真实模型证明
node src/wish.mjs build --project out/structured-led --spec examples/circuits/led.json
node src/wish.mjs change --project out/structured-led --patch examples/change.json
node src/wish.mjs inspect --project out/my-board
```

当前主入口是 `src/wish.mjs` / `src/server.mjs`。`src/cli.mjs` 和 `scripts/demo.mjs` 属于早期 KiCad 探索，不是嘉立创参赛工作流。

## 模型配置

工作台“模型设置”支持接口地址、模型名称和密钥。远程密钥仅保存在当前进程内存，重启后需重新输入，不写入工程或证据日志。

也可复制 `config/model.example.json` 为 `config/model.local.json`，通过 `EDA_LLM_CONFIG` 指定。配置文件只存密钥环境变量的名称：

```json
{
  "base_url": "http://127.0.0.1:8087/v1",
  "model": "wish-local",
  "api_key_env": "EDA_LLM_API_KEY",
  "parameters": {"temperature": 0, "max_tokens": 400}
}
```

基础地址后追加 `/chat/completions`。支持 `temperature`、`top_p`、`max_tokens`、`max_completion_tokens` 和 `reasoning_effort`，按服务能力选择。`EDA_LLM_BASE_URL` / `EDA_LLM_MODEL` 环境变量优先于文件。远程地址要求 HTTPS；本机服务可用 HTTP 和无密钥。当前实际验证的是本地 Qwen，未声称其他厂商已完成实测。

## 约束及失败处理

电源范围 2.5–12V，板宽 35–100mm，板高 25–100mm。LED 目标为最大电流 1–10mA，功率超过已验证降额范围时拒绝。分压电阻 1kΩ–100kΩ；RC 电阻 100Ω–100kΩ，电容固定 100nF；电阻使用 E24 值。

增量修改目前支持电气参数，不支持改变电路族或现有板框尺寸。可在创建时指定尺寸，并通过 `locked` 锁定规格。原理图替换保留元件 ID 与位号；原生 PCB 导入可能重建被替换器件的图元，此映射会记录，未改动元件 ID 和全部位置会核对。位置比较容差为 0.001mil，用于文件坐标精度舍入。

检查阶段的有界重试用于等候 EDA 异步拓扑刷新；PCB 自动布线用于完成未连接网络。当前没有任意 ERC/DRC 错误的通用自动修复器。违规、检查不完整或超时都会停止提交版本和制造导出，并保存原因。CLI 调用超时不代表编辑器中的任务已经取消，不要盲目重试写入。

已提交工程文件被外部编辑时会拒绝自动改版；当前不支持合并用户在 EDA 中的手工修改。未通过的候选版本保留为诊断证据，当前版本指针不变。

LED 选值考虑 ±5% 电源及 ±1% 电阻容差、1.8–2.4V LED 压降范围，最大电流与标称电流分别给出。分压计算为空载值；RC 计算忽略源阻抗和负载。未进行容差蒙特卡洛、SPICE、打板、温升及实物测量，ERC/DRC 通过不能证明全部功能指标。

## 开源、开发记录与依赖

源码采用 MIT License。模型、推理运行时、浏览器测试工具均按各自许可证使用，由安装脚本下载，不随源码包捆绑。详见 [THIRD_PARTY.md](THIRD_PARTY.md)。

真实开发过程见 [DEVELOPMENT.md](DEVELOPMENT.md)。早期日志和 CLI 证据保留，不补造历史 Git 提交。工作区内其他板卡、照片及订单脚本不属于本项目提交包。

官方资料：[嘉立创 EDA CLI](https://prodocs.lceda.cn/cn/api/guide/cli.html)、[Qwen 模型](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF)、[llama.cpp](https://github.com/ggml-org/llama.cpp)。
