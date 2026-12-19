import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export async function generateStructuredJson<T>(options: {
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}): Promise<T> {
  const ai = getGeminiClient();

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: options.systemInstruction,
      input: options.prompt,
      generation_config: {
        thinking_level: options.thinkingLevel ?? 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: options.schema,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('The AI model returned an empty response.');
    }

    return JSON.parse(rawText) as T;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('Gemini interaction error:', msg);
    if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
      throw new Error(
        'Gemini API access was denied. Verify your GEMINI_API_KEY in Settings > Secrets.',
        { cause: error },
      );
    }
    if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
      throw new Error(
        'Gemini API rate limit reached. Wait a moment and try again.',
        { cause: error },
      );
    }
    throw new Error('Unable to complete AI analysis right now. Please try again.', { cause: error });
  }
}
