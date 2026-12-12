import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRODUCT_CATEGORIES = [
  'Insecticides',
  'Fungicides',
  'Bactericides',
  'Herbicides',
  'Fertilizers',
  'Micronutrients',
  'Seeds',
  'Organic Products',
] as const;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, '');
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Render Environment Variables or Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error || fallback);
  let msg = raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) {
      msg = String(parsed.error.message);
    }
  } catch {
    // plain error string
  }
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg)) {
    return 'Invalid or unauthorized GEMINI_API_KEY. Please check your Gemini API key in Render Environment Variables (or Settings > Secrets).';
  }
  if (/RESOURCE_EXHAUSTED|quota|429/i.test(msg)) {
    return 'Gemini API free-tier rate limit reached. Please wait a few seconds and try again.';
  }
  if (/503|UNAVAILABLE|high demand/i.test(msg)) {
    return 'AI service is temporarily busy. Please try again in a few seconds.';
  }
  return msg || fallback;
}

function parseJsonResponseText(raw: string): Record<string, unknown> {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(trimmed) as Record<string, unknown>;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateAgronomyJson(
  ai: GoogleGenAI,
  contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'],
  responseSchema: Schema
): Promise<Record<string, unknown>> {
  const attempts: { model: string; thinkingLevel: ThinkingLevel; delayBeforeMs: number }[] = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayBeforeMs: 0 },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayBeforeMs: 300 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayBeforeMs: 900 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
        },
      });
      const text = response.text ?? '';
      if (!text.trim()) {
        throw new Error('Empty response from Gemini model.');
      }
      return parseJsonResponseText(text);
    } catch (err: unknown) {
      lastError = err;
      const errStr = err instanceof Error ? err.message : String(err);
      // Do not retry if the API key itself is invalid
      if (/API_KEY_INVALID|API key not valid/i.test(errStr)) {
        throw err;
      }
      // Retry / fall back on 503, 429, 404, 500, or transient network/parse issues
    }
  }
  throw lastError ?? new Error('Gemini API request failed.');
}

async function generateFastProductLensJson(
  ai: GoogleGenAI,
  contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'],
  responseSchema: Schema
): Promise<Record<string, unknown>> {
  const attempts: Array<{
    model: string;
    thinkingConfig: { thinkingBudget?: number; thinkingLevel?: ThinkingLevel };
    delayBeforeMs: number;
  }> = [
    { model: 'gemini-2.5-flash', thinkingConfig: { thinkingBudget: 0 }, delayBeforeMs: 0 },
    { model: 'gemini-4-hydrogen', thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, delayBeforeMs: 200 },
    { model: 'gemini-3.5-flash-lite', thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, delayBeforeMs: 400 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: attempt.thinkingConfig,
        },
      });
      const text = response.text ?? '';
      if (!text.trim()) {
        throw new Error('Empty response from Gemini model.');
      }
      return parseJsonResponseText(text);
    } catch (err: unknown) {
      lastError = err;
      const errStr = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|API key not valid/i.test(errStr)) {
        throw err;
      }
    }
  }
  throw lastError ?? new Error('Product Lens identification failed.');
}

function isSafePublicUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseGs1DigitalLink(raw: string): {
  gtin?: string;
  batch?: string;
  expiryDate?: string;
  serial?: string;
} {
  const result: { gtin?: string; batch?: string; expiryDate?: string; serial?: string } = {};
  const gtinMatch = raw.match(/(?:\/01\/|\(01\)|^01)(\d{8,14})/);
  if (gtinMatch) result.gtin = gtinMatch[1];

  const batchMatch = raw.match(/(?:\/10\/|\(10\))([^/?&()\s]{1,24})/);
  if (batchMatch) result.batch = decodeURIComponent(batchMatch[1]);

  const expMatch = raw.match(/(?:\/17\/|\(17\))(\d{6})/);
  if (expMatch) {
    const yy = expMatch[1].slice(0, 2);
    const mm = expMatch[1].slice(2, 4);
    const dd = expMatch[1].slice(4, 6);
    const safeDay = dd === '00' ? '28' : dd;
    result.expiryDate = `20${yy}-${mm}-${safeDay}`;
  }

  const serialMatch = raw.match(/(?:\/21\/|\(21\))([^/?&()\s]{1,24})/);
  if (serialMatch) result.serial = decodeURIComponent(serialMatch[1]);

  return result;
}

