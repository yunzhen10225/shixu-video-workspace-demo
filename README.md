# 拾序 · AI Native 出海短视频内容协同与评测工作台（Cloud Demo）

> **面向美区 TikTok 跨境短视频团队自研的 Agentic Workflow 协同与隔离评测系统**  
> 本仓库为开源免登录云端沙盒版，完整复刻本地工作台 `v0.4` 的核心交互、11 个模块化 `SKILL.md` 路由逻辑、控制变量 A/B 实验矩阵与 7 维防污染盲评协议。

---

## 核心工程亮点

1. **11 个模块化 `SKILL.md` 按需路由**
   - 覆盖 `breakdown / needs / script / direction / assets / production / acceptance / score / review / ads / shop` 8 阶段流水线。
   - 按修改范围（新稿 / 局部文案 / 局部画面 / 续段接续）精准装载规则单元，降低长上下文漂移。
2. **7 维防污染隔离盲评（Clean-context Eval）**
   - 复刻本地 `src/scoring.mjs` 协议：正则自动拦截含「播放量 / 销量 / 期待几分」的表现污染稿件。
   - 独立清洁上下文评估（禁用全部外部工具并审计 `tool_events_observed = 0`），按 **HP(20%) / AU(15%) / NE(15%) / AD(15%) / BE(10%) / EX(15%) / CT(10%)** 七维加权核算，输出 `script_sha256` 指纹。
3. **控制变量 A/B 矩阵 + 真实数据复盘校准**
   - 将测试拆分为「开头测试（Hook A/B/C）」与「节奏测试（Pacing 变体）」，正文共享锚点镜头。
   - 在「复盘与诊断」页将 7 维盲评分与真实 72 小时 3 秒留存/完播率对照，定位 Bad Case 并反哺 Rubric 权重。
4. **Human-in-the-loop 与成本安全门禁**
   - 飞书交互卡片异步审批（云端版提供高仿真交互卡片抽屉）；
   - 生图前人工复核不自动扣费门禁；
   - 独立只读守护巡查进程（`watchdog`）。

---

## 一键部署到 Vercel（0 元免费）

1. 将本目录推送到你的 GitHub 仓库（如 `shixu-video-workspace-demo`）。
2. 打开 [Vercel](https://vercel.com/new) 导入该仓库，框架选择 **Other**，Output Directory 填 `public`，直接点 **Deploy**。
3. **默认零成本即可完整运行**（7 维盲评自带确定性沙盒评测器）。
4. 如需开启**真实云端大模型实时盲评**，在 Vercel 项目 `Settings → Environment Variables` 中添加以下 3 个变量并重新部署即可：
   - `LLM_API_KEY`：你的 DeepSeek / OpenAI / 硅基流动等兼容 API Key
   - `LLM_BASE_URL`：如 `https://api.deepseek.com/v1`
   - `LLM_MODEL`：如 `deepseek-chat`

---

## 本地预览

```bash
npm run dev
# 打开 http://127.0.0.1:4173
```
