import { BadRequestException } from '@nestjs/common';
import { z, type ZodTypeAny } from 'zod';

export const localizedTextSchema = z.object({
  originalLanguage: z.string().min(2).max(16),
  originalText: z.string().min(1),
  translations: z.record(z.string(), z.string()).default({}),
});

export function parseBody<T extends ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    const errors = result.error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
    throw new BadRequestException({ message: 'Validation failed', errors });
  }
  return result.data;
}

// Never mutate originalText: translations are stored under a locale key only.
export function projectLocalized(value: unknown, locale?: string) {
  if (!value || typeof value !== 'object') return value;
  const v = value as Record<string, any>;
  if (typeof v.originalText !== 'string') return v;
  const translation = locale && typeof v.translations?.[locale] === 'string'
    ? v.translations[locale]
    : null;
  return {
    originalLanguage: v.originalLanguage,
    originalText: v.originalText,
    ...(translation ? { displayText: translation, displayLocale: locale } : { displayText: v.originalText, displayLocale: v.originalLanguage }),
    translations: v.translations || {},
  };
}

export function paginate<T>(items: T[], page = 1, limit = 20) {
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 20));
  const start = (p - 1) * l;
  return { page: p, limit: l, items: items.slice(start, start + l), total: items.length };
}
