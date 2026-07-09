import type { AgentTool, PendingConfirmation, ToolContext, ToolResult } from "@zju-agent/core";
import { nanoid } from "nanoid";

export type StoredConfirmation = PendingConfirmation & {
  input: unknown;
  context: ToolContext;
};

export class ConfirmationStore {
  private readonly items = new Map<string, StoredConfirmation>();

  create(tool: AgentTool, input: unknown, context: ToolContext): PendingConfirmation {
    const confirmation: StoredConfirmation = {
      id: nanoid(),
      conversationId: context.conversationId,
      toolName: tool.name,
      riskLevel: tool.riskLevel,
      summary: buildConfirmationSummary(tool, input),
      inputPreview: input,
      input,
      context,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString()
    };

    this.items.set(confirmation.id, confirmation);
    return toPendingConfirmation(confirmation);
  }

  get(id: string): StoredConfirmation | null {
    const item = this.items.get(id);
    if (!item) {
      return null;
    }
    if (Date.parse(item.expiresAt) < Date.now()) {
      this.items.delete(id);
      return null;
    }
    return item;
  }

  resolve(id: string): StoredConfirmation | null {
    const item = this.get(id);
    if (item) {
      this.items.delete(id);
    }
    return item;
  }

  cancel(id: string): ToolResult {
    const item = this.resolve(id);
    if (!item) {
      return {
        ok: false,
        error: {
          code: "CONFIRMATION_NOT_FOUND",
          message: "Pending confirmation was not found or has expired"
        }
      };
    }

    return {
      ok: true,
      data: {
        cancelled: true,
        toolName: item.toolName
      }
    };
  }
}

function buildConfirmationSummary(tool: AgentTool, input: unknown): string {
  return `${tool.name} requires ${tool.riskLevel} confirmation before execution. Input preview: ${JSON.stringify(input)}`;
}

function toPendingConfirmation(confirmation: StoredConfirmation): PendingConfirmation {
  return {
    id: confirmation.id,
    conversationId: confirmation.conversationId,
    toolName: confirmation.toolName,
    riskLevel: confirmation.riskLevel,
    summary: confirmation.summary,
    inputPreview: confirmation.inputPreview,
    expiresAt: confirmation.expiresAt
  };
}
