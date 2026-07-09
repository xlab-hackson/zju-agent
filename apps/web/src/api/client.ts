import type {
  ApiResponse,
  AuthStatus,
  Assignment,
  Course,
  CourseMaterial,
  CredentialStatus,
  DownloadMaterialInput,
  DownloadedFile,
  Exam,
  ModelProviderConfig,
  PendingConfirmation,
  Quiz,
  SubmitAssignmentInput,
  TimetableEntry,
  ToolResult,
  ZjuCredential
} from "@zju-agent/core";

const defaultBaseUrl = "http://127.0.0.1:4317";

export type HealthResponse = {
  status: string;
  service: string;
  time: string;
};

export async function getHealth(baseUrl = defaultBaseUrl): Promise<ApiResponse<HealthResponse>> {
  const response = await fetch(`${baseUrl}/api/health`);
  return (await response.json()) as ApiResponse<HealthResponse>;
}

export type SafeSettings = {
  apiBaseUrl: string;
  credentialStatus: CredentialStatus;
  modelProviders: Array<{
    id: string;
    name: string;
    protocol: "openai" | "anthropic";
    baseUrl: string;
    model: string;
    enabled: boolean;
    hasApiKey: boolean;
  }>;
};

export async function getSettings(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<SafeSettings>> {
  const response = await fetch(`${baseUrl}/api/settings`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<SafeSettings>;
}

export async function setModelProviders(
  token: string,
  providers: ModelProviderConfig[],
  baseUrl = defaultBaseUrl
): Promise<ApiResponse<CredentialStatus>> {
  const response = await fetch(`${baseUrl}/api/settings/model-providers`, {
    method: "PUT",
    headers: {
      ...authHeaders(token),
      "content-type": "application/json"
    },
    body: JSON.stringify(providers)
  });
  return (await response.json()) as ApiResponse<CredentialStatus>;
}

export async function setZjuCredential(
  token: string,
  credential: ZjuCredential,
  baseUrl = defaultBaseUrl
): Promise<ApiResponse<CredentialStatus>> {
  const response = await fetch(`${baseUrl}/api/settings/zju-credential`, {
    method: "PUT",
    headers: {
      ...authHeaders(token),
      "content-type": "application/json"
    },
    body: JSON.stringify(credential)
  });
  return (await response.json()) as ApiResponse<CredentialStatus>;
}

export async function validateZjuCredential(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<AuthStatus>> {
  const response = await fetch(`${baseUrl}/api/auth/validate`, {
    method: "POST",
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<AuthStatus>;
}

export async function getCourses(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<Course[]>> {
  const response = await fetch(`${baseUrl}/api/zju/courses`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<Course[]>;
}

export async function getAssignments(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<Assignment[]>> {
  const response = await fetch(`${baseUrl}/api/zju/assignments`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<Assignment[]>;
}

export type ToolCallDecision =
  | { status: "executed"; result: ToolResult }
  | { status: "pending_confirmation"; confirmation: PendingConfirmation };

export async function requestAssignmentSubmit(
  token: string,
  input: SubmitAssignmentInput,
  baseUrl = defaultBaseUrl
): Promise<ApiResponse<ToolCallDecision>> {
  const response = await fetch(`${baseUrl}/api/zju/assignments/${encodeURIComponent(input.assignmentId)}/submit`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "content-type": "application/json"
    },
    body: JSON.stringify({
      filePath: input.filePath,
      comment: input.comment
    })
  });
  return (await response.json()) as ApiResponse<ToolCallDecision>;
}

export async function confirmToolCall(
  token: string,
  id: string,
  baseUrl = defaultBaseUrl
): Promise<ApiResponse<ToolResult>> {
  const response = await fetch(`${baseUrl}/api/agent/confirm`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "content-type": "application/json"
    },
    body: JSON.stringify({ id })
  });
  return (await response.json()) as ApiResponse<ToolResult>;
}

export async function cancelToolCall(token: string, id: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<ToolResult>> {
  const response = await fetch(`${baseUrl}/api/agent/cancel`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "content-type": "application/json"
    },
    body: JSON.stringify({ id })
  });
  return (await response.json()) as ApiResponse<ToolResult>;
}

export type AgentChatResult =
  | {
      status: "completed";
      conversationId: string;
      content: string;
    }
  | {
      status: "pending_confirmation";
      conversationId: string;
      content: string;
      confirmation: PendingConfirmation;
    };

export async function sendAgentMessage(
  token: string,
  input: { conversationId?: string; message: string },
  baseUrl = defaultBaseUrl
): Promise<ApiResponse<AgentChatResult>> {
  const response = await fetch(`${baseUrl}/api/agent/chat`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "content-type": "application/json"
    },
    body: JSON.stringify(input)
  });
  return (await response.json()) as ApiResponse<AgentChatResult>;
}

export async function getQuizzes(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<Quiz[]>> {
  const response = await fetch(`${baseUrl}/api/zju/quizzes`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<Quiz[]>;
}

export async function getExams(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<Exam[]>> {
  const response = await fetch(`${baseUrl}/api/zju/exams`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<Exam[]>;
}

export async function getTimetable(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<TimetableEntry[]>> {
  const response = await fetch(`${baseUrl}/api/zju/timetable`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<TimetableEntry[]>;
}

export async function getCourseMaterials(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<CourseMaterial[]>> {
  const response = await fetch(`${baseUrl}/api/zju/materials`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<CourseMaterial[]>;
}

export async function downloadCourseMaterial(
  token: string,
  input: DownloadMaterialInput,
  baseUrl = defaultBaseUrl
): Promise<ApiResponse<DownloadedFile>> {
  const response = await fetch(`${baseUrl}/api/zju/materials/download`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "content-type": "application/json"
    },
    body: JSON.stringify(input)
  });
  return (await response.json()) as ApiResponse<DownloadedFile>;
}

export async function getDownloads(token: string, baseUrl = defaultBaseUrl): Promise<ApiResponse<DownloadedFile[]>> {
  const response = await fetch(`${baseUrl}/api/files/downloads`, {
    headers: authHeaders(token)
  });
  return (await response.json()) as ApiResponse<DownloadedFile[]>;
}

function authHeaders(token: string): HeadersInit {
  return {
    authorization: `Bearer ${token}`
  };
}
