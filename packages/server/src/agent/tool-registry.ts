import type { AgentTool, PendingConfirmation, ToolContext, ToolResult } from "@zju-agent/core";
import { z } from "zod";
import { ConfirmationStore } from "./confirmation-store.js";

export type ToolCallDecision =
  | { status: "executed"; result: ToolResult }
  | { status: "pending_confirmation"; confirmation: PendingConfirmation };

export class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  constructor(private readonly confirmations: ConfirmationStore) {}

  register(tool: AgentTool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Duplicate tool registered: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  list(): Array<Pick<AgentTool, "name" | "description" | "riskLevel" | "requiresConfirmation">> {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      riskLevel: tool.riskLevel,
      requiresConfirmation: tool.requiresConfirmation
    }));
  }

  definitions(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  async call(name: string, input: unknown, context: ToolContext): Promise<ToolCallDecision> {
    const tool = this.tools.get(name);
    if (!tool) {
      return {
        status: "executed",
        result: {
          ok: false,
          error: {
            code: "TOOL_NOT_FOUND",
            message: `Tool is not registered: ${name}`
          }
        }
      };
    }

    const parsed = parseToolInput(tool, input);
    if (!parsed.ok) {
      return { status: "executed", result: parsed.result };
    }

    if (tool.requiresConfirmation) {
      const confirmation = this.confirmations.create(tool, parsed.input, context);
      return {
        status: "pending_confirmation",
        confirmation
      };
    }

    return {
      status: "executed",
      result: await executeToolSafely(tool, parsed.input, context)
    };
  }

  async confirm(id: string): Promise<ToolResult> {
    const confirmation = this.confirmations.resolve(id);
    if (!confirmation) {
      return {
        ok: false,
        error: {
          code: "CONFIRMATION_NOT_FOUND",
          message: "Pending confirmation was not found or has expired"
        }
      };
    }

    const tool = this.tools.get(confirmation.toolName);
    if (!tool) {
      return {
        ok: false,
        error: {
          code: "TOOL_NOT_FOUND",
          message: `Tool is no longer registered: ${confirmation.toolName}`
        }
      };
    }

    return executeToolSafely(tool, confirmation.input, confirmation.context);
  }
}

async function executeToolSafely(tool: AgentTool, input: unknown, context: ToolContext): Promise<ToolResult> {
  try {
    return await tool.execute(input, context);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "TOOL_EXECUTION_FAILED",
        message: sanitizeToolError(error)
      }
    };
  }
}

function sanitizeToolError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Tool execution failed";
  }
  return error.message.replace(/password=[^&\s]+/gi, "password=<redacted>").replace(/cookie=[^&\s]+/gi, "cookie=<redacted>");
}

function parseToolInput(tool: AgentTool, input: unknown): { ok: true; input: unknown } | { ok: false; result: ToolResult } {
  if (!(tool.inputSchema instanceof z.ZodType)) {
    return { ok: true, input };
  }

  const parsed = tool.inputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      result: {
        ok: false,
        error: {
          code: "BAD_TOOL_INPUT",
          message: `Input for ${tool.name} is invalid`,
          detail: parsed.error.flatten()
        }
      }
    };
  }

  return { ok: true, input: parsed.data };
}
