import { z } from "zod";
import { StopError } from "./limits";

export type LlmRequest<T> = { system: string; prompt: string; name: string; schema: z.ZodType<T> };
export type LlmReply<T> = { value: T; tokens: number };

/** The only way the agent talks to an AI model. */
export interface LlmClient {
  ask<T>(request: LlmRequest<T>): Promise<LlmReply<T>>;
}

const replySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z.object({ total_tokens: z.number() }).optional(),
});

type Options = { baseUrl: string; model: string; apiKey: string; wait?: (ms: number) => Promise<void> };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const REQUEST_TIMEOUT_MS = 180_000;
const MAX_TRIES = 3;
const MAX_WAIT_MS = 65_000;

/** Works with any provider that accepts OpenAI's chat format, such as Gemini, Groq or OpenRouter. */
export class ChatCompletionsClient implements LlmClient {
  constructor(private readonly options: Options) {}

  static fromEnvironment(env: NodeJS.ProcessEnv): ChatCompletionsClient {
    const apiKey = env.LLM_API_KEY;
    const model = env.LLM_MODEL || "gemini-helium";
    const baseUrl = env.LLM_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai/";
    if (!apiKey) throw new Error("Set LLM_API_KEY.");
    return new ChatCompletionsClient({ apiKey, model, baseUrl });
  }

  async ask<T>({ system, prompt, name, schema }: LlmRequest<T>): Promise<LlmReply<T>> {
    const body = JSON.stringify({
      model: this.options.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name, strict: true, schema: z.toJSONSchema(schema, { target: "draft-7" }) },
      },
    });
    let tokens = 0;
    for (let attempt = 1; ; attempt++) {
      const response = await this.send(body);
      if (response.ok) {
        const reply = replySchema.parse(await response.json());
        tokens += reply.usage?.total_tokens ?? Math.ceil((body.length + reply.choices[0]!.message.content.length) / 3);
        const parsed = schema.safeParse(parseJson(reply.choices[0]!.message.content));
        if (parsed.success) return { value: parsed.data, tokens };
        if (attempt >= MAX_TRIES) throw new StopError("The AI model did not answer in the expected form.");
        continue;
      }
      // The reply may repeat the request, so only the status is reported.
      const temporary = response.status === 429 || response.status >= 500;
      if (!temporary || attempt >= MAX_TRIES) {
        throw new StopError(
          response.status === 429
            ? "The AI provider's request limit was reached."
            : `The AI provider answered with status ${response.status}.`,
        );
      }
      const seconds = Number(response.headers.get("retry-after"));
      await (this.options.wait ?? sleep)(Math.min(MAX_WAIT_MS, seconds > 0 ? seconds * 1000 : attempt * 20_000));
    }
  }

  private async send(body: string): Promise<Response> {
    const url = `${this.options.baseUrl.replace(/\/$/, "")}/chat/completions`;
    try {
      return await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.options.apiKey}` },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new StopError("The AI provider could not be reached.");
    }
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
