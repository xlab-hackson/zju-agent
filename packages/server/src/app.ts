import cors from "@fastify/cors";
import { downloadMaterialInputSchema, err, modelProviderConfigListSchema, ok, zjuCredentialSchema } from "@zju-agent/core";
import type { AuditLog, SubmitAssignmentInput, ToolRiskLevel } from "@zju-agent/core";
import { CoursesServiceAdapter, InMemoryAuthSessionManager, ZdbkServiceAdapter } from "@zju-agent/zju-services";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { nanoid } from "nanoid";
import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { z } from "zod";
import { AgentService } from "./agent/agent-service.js";
import { ConfirmationStore } from "./agent/confirmation-store.js";
import { ToolRegistry } from "./agent/tool-registry.js";
import { createInitialTools } from "./agent/tools.js";
import type { ServerConfig } from "./config.js";
import { DownloadManager } from "./files/download-manager.js";
import { AuditStore } from "./storage/audit-store.js";
import { DownloadStore } from "./storage/download-store.js";
import { LocalStore } from "./storage/local-store.js";

const publicRoutes = new Set(["/api/health"]);
const toolCallSchema = z.object({
  conversationId: z.string().min(1).default("default"),
  requestId: z.string().min(1).default("manual"),
  toolName: z.string().min(1),
  input: z.unknown().optional()
});
const agentChatSchema = z.object({
  conversationId: z.string().min(1).optional(),
  message: z.string().min(1)
});
const confirmationSchema = z.object({
  id: z.string().min(1)
});
const optionalCourseQuerySchema = z.object({
  courseId: z.string().optional()
});
const assignmentSubmitRouteParamsSchema = z.object({
  id: z.string().min(1)
});
const assignmentSubmitBodySchema = z.object({
  filePath: z.string().min(1),
  comment: z.string().optional()
});

