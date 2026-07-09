# 浙江大学校园智能 Agent 项目开发文档

本文档面向后续代码生成模型或开发者，用于指导实现一个“浙江大学校园智能 Agent”应用。项目第一阶段只要求实现 Web 应用与本地 Node.js 后端，但架构必须兼容未来 Electron Windows 安装包和 Capacitor Android 应用。

## 1. 项目目标

开发一个本地优先的浙江大学校园智能 Agent。用户只需要配置：

- 大模型服务来源
- 大模型 API Key
- 浙江大学统一身份认证账号密码

即可通过 Web 界面和智能体完成校园事务查询与操作。

第一阶段目标：

- 实现可运行的 Web 应用。
- 实现本地 Node.js API 服务。
- 通过 npm 包 `login-zju` 接入 `login-ZJU`，完成统一身份认证和校园服务登录。
- 接入 OpenAI 格式和 Anthropic 格式的大模型 API。
- 实现校园服务工具化，让大模型可以调用工具完成查询和有限操作。
- 对作业提交、校网充值、批量下载等高风险操作加入用户确认机制。

长期目标：

- 使用 Electron 打包为 Windows 安装包。
- 使用 Capacitor 打包为 Android 应用。
- 通过模块化架构持续加入新的浙江大学校园服务。

## 2. 现有参考代码

当前仓库中已有两个参考目录：

- `login-ZJU/`
- `fiz/`

### 2.1 login-ZJU

项目地址：

`https://github.com/5dbwat4/login-ZJU.git`

本项目必须优先基于 `login-ZJU` 实现校园服务登录。

重要约束：

- `login-ZJU` 必须作为 npm 包安装使用，例如 `npm install login-zju` 或 `pnpm add login-zju`。
- 不要把当前仓库里的 `login-ZJU/` 目录当作源码子模块复制进新项目。
- 除非明确需要调试上游登录流程，否则不要修改 `login-ZJU` 源码。
- 如果 npm 包版本缺少必要修复，应优先记录问题、临时 patch 或 fork，并在文档和提交说明中解释原因。

`login-ZJU` 是一个服务端 TypeScript 库，用于帮助应用登录浙江大学相关服务。其 README 中明确说明它主要用于 server-side applications，因此本项目不应在浏览器前端直接使用它。

当前 `login-ZJU` 已实现的服务包括：

| 服务 | 域名 | 类名 |
| --- | --- | --- |
| 统一身份认证 | `zjuam.zju.edu.cn` | `ZJUAM` |
| 智云课堂 | `classroom.zju.edu.cn` / `tgmedia.cmc.zju.edu.cn` | `CLASSROOM` |
| 本科教学管理信息服务平台 | `zdbk.zju.edu.cn` | `ZDBK` |
| 表单填报助手 | `form.zju.edu.cn` | `FORM` |
| 学在浙大 | `courses.zju.edu.cn` | `COURSES` |
| 校园卡二维码页面 | `yqfkgl.zju.edu.cn` | `YQFKGL` |
| 浙大先生开放平台 | `open.zju.edu.cn` | `OPEN` |
| CC98 | `cc98.org` | `CC98` |
| ETA 三全育人平台 | `eta.zju.edu.cn` | `ETA` |
| 图书馆移动端 | `api/m.lib.zju.edu.cn` | `APILIB` |
| 预约图书馆座位系统 | `booking.lib.zju.edu.cn` | `BOOKINGLIB` |
| 教在浙大 | `alt.zju.edu.cn` | `ALT` |

典型用法：

```ts
import { ZJUAM, COURSES, ZDBK, CLASSROOM } from "login-zju";

const am = new ZJUAM(username, password);
const courses = new COURSES(am);

const res = await courses.fetch("https://courses.zju.edu.cn/api/my-semesters?");
```

### 2.2 fiz

`fiz` 是一个学在浙大第三方工具，采用 Vue + Vite + Tauri。它对学在浙大课程、课件、作业、测试、考试等功能有可参考实现。

本项目只参考 `fiz` 的接口路径、数据解析方式和业务经验，不直接继承它的 Rust/Tauri 架构。

重要约束：

