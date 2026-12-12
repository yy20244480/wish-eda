# 第三方来源与许可证

| 项目 | 用途 | 来源及许可证 |
| --- | --- | --- |
| Qwen2.5-1.5B-Instruct-GGUF Q4_K_M | 本地模型推理 | Qwen 官方模型；Apache-2.0；ModelScope 下载，SHA256 与官方 Hugging Face 文件页核对 |
| llama.cpp b13132 | 本地兼容接口服务 | ggml-org/llama.cpp 官方 Windows CPU x64 发布；MIT |
| Playwright Core | 浏览器操作与真实录屏 | Microsoft Playwright，npm 校验完整性；Apache-2.0 |
| Playwright FFmpeg | WebM 录制 | 官方测试工具下载；LGPLv2.1 及其发行包所列依赖许可证 |
| 嘉立创 EDA 专业版 | 原生工程操作、库及导出 | 需另行安装；不随本项目分发客户端，按其许可使用 |

模型 SHA256：`6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e`。

运行时 ZIP SHA256：`a6e7c6fc3473e09dd2af53cb6a1ee5db97278afa27e8e423d88098e698819938`。

上述工具和权重均不包含在源码提交包中。下载脚本记录来源并校验文件；更新版本需要重新验证。工程中保留了器件库提供的数据表及制造商引用，采购和实物用途仍需独立核对。

来源：[Qwen](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF)、[llama.cpp](https://github.com/ggml-org/llama.cpp)、[Playwright](https://github.com/microsoft/playwright)、[嘉立创 EDA](https://prodocs.lceda.cn/cn/api/guide/cli.html)。
