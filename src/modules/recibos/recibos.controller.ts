import { Body, Controller, Post } from '@nestjs/common';
import { Public } from '../../common/public.decorator.js';
import { z } from 'zod';
import { parseBody } from '../../common/zod.util.js';
import { RecibosService } from './recibos.service.js';

const parseSchema = z.object({
  datosJson: z.record(z.string(), z.unknown()).optional(),
  archivoBase64: z.string().min(16).optional(),
  nombre: z.string().max(200).optional(),
}).refine((v) => v.datosJson || v.archivoBase64, { message: 'Envía datosJson (modo sandbox) o archivoBase64 del PDF/foto' });

// Receipt parsing. Sandbox-first: JSON fixtures pass through; PDF uses the text
// layer; photos/scans go to the optional ocr-worker when OCR_ENABLED=true.
// All user-facing messages es-MX (AGENTS.md).
@Controller('recibos')
export class RecibosController {
  constructor(private readonly recibos: RecibosService) {}

  @Public()
  @Post('parse')
  async parse(@Body() body: unknown) {
    const v = parseBody(parseSchema, body);

    if (v.datosJson) {
      return this.recibos.parseSandbox(v.datosJson);
    }

    const buffer = Buffer.from(v.archivoBase64!, 'base64');
    const nombre = (v.nombre ?? '').toLowerCase();
    const esPdf = nombre.endsWith('.pdf') || buffer.subarray(0, 4).toString() === '%PDF';
    const esImagen = /\.(png|jpe?g|webp)$/i.test(nombre)
      || buffer.subarray(0, 3).toString('hex').startsWith('ffd8ff')
      || buffer.subarray(0, 8).toString('hex').startsWith('89504e47');

    try {
      const datos = esPdf && !esImagen
        ? await this.recibos.parsePdf(buffer)
        : await this.recibos.parseOcr(buffer, nombre);
      if (!datos.tarifaClave || !datos.consumoKwh) {
        return {
          ...datos,
          mensajeEs: 'No pudimos leer todos los datos de tu recibo. Puedes entrar los 3 datos a mano: ciudad, tarifa y cuánto pagaste.',
        };
      }
      return { ...datos, mensajeEs: 'Leímos tu recibo. Confirma que los datos estén bien antes de continuar.' };
    } catch (e: any) {
      if (e?.status) throw e; // ServiceUnavailable del OCR worker
      throw e;
    }
  }
}
