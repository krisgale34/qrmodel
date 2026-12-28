# QRModel — 单二维码离线垂直微模型跨端 App (iOS & Android)

将超轻量**垂直领域微模型**（如 `< 500B` 的 20 语种检测器、18,749 稀疏权重的 13 层循环 Transformer 3-Ply 五子棋博弈引擎、提示词注入防火墙、工具意图分流器、反诈分类器等）直接压缩编码进**单张静态离线二维码 (`QRM1:...`)**。

**无需任何服务端或网络连接**：手机扫码即可在端侧毫秒/微秒级解压运行，支持持久化保存到本地离线模型库，并可随时亮出模型二维码与另一台 iOS / Android 设备面对面离线互扫分享。

---

## 核心特性

1. **单张静态二维码完整承载模型 (`QRM1:` 协议)**
   - 采用 `Deflate (Level 9)` + **RFC 9285 Base45**（精准对齐 ISO/IEC 18004 二维码 Alphanumeric 45 字符集，比 Base64 提升约 30% 单码二进制容量）+ `CRC-16` 帧完整性校验。
   - 严格守卫单张二维码物理极限（压缩后 `≤ 2,858 Bytes` / `4,296` Alphanumeric 字符），实时展示单码字节占用率与二维码版本规格。
2. **双核离线微模型推理引擎 (`@qrmodel/core`)**
   - **`LoopedWSP` 循环稀疏 Transformer 引擎**：内置二维坐标注意力与 CSR 稀疏矩阵算子，完整承载 191 维、9 层共享块、18,749 非零权重的 13-Loop 3-Ply 五子棋循环 Transformer（占单码容量 `95.9%`，与 Python 原版逐位 100% 一致）。
   - **`JS-Micro` 零依赖分类与结构化函数引擎**：微秒级（`~30–60 µs`）执行 20 语种检测（`micro-langid`）、Agent 工具路由、提示词注入拦截与隐私脱敏等垂直模型。
3. **跨端 iOS & Android 原生体验 (React Native + Expo)**
   - **本地模型库**：基于 `AsyncStorage` 离线持久化管理预置、扫码导入与自建模型，一键亮出单路径矢量加速（60fps SVG `<Path>`）高对比度二维码。
   - **扫码即跑**：调用原生后置相机（`expo-camera`）识别 `QRM1:` 二维码即刻跳转运行，支持「扫码自动保存到本地」或运行页一键保存；同时支持二维码图片识别（`jsqr`）与剪贴板载荷直读。
   - **垂直专用运行器**：
     - `15×15 棋盘运行器`：榧木棋盘、移动端防误触二次瞄准确认、执黑/执白切换、悔棋，以及 `L1..L13` 循环残差流博弈热力透视。
     - `文本/JSON 微模型运行器`：击键即推理、微秒级延迟读数、置信度/风险条形仪表与结构化输出检视。
   - **编码建码工作台**：在手机端直接编写或基于模板定制垂直微模型，实时观测单码容量预算条并一键生成模型二维码。

---

## 内置单码垂直模型实测体积

| 模型 ID | 垂直任务 | 引擎 | 单码压缩体积 | 单码容量占比 | 二维码规格 |
| --- | --- | --- | ---: | ---: | --- |
| `micro-langid` | 20 语种微秒级检测 | `js-fn` | **1,053 B** / 2,858 B | **36.8%** | `QR v37-Q` |
| `gomoku-wsp` | 15×15 五子棋 3-Ply 循环 Transformer (18,749 权重) | `looped-wsp` | **2,742 B** / 2,858 B | **95.9%** | `QR v40-L` |
| `agent-intent-router` | 中英双语意图分流器 | `js-fn` | **1,113 B** / 2,858 B | **38.9%** | `QR v33-M` |
| `prompt-guard-micro` | 提示词注入与越狱拦截防火墙 | `js-fn` | **1,043 B** / 2,858 B | **36.5%** | `QR v37-Q` |
| `sentiment-aspect-micro` | 评论情感极性与归因维度分类 | `js-fn` | **1,118 B** / 2,858 B | **39.1%** | `QR v33-M` |

---

## 目录结构

```text
qrmodel/
├── packages/
│   └── core/                    # @qrmodel/core 跨端零依赖编解码与推理内核
│       ├── src/
│       │   ├── base45.ts        # RFC 9285 Base45 + CRC-16 + QR 容量估算
│       │   ├── codec.ts         # QRM1 单二维码压缩封装与 2,858B 容量硬守卫
│       │   ├── wsp.ts           # CSR 稀疏循环 Transformer (LoopedWSP) 推理器
│       │   ├── runtime.ts       # 统一模型编译缓存与执行器
│       │   └── models.ts        # 5 款内置垂直微模型定义
│       └── test/core.test.ts    # 单码容量极限与原版模型逐位一致性测试
└── apps/
    └── mobile/                  # @qrmodel/mobile (React Native + Expo, iOS & Android)
        ├── App.tsx              # 跨端主容器与四页签导航
        ├── app.json             # iOS / Android 相机权限与打包配置
        ├── src/
        │   ├── storage/vault.ts # AsyncStorage 本地离线持久化模型库
        │   ├── components/      # 矢量二维码渲染器、15x15 五子棋盘、文本分类台
        │   └── screens/         # 本地模型库、扫码即跑、运行器、编码建码
        └── test/qr-e2e.test.ts  # 二维码图像渲染 -> 光学识别 -> 离线运行全链路测试
```

---

## 本地启动与真机调试

```bash
# 1. 安装依赖
npm install --legacy-peer-deps

# 2. 运行单码容量、逐位一致性与光学二维码识别测试
npm test
npm run test:qr --workspace=@qrmodel/mobile

# 3. 启动 Expo 跨端开发服务器（支持 iOS Simulator / Android Emulator / Expo Go 真机扫码）
npm start

# 或直接指定平台启动：
npm run ios
npm run android
npm run web
```