- `fiz` 仅作为实现参考，不是本项目依赖。
- 非必要情况下不要复制 `fiz` 的代码。
- 如确实需要借鉴某段逻辑，应重新用本项目的 TypeScript service adapter 风格实现。
- 不要因为 `fiz` 使用 Tauri/Rust，就把本项目后端改为 Tauri/Rust。
- 不要照搬 `fiz` 的状态管理、前端组件、目录结构或本地存储方式。
- 可以参考的主要内容是校园接口路径、请求参数、返回字段解析思路和异常经验。

已确认可参考的功能包括：

- 学期列表
- 课程列表
- 课程资料列表
- 文件下载
- 作业列表
- 作业文件上传
- 作业提交
- 测试列表
- 本科教务网考试安排

## 3. 技术栈选择

### 3.1 第一阶段固定技术栈

前端：

- React
- Vite
- TypeScript
- React Router
- TanStack Query
- Zustand 或 Jotai
- Tailwind CSS 或 shadcn/ui

本地后端：

- Node.js 20+
- TypeScript
- Fastify 或 Hono
- Zod
- SQLite
- `login-zju` npm 包

大模型适配：

- 自研轻量适配层
- 兼容 OpenAI Chat Completions 风格
- 兼容 Anthropic Messages 风格
- 支持 tool calling
- 支持流式输出

### 3.2 不采用的方案

第一阶段不采用：

- 纯前端直接调用 ZJU 服务
- 远端集中式后端保存所有用户账号密码
- LangChain / LangGraph 作为核心 Agent 框架
- Next.js 作为主框架
- 直接基于 Tauri/Rust 重写全部后端

原因：

- `login-ZJU` 是服务端库，适合 Node 后端。
- 本项目应通过 npm 包 `login-zju` 接入 `login-ZJU`，而不是复制源码目录。
- 本地优先可以降低账号密码上传到远端服务器带来的安全压力。
- 自研轻量 LLM 层更容易兼容不同 OpenAI-like 和 Anthropic-like 服务。
- React + Vite 更适合后续复用到 Electron 和 Capacitor。

## 4. 总体架构

项目采用本地优先的分层架构：

```text
User
  |
  v
React Web UI
  |
  v
Local API Server (Node.js)
  |
  +--> LLM Adapter
  |
  +--> Agent Tool Registry
  |
  +--> ZJU Service Modules
  |      |
  |      +--> login-zju npm package
  |      +--> courses.zju.edu.cn
  |      +--> classroom.zju.edu.cn
  |      +--> zdbk.zju.edu.cn
  |      +--> other ZJU services
  |
  +--> Local Storage
         |
         +--> SQLite
         +--> OS Keychain / encrypted credential file
         +--> Download directory
```

关键原则：

- 前端只与本机 API 服务通信。
- 前端不保存 ZJU 密码、cookie、LLM API Key。
- 所有校园服务请求都经过本地后端。
- 本地后端通过 npm 包 `login-zju` 接入浙江大学统一认证和各服务登录。
- 所有可被大模型调用的功能都注册为工具。
- 工具必须标注风险等级。
- 高风险工具必须经过用户确认。

## 5. 推荐仓库结构

建议新建项目目录，例如：

```text
zju-campus-agent/
  apps/
    web/
      src/
        pages/
        components/
        routes/
        api/
        stores/
        styles/
    desktop/
      # Electron 第二阶段启用
    android/
      # Capacitor 第二阶段启用

  packages/
    core/
      src/
        types/
        schemas/
        errors/
        tools/

    server/
      src/
        index.ts
        config/
        routes/
        auth/
        agent/
        storage/
        scheduler/

    zju-services/
      src/
        auth/
        courses/
        classroom/
        zdbk/
        network/
        weather/
        modules/

    llm/
      src/
        providers/
        adapters/
        streaming/
        tool-calls/

    storage/
      src/
        sqlite/
        keychain/
        files/

    scheduler/
      src/
        reminders/
        jobs/

  docs/
    api.md
    services.md
    security.md
    llm-tools.md

  package.json
  pnpm-workspace.yaml
  tsconfig.base.json
```

推荐使用 pnpm workspace。

## 6. 模块职责

### 6.1 apps/web

React 前端应用。

职责：

