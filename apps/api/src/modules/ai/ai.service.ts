import { env } from "../../config/env";

interface LlmResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

async function callOpenAi(prompt: string): Promise<string | null> {
  if (!env.OPENAI_API_KEY) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(`${env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.OPENAI_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
      }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as LlmResponse;
    return data.choices?.[0]?.message?.content?.trim() ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateBallCommentary(ball: {
  seq: number;
  totalRuns: number;
  isWicket: boolean;
  extrasType: string;
  isLegal: boolean;
}): Promise<string> {
  const prompt = `Write one short cricket commentary line using only this persisted delivery data: seq=${ball.seq}, runs=${ball.totalRuns}, wicket=${ball.isWicket}, extras=${ball.extrasType}, legal=${ball.isLegal}. Do not invent players or match conditions.`;
  const generated = await callOpenAi(prompt);
  if (generated) return generated;
  if (ball.isWicket) return `Wicket on delivery ${ball.seq}.`;
  if (ball.totalRuns === 6) return `Six runs from delivery ${ball.seq}.`;
  if (ball.totalRuns === 4) return `Four runs from delivery ${ball.seq}.`;
  if (ball.totalRuns === 0) return `No runs from delivery ${ball.seq}.`;
  return `${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"} from delivery ${ball.seq}.`;
}

export async function moderateChat(text: string): Promise<boolean> {
  const abusive = /\b(hate|idiot|stupid|kill|abuse|slut|bitch)\b/i.test(text);
  if (abusive) return false;

  const prompt = `Return only SAFE or UNSAFE. Determine whether this chat message is abusive or hateful: ${JSON.stringify(text)}`;
  const result = await callOpenAi(prompt);
  if (result) return result.toUpperCase().startsWith("SAFE");
  return true;
}

export async function answerMatchQuestion(question: string, context: string): Promise<string> {
  const prompt = `Answer only from this database-derived match context. If unsupported, say exactly: "I cannot answer that from the available match data."\nContext: ${context}\nQuestion: ${question}`;
  const generated = await callOpenAi(prompt);
  return generated ?? "I cannot answer that from the available match data.";
}
