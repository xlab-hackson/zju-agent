import { useQuery } from "@tanstack/react-query";
import type { DownloadMaterialInput, PendingConfirmation } from "@zju-agent/core";
import type { ModelProviderConfig } from "@zju-agent/core";
import { useState } from "react";
import {
  cancelToolCall,
  confirmToolCall,
  downloadCourseMaterial,
  getAssignments,
  getCourseMaterials,
  getCourses,
  getDownloads,
  getHealth,
  getQuizzes,
  getSettings,
  requestAssignmentSubmit,
  sendAgentMessage,
  setModelProviders,
  setZjuCredential,
  validateZjuCredential
} from "../api/client.js";
import { useLocalApiStore } from "../stores/localApiStore.js";

export function App() {
  const { token, setToken } = useLocalApiStore();
  const [draftToken, setDraftToken] = useState(token);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [assignmentInputs, setAssignmentInputs] = useState<Record<string, { filePath: string; comment: string }>>({});
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [providerDraft, setProviderDraft] = useState<ModelProviderConfig>({
    id: "default",
    name: "Default",
    protocol: "openai",
    baseUrl: "https://api.openai.com",
    apiKey: "",
    model: "gpt-4.1-mini",
    enabled: true
  });
  const [chatInput, setChatInput] = useState("");
  const [chatConversationId, setChatConversationId] = useState<string | undefined>();
  const [chatMessages, setChatMessages] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => getHealth(),
    refetchInterval: 10_000
  });
  const settings = useQuery({
    queryKey: ["settings", token],
    queryFn: () => getSettings(token),
    enabled: token.length > 0
  });
  const campusQueryEnabled = token.length > 0 && settings.data?.ok === true;
  const courses = useQuery({
    queryKey: ["courses", token],
    queryFn: () => getCourses(token),
    enabled: campusQueryEnabled
  });
  const assignments = useQuery({
    queryKey: ["assignments", token],
    queryFn: () => getAssignments(token),
    enabled: campusQueryEnabled
  });
  const quizzes = useQuery({
    queryKey: ["quizzes", token],
    queryFn: () => getQuizzes(token),
    enabled: campusQueryEnabled
  });
  const materials = useQuery({
    queryKey: ["materials", token],
    queryFn: () => getCourseMaterials(token),
    enabled: campusQueryEnabled
  });
  const downloads = useQuery({
    queryKey: ["downloads", token],
    queryFn: () => getDownloads(token),
    enabled: campusQueryEnabled
  });

  const isConnected = health.data?.ok === true;
  const healthMessage = getHealthMessage();

  function getHealthMessage(): string {
    if (health.isLoading) {
      return "正在检查 127.0.0.1:4317...";
    }
    if (health.data?.ok) {
      return `服务正常，最近响应时间 ${health.data.data.time}`;
    }
    return "未连接到本地 API 服务，请先启动 packages/server。";
  }

  async function handleSaveCredential(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionMessage("正在保存凭据...");
    const saved = await setZjuCredential(token, { username, password });
    if (!saved.ok) {
      setActionMessage(saved.error.message);
      return;
    }
    setPassword("");
    setActionMessage(`已保存账号 ${saved.data.zjuUsernameMasked ?? ""}`);
    await settings.refetch();
  }

  async function handleValidateCredential() {
    setActionMessage("正在验证统一身份认证...");
    const result = await validateZjuCredential(token);
    if (!result.ok) {
      setActionMessage(result.error.message);
      return;
    }
    setActionMessage(result.data.ok ? "ZJU 登录验证成功" : `ZJU 登录验证失败：${result.data.message ?? "未知错误"}`);
  }

  async function handleSaveProvider(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionMessage("正在保存模型 provider...");
    const result = await setModelProviders(token, [providerDraft]);
    if (!result.ok) {
      setActionMessage(result.error.message);
      return;
    }
    setProviderDraft((current) => ({ ...current, apiKey: "" }));
    setActionMessage(`已保存模型 provider：${providerDraft.name}`);
    await settings.refetch();
  }

  async function handleDownloadFirstFile(materialIndex: number) {
    if (!materials.data?.ok) {
      return;
    }
    const material = materials.data.data[materialIndex];
    const file = material?.files[0];
    if (!material || !file) {
      return;
    }

    setActionMessage(`正在下载 ${file.name}...`);
    const input: DownloadMaterialInput = {
      uploadId: file.id,
      fileName: file.name,
      materialTitle: material.title
    };
    if (material.courseName) {
      input.courseName = material.courseName;
    }
    const result = await downloadCourseMaterial(token, input);
    if (!result.ok) {
      setActionMessage(result.error.message);
      return;
    }
    setActionMessage(`已下载到 ${result.data.filePath}`);
    await downloads.refetch();
  }

  async function handleRequestAssignmentSubmit(assignmentId: string) {
    const input = assignmentInputs[assignmentId];
    if (!input?.filePath) {
      setActionMessage("请先输入要提交的本机文件路径。");
      return;
    }

    setActionMessage("正在创建提交确认...");
    const submitInput = {
      assignmentId,
      filePath: input.filePath
    };
    const result = await requestAssignmentSubmit(token, input.comment ? { ...submitInput, comment: input.comment } : submitInput);
    if (!result.ok) {
      setActionMessage(result.error.message);
      return;
    }
    if (result.data.status === "pending_confirmation") {
      setPendingConfirmation(result.data.confirmation);
      setActionMessage("请确认后再提交作业。");
      return;
    }
    setActionMessage(result.data.result.ok ? "作业提交已执行。" : (result.data.result.error?.message ?? "作业提交失败。"));
  }

  async function handleConfirmPending() {
    if (!pendingConfirmation) {
      return;
    }
    setActionMessage("正在执行已确认的操作...");
    const result = await confirmToolCall(token, pendingConfirmation.id);
    if (!result.ok) {
      setActionMessage(result.error.message);
      return;
    }
    setPendingConfirmation(null);
    setActionMessage(result.data.ok ? "作业提交成功。" : (result.data.error?.message ?? "作业提交失败。"));
    await assignments.refetch();
  }

  async function handleCancelPending() {
    if (!pendingConfirmation) {
      return;
    }
    const result = await cancelToolCall(token, pendingConfirmation.id);
    setPendingConfirmation(null);
    setActionMessage(result.ok ? "已取消操作。" : result.error.message);
  }

  function updateAssignmentInput(assignmentId: string, patch: Partial<{ filePath: string; comment: string }>) {
    setAssignmentInputs((current) => ({
      ...current,
      [assignmentId]: {
        filePath: current[assignmentId]?.filePath ?? "",
        comment: current[assignmentId]?.comment ?? "",
        ...patch
      }
    }));
  }

  async function handleSendChat(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message) {
      return;
    }
    setChatInput("");
    setChatMessages((current) => [...current, { role: "user", content: message }]);
    const result = await sendAgentMessage(token, {
      ...(chatConversationId !== undefined ? { conversationId: chatConversationId } : {}),
      message
    });
    if (!result.ok) {
      setChatMessages((current) => [...current, { role: "assistant", content: result.error.message }]);
      return;
    }
    setChatConversationId(result.data.conversationId);
    if (result.data.status === "pending_confirmation") {
      setPendingConfirmation(result.data.confirmation);
      setChatMessages((current) => [...current, { role: "assistant", content: result.data.content || "需要你确认后才能继续。" }]);
      return;
    }
    setChatMessages((current) => [...current, { role: "assistant", content: result.data.content }]);
  }

  return (
    <main className="app-shell">
      <section className="topbar">
        <div>
          <p className="eyebrow">ZJU Campus Agent</p>
          <h1>浙大校园智能助手</h1>
        </div>
        <span className={isConnected ? "status status-ok" : "status status-bad"}>
          {isConnected ? "本地后端已连接" : "等待本地后端"}
        </span>
      </section>

      <section className="layout">
        <nav className="sidebar" aria-label="主导航">
          <a className="nav-item active" href="/">
            Dashboard
          </a>
          <a className="nav-item" href="/">
            Agent
          </a>
          <a className="nav-item" href="/">
            课程
          </a>
          <a className="nav-item" href="/">
            作业
          </a>
          <a className="nav-item" href="/">
            设置
          </a>
        </nav>

        <section className="content">
          <div className="panel">
            <h2>本地服务</h2>
            <p>{healthMessage}</p>
          </div>

          <div className="settings-panel">
            <section className="panel">
              <h2>本地 API Token</h2>
              <div className="inline-form">
                <input
                  value={draftToken}
                  onChange={(event) => setDraftToken(event.target.value)}
                  placeholder="输入服务启动时的 ZJU_AGENT_TOKEN"
                  type="password"
                />
                <button type="button" onClick={() => setToken(draftToken.trim())}>
                  保存
                </button>
              </div>
              <p>
                {token
                  ? settings.data?.ok
                    ? "受保护接口已连接"
                    : "Token 已保存，等待设置接口响应"
                  : "未配置 token 时只能检查 health。"}
              </p>
            </section>

            <section className="panel">
              <h2>ZJU 账号</h2>
              <p>
                {settings.data?.ok && settings.data.data.credentialStatus.hasZjuCredential
                  ? `已保存账号 ${settings.data.data.credentialStatus.zjuUsernameMasked ?? ""}`
                  : "尚未保存账号。"}
              </p>
              <form className="credential-form" onSubmit={handleSaveCredential}>
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="学号"
                  autoComplete="username"
                />
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="统一认证密码"
                  type="password"
                  autoComplete="current-password"
                />
                <div className="button-row">
                  <button type="submit" disabled={!token || !username || !password}>
                    保存账号
                  </button>
                  <button type="button" disabled={!token} onClick={handleValidateCredential}>
                    验证登录
                  </button>
                </div>
              </form>
              {actionMessage ? <p className="action-message">{actionMessage}</p> : null}
            </section>

            <section className="panel">
              <h2>模型 Provider</h2>
              <p>
                {settings.data?.ok && settings.data.data.credentialStatus.hasModelApiKey
                  ? `已启用 ${settings.data.data.credentialStatus.modelProviderName ?? "模型"}`
                  : "尚未配置模型 API Key。"}
              </p>
              <form className="credential-form" onSubmit={handleSaveProvider}>
                <input
                  value={providerDraft.name}
                  onChange={(event) => setProviderDraft((current) => ({ ...current, name: event.target.value }))}
                  placeholder="名称"
                />
                <select
                  value={providerDraft.protocol}
                  onChange={(event) =>
                    setProviderDraft((current) => ({ ...current, protocol: event.target.value as ModelProviderConfig["protocol"] }))
                  }
                >
                  <option value="openai">OpenAI compatible</option>
                  <option value="anthropic">Anthropic compatible</option>
                </select>
                <input
                  value={providerDraft.baseUrl}
                  onChange={(event) => setProviderDraft((current) => ({ ...current, baseUrl: event.target.value }))}
                  placeholder="Base URL"
                />
                <input
                  value={providerDraft.model}
                  onChange={(event) => setProviderDraft((current) => ({ ...current, model: event.target.value }))}
                  placeholder="模型名"
                />
                <input
                  value={providerDraft.apiKey}
                  onChange={(event) => setProviderDraft((current) => ({ ...current, apiKey: event.target.value }))}
                  placeholder="API Key"
                  type="password"
                />
                <button type="submit" disabled={!token || !providerDraft.apiKey || !providerDraft.model || !providerDraft.baseUrl}>
                  保存模型
                </button>
              </form>
            </section>
          </div>

          <section className="panel chat-panel">
            <h2>Agent</h2>
            <div className="chat-log">
              {chatMessages.length > 0 ? (
                chatMessages.map((message, index) => (
                  <article className={`chat-message chat-${message.role}`} key={`${message.role}-${index}`}>
                    <strong>{message.role === "user" ? "你" : "助手"}</strong>
                    <p>{message.content}</p>
                  </article>
                ))
              ) : (
                <p>配置模型后可以询问“我最近有什么作业”或“列出我的课程资料”。</p>
              )}
            </div>
            <form className="chat-form" onSubmit={handleSendChat}>
              <input value={chatInput} onChange={(event) => setChatInput(event.target.value)} placeholder="输入问题" />
              <button type="submit" disabled={!token || !chatInput.trim()}>
                发送
              </button>
            </form>
          </section>

          <div className="grid">
            <article className="metric-card">
              <span>课程</span>
              <strong>{courses.data?.ok ? courses.data.data.length : "..."}</strong>
            </article>
            <article className="metric-card">
              <span>最近作业</span>
              <strong>{assignments.data?.ok ? assignments.data.data.length : "..."}</strong>
            </article>
            <article className="metric-card">
              <span>测试/小测</span>
              <strong>{quizzes.data?.ok ? quizzes.data.data.length : "..."}</strong>
            </article>
          </div>

          <div className="summary-panel">
            <section className="panel">
              <h2>最近作业</h2>
              {assignments.data?.ok && assignments.data.data.length > 0 ? (
                <div className="compact-list">
                  {assignments.data.data.slice(0, 5).map((assignment) => (
                    <article className="compact-row" key={assignment.id}>
                      <strong>{assignment.title}</strong>
                      <span>{assignment.courseName}</span>
                      <div className="assignment-submit">
                        <input
                          value={assignmentInputs[assignment.id]?.filePath ?? ""}
                          onChange={(event) => updateAssignmentInput(assignment.id, { filePath: event.target.value })}
                          placeholder="本机文件路径，例如 /Users/me/homework.pdf"
                        />
                        <input
                          value={assignmentInputs[assignment.id]?.comment ?? ""}
                          onChange={(event) => updateAssignmentInput(assignment.id, { comment: event.target.value })}
                          placeholder="评论，可留空"
                        />
                        <button type="button" disabled={!token} onClick={() => handleRequestAssignmentSubmit(assignment.id)}>
                          提交
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p>{assignments.isFetching ? "正在加载作业..." : "暂无未关闭作业。"}</p>
              )}
            </section>

            <section className="panel">
              <h2>测试/小测</h2>
              {quizzes.data?.ok && quizzes.data.data.length > 0 ? (
                <div className="compact-list">
                  {quizzes.data.data.slice(0, 5).map((quiz) => (
                    <article className="compact-row" key={quiz.id}>
                      <strong>{quiz.title}</strong>
                      <span>{quiz.courseName}</span>
                    </article>
                  ))}
                </div>
              ) : (
                <p>{quizzes.isFetching ? "正在加载测试..." : "暂无未关闭测试。"}</p>
              )}
            </section>
          </div>

          {pendingConfirmation ? (
            <section className="panel confirmation-panel">
              <h2>确认操作</h2>
              <p>{pendingConfirmation.summary}</p>
              <pre>{JSON.stringify(pendingConfirmation.inputPreview, null, 2)}</pre>
              <div className="button-row">
                <button type="button" onClick={handleConfirmPending}>
                  确认执行
                </button>
                <button type="button" className="secondary-button" onClick={handleCancelPending}>
                  取消
                </button>
              </div>
            </section>
          ) : null}

          <section className="panel materials-panel">
            <div className="section-heading">
              <div>
                <h2>课程资料</h2>
                <p>
                  {materials.isFetching
                    ? "正在加载资料..."
                    : materials.data?.ok
                      ? `共 ${materials.data.data.length} 条资料`
                      : "配置 token 和 ZJU 账号后可加载资料。"}
                </p>
              </div>
              <button type="button" disabled={!token || materials.isFetching} onClick={() => materials.refetch()}>
                刷新
              </button>
            </div>
            <div className="material-list">
              {materials.data?.ok
                ? materials.data.data.slice(0, 8).map((material, index) => (
                    <article className="material-row" key={material.id}>
                      <div>
                        <strong>{material.title}</strong>
                        <span>{material.courseName ?? material.courseId}</span>
                      </div>
                      <button type="button" disabled={material.files.length === 0} onClick={() => handleDownloadFirstFile(index)}>
                        下载首个文件
                      </button>
                    </article>
                  ))
                : null}
            </div>
          </section>

          <section className="panel downloads-panel">
            <h2>下载记录</h2>
            {downloads.data?.ok && downloads.data.data.length > 0 ? (
              <div className="download-list">
                {downloads.data.data.slice(0, 5).map((download) => (
                  <article className="download-row" key={download.id}>
                    <strong>{download.fileName}</strong>
                    <span>{download.filePath}</span>
                  </article>
                ))}
              </div>
            ) : (
              <p>暂无下载记录。</p>
            )}
          </section>
        </section>
      </section>
    </main>
  );
}