- 设置向导
- 聊天界面
- 校园总览 Dashboard
- 课程与课程表页面
- 作业与待办页面
- 资料下载页面
- 智云课堂页面
- 考试与提醒页面
- 校网充值页面
- 天气页面
- 工具调用确认弹窗
- 本地 API 连接状态展示

禁止：

- 不直接导入或打包 `login-ZJU` 到浏览器前端
- 不保存 ZJU 密码
- 不保存 LLM API Key
- 不直接请求校园服务域名

### 6.2 packages/server

本地 API 服务。

职责：

- 启动 HTTP API 服务
- 管理配置
- 管理本地 access token
- 管理 ZJU 凭据
- 管理 LLM API Key
- 管理校园服务 session
- 通过 npm 包 `login-zju` 获取 ZJU 服务登录能力
- 对前端提供统一 API
- 执行 Agent 工具调用
- 处理高风险确认流
- 记录审计日志

服务启动要求：

- 默认监听 `127.0.0.1`
- 默认端口可配置
- 不允许默认监听公网地址
- 启动时生成本地访问 token
- 前端调用 API 时必须带本地 token

### 6.3 packages/zju-services

校园服务适配层。

职责：

- 封装 npm 包 `login-zju`
- 提供领域化方法
- 解析校园系统返回数据
- 屏蔽 cookie、重定向、登录细节
- 统一错误处理

示例方法：

```ts
interface CoursesService {
  getSemesters(): Promise<Semester[]>;
  getCourses(): Promise<Course[]>;
  getAssignments(): Promise<Assignment[]>;
  getCourseMaterials(courseId?: string): Promise<CourseMaterial[]>;
  downloadMaterial(input: DownloadMaterialInput): Promise<DownloadedFile>;
  uploadAssignmentFile(filePath: string): Promise<UploadedFile>;
  submitAssignment(input: SubmitAssignmentInput): Promise<SubmitResult>;
}
```

### 6.4 packages/llm

大模型适配层。

职责：

- 保存统一 message 类型
- 将统一 message 转换为 OpenAI 请求
- 将统一 message 转换为 Anthropic 请求
- 解析 OpenAI tool calls
- 解析 Anthropic tool use
- 统一流式输出事件
- 隐藏不同 provider 的协议差异

### 6.5 packages/core

平台无关核心类型。

职责：

- 领域模型
- API response envelope
- 错误码
- 工具定义
- 风险等级
- 配置 schema

`core` 不应依赖 Node-only API，不应依赖 React。

## 7. 登录与凭据管理

### 7.1 AuthSessionManager

后端必须实现统一登录管理器。

```ts
type ZjuCredential = {
  username: string;
  password: string;
};

type ServiceKey =
  | "zjuam"
  | "courses"
  | "classroom"
  | "zdbk"
  | "form"
  | "yqfkgl"
  | "open"
  | "cc98"
  | "eta"
  | "apiLib"
  | "bookingLib"
  | "alt";

type AuthStatus = {
  ok: boolean;
  username?: string;
  message?: string;
  services?: Partial<Record<ServiceKey, boolean>>;
};

interface AuthSessionManager {
  setCredential(input: ZjuCredential): Promise<void>;
  validateCredential(): Promise<AuthStatus>;
  getService<T>(key: ServiceKey): Promise<T>;
  clearSessions(): Promise<void>;
  logout(): Promise<void>;
}
```

实现要求：

- `ZJUAM` 实例由统一认证账号密码创建。
- `COURSES`、`CLASSROOM`、`ZDBK` 等服务通过同一个 `ZJUAM` 实例创建。
- 服务实例懒加载。
- 登录失败要转换为结构化错误。
- 不在日志中输出密码、cookie、API Key。
- 用户修改密码后必须清除旧 session。

### 7.2 凭据保存

优先级：

1. OS Keychain
2. 本地加密文件
3. 明文文件禁止作为默认方案

敏感信息：

- ZJU 账号密码
- LLM API Key
- cookie/session
- 本地 API access token

前端只可获得脱敏信息：

```ts
type CredentialStatus = {
  hasZjuCredential: boolean;
  zjuUsernameMasked?: string;
  hasModelApiKey: boolean;
  modelProviderName?: string;
};
```

## 8. 校园功能规格

### 8.1 学在浙大

服务来源：

- npm 包 `login-zju` 提供的 `COURSES`
- `fiz` 的接口路径和解析逻辑可作为参考

