import { HttpException } from '@nestjs/common';

// Minimal OpenAI-compatible chat-completions client (plain fetch, tool calling).
// Works with openai.com or any compatible provider via AI_BASE_URL.

export type LlmMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>;
};

export type AiConfig = { apiKey: string; baseUrl: string; model: string };

export function aiConfig(): AiConfig {
  return {
    apiKey: process.env.AI_API_KEY || '',
    baseUrl: (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: process.env.AI_MODEL || 'gpt-4o-mini',
  };
}

export function isAiConfigured(): boolean {
  return Boolean(aiConfig().apiKey);
}

export type LlmToolCall = { id: string; name: string; args: unknown };

export async function chatCompletion(
  cfg: AiConfig,
  messages: LlmMessage[],
  tools?: Array<{ type: 'function'; function: { name: string; description: string; parameters: unknown } }>,
): Promise<{ content: string | null; toolCalls: LlmToolCall[] }> {
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      ...(tools?.length ? { tools, tool_choice: 'auto' } : {}),
    }),
  });
  if (!res.ok) {
    // Provider error text is never surfaced to clients.
    await res.text();
    throw new HttpException('AI provider unavailable', 502);
  }
  const data: any = await res.json();
  const message = data?.choices?.[0]?.message || {};
  const toolCalls: LlmToolCall[] = (Array.isArray(message.tool_calls) ? message.tool_calls : [])
    .filter((t: any) => t?.function?.name)
    .map((t: any, i: number) => ({
      id: typeof t.id === 'string' ? t.id : `call_${i}`,
      name: String(t.function.name),
      args: safeJsonParse(t.function.arguments),
    }));
  const content = typeof message.content === 'string' ? message.content : null;
  return { content, toolCalls };
}

function safeJsonParse(text: unknown): unknown {
  if (typeof text !== 'string' || !text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
