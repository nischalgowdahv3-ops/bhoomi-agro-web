import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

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
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.');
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
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are an expert Indian agronomy and agrochemical dealer assistant for Karnataka / India agriculture. Provide accurate, practical Indian agrochemical and crop-care details for the query: "${query}". Map category strictly to one of: ${PRODUCT_CATEGORIES.join(', ')}. Include realistic Indian dosages per litre and per acre, target pests/diseases, compatible crops, and safety notes.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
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
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      parsed.category = normalizeCategory(parsed.category);
      return res.json(parsed);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to complete agronomy search.';
      return res.status(500).json({ error: msg });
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

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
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
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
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
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      const validTypes = ['Disease', 'Pest', 'Deficiency', 'Weed', 'Healthy'];
      if (!validTypes.includes(parsed.recordType)) {
        parsed.recordType = 'Disease';
      }
      const validSeverity = ['Low', 'Medium', 'High'];
      if (!validSeverity.includes(parsed.severity)) {
        parsed.severity = 'Medium';
      }
      return res.json(parsed);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to diagnose crop image.';
      return res.status(500).json({ error: msg });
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
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Extract agricultural product details from this scanned QR code / barcode / GS1 Digital Link payload for an Indian agrochemicals shop.
Raw scanned payload: ${rawPayload}
Parsed GS1 fields: ${JSON.stringify(gs1)}
${webContext ? `Fetched product webpage text snippet:\n${webContext}` : 'No webpage text available; infer from payload, URL path, brand domain, or barcode if recognizable.'}

Map "category" strictly to one of: ${PRODUCT_CATEGORIES.join(', ')}.
If a field cannot be determined with certainty, return an empty string (or 0 for sellingPrice) rather than making up false prices. Format expiryDate as YYYY-MM-DD if known, else "".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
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
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json({
        tradeName: parsed.tradeName || '',
        company: parsed.company || '',
        category: normalizeCategory(parsed.category),
        chemicalComposition: parsed.chemicalComposition || '',
        dosage: parsed.dosage || '',
        sellingPrice: Number(parsed.sellingPrice) || 0,
        expiryDate: parsed.expiryDate || gs1.expiryDate || '',
        barcode: (parsed.barcode || canonicalBarcode).slice(0, 80),
        batchNumber: parsed.batchNumber || gs1.batch || '',
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to extract product details from QR code.';
      return res.status(500).json({ error: msg });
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