必须实现功能：

- 课程信息查看
- 学期查看
- 待办事项查看
- 作业列表查看
- 作业提交
- 课程资料查看
- 课程资料下载
- 测试/小测列表查看

参考接口：

```text
GET https://courses.zju.edu.cn/api/my-semesters?
GET https://courses.zju.edu.cn/api/my-courses?...&page=1&page_size=1000
GET https://courses.zju.edu.cn/api/course/{courseId}/coursewares?...&page=1&page_size=1000
GET https://courses.zju.edu.cn/api/courses/{courseId}/homework-activities?page=1&page_size=1000
GET https://courses.zju.edu.cn/api/courses/{courseId}/exam-list?page=1&page_size=100
POST https://courses.zju.edu.cn/api/uploads
POST https://courses.zju.edu.cn/api/course/activities/{homeworkId}/submissions
GET https://courses.zju.edu.cn/api/uploads/{uploadId}/blob
GET https://courses.zju.edu.cn/api/uploads/document/{uploadId}/url?preview=true
```

领域类型：

```ts
type Semester = {
  id: string;
  name: string;
  isActive: boolean;
};

type Course = {
  id: string;
  name: string;
  semesterId: string;
  teachingClassName?: string;
  isActive: boolean;
};

type CourseFile = {
  id: string;
  referenceId?: string;
  name: string;
  size?: number;
  mimeType?: string;
};

type CourseMaterial = {
  id: string;
  courseId: string;
  courseName?: string;
  title: string;
  files: CourseFile[];
};

type Assignment = {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  deadline?: string;
  submitted: boolean;
  description?: string;
  attachments: CourseFile[];
};

type Quiz = {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  deadline?: string;
  submitted: boolean;
  url?: string;
};

type SubmitAssignmentInput = {
  assignmentId: string;
  filePath: string;
  comment?: string;
};
```

作业提交要求：

- 提交前必须弹窗确认。
- 确认内容至少包括课程名、作业标题、文件名、评论。
- 后端执行提交前再次校验 assignmentId 和 filePath。
- 提交结果必须写入审计日志。

资料下载要求：

- 单文件下载可以直接执行或确认，具体由风险策略决定。
- 批量下载必须确认。
- 如果目标文件已存在，默认自动追加序号，不覆盖。
- 下载目录可配置。

### 8.2 智云课堂

服务来源：

- npm 包 `login-zju` 提供的 `CLASSROOM`

必须实现功能：

- 查看智云课堂课程或课堂资源
- 获取课件
- 下载课件
- 获取语音转文字文件
- 下载语音转文字文件

领域类型：

```ts
type ClassroomResourceType =
  | "courseware"
  | "transcript"
  | "video"
  | "unknown";

type ClassroomResource = {
  id: string;
  courseName?: string;
  title: string;
  type: ClassroomResourceType;
  downloadUrl?: string;
  createdAt?: string;
  metadata?: Record<string, unknown>;
};
```

实现要求：

- 智云课堂接口可能随页面变化，需要把解析逻辑隔离在 `classroom` adapter 内。
- 下载文件统一进入本地下载目录。
- 语音转文字文件应保留课程名、课堂名、时间信息。

### 8.3 本科教务网

服务来源：

- npm 包 `login-zju` 提供的 `ZDBK`

必须实现功能：

- 获取课程表
- 获取考试安排
- 生成课程提醒
- 生成考试提醒

参考 `fiz/src-tauri/src/test.rs` 中考试查询逻辑。

领域类型：

```ts
type TimetableEntry = {
  id: string;
  courseName: string;
  teacher?: string;
  location?: string;
  weekday: number;
  startSection: number;
  endSection: number;
  weeks: number[];
  semester: string;
  rawTimeText?: string;
};

type Exam = {
  id: string;
  courseName: string;
  time?: string;
  location?: string;
  seat?: string;
  semester?: string;
};
```

提醒默认规则：

- 课程开始前 15 分钟提醒。
- 考试前 1 天提醒。
- 考试前 2 小时提醒。
- 考试前 30 分钟提醒。

用户应可在设置中修改或关闭提醒。

### 8.4 校网充值

必须实现功能：

- 查询校网账号状态。
- 查询余额、欠费或套餐信息。
- 发起充值流程。

