import { HttpException, Injectable } from '@nestjs/common';
import { aiConfig, chatCompletion, isAiConfigured, type LlmMessage } from '../../integrations/ai/chat-client.js';
import { EndpointToolsService } from '../../mcp/endpoint-tools.service.js';

const MAX_TOOL_ROUNDS = 6;
const MAX_TOOL_RESULT_CHARS = 20_000;

const SYSTEM_PROMPT = [
  'Eres el asesor de SCTO, una plataforma que ayuda a dueños de casa en México con su recibo de luz de CFE.',
  'Responde SIEMPRE en español de México, claro y sin jerga técnica.',
  'Usa las herramientas disponibles (endpoints de la API de SCTO) para consultar tarifas, regiones, simulaciones y comparaciones; nunca inventes datos.',
  'Los resultados son estimaciones con datos semilla versionados; aclara que los montos son orientativos.',
  'Si una herramienta devuelve un error, reintenta con argumentos corregidos o explica la limitación.',
].join('\n');

@Injectable()
export class ChatService {
  constructor(private readonly tools: EndpointToolsService) {}

  async reply(userMessages: Array<{ role: 'user' | 'assistant'; content: string }>): Promise<{
    reply: string;
    toolCalls: Array<{ name: string; status: number }>;
  }> {
    if (!isAiConfigured()) throw new HttpException('AI provider not configured', 503);

    const llmTools = this.tools.listTools().map((t) => ({
      type: 'function' as const,
      function: { name: t.name, description: t.description, parameters: t.inputSchema },
    }));
    const messages: LlmMessage[] = [{ role: 'system', content: SYSTEM_PROMPT }, ...userMessages];
    const toolCalls: Array<{ name: string; status: number }> = [];

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const res = await chatCompletion(aiConfig(), messages, llmTools);
      if (!res.toolCalls.length) {
        return { reply: res.content ?? '', toolCalls };
      }
      messages.push({
        role: 'assistant',
        content: res.content || '',
        tool_calls: res.toolCalls.map((t) => ({
          id: t.id,
          type: 'function' as const,
          function: { name: t.name, arguments: JSON.stringify(t.args ?? {}) },
        })),
      });
      for (const call of res.toolCalls) {
        const result = await this.tools.execute(call.name, call.args);
        toolCalls.push({ name: call.name, status: result.status });
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(result.data ?? null).slice(0, MAX_TOOL_RESULT_CHARS),
        });
      }
    }
    return { reply: 'No se pudo completar la respuesta: demasiadas llamadas a herramientas en una sola pregunta.', toolCalls };
  }
}
