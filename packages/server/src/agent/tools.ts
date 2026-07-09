import {
  downloadMaterialInputSchema,
  submitAssignmentInputSchema,
  type AgentTool,
  type DownloadMaterialInput,
  type DownloadedFile,
  type SubmitAssignmentInput,
  type SubmitAssignmentResult
} from "@zju-agent/core";
import { z } from "zod";

type ToolDependencies = {
  getCourses?: () => Promise<unknown>;
  getAssignments?: () => Promise<unknown>;
  getQuizzes?: () => Promise<unknown>;
  getCourseMaterials?: () => Promise<unknown>;
  getExams?: () => Promise<unknown>;
  getTimetable?: () => Promise<unknown>;
  downloadCourseMaterial?: (input: DownloadMaterialInput) => Promise<DownloadedFile>;
  submitAssignment?: (input: SubmitAssignmentInput) => Promise<SubmitAssignmentResult>;
};

export function createInitialTools(dependencies: ToolDependencies = {}): AgentTool[] {
  return [
    {
      name: "weather.get_current",
      description: "Get current weather for a city. Defaults to Hangzhou.",
      inputSchema: z.object({ city: z.string().optional().default("杭州") }),
      riskLevel: "read",
      requiresConfirmation: false,
      async execute(input) {
        const { city } = input as { city: string };
        return {
          ok: true,
          data: {
            city,
            provider: "stub",
            message: "Weather provider is not configured yet"
          }
        };
      }
    },
    {
      name: "zju.get_courses",
      description: "List ZJU courses for the authenticated user.",
      inputSchema: z.object({ semesterId: z.string().optional() }),
      riskLevel: "read",
      requiresConfirmation: false,
      async execute() {
        if (dependencies.getCourses) {
          return {
            ok: true,
            data: await dependencies.getCourses()
          };
        }
        return {
          ok: false,
          error: {
            code: "NOT_IMPLEMENTED",
            message: "Courses adapter is not implemented yet"
          }
        };
      }
    },
    {
      name: "zju.get_assignments",
      description: "List homework assignments from 学在浙大 for the authenticated user.",
      inputSchema: z.object({ courseId: z.string().optional() }),
      riskLevel: "read",
      requiresConfirmation: false,
      async execute() {
        return executeReadDependency("getAssignments", dependencies.getAssignments);
      }
    },
    {
      name: "zju.get_quizzes",
      description: "List quizzes or exams from 学在浙大 for the authenticated user.",
      inputSchema: z.object({ courseId: z.string().optional() }),
      riskLevel: "read",
      requiresConfirmation: false,
      async execute() {
        return executeReadDependency("getQuizzes", dependencies.getQuizzes);
      }
    },
    {
      name: "zju.get_course_materials",
      description: "List course materials from 学在浙大 for the authenticated user.",
      inputSchema: z.object({ courseId: z.string().optional() }),
      riskLevel: "read",
      requiresConfirmation: false,
      async execute() {
        return executeReadDependency("getCourseMaterials", dependencies.getCourseMaterials);
      }
    },
    {
      name: "zju.get_exams",
      description: "List exam arrangements from ZJU undergraduate teaching management system.",
      inputSchema: z.object({}),
      riskLevel: "read",
      requiresConfirmation: false,
      async execute() {
        return executeReadDependency("getExams", dependencies.getExams);
      }
    },
    {
      name: "zju.get_timetable",
      description: "List timetable entries from ZJU undergraduate teaching management system.",
      inputSchema: z.object({}),
      riskLevel: "read",
      requiresConfirmation: false,
      async execute() {
        return executeReadDependency("getTimetable", dependencies.getTimetable);
      }
    },
    {
      name: "zju.download_course_material",
      description: "Download a single course material file from 学在浙大 to the local download directory.",
      inputSchema: downloadMaterialInputSchema,
      riskLevel: "external_download",
      requiresConfirmation: false,
      async execute(input) {
        if (!dependencies.downloadCourseMaterial) {
          return {
            ok: false,
            error: {
              code: "NOT_IMPLEMENTED",
              message: "Course material download is not wired"
            }
          };
        }
        return {
          ok: true,
          data: await dependencies.downloadCourseMaterial(input as DownloadMaterialInput)
        };
      }
    },
    {
      name: "zju.submit_assignment",
      description: "Submit a homework assignment file to 学在浙大.",
      inputSchema: submitAssignmentInputSchema,
      riskLevel: "write",
      requiresConfirmation: true,
      async execute(input) {
        if (dependencies.submitAssignment) {
          return {
            ok: true,
            data: await dependencies.submitAssignment(input as SubmitAssignmentInput)
          };
        }
        return {
          ok: false,
          error: {
            code: "NOT_IMPLEMENTED",
            message: "Assignment submission is not implemented yet",
            detail: input
          }
        };
      }
    },
    {
      name: "zju.recharge_network_account",
      description: "Prepare a campus network recharge order.",
      inputSchema: z.object({
        amount: z.number().positive(),
        account: z.string().optional(),
        paymentMethod: z.string().optional()
      }),
      riskLevel: "payment",
      requiresConfirmation: true,
      async execute(input) {
        return {
          ok: false,
          error: {
            code: "NOT_IMPLEMENTED",
            message: "Network recharge is not implemented yet",
            detail: input
          }
        };
      }
    }
  ];
}

async function executeReadDependency(name: string, dependency: (() => Promise<unknown>) | undefined) {
  if (!dependency) {
    return {
      ok: false,
      error: {
        code: "NOT_IMPLEMENTED",
        message: `Tool dependency is not wired: ${name}`
      }
    };
  }
  return {
    ok: true,
    data: await dependency()
  };
}