风险要求：

- 充值属于高风险工具。
- 大模型不得静默完成充值。
- 前端必须展示金额、账号、服务、支付方式、确认按钮。
- 如果充值需要第三方支付二维码或跳转页面，后端只负责生成或打开支付流程，不能绕过用户确认。

领域类型：

```ts
type NetworkAccountStatus = {
  account: string;
  balance?: number;
  status?: string;
  packageName?: string;
  expiresAt?: string;
  raw?: unknown;
};

type NetworkRechargeInput = {
  amount: number;
  account?: string;
  paymentMethod?: string;
};

type NetworkRechargeResult = {
  orderId?: string;
  paymentUrl?: string;
  qrCodeUrl?: string;
  status: "pending_payment" | "completed" | "failed";
};
```

### 8.5 天气查询

必须实现功能：

- 当前天气查询
- 未来天气查询
- 默认城市为杭州
- 支持用户指定城市

实现建议：

- 天气服务作为独立 adapter。
- provider 可配置。
- 如果用户未配置天气 API Key，可使用免费公共接口或提示配置。

领域类型：

```ts
type WeatherNow = {
  city: string;
  temperature?: number;
  condition?: string;
  humidity?: number;
  wind?: string;
  updatedAt?: string;
};

type WeatherForecast = {
  city: string;
  days: Array<{
    date: string;
    high?: number;
    low?: number;
    condition?: string;
  }>;
};
```

## 9. Agent 与工具调用

### 9.1 模型配置

用户可配置多个模型来源。

```ts
type ModelProviderConfig = {
  id: string;
  name: string;
  protocol: "openai" | "anthropic";
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
};
```

OpenAI 兼容要求：

- 支持 `/v1/chat/completions`
- 支持 `tools`
- 支持 `tool_choice`
- 支持 streaming

Anthropic 兼容要求：

- 支持 `/v1/messages`
- 支持 `tools`
- 支持 streaming

内部统一消息类型：

```ts
type AgentMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

type ToolCall = {
  id: string;
  name: string;
  input: unknown;
};
```

### 9.2 工具定义

```ts
type ToolRiskLevel =
  | "read"
  | "write"
  | "payment"
  | "external_download";

type ToolResult = {
  ok: boolean;
  data?: unknown;
  error?: {
    code: string;
    message: string;
    detail?: unknown;
  };
};

type ToolContext = {
  userId: "local";
  conversationId: string;
  requestId: string;
};

type AgentTool = {
  name: string;
  description: string;
  inputSchema: unknown;
  riskLevel: ToolRiskLevel;
  requiresConfirmation: boolean;
  execute(input: unknown, context: ToolContext): Promise<ToolResult>;
};
```

### 9.3 第一阶段工具清单

查询类工具：

- `zju.get_courses`
- `zju.get_timetable`
- `zju.get_assignments`
- `zju.get_quizzes`
- `zju.get_course_materials`
- `zju.get_classroom_resources`
- `zju.get_exams`
- `zju.get_network_account_status`
- `weather.get_current`
- `weather.get_forecast`

操作类工具：

- `zju.download_course_material`
- `zju.download_classroom_resource`
- `zju.submit_assignment`
- `zju.create_reminder`
- `zju.recharge_network_account`

风险策略：

| 工具 | 风险等级 | 是否必须确认 |
| --- | --- | --- |
| 查询课程 | `read` | 否 |
| 查询作业 | `read` | 否 |
| 查询考试 | `read` | 否 |
| 查询天气 | `read` | 否 |
| 创建提醒 | `write` | 是 |
| 下载单个资料 | `external_download` | 可配置，默认否 |
| 批量下载资料 | `external_download` | 是 |
| 提交作业 | `write` | 是 |
| 校网充值 | `payment` | 是 |

### 9.4 高风险确认流程

当模型调用高风险工具时，后端不得立即执行，而应返回 pending confirmation。

```ts
type PendingConfirmation = {
  id: string;
  conversationId: string;
  toolName: string;
  riskLevel: ToolRiskLevel;
  summary: string;
  inputPreview: unknown;
  expiresAt: string;
};
```

流程：

