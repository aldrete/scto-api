import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';

export interface DatosRecibo {
  fuente: string;
  tarifaClave: string | null;
  consumoKwh: number | null;
  montoMxn: number | null;
  periodo: { inicio: string; fin: string } | null;
}

function limpiarNumero(s: string): number {
  return Number(s.replace(/,/g, ''));
}

/** Regex sobre el texto del recibo (capa de texto del PDF u OCR). */
export function parseTextoRecibo(texto: string): DatosRecibo {
  const tarifaMatch = texto.match(/tarifa\s+(?:dom[eé]stica\s+)?(?:de\s+alto\s+consumo\s+)?(\d{1,2}[A-F]|DAC|PDBT)/i);
  const consumoMatch = texto.match(/([\d.,]+)\s*k?wh/i);
  const montoMatch = texto.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
  const periodoMatch = texto.match(/(\d{1,2}[\/-][A-ZÁÉÍÓÚÜÑa-z]{3}[\/-]\d{2,4})\s*(?:al|a|-|AL)\s*(\d{1,2}[\/-][A-ZÁÉÍÓÚÜÑa-z]{3}[\/-]\d{2,4})/);
  return {
    fuente: 'pdf',
    tarifaClave: tarifaMatch ? tarifaMatch[1].toUpperCase().replace(/^0/, '') : null,
    consumoKwh: consumoMatch ? limpiarNumero(consumoMatch[1]) : null,
    montoMxn: montoMatch ? limpiarNumero(montoMatch[1]) : null,
    periodo: periodoMatch ? { inicio: periodoMatch[1], fin: periodoMatch[2] } : null,
  };
}

@Injectable()
export class RecibosService {
  // Modo sandbox: JSON ya extraído (fixture o flujo manual) pasa directo.
  parseSandbox(datosJson: Record<string, unknown>): DatosRecibo & { mensajeEs: string } {
    const tarifa = datosJson.tarifaClave ? String(datosJson.tarifaClave).toUpperCase() : null;
    const consumo = Number(datosJson.consumoKwh ?? 0);
    if (!tarifa || consumo <= 0) {
      throw new BadRequestException(
        'Al recibo le faltan datos clave: tarifa y consumo (kWh). Revisa la foto o entra los datos a mano.',
      );
    }
    return {
      fuente: 'json',
      tarifaClave: tarifa,
      consumoKwh: consumo,
      montoMxn: Number(datosJson.montoMxn ?? 0) || null,
      periodo: (datosJson.periodo as DatosRecibo['periodo']) ?? null,
      mensajeEs: 'Leímos tu recibo sin problema. Solo confirma los datos.',
    };
  }

  // PDF con capa de texto: pdf-parse + regex. Sin OCR en el camino crítico.
  async parsePdf(buffer: Buffer): Promise<DatosRecibo> {
    const pdf = await pdfParse(buffer);
    const datos = parseTextoRecibo(pdf.text);
    return { ...datos, fuente: 'pdf' };
  }

  // OCR opcional: proxy al ocr-worker (perfil "ocr") cuando OCR_ENABLED=true.
  async parseOcr(buffer: Buffer, nombre: string): Promise<DatosRecibo> {
    const ocrUrl = process.env.OCR_URL;
    if (!ocrUrl) throw new ServiceUnavailableException('El servicio de lectura de fotos no está disponible.');
    const res = await fetch(ocrUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archivoBase64: buffer.toString('base64'), nombre }),
    });
    if (!res.ok) throw new ServiceUnavailableException('No pudimos leer la foto de tu recibo. Inténtalo de nuevo con más luz y de frente.');
    const j = (await res.json()) as { texto?: string };
    const datos = parseTextoRecibo(j.texto ?? '');
    return { ...datos, fuente: 'ocr' };
  }
}