async function fetchPublicPageSnippet(url: URL): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; BhoomiAgroBot/1.0)',
        Accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.8',
      },
    });
    if (!resp.ok) return '';
    const contentType = resp.headers.get('content-type') || '';
    const text = await resp.text();
    if (contentType.includes('application/json')) {
      return text.slice(0, 3000);
    }
    const stripped = text
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return stripped.slice(0, 3500);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCategory(raw: string | undefined): string {
  if (!raw) return 'Insecticides';
  const lower = raw.toLowerCase();
  for (const cat of PRODUCT_CATEGORIES) {
    if (cat.toLowerCase() === lower || lower.includes(cat.toLowerCase().slice(0, 6))) {
      return cat;
    }
  }
  if (lower.includes('weed') || lower.includes('herb')) return 'Herbicides';
  if (lower.includes('fung')) return 'Fungicides';
  if (lower.includes('bact')) return 'Bactericides';
  if (lower.includes('fert') || lower.includes('npk')) return 'Fertilizers';
  if (lower.includes('micro') || lower.includes('zinc') || lower.includes('boron')) return 'Micronutrients';
  if (lower.includes('seed') || lower.includes('hybrid')) return 'Seeds';
  if (lower.includes('org') || lower.includes('bio') || lower.includes('neem')) return 'Organic Products';
  return 'Insecticides';
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Online Indian Agronomy Search (Gemini AI)
  app.post('/api/agronomy/search', async (req: Request, res: Response) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (!query || query.length > 200) {
        return res.status(400).json({ error: 'Please enter a valid search query (1-200 characters).' });
      }

      const ai = getGeminiClient();
      const parsed = await generateAgronomyJson(
        ai,
        `You are an expert Indian agronomy and agrochemical dealer assistant for Karnataka / India agriculture. Provide accurate, practical Indian agrochemical and crop-care details for the query: "${query}". Map category strictly to one of: ${PRODUCT_CATEGORIES.join(', ')}. Include realistic Indian dosages per litre and per acre, target pests/diseases, compatible crops, and safety notes.`,
        {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Product trade name or agronomy subject title' },
            category: { type: Type.STRING, description: 'One of the 8 Indian agro product categories' },
            company: { type: Type.STRING, description: 'Manufacturer or brand name in India, or Generic' },
            chemicalComposition: { type: Type.STRING, description: 'Active technical ingredient and formulation e.g. Imidacloprid 17.8% SL' },
            dosagePerLitre: { type: Type.STRING, description: 'Recommended dosage per litre of water e.g. 0.5 ml/L or 2 g/L' },
            dosagePerAcre: { type: Type.STRING, description: 'Recommended dosage per acre e.g. 100 ml/acre' },
            targetPestsOrDiseases: { type: Type.STRING, description: 'Comma-separated target pests, diseases, weeds, or deficiencies' },
            compatibleCrops: { type: Type.STRING, description: 'Comma-separated compatible Indian crops (e.g. Paddy, Sugarcane, Tomato, Ragi, Cotton)' },
            summary: { type: Type.STRING, description: 'Concise practical usage guide in 2-3 sentences' },
            safetyNotes: { type: Type.STRING, description: 'Pre-harvest interval (PHI), PPE, and mixing caution' },
          },
          required: [
            'title',
            'category',
            'company',
            'chemicalComposition',
            'dosagePerLitre',
            'dosagePerAcre',
            'targetPestsOrDiseases',
            'compatibleCrops',
            'summary',
            'safetyNotes',
          ],
        }
      );

      parsed.category = normalizeCategory(String(parsed.category ?? ''));
      return res.json(parsed);
    } catch (error: unknown) {
      return res.status(500).json({ error: formatGeminiError(error, 'Failed to complete agronomy search.') });
    }
  });

  // 2. Crop Disease & Pest Photo Scanner (Gemini Vision AI)
  app.post('/api/agronomy/diagnose', async (req: Request, res: Response) => {
    try {
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';
      const cropHint = typeof req.body?.cropHint === 'string' ? req.body.cropHint.trim().slice(0, 80) : '';

      if (!imageBase64) {
        return res.status(400).json({ error: 'Image data is required for crop diagnosis.' });
      }
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
      const safeMime = allowedMimes.includes(mimeType.toLowerCase()) ? mimeType : 'image/jpeg';

      const ai = getGeminiClient();
      const prompt = `Analyze this crop leaf, stem, fruit, or insect photo as a senior Indian agricultural plant pathologist and entomologist.${
        cropHint ? ` Farmer indicated the crop may be: ${cropHint}.` : ''
      } Identify any crop disease, insect pest, nutrient deficiency, weed, or confirm if the plant looks healthy. Return structured Indian agronomy guidance including practical chemical technical names commonly sold in Indian agro shops (such as Azoxystrobin, Mancozeb, Carbendazim, Imidacloprid, Chlorantraniliprole, Emamectin Benzoate, Copper Oxychloride, etc.), dosage per litre, dosage per acre, and preventive measures.`;

      const parsed = await generateAgronomyJson(
        ai,
        {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: imageBase64,
              },
            },
            { text: prompt },
          ],
        },
        {
          type: Type.OBJECT,
          properties: {
            diseaseOrPestName: { type: Type.STRING },
            recordType: { type: Type.STRING, description: 'Strictly one of: Disease, Pest, Deficiency, Weed, Healthy' },
            cropName: { type: Type.STRING },
            severity: { type: Type.STRING, description: 'Strictly one of: Low, Medium, High' },
            confidence: { type: Type.STRING, description: 'Confidence percentage or level e.g. High (88%)' },
            visibleSymptoms: { type: Type.STRING },
            recommendedCure: { type: Type.STRING },
            recommendedChemicals: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'List of 2-4 active chemical technical names or formulations',
            },
            dosagePerLitre: { type: Type.STRING },
            dosagePerAcre: { type: Type.STRING },
            preventiveMeasures: { type: Type.STRING },
          },
          required: [
            'diseaseOrPestName',
            'recordType',
            'cropName',
            'severity',
            'confidence',
            'visibleSymptoms',
            'recommendedCure',
            'recommendedChemicals',
            'dosagePerLitre',
            'dosagePerAcre',
            'preventiveMeasures',
          ],
        }
      );

      const validTypes = ['Disease', 'Pest', 'Deficiency', 'Weed', 'Healthy'];
      if (!validTypes.includes(String(parsed.recordType ?? ''))) {
        parsed.recordType = 'Disease';
      }
      const validSeverity = ['Low', 'Medium', 'High'];
      if (!validSeverity.includes(String(parsed.severity ?? ''))) {
        parsed.severity = 'Medium';
      }
      return res.json(parsed);
    } catch (error: unknown) {
      return res.status(500).json({ error: formatGeminiError(error, 'Failed to diagnose crop image.') });
    }
  });

  // 3. QR / GS1 Digital Link / Web URL Product Extraction
  app.post('/api/agronomy/qr-lookup', async (req: Request, res: Response) => {
    try {
      const rawPayload = typeof req.body?.rawPayload === 'string' ? req.body.rawPayload.trim() : '';
      if (!rawPayload || rawPayload.length > 2000) {
        return res.status(400).json({ error: 'Invalid QR or barcode payload.' });
      }

      const gs1 = parseGs1DigitalLink(rawPayload);
      let webContext = '';
      const safeUrl = isSafePublicUrl(rawPayload);
      if (safeUrl) {
        webContext = await fetchPublicPageSnippet(safeUrl);
      }

      const canonicalBarcode = (gs1.gtin || rawPayload).slice(0, 80);

      // If it's a Bhoomi JSON payload directly, parse quickly without needing AI
      if (rawPayload.startsWith('{') && rawPayload.endsWith('}')) {
        try {
          const obj = JSON.parse(rawPayload);
          if (obj.tradeName || obj.name) {
            return res.json({
              tradeName: String(obj.tradeName || obj.name || ''),
              company: String(obj.company || ''),
              category: normalizeCategory(obj.category),
              chemicalComposition: String(obj.chemicalComposition || obj.composition || ''),
              dosage: String(obj.dosage || ''),
              sellingPrice: Number(obj.sellingPrice || obj.price || 0) || 0,
              expiryDate: String(obj.expiryDate || gs1.expiryDate || ''),
              barcode: String(obj.barcode || canonicalBarcode).slice(0, 80),
              batchNumber: String(obj.batch || gs1.batch || ''),
            });
          }
        } catch {
          // continue to AI extraction
        }
      }

      const ai = getGeminiClient();
      const parsed = await generateAgronomyJson(
        ai,
        `Extract agricultural product details from this scanned QR code / barcode / GS1 Digital Link payload for an Indian agrochemicals shop.
Raw scanned payload: ${rawPayload}
Parsed GS1 fields: ${JSON.stringify(gs1)}
${webContext ? `Fetched product webpage text snippet:\n${webContext}` : 'No webpage text available; infer from payload, URL path, brand domain, or barcode if recognizable.'}

Map "category" strictly to one of: ${PRODUCT_CATEGORIES.join(', ')}.
If a field cannot be determined with certainty, return an empty string (or 0 for sellingPrice) rather than making up false prices. Format expiryDate as YYYY-MM-DD if known, else "".`,
        {
          type: Type.OBJECT,
          properties: {
            tradeName: { type: Type.STRING },
            company: { type: Type.STRING },
            category: { type: Type.STRING },
            chemicalComposition: { type: Type.STRING },
            dosage: { type: Type.STRING },
            sellingPrice: { type: Type.NUMBER },
            expiryDate: { type: Type.STRING },
            barcode: { type: Type.STRING },
            batchNumber: { type: Type.STRING },
          },
          required: [
            'tradeName',
            'company',
            'category',
            'chemicalComposition',
            'dosage',
            'sellingPrice',
            'expiryDate',
            'barcode',
            'batchNumber',
          ],
        }
      );

      return res.json({
        tradeName: String(parsed.tradeName || ''),
        company: String(parsed.company || ''),
        category: normalizeCategory(String(parsed.category || '')),
        chemicalComposition: String(parsed.chemicalComposition || ''),
        dosage: String(parsed.dosage || ''),
        sellingPrice: Number(parsed.sellingPrice) || 0,
        expiryDate: String(parsed.expiryDate || gs1.expiryDate || ''),
        barcode: String(parsed.barcode || canonicalBarcode).slice(0, 80),
        batchNumber: String(parsed.batchNumber || gs1.batch || ''),
      });
    } catch (error: unknown) {
      return res.status(500).json({ error: formatGeminiError(error, 'Failed to extract product details from QR code.') });
    }
  });

  // 4. Fast Product Lens Identification (Google / Amazon Lens-style Bottle/Pack Scanner)
  app.post('/api/agronomy/product-lens', async (req: Request, res: Response) => {
    try {
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';

      if (!imageBase64) {
        return res.status(400).json({ error: 'Image data is required for Product Lens.' });
      }
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
      const safeMime = allowedMimes.includes(mimeType.toLowerCase()) ? mimeType : 'image/jpeg';

      const ai = getGeminiClient();
      const prompt = `You are a fast Indian agricultural retail product identifier (agrochemicals, pesticides, fungicides, herbicides, fertilizers, micronutrients, seeds, bio-organics).
Inspect this photo of a bottle, pouch, box, label, or bag.
Extract exact label details quickly and accurately:
- isAgroProduct: true if this is an agricultural product, bottle, pouch, seed packet, or fertilizer; false otherwise.
- tradeName: Brand/trade name (e.g. Coragen, Amistar Top, Confidor, Saaf, Roundup). Exclude pack size from tradeName.
- company: Manufacturer / brand owner in India (e.g. FMC, Syngenta, Bayer, UPL, Corteva, BASF, Dhanuka).
- category: Strictly one of: ${PRODUCT_CATEGORIES.join(', ')}.
- chemicalComposition: Exact active technical ingredient + % + formulation (e.g. Chlorantraniliprole 18.5% SC, Azoxystrobin 11% + Tebuconazole 18.3% SC).
- packSizeQuantity: Net volume/weight visible on pack (e.g. "150 ml", "250 ml", "1 L", "500 g", "1 kg") or "" if not visible.
- dosage: Recommended Indian spray dosage (e.g. "0.3 ml/L" or "2 g/L").
- mrpPrice: Numeric MRP in INR if printed on label, otherwise 0.
- expiryDate: Expiry date formatted strictly as YYYY-MM-DD if visible, otherwise "".
- targetCropsAndPests: Concise comma-separated crops & target pests/diseases.
- keyHighlights: 2 to 4 short bullet highlights (mode of action, key benefit, rainfastness/PHI).
- confidence: Confidence level e.g. "High (95%)", "Medium (78%)".`;

      const parsed = await generateFastProductLensJson(
        ai,
        {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: imageBase64,
              },
            },
            { text: prompt },
          ],
        },
        {
          type: Type.OBJECT,
          properties: {
            isAgroProduct: { type: Type.BOOLEAN },
            tradeName: { type: Type.STRING },
            company: { type: Type.STRING },
            category: { type: Type.STRING },
            chemicalComposition: { type: Type.STRING },
            packSizeQuantity: { type: Type.STRING },
            dosage: { type: Type.STRING },
            mrpPrice: { type: Type.NUMBER },
            expiryDate: { type: Type.STRING },
            targetCropsAndPests: { type: Type.STRING },
            keyHighlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            confidence: { type: Type.STRING },
          },
          required: [
            'isAgroProduct',
            'tradeName',
            'company',
            'category',
            'chemicalComposition',
            'packSizeQuantity',
            'dosage',
            'mrpPrice',
            'expiryDate',
            'targetCropsAndPests',
            'keyHighlights',
            'confidence',
          ],
        }
      );

      return res.json({
        isAgroProduct: Boolean(parsed.isAgroProduct),
        tradeName: String(parsed.tradeName || '').trim(),
        company: String(parsed.company || '').trim(),
        category: normalizeCategory(String(parsed.category || '')),
        chemicalComposition: String(parsed.chemicalComposition || '').trim(),
        packSizeQuantity: String(parsed.packSizeQuantity || '').trim(),
        dosage: String(parsed.dosage || '').trim(),
        mrpPrice: Math.max(0, Number(parsed.mrpPrice) || 0),
        expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.expiryDate || '').trim())
          ? String(parsed.expiryDate).trim()
          : '',
        targetCropsAndPests: String(parsed.targetCropsAndPests || '').trim(),
        keyHighlights: Array.isArray(parsed.keyHighlights)
          ? parsed.keyHighlights.map((x) => String(x)).filter(Boolean).slice(0, 5)
          : [],
        confidence: String(parsed.confidence || 'Medium'),
      });
    } catch (error: unknown) {
      return res
        .status(500)
        .json({ error: formatGeminiError(error, 'Failed to identify product from photo.') });
    }
  });

  const isProd =
    process.env.NODE_ENV === 'production' ||
    process.env.RENDER === 'true' ||
    process.env.npm_lifecycle_event === 'start';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        {
          name: 'disable-hmr-websocket',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs')) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled */'
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                )
                .replace(
                  'else throw new SendBeforeConnectError("invoke was called before connect");',
                  'else return undefined;'
                );
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Bhoomi Agro Traders server running on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
