import type { AgentMessage } from "@zju-agent/llm";
import { createLlmAdapter } from "@zju-agent/llm";
import type { ModelProviderConfig } from "@zju-agent/core";
import { nanoid } from "nanoid";
import type { ToolRegistry } from "./tool-registry.js";

export type AgentChatResult =
  | {
      status: "completed";
      conversationId: string;
      content: string;
      messages: AgentMessage[];
    }
  | {
      status: "pending_confirmation";
      conversationId: string;
      content: string;
      confirmation: unknown;
      messages: AgentMessage[];
    };

export class AgentService {
  constructor(
    private readonly getProvider: () => Promise<ModelProviderConfig | null>,
    private readonly toolRegistry: ToolRegistry
  ) {}

  async chat(input: { conversationId?: string; message: string }): Promise<AgentChatResult> {
    const provider = await this.getProvider();
    if (!provider) {
      throw new Error("No enabled model provider is configured");
    }

    const conversationId = input.conversationId ?? nanoid();
    const adapter = createLlmAdapter(provider.protocol);
    const messages: AgentMessage[] = [
      {
        role: "system",
        content:
          "你是浙江大学校园智能助手。你可以调用工具查询课程、作业、测试、资料和天气。高风险操作必须等待用户确认，不能声称已经执行未确认的操作。"
      },
      { role: "user", content: input.message }
    ];

    let latestContent = "";
    for (let step = 0; step < 4; step += 1) {
      const completion = await adapter.complete({
        provider,
        messages,
        tools: this.toolRegistry.definitions()
      });
      latestContent = completion.content;

      if (completion.toolCalls.length === 0) {
        messages.push({ role: "assistant", content: completion.content });
        return {
          status: "completed",
          conversationId,
          content: completion.content,
          messages
        };
      }

      messages.push({
        role: "assistant",
        content: completion.content,
        toolCalls: completion.toolCalls
      });

      for (const toolCall of completion.toolCalls) {
        const decision = await this.toolRegistry.call(toolCall.name, toolCall.input, {
          userId: "local",
          conversationId,
          requestId: nanoid()
        });

        if (decision.status === "pending_confirmation") {
          return {
            status: "pending_confirmation",
            conversationId,
            content: completion.content,
            confirmation: decision.confirmation,
            messages
          };
        }

        messages.push({
          role: "tool",
          toolCallId: toolCall.id,
          content: JSON.stringify(decision.result)
        });
      }
    }

    return {
      status: "completed",
      conversationId,
      content: latestContent || "工具调用已完成，但模型未返回最终总结。",
      messages
    };
  }
}
