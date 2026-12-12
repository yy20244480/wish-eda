# 目标验收表

核对时间：2026-12-12（Asia/Shanghai）。原始真实运行发生于 2026-12-10；本次复查记录完整，15 项普通自动化测试再次通过。

| 立项目标 | 验证方法 | 实际结果与证据 | 状态 |
| --- | --- | --- | --- |
| 真实模型接入 | 输入自然语言，检查请求、响应和 usage | Qwen 本地推理；各案例 report.json 中 model.live=true | 通过 |
| 真实嘉立创工程 | 客户端 API 创建、保存与导出 | 三个电路族均包含原生目录和 .epro2 | 通过 |
| 可编辑原理图与 PCB | 精确库器件、引脚读回、PCB 原生导入 | 原理图和 PCB 截图、实际原生文档 | 通过 |
| 电气网络正确性 | 独立核对 Protel 网表与 PCB 引脚网络 | netlistValidation / pcbNetValidation 均通过 | 通过 |
| 原理图 / PCB 检查 | 调用真实检查，检查所有返回项 | schematicCheck.passed=true；PCB state=passed、totalCount=0、failedItems=0 | 通过 |
| BOM 与制造资料 | API 导出；独立解析 ZIP、CRC、板框及钻孔 | 三例 manufacturingValidation.passed=true，40×30mm 板框 | 通过 |
| 增量改版 | 5V 改 3.3V，重跑全部检查 | 电阻重新选型；位置保留，旧版本保留 | 通过 |
| 约束冲突 | 请求修改锁定板宽 | 模型解析后执行器拒绝，已提交状态字节不变 | 通过 |
| 至少三个完整案例 | LED、分压、RC，分别提供脚本及实际输出 | scripts/acceptance.mjs 可分别执行；submission/evidence/ | 通过 |
| 演示材料 | 实际浏览器操作录屏 | submission/video/，原始 WebM 与 MP4 转码说明 | 已录制 |
| 中文说明与复现 | 按 README 启动及执行三个案例 | README.md、配置示例、双击启动入口 | 已提供 |
| 开发记录 | 保存真实日志、版本与当前 Git 提交 | DEVELOPMENT.md；不回填历史 Git 日期 | 持续记录 |
| GitHub 公开仓库 | 账号授权、推送并核对远程提交 | https://github.com/yy20244480/wish-eda | 已公开 |
| 赛事作品提交 | 提交公开仓库、视频、完成说明与已实测模型 | 2026-12-12 已提交，刷新后确认“作品审核中” | 已提交，待审核 |

## 复现命令

先安装/启动模型并确保 EDA 为半离线模式，然后分别运行：

```powershell
$env:EDA_LLM_CONFIG = 'config/model.local.json'
node scripts/acceptance.mjs led
node scripts/acceptance.mjs divider
node scripts/acceptance.mjs rc
```

LED 案例还执行增量与冲突测试。所有案例使用真实模型及真实 EDA，不依赖预设成功结果。`node --test` 验证程序逻辑，不能替代上述案例。

## 验收范围

当前版本验证了限定电路族中的工程生成和改版流程，没有验证任意产品设计、通用错误自动修复、SPICE 或实物指标。多厂商实测也未完成，不以“接口兼容”替代真实厂商测试。