export async function createApp(config: ServerConfig): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info",
      redact: ["req.headers.authorization", "body.password", "body.apiKey"]
    }
  });

  const authManager = new InMemoryAuthSessionManager();
  const store = new LocalStore(config.dataDir, config.credentialSecret);
  const savedCredential = await store.getZjuCredential();
  if (savedCredential) {
    await authManager.setCredential(savedCredential);
  }
  const confirmations = new ConfirmationStore();
  const toolRegistry = new ToolRegistry(confirmations);
  const coursesService = new CoursesServiceAdapter(() => authManager.getService("courses"));
  const zdbkService = new ZdbkServiceAdapter(() => authManager.getService("zdbk"), () => authManager.getUsername());
  const downloadStore = new DownloadStore(config.dataDir);
  const downloadManager = new DownloadManager(config.downloadDir, downloadStore);
  const auditStore = new AuditStore(config.dataDir);
  async function downloadCourseMaterial(input: z.infer<typeof downloadMaterialInputSchema>) {
    const normalized = normalizeDownloadMaterialInput(input);
    const fetchOptions: { fileName?: string; preferPdf?: boolean } = { fileName: normalized.fileName };
    if (normalized.preferPdf !== undefined) {
      fetchOptions.preferPdf = normalized.preferPdf;
    }
    const response = await coursesService.fetchUpload(normalized.uploadId, fetchOptions);
    return downloadManager.saveCourseMaterial(normalized, response);
  }
  async function submitAssignment(input: SubmitAssignmentInput) {
    let checked: Awaited<ReturnType<typeof validateAssignmentSubmission>> | null = null;
    try {
      checked = await validateAssignmentSubmission(input, coursesService);
      const uploaded = await coursesService.uploadAssignmentFile(checked.filePath);
      const result = await coursesService.submitAssignment({
        assignmentId: checked.assignmentId,
        uploadId: uploaded.uploadId,
        ...(checked.comment !== undefined ? { comment: checked.comment } : {})
      });
      await auditStore.add(
        createAuditLog({
          action: "zju.submit_assignment",
          riskLevel: "write",
          confirmed: true,
          result: "success",
          inputSummary: `${checked.assignment.courseName} / ${checked.assignment.title} / ${basename(checked.filePath)}`
        })
      );
      return result;
    } catch (error) {
      await auditStore.add(
        createAuditLog({
          action: "zju.submit_assignment",
          riskLevel: "write",
          confirmed: true,
          result: "failure",
          inputSummary: checked
            ? `${checked.assignment.courseName} / ${checked.assignment.title} / ${basename(checked.filePath)}`
            : `assignment=${input.assignmentId} / file=${basename(input.filePath)}`
        })
      );
      throw error;
    }
  }

  for (
    const tool of createInitialTools({
      getCourses: () => coursesService.getCourses(),
      getAssignments: () => coursesService.getAssignments(),
      getQuizzes: () => coursesService.getQuizzes(),
      getCourseMaterials: () => coursesService.getCourseMaterials(),
      getExams: async () => zdbkService.getExams(await coursesService.getSemesters()),
      getTimetable: () => zdbkService.getTimetable(),
      downloadCourseMaterial,
      submitAssignment
    })
  ) {
    toolRegistry.register(tool);
  }
  const agentService = new AgentService(async () => {
    const providers = await store.getModelProviders();
    return providers.find((provider) => provider.enabled) ?? null;
  }, toolRegistry);

  await app.register(cors, {
    origin: [config.webOrigin],
    credentials: false,
    allowedHeaders: ["authorization", "content-type"]
  });

  app.addHook("preHandler", async (request, reply) => {
    if (publicRoutes.has(request.routeOptions.url ?? request.url)) {
      return;
    }
    const expected = `Bearer ${config.accessToken}`;
    if (request.headers.authorization !== expected) {
      await reply.code(401).send(
        err({
          code: "UNAUTHORIZED",
          message: "Missing or invalid local API token"
        })
      );
    }
  });

  app.get("/api/health", async () =>
    ok({
      status: "ok",
      service: "zju-campus-agent",
      time: new Date().toISOString()
    })
  );

  app.get("/api/settings", async () =>
    ok({
      apiBaseUrl: `http://${config.host}:${config.port}`,
      ...(await store.getSafeSettings())
    })
  );

  app.put("/api/settings/model-providers", async (request, reply) => {
    const parsed = modelProviderConfigListSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return ok(await store.setModelProviders(parsed.data));
  });

  app.put("/api/settings/zju-credential", async (request, reply) => {
    const parsed = zjuCredentialSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }

    await authManager.setCredential(parsed.data);
    return ok(await store.setZjuCredential(parsed.data));
  });

  app.post("/api/auth/validate", async () => ok(await authManager.validateCredential()));
  app.get("/api/auth/status", async () => ok(await authManager.validateCredential()));
  app.post("/api/auth/logout", async () => {
    await authManager.logout();
    await store.clearZjuCredential();
    return ok({ loggedOut: true });
  });

  app.get("/api/agent/tools", async () => ok(toolRegistry.list()));

  app.post("/api/agent/chat", async (request, reply) => {
    const parsed = agentChatSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return handleServiceCall(() =>
      agentService.chat({
        message: parsed.data.message,
        ...(parsed.data.conversationId !== undefined ? { conversationId: parsed.data.conversationId } : {})
      })
    );
  });

  app.post("/api/agent/tool-call", async (request, reply) => {
    const parsed = toolCallSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }

    const decision = await toolRegistry.call(parsed.data.toolName, parsed.data.input, {
      userId: "local",
      conversationId: parsed.data.conversationId,
      requestId: parsed.data.requestId
    });

    return ok(decision);
  });

  app.post("/api/agent/confirm", async (request, reply) => {
    const parsed = confirmationSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return ok(await toolRegistry.confirm(parsed.data.id));
  });

  app.post("/api/agent/cancel", async (request, reply) => {
    const parsed = confirmationSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return ok(confirmations.cancel(parsed.data.id));
  });

  app.get("/api/zju/semesters", async () => handleServiceCall(() => coursesService.getSemesters()));
  app.get("/api/zju/courses", async () => handleServiceCall(() => coursesService.getCourses()));
  app.get("/api/zju/assignments", async (request, reply) => {
    const parsed = optionalCourseQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return handleServiceCall(() => coursesService.getAssignments(parsed.data.courseId));
  });
  app.post("/api/zju/assignments/:id/submit", async (request, reply) => {
    const params = assignmentSubmitRouteParamsSchema.safeParse(request.params);
    if (!params.success) {
      return sendZodError(reply, params.error);
    }
    const body = assignmentSubmitBodySchema.safeParse(request.body);
    if (!body.success) {
      return sendZodError(reply, body.error);
    }
    const input: SubmitAssignmentInput = {
      assignmentId: params.data.id,
      filePath: body.data.filePath
    };
    if (body.data.comment !== undefined) {
      input.comment = body.data.comment;
    }
    const decision = await toolRegistry.call("zju.submit_assignment", input, {
      userId: "local",
      conversationId: "direct-api",
      requestId: nanoid()
    });
    return ok(decision);
  });
  app.get("/api/zju/materials", async (request, reply) => {
    const parsed = optionalCourseQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return handleServiceCall(() => coursesService.getCourseMaterials(parsed.data.courseId));
  });
  app.get("/api/zju/quizzes", async (request, reply) => {
    const parsed = optionalCourseQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return handleServiceCall(() => coursesService.getQuizzes(parsed.data.courseId));
  });
  app.get("/api/zju/exams", async () => handleServiceCall(async () => zdbkService.getExams(await coursesService.getSemesters())));
  app.get("/api/zju/timetable", async () => handleServiceCall(() => zdbkService.getTimetable()));
  app.post("/api/zju/materials/download", async (request, reply) => {
    const parsed = downloadMaterialInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendZodError(reply, parsed.error);
    }
    return handleServiceCall(() => downloadCourseMaterial(parsed.data));
  });

  app.get("/api/files/downloads", async () => ok(await downloadStore.list()));
  app.get("/api/audit/logs", async () => ok(await auditStore.list()));

  return app;
}

