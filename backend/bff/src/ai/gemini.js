import { GoogleGenAI } from '@google/genai';
import { cfg } from '../config.js';
import { HttpError } from '../http.js';
import { log } from '../logger.js';

let client;
export const aiEnabled = () => Boolean(cfg.geminiKey);

/** generateContent wrapper. Throws 503 when no GEMINI_API_KEY is configured (rest of the app keeps working). */
export async function generate({ system, contents, tools, jsonSchema }) {
  if (!aiEnabled()) throw new HttpError(503, 'AI is not configured. Add GEMINI_API_KEY to .env (free at aistudio.google.com).');
  client ||= new GoogleGenAI({ apiKey: cfg.geminiKey });
  const request = {
    model: cfg.geminiModel,
    contents,
    config: {
      systemInstruction: system,
      temperature: 0.2,
      // Gemini 3.x thinks for up to ~50 s by default; minimal keeps chat replies to a few seconds.
      // ponytail: Gemini 3+ only; drop this line if GEMINI_MODEL is set to a 2.x model.
      thinkingConfig: { thinkingLevel: 'minimal' },
      ...(tools && { tools: [{ functionDeclarations: tools }] }),
      ...(jsonSchema && { responseMimeType: 'application/json', responseJsonSchema: jsonSchema }),
    },
  };
  for (let attempt = 1; ; attempt++) {
    try {
      return await client.models.generateContent(request);
    } catch (e) {
      // Google's "high demand" / transient errors: retry twice with a short backoff.
      if ((e.status === 503 || e.status === 500) && attempt < 3) {
        log.warn({ status: e.status, attempt }, 'Gemini overloaded, retrying');
        await new Promise((r) => setTimeout(r, 1000 * attempt));
        continue;
      }
      // Log Google's real error; give the app a short, safe message instead of the raw provider response.
      log.error({ status: e.status, err: e.message?.slice(0, 300), model: cfg.geminiModel }, 'Gemini call failed');
      if (e.status === 429) throw new HttpError(503, 'The AI is busy (free-tier limit). Try again in a minute.');
      throw new HttpError(503, 'The AI service is unavailable right now. Search and booking still work.');
    }
  }
}
