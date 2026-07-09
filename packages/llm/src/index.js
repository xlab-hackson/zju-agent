import { zodToJsonSchema } from "zod-to-json-schema";
export function assertSupportedProtocol(protocol) {
    if (protocol !== "openai" && protocol !== "anthropic") {
        throw new Error(`Unsupported model protocol: ${protocol}`);
    }
}
export function createLlmAdapter(protocol) {
    return protocol === "openai" ? new OpenAiChatCompletionsAdapter() : new AnthropicMessagesAdapter();
}
class OpenAiChatCompletionsAdapter {
    protocol = "openai";
    async complete(input) {
        const response = await fetch(new URL("/v1/chat/completions", normalizeBaseUrl(input.provider.baseUrl)), {
            method: "POST",
            headers: {
                authorization: `Bearer ${input.provider.apiKey}`,
                "content-type": "application/json"
            },
            body: JSON.stringify({
                model: input.provider.model,
                messages: input.messages.map(toOpenAiMessage),
                tools: input.tools?.map(toOpenAiTool),
                tool_choice: input.tools?.length ? "auto" : undefined,
                stream: false
            })
        });
        if (!response.ok) {
            throw new Error(`OpenAI-compatible request failed with status ${response.status}`);
        }
        const json = (await response.json());
        const message = json.choices?.[0]?.message;
        return {
            content: typeof message?.content === "string" ? message.content : "",
            toolCalls: message?.tool_calls?.map((call) => ({
                id: call.id,
                name: call.function.name,
                input: parseJsonObject(call.function.arguments)
            })) ?? []
        };
    }
    async *stream(input) {
        const result = await this.complete(input);
        if (result.content) {
            yield { type: "message_delta", content: result.content };
        }
        for (const toolCall of result.toolCalls) {
            yield { type: "tool_call", toolCall };
        }
        yield { type: "done" };
    }
}
class AnthropicMessagesAdapter {
    protocol = "anthropic";
    async complete(input) {
        const { system, messages } = toAnthropicMessages(input.messages);
        const response = await fetch(new URL("/v1/messages", normalizeBaseUrl(input.provider.baseUrl)), {
            method: "POST",
            headers: {
                "x-api-key": input.provider.apiKey,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json"
            },
            body: JSON.stringify({
                model: input.provider.model,
                max_tokens: 1024,
                system,
                messages,
                tools: input.tools?.map(toAnthropicTool)
            })
        });
        if (!response.ok) {
            throw new Error(`Anthropic-compatible request failed with status ${response.status}`);
        }
        const json = (await response.json());
        const contentBlocks = Array.isArray(json.content) ? json.content : [];
        return {
            content: contentBlocks
                .filter((block) => block.type === "text" && typeof block.text === "string")
                .map((block) => block.text)
                .join(""),
            toolCalls: contentBlocks
                .filter((block) => block.type === "tool_use")
                .map((block) => ({
                id: block.id,
                name: block.name,
                input: block.input
            }))
        };
    }
    async *stream(input) {
        const result = await this.complete(input);
        if (result.content) {
            yield { type: "message_delta", content: result.content };
        }
        for (const toolCall of result.toolCalls) {
            yield { type: "tool_call", toolCall };
        }
        yield { type: "done" };
    }
}
function toOpenAiMessage(message) {
    if (message.role === "assistant") {
        return {
            role: "assistant",
            content: message.content,
            tool_calls: message.toolCalls?.map((toolCall) => ({
                id: toolCall.id,
                type: "function",
                function: {
                    name: toolCall.name,
                    arguments: JSON.stringify(toolCall.input)
                }
            }))
        };
    }
    if (message.role === "tool") {
        return {
            role: "tool",
            tool_call_id: message.toolCallId,
            content: message.content
        };
    }
    return {
        role: message.role,
        content: message.content
    };
}
function toOpenAiTool(tool) {
    return {
        type: "function",
        function: {
            name: tool.name,
            description: tool.description,
            parameters: toJsonSchema(tool.inputSchema)
        }
    };
}
function toAnthropicMessages(messages) {
    const system = messages
        .filter((message) => message.role === "system")
        .map((message) => message.content)
        .join("\n\n");
    return {
        system,
        messages: messages
            .filter((message) => message.role !== "system")
            .map((message) => {
            if (message.role === "assistant") {
                const content = [];
                if (message.content) {
                    content.push({ type: "text", text: message.content });
                }
                for (const toolCall of message.toolCalls ?? []) {
                    content.push({ type: "tool_use", id: toolCall.id, name: toolCall.name, input: toolCall.input });
                }
                return { role: "assistant", content };
            }
            if (message.role === "tool") {
                return {
                    role: "user",
                    content: [{ type: "tool_result", tool_use_id: message.toolCallId, content: message.content }]
                };
            }
            return { role: "user", content: message.content };
        })
    };
}
function toAnthropicTool(tool) {
    return {
        name: tool.name,
        description: tool.description,
        input_schema: toJsonSchema(tool.inputSchema)
    };
}
function toJsonSchema(schema) {
    if (!isZodSchema(schema)) {
        return { type: "object", additionalProperties: true };
    }
    const jsonSchema = zodToJsonSchema(schema, { target: "openApi3" });
    if (typeof jsonSchema === "object" && jsonSchema !== null) {
        return jsonSchema;
    }
    return { type: "object", additionalProperties: true };
}
function isZodSchema(schema) {
    return typeof schema === "object" && schema !== null && "_def" in schema && "safeParse" in schema;
}
function normalizeBaseUrl(baseUrl) {
    return baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
}
function parseJsonObject(value) {
    try {
        return JSON.parse(value);
    }
    catch {
        return {};
    }
}