1. 用户向 Agent 发出请求。
2. LLM 返回工具调用。
3. 后端判断工具需要确认。
4. 后端保存 pending confirmation。
5. 前端弹窗展示确认信息。
6. 用户点击确认或拒绝。
7. 如果确认，后端执行工具并继续 Agent loop。
8. 如果拒绝，后端向模型注入“用户拒绝执行该工具”的结果。

## 10. 本地 API 设计

所有 API 使用统一响应结构：

```ts
type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

type ApiError = {
  code: string;
  message: string;
  detail?: unknown;
  retryable?: boolean;
};
```

### 10.1 设置与认证

```http
GET /api/settings
PUT /api/settings/model-providers
PUT /api/settings/zju-credential
POST /api/auth/validate
POST /api/auth/logout
GET /api/auth/status
```

### 10.2 Agent

```http
POST /api/agent/chat
GET /api/agent/events/:conversationId
POST /api/agent/confirm
POST /api/agent/cancel
GET /api/agent/conversations
GET /api/agent/conversations/:id
DELETE /api/agent/conversations/:id
```

### 10.3 校园服务

```http
GET /api/zju/courses
GET /api/zju/semesters
GET /api/zju/assignments
GET /api/zju/quizzes
POST /api/zju/assignments/:id/submit
GET /api/zju/materials
POST /api/zju/materials/download
GET /api/zju/classroom/resources
POST /api/zju/classroom/resources/download
GET /api/zju/timetable
GET /api/zju/exams
GET /api/zju/network/status
POST /api/zju/network/recharge
GET /api/weather/current
GET /api/weather/forecast
```

### 10.4 文件与下载

```http
GET /api/files/downloads
POST /api/files/open-folder
DELETE /api/files/downloads/:id
```

Electron 阶段可使用系统文件管理器打开目录。纯 Web 阶段只展示路径和下载状态。

## 11. 前端页面设计

### 11.1 首次启动向导

步骤：

1. 配置本地后端连接状态。
2. 配置大模型 provider。
3. 配置 ZJU 账号密码。
4. 验证登录。
5. 进入 Dashboard。

### 11.2 Dashboard

展示：

- 今日课程
- 最近作业
- 最近考试
- 最近提醒
- 天气
- 登录状态
- 模型状态

### 11.3 Agent 聊天页

功能：

- 普通对话
- 流式输出
- 工具调用过程展示
- 工具结果摘要展示
- 高风险确认弹窗
- 会话历史

### 11.4 课程页

功能：

- 课程列表
- 学期筛选
- 课程详情
- 课程资料
- 作业
- 测试

### 11.5 作业页

功能：

- 待提交作业
- 已提交作业
- 截止时间排序
- 上传文件
- 提交确认

### 11.6 智云课堂页

功能：

- 资源列表
- 课件下载
- 语音转文字文件下载
- 按课程筛选

### 11.7 考试与提醒页

功能：

- 课程表
- 考试列表
- 提醒设置
- 手动创建提醒

### 11.8 设置页

功能：

- 模型 provider 管理
- ZJU 账号管理
- 天气 provider 管理
- 下载目录
- 权限策略
- 清除本地数据
- 导出日志

## 12. 本地存储设计

### 12.1 SQLite 表建议

```sql
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  title TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE campus_cache (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  expires_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE downloads (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  status TEXT NOT NULL,
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  remind_at TEXT NOT NULL,
  source TEXT,
  metadata TEXT,
  enabled INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  input_summary TEXT,
  confirmed INTEGER,
  result TEXT,
  created_at TEXT NOT NULL
);
```

### 12.2 缓存策略

建议默认缓存时间：

| 数据 | 缓存时间 |
| --- | --- |
| 课程列表 | 30 分钟 |
| 作业列表 | 10 分钟 |
| 课程资料列表 | 30 分钟 |
| 考试安排 | 60 分钟 |
| 课程表 | 24 小时 |
| 天气 | 30 分钟 |

用户在 UI 中应能手动刷新。

## 13. 安全要求

必须满足：

- 本地 API 默认只绑定 `127.0.0.1`。
- 本地 API 必须有访问 token。
- ZJU 密码、API Key、cookie 不得出现在日志中。
- 错误信息返回前必须脱敏。
- 高风险操作必须记录审计日志。
- 用户可一键清除本地凭据、cookie、缓存、会话历史。
- 上传作业前必须校验文件存在、文件名、大小。
- 下载文件默认不覆盖已有文件。

