import type { AgentTool, ModelProviderConfig } from "@zju-agent/core";
export type ToolCall = {
    id: string;
    name: string;
    input: unknown;
};
export type AgentMessage = {
    role: "system";
    content: string;
} | {
    role: "user";
    content: string;
} | {
    role: "assistant";
    content: string;
    toolCalls?: ToolCall[];
} | {
    role: "tool";
    toolCallId: string;
    content: string;
};
export type LlmStreamEvent = {
    type: "message_delta";
    content: string;
} | {
    type: "tool_call";
    toolCall: ToolCall;
} | {
    type: "done";
} | {
    type: "error";
    message: string;
};
export type ChatCompletionInput = {
    provider: ModelProviderConfig;
    messages: AgentMessage[];
    tools?: AgentTool[];
};
export type ChatCompletionOutput = {
    content: string;
    toolCalls: ToolCall[];
};
export interface LlmAdapter {
    protocol: ModelProviderConfig["protocol"];
    complete(input: ChatCompletionInput): Promise<ChatCompletionOutput>;
    stream(input: ChatCompletionInput): AsyncIterable<LlmStreamEvent>;
}
export declare function assertSupportedProtocol(protocol: string): asserts protocol is ModelProviderConfig["protocol"];
export declare function createLlmAdapter(protocol: ModelProviderConfig["protocol"]): LlmAdapter;
//# sourceMappingURL=index.d.ts.map