async function handleServiceCall<T>(fn: () => Promise<T>) {
  try {
    return ok(await fn());
  } catch (error) {
    return err({
      code: "SERVICE_REQUEST_FAILED",
      message: sanitizeServiceError(error)
    });
  }
}

function sendZodError(reply: FastifyReply, error: z.ZodError) {
  return reply.code(400).send(
    err({
      code: "BAD_REQUEST",
      message: "Request body is invalid",
      detail: error.flatten()
    })
  );
}

function sanitizeServiceError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Campus service request failed";
  }
  return error.message.replace(/password=[^&\s]+/gi, "password=<redacted>").replace(/cookie=[^&\s]+/gi, "cookie=<redacted>");
}

export type AppRequest = FastifyRequest;

async function validateAssignmentSubmission(input: SubmitAssignmentInput, coursesService: CoursesServiceAdapter) {
  const fileStats = await stat(input.filePath);
  if (!fileStats.isFile()) {
    throw new Error("Assignment submission path is not a file");
  }
  if (fileStats.size <= 0) {
    throw new Error("Assignment submission file is empty");
  }
  if (fileStats.size > 200 * 1024 * 1024) {
    throw new Error("Assignment submission file is larger than 200 MiB");
  }
  const fileName = basename(input.filePath);
  if (!fileName || fileName === "." || fileName === "..") {
    throw new Error("Assignment submission file name is invalid");
  }
  const assignment = (await coursesService.getAssignments()).find((item) => item.id === input.assignmentId);
  if (!assignment) {
    throw new Error("Assignment was not found or is closed");
  }
  return {
    ...input,
    fileStats,
    fileName,
    assignment
  };
}

function createAuditLog(input: {
  action: string;
  riskLevel: ToolRiskLevel;
  inputSummary: string;
  confirmed: boolean;
  result: AuditLog["result"];
}): AuditLog {
  return {
    id: nanoid(),
    action: input.action,
    riskLevel: input.riskLevel,
    inputSummary: input.inputSummary,
    confirmed: input.confirmed,
    result: input.result,
    createdAt: new Date().toISOString()
  };
}

function normalizeDownloadMaterialInput(input: z.infer<typeof downloadMaterialInputSchema>) {
  const normalized = {
    uploadId: input.uploadId,
    fileName: input.fileName
  };
  return {
    ...normalized,
    ...(input.courseName !== undefined ? { courseName: input.courseName } : {}),
    ...(input.materialTitle !== undefined ? { materialTitle: input.materialTitle } : {}),
    ...(input.preferPdf !== undefined ? { preferPdf: input.preferPdf } : {})
  };
}