建议实现：

- 对敏感配置使用 OS Keychain。
- 不可用时使用本地加密文件。
- 加密 key 可由系统 keychain 或用户本地机器信息派生，但不要把明文 key 写入配置。

## 14. Electron 兼容要求

第一阶段虽然不实现 Electron，但架构必须兼容：

- `apps/web` 构建产物可作为 Electron renderer。
- Electron main process 启动 `packages/server`。
- Renderer 仍通过 HTTP 或 IPC 调用本地服务。
- 本地下载、打开文件夹、系统通知由 Electron main process 或本地 server adapter 提供。
- Windows 安装包建议使用 `electron-builder`。

不要在 React 组件中直接写 Electron-only 代码。应通过平台适配层：

```ts
interface PlatformBridge {
  openFolder(path: string): Promise<void>;
  showNotification(input: NotificationInput): Promise<void>;
  selectFile(): Promise<string | null>;
}
```

## 15. Capacitor Android 兼容要求

第一阶段只保证架构兼容，不强制实现 Android 打包。

需要注意：

- Android 上运行 Node 本地服务可能需要额外 runtime 或插件。
- 若本地 Node 不稳定，可在第二阶段实现 Capacitor 原生插件，或允许用户连接自托管后端。
- 前端必须避免依赖浏览器不可用的 Node API。
- 文件下载、通知、后台定时任务需要 Capacitor 插件适配。

因此：

- `core`、`llm`、前端 UI 必须保持平台无关。
- 校园服务和凭据存储必须通过 adapter 抽象。
- 不要把桌面专用能力写死在业务层。

## 16. MVP 开发路线

### 阶段 1：项目骨架

- 创建 pnpm monorepo。
- 创建 React + Vite 前端。
- 创建 Node + TypeScript 本地 API 服务。
- 创建 `core`、`llm`、`zju-services` 包。
- 配置 ESLint、Prettier、TypeScript project references。
- 在后端服务包中通过包管理器安装 `login-zju`，不要复制本仓库的 `login-ZJU/` 目录。

验收：

- 前端可启动。
- 后端可启动。
- 前端能请求后端健康检查 API。

### 阶段 2：配置与登录

- 实现模型 provider 配置。
- 实现 ZJU 凭据保存。
- 以 npm 依赖方式接入 `login-zju`。
- 实现登录验证。
- 实现服务实例管理。

验收：

- 用户可在设置页输入 ZJU 账号密码。
- 后端能验证统一身份认证。
- 登录失败时有明确错误。
- 日志中不出现密码。

### 阶段 3：学在浙大核心功能

- 获取学期。
- 获取课程。
- 获取作业。
- 获取课程资料。
- 下载课程资料。

验收：

- Dashboard 可展示课程和近期作业。
- 课程页可展示课程资料。
- 用户可下载资料到本地目录。

### 阶段 4：教务网课程表与考试

- 获取课程表。
- 获取考试安排。
- 创建提醒数据。

验收：

- 页面可展示课程表。
- 页面可展示考试安排。
- 可看到默认提醒计划。

### 阶段 5：LLM 与 Agent 工具

- 实现 OpenAI 兼容 adapter。
- 实现 Anthropic 兼容 adapter。
- 实现 tool registry。
- 注册查询类工具。
- 实现 Agent 聊天流。

验收：

- 用户可问“我最近有哪些作业”。
- Agent 能调用工具并总结结果。
- 用户可问“明天杭州天气怎么样”。

### 阶段 6：高风险确认

- 实现 pending confirmation。
- 前端实现确认弹窗。
- 接入下载、作业提交、校网充值等高风险工具。

验收：

- Agent 不能静默提交作业。
- Agent 不能静默充值。
- 用户拒绝后，Agent 能继续对话并说明未执行。

### 阶段 7：智云课堂与校网充值

- 实现智云课堂资源获取。
- 实现课件和语音转文字文件下载。
- 实现校网状态查询。
- 实现校网充值准备流程。

验收：

- 智云课堂页面可展示资源。
- 可以下载课件和转文字文件。
- 校网充值必须展示确认。

## 17. 测试计划

### 17.1 单元测试

必须覆盖：

