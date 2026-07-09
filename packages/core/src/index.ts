import { z } from "zod";

export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  detail: z.unknown().optional(),
  retryable: z.boolean().optional()
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export function ok<T>(data: T): ApiResponse<T> {
  return { ok: true, data };
}

export function err(error: ApiError): ApiResponse<never> {
  return { ok: false, error };
}

export const serviceKeySchema = z.enum([
  "zjuam",
  "courses",
  "classroom",
  "zdbk",
  "form",
  "yqfkgl",
  "open",
  "cc98",
  "eta",
  "apiLib",
  "bookingLib",
  "alt"
]);

export type ServiceKey = z.infer<typeof serviceKeySchema>;

export const zjuCredentialSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1)
});

export type ZjuCredential = z.infer<typeof zjuCredentialSchema>;

export type AuthStatus = {
  ok: boolean;
  username?: string;
  message?: string;
  services?: Partial<Record<ServiceKey, boolean>>;
};

export type CredentialStatus = {
  hasZjuCredential: boolean;
  zjuUsernameMasked?: string;
  hasModelApiKey: boolean;
  modelProviderName?: string;
};

export type Semester = {
  id: string;
  name: string;
  isActive: boolean;
};

export type Course = {
  id: string;
  name: string;
  semesterId: string;
  teachingClassName?: string;
  isActive: boolean;
};

export type CourseFile = {
  id: string;
  referenceId?: string;
  name: string;
  size?: number;
  mimeType?: string;
};

export type CourseMaterial = {
  id: string;
  courseId: string;
  courseName?: string;
  title: string;
  files: CourseFile[];
};

export type DownloadMaterialInput = {
  uploadId: string;
  fileName: string;
  courseName?: string;
  materialTitle?: string;
  preferPdf?: boolean;
};

export type DownloadedFile = {
  id: string;
  source: string;
  fileName: string;
  filePath: string;
  status: "completed" | "failed";
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export const downloadMaterialInputSchema = z.object({
  uploadId: z.string().min(1),
  fileName: z.string().min(1),
  courseName: z.string().optional(),
  materialTitle: z.string().optional(),
  preferPdf: z.boolean().optional()
});

export type Assignment = {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  deadline?: string;
  submitted: boolean;
  description?: string;
  attachments: CourseFile[];
};

export type Quiz = {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  deadline?: string;
  submitted: boolean;
  url?: string;
};

export type SubmitAssignmentInput = {
  assignmentId: string;
  filePath: string;
  comment?: string;
};

export type SubmitAssignmentResult = {
  assignmentId: string;
  uploadId: string;
  submitted: boolean;
};

export const submitAssignmentInputSchema = z.object({
  assignmentId: z.string().min(1),
  filePath: z.string().min(1),
  comment: z.string().optional()
});

export type AuditLog = {
  id: string;
  action: string;
  riskLevel: ToolRiskLevel;
  inputSummary?: string;
  confirmed: boolean;
  result: "success" | "failure" | "cancelled";
  createdAt: string;
};

export type TimetableEntry = {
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

export type Exam = {
  id: string;
  courseName: string;
  time?: string;
  location?: string;
  seat?: string;
  semester?: string;
};

export type ToolRiskLevel = "read" | "write" | "payment" | "external_download";

export type ToolResult = {
  ok: boolean;
  data?: unknown;
  error?: ApiError;
};

export type ToolContext = {
  userId: "local";
  conversationId: string;
  requestId: string;
};

export type AgentTool = {
  name: string;
  description: string;
  inputSchema: unknown;
  riskLevel: ToolRiskLevel;
  requiresConfirmation: boolean;
  execute(input: unknown, context: ToolContext): Promise<ToolResult>;
};

export type PendingConfirmation = {
  id: string;
  conversationId: string;
  toolName: string;
  riskLevel: ToolRiskLevel;
  summary: string;
  inputPreview: unknown;
  expiresAt: string;
};

export type ModelProviderConfig = {
  id: string;
  name: string;
  protocol: "openai" | "anthropic";
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
};

export const modelProviderConfigSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  protocol: z.enum(["openai", "anthropic"]),
  baseUrl: z.string().url(),
  apiKey: z.string().min(1),
  model: z.string().min(1),
  enabled: z.boolean()
});

export const modelProviderConfigListSchema = z.array(modelProviderConfigSchema);
