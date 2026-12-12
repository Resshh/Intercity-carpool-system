import { GoogleGenAI } from '@google/genai';
import { cfg } from '../config.js';
import { HttpError } from '../http.js';

let client;
export const aiEnabled = () => Boolean(cfg.geminiKey);

/** generateContent wrapper. Throws 503 when no GEMINI_API_KEY is configured (rest of the app keeps working). */
export function generate({ system, contents, tools, jsonSchema }) {
  if (!aiEnabled()) throw new HttpError(503, 'AI is not configured. Add GEMINI_API_KEY to .env (free at aistudio.google.com).');
  client ||= new GoogleGenAI({ apiKey: cfg.geminiKey });
  return client.models.generateContent({
    model: cfg.geminiModel,
    contents,
    config: {
      systemInstruction: system,
      temperature: 0.2,
      ...(tools && { tools: [{ functionDeclarations: tools }] }),
      ...(jsonSchema && { responseMimeType: 'application/json', responseJsonSchema: jsonSchema }),
    },
  });
}