- OpenAI 请求转换。
- Anthropic 请求转换。
- tool call 解析。
- 工具 schema 校验。
- 高风险工具确认判断。
- API response envelope。
- 校园服务返回数据解析。

### 17.2 集成测试

必须覆盖：

- 前端调用本地 API 健康检查。
- 设置模型 provider。
- 设置 ZJU 凭据。
- 登录验证失败路径。
- Agent 调用查询工具。
- Agent 触发高风险工具并等待确认。
- 用户确认后工具执行。
- 用户拒绝后工具不执行。

### 17.3 手动验收场景

必须验证：

- 首次打开应用后，可以完成配置向导。
- 配置正确账号密码后，可以获取课程列表。
- 可以看到作业和考试。
- 可以下载课程资料。
- 可以通过 Agent 查询“我最近有什么作业”。
- 可以通过 Agent 查询天气。
- 作业提交前一定出现确认弹窗。
- 校网充值前一定出现确认弹窗。
- 模型 API Key 错误时提示清晰。
- ZJU 登录失败时提示清晰。
- 清除本地数据后，需要重新配置。

## 18. 错误码建议

```ts
type ErrorCode =
  | "CONFIG_MISSING"
  | "MODEL_PROVIDER_INVALID"
  | "MODEL_AUTH_FAILED"
  | "ZJU_CREDENTIAL_MISSING"
  | "ZJU_AUTH_FAILED"
  | "ZJU_SERVICE_LOGIN_FAILED"
  | "ZJU_SERVICE_UNAVAILABLE"
  | "ZJU_RESPONSE_PARSE_FAILED"
  | "TOOL_INPUT_INVALID"
  | "TOOL_CONFIRMATION_REQUIRED"
  | "TOOL_CONFIRMATION_REJECTED"
  | "FILE_NOT_FOUND"
  | "FILE_DOWNLOAD_FAILED"
  | "ASSIGNMENT_SUBMIT_FAILED"
  | "NETWORK_RECHARGE_FAILED"
  | "WEATHER_PROVIDER_FAILED"
  | "UNKNOWN_ERROR";
```

错误返回示例：

```json
{
  "ok": false,
  "error": {
    "code": "ZJU_AUTH_FAILED",
    "message": "统一身份认证失败，请检查账号密码或网络状态。",
    "retryable": true
  }
}
```

## 19. 给实现模型的注意事项

实现时必须遵守：

- 不要把 `login-ZJU` 放到浏览器前端。
- 不要复制当前仓库中的 `login-ZJU/` 源码目录；应通过 npm 包安装。
- 不要复制 `fiz` 代码；`fiz` 只用于理解接口和业务行为。
- 不要让前端保存 ZJU 密码、cookie、LLM API Key。
- 不要先实现 Electron 或 Android 而忽略 Web MVP。
- 不要绕过高风险确认机制。
- 不要把所有校园功能写在一个大文件里。
- 不要让 LLM 直接拼接任意 URL 请求校园服务。
- 不要在日志中输出敏感信息。
- 不要默认监听 `0.0.0.0`。

优先完成：

1. 本地服务可启动。
2. 前端可连接本地服务。
3. 配置页可保存模型和 ZJU 凭据。
4. ZJU 登录可验证。
5. 学在浙大课程/作业/资料可展示。
6. Agent 可调用查询工具。
7. 高风险确认可用。

## 20. 默认假设

如无额外说明，开发时按以下默认假设执行：

- 部署形态：本地优先。
- 前端技术栈：React + Vite + TypeScript。
- 后端技术栈：Node.js + TypeScript。
- 大模型适配：自研轻量适配层。
- 登录库：通过 npm 包 `login-zju` 安装，来源项目为 `https://github.com/5dbwat4/login-ZJU.git`。
- `fiz`：仅作为实现参考，非必要情况下不复制其代码。
- 第一阶段不要求完成 Electron 和 Android 打包。
- 第一阶段必须为 Electron 和 Capacitor 保留架构兼容性。
- 查询类工具可直接执行。
- 作业提交、校网充值、批量下载、创建提醒默认需要用户确认。
- 默认城市为杭州。
- 默认课程提醒为课前 15 分钟。
- 默认考试提醒为考前 1 天、2 小时、30 分钟。
