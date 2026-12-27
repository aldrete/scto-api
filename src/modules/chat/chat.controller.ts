import { Body, Controller, Post } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../common/public.decorator.js';
import { parseBody } from '../../common/zod.util.js';
import { ChatService } from './chat.service.js';

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(16_000),
      }),
    )
    .min(1)
    .max(24),
});

// Chat público (como el resto de la API): el ciclo de herramientas corre en el
// servidor y solo expone los endpoints REST de SCTO, todos de lectura.
@Public()
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  async post(@Body() body: unknown) {
    const { messages } = parseBody(chatSchema, body);
    return this.chat.reply(messages);
  }
}
