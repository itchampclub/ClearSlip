import { Hono } from 'hono';
import { z } from 'zod';
import type { Env, AppVariables } from '../types';
import { checkRateLimit, detectSafeFileType, roundMoney } from '../security';

export const ocrRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const MAX_OCR_BYTES = 6 * 1024 * 1024; // 6 MB
const OCR_MODEL = '@cf/google/gemma-4-26b-a4b-it';

const ocrItemSchema = z.object({
  description: z.string().min(1).max(200),
  quantity: z.number().positive().max(10000).catch(1),
  unit_price: z.number().min(0).max(10_000_000).catch(0),
});

const ocrResultSchema = z.object({
  merchant: z.string().max(120).catch(''),
  date: z.string().max(20).catch(''),
  receipt_no: z.string().max(60).catch(''),
  vat_included: z.boolean().catch(false),
  total_amount: z.number().min(0).max(10_000_000).catch(0),
  suggested_title: z.string().max(140).catch(''),
  suggested_type: z.enum(['travel', 'general', 'advance']).catch('general'),
  items: z.array(ocrItemSchema).max(25).catch([]),
});

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function normalizeDate(raw: string): string {
  const s = (raw || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  let year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  if (year >= 2400) year -= 543; // Convert Thai Buddhist Era to Gregorian
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function extractAiText(aiRes: any): string {
  if (!aiRes) return '';
  if (typeof aiRes === 'string') return aiRes;
  const msg = aiRes?.choices?.[0]?.message;
  if (msg) {
    if (typeof msg.content === 'string' && msg.content.trim()) return msg.content;
    if (Array.isArray(msg.content)) {
      const joined = msg.content
        .map((part: any) => (typeof part === 'string' ? part : part?.text || ''))
        .join('\n')
        .trim();
      if (joined) return joined;
    }
    if (typeof msg.reasoning === 'string' && msg.reasoning.includes('{')) return msg.reasoning;
    if (typeof msg.reasoning_content === 'string' && msg.reasoning_content.includes('{')) {
      return msg.reasoning_content;
    }
  }
  if (typeof aiRes.response === 'string') return aiRes.response;
  if (typeof aiRes.response === 'object' && aiRes.response !== null) {
    return JSON.stringify(aiRes.response);
  }
  return '';
}
function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  // Strip markdown fences if present
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('ไม่พบโครงสร้าง JSON จากผลลัพธ์ OCR');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

ocrRoutes.post('/receipt', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const ai = c.env.AI;
  if (c.env.OCR_ENABLED !== 'true' || !ai) {
    return c.json({ error: 'ระบบนี้ยังไม่ได้เปิดใช้งาน OCR กรุณากรอกข้อมูลด้วยตนเอง' }, 503);
  }

  const limit = await checkRateLimit(c.env.DB, `ocr:${user.id}`, 25, 15 * 60 * 1000);
  if (!limit.allowed) {
    c.header('Retry-After', String(limit.retryAfterSec));
    return c.json(
      { error: `ใช้งาน OCR เกินโควตาชั่วคราว กรุณารออีก ${limit.retryAfterSec} วินาที` },
      429
    );
  }

  const formData = await c.req.formData().catch(() => null);
  const file = formData?.get('file');
  if (!(file instanceof File)) {
    return c.json({ error: 'กรุณาแนบไฟล์รูปภาพใบเสร็จหรือสลิป' }, 400);
  }
  if (file.size === 0 || file.size > MAX_OCR_BYTES) {
    return c.json({ error: 'ไฟล์สำหรับ OCR ต้องมีขนาดไม่เกิน 6 MB' }, 400);
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detected = detectSafeFileType(bytes);
  if (!detected || !detected.mime.startsWith('image/')) {
    return c.json({ error: 'OCR รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WebP) เท่านั้น' }, 400);
  }

  const dataUri = `data:${detected.mime};base64,${bytesToBase64(bytes)}`;

  const systemPrompt = [
    'You are a strict, factual OCR extraction engine for Thai and English receipts, tax invoices, and bank transfer slips.',
    'Rules:',
    '1. Extract ONLY text and numbers clearly visible in the image. NEVER invent, guess, or hallucinate missing details.',
    '2. If a field is unclear or absent, return "" (empty string) for strings, false for booleans, or 0 for numbers.',
    '3. Convert dates to YYYY-MM-DD (Gregorian). If the receipt shows Thai Buddhist Era (e.g. 2569 or 69), subtract 543 to get 2026.',
    '4. For bank transfer slips without itemized lines, create 1 item using the recipient/purpose and the transferred amount.',
    '5. Return ONLY valid raw JSON matching this exact shape (no markdown, no explanation):',
    '{"merchant":"","date":"YYYY-MM-DD","receipt_no":"","vat_included":false,"total_amount":0,"suggested_title":"","suggested_type":"travel|general|advance","items":[{"description":"","quantity":1,"unit_price":0}]}',
  ].join('\n');

  try {
    let usedModel = OCR_MODEL;
    let rawContent = '';

    try {
      const aiRes = (await (ai as any).run(OCR_MODEL, {
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Extract the receipt or transfer slip data from this image into the required JSON format. Output JSON directly without long reasoning.',
              },
              {
                type: 'image_url',
                image_url: { url: dataUri },
              },
            ],
          },
        ],
        temperature: 0,
        max_tokens: 1024,
        chat_template_kwargs: { enable_thinking: false },
      })) as any;
      rawContent = extractAiText(aiRes);
    } catch {
      rawContent = '';
    }

    // Fallback to Llama 3.2 11B Vision if primary model returned empty
    if (!rawContent || !rawContent.includes('{')) {
      usedModel = '@cf/meta/llama-3.2-11b-vision-instruct';
      const fallbackRes = (await (ai as any).run(usedModel, {
        image: Array.from(bytes),
        prompt: `${systemPrompt}\n\nExtract the receipt or slip data from this image as JSON:`,
        temperature: 0,
        max_tokens: 1024,
      })) as any;
      rawContent = extractAiText(fallbackRes);
    }

    if (!rawContent) {
      return c.json({ error: 'โมเดล OCR ไม่สามารถอ่านข้อความจากภาพนี้ได้ กรุณากรอกข้อมูลด้วยตนเอง' }, 422);
    }

    const parsedJson = extractJsonObject(rawContent);
    const validated = ocrResultSchema.parse(parsedJson);

    const cleanDate = normalizeDate(validated.date);
    let cleanItems = validated.items
      .filter((it) => it.description.trim().length > 0 && it.unit_price > 0)
      .map((it) => ({
        description: it.description.trim(),
        quantity: roundMoney(it.quantity),
        unit_price: roundMoney(it.unit_price),
      }));

    // If model extracted total_amount & merchant but no line items (common for bank slips), synthesize 1 factual item
    if (cleanItems.length === 0 && validated.total_amount > 0) {
      cleanItems = [
        {
          description: validated.suggested_title.trim() || validated.merchant.trim() || 'ค่าใช้จ่ายตามสลิป/ใบเสร็จ',
          quantity: 1,
          unit_price: roundMoney(validated.total_amount),
        },
      ];
    }

    const itemsSum = roundMoney(cleanItems.reduce((s, it) => s + it.quantity * it.unit_price, 0));
    const totalAmount = validated.total_amount > 0 ? roundMoney(validated.total_amount) : itemsSum;
    const sumMismatch = validated.total_amount > 0 && itemsSum > 0 && Math.abs(validated.total_amount - itemsSum) > 1;

    return c.json({
      model: usedModel,
      data: {
        merchant: validated.merchant.trim(),
        date: cleanDate,
        receipt_no: validated.receipt_no.trim(),
        vat_included: validated.vat_included,
        total_amount: totalAmount,
        suggested_title:
          validated.suggested_title.trim() ||
          (validated.merchant.trim() ? `ค่าใช้จ่าย — ${validated.merchant.trim()}` : ''),
        suggested_type: validated.suggested_type,
        items: cleanItems,
        sum_mismatch: sumMismatch,
      },
    });
  } catch (err) {
    console.error('OCR error:', err);
    return c.json(
      { error: 'ไม่สามารถอ่านข้อมูลจากรูปภาพนี้ได้ กรุณาตรวจสอบความคมชัดหรือกรอกข้อมูลเอง' },
      422
    );
  }
});
