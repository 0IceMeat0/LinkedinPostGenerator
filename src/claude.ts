import Anthropic from '@anthropic-ai/sdk';
import { STYLE_SYSTEM_PROMPT } from './style-prompt';

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY!,
});

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-4-7';

export interface GeneratedPost {
  post: string;
  imagePrompt: string;
}

async function callClaude(
  userPrompt: string,
  maxTokens = 2048,
  systemPrompt: string = STYLE_SYSTEM_PROMPT,
): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
  });

  const textBlock = response.content.find((block) => block.type === 'text');
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error('No text response from Claude');
  }
  return textBlock.text.trim();
}

// Описание формата image-промпта — одинаково для всех генераторов
const IMAGE_PROMPT_SPEC = `an IMAGE_PROMPT — one English sentence, 15-30 words, describing a concrete visual scene that matches the post's core idea. Photographic or editorial illustration style. No text, no typography, no logos, no watermarks in the image.`;

const OUTPUT_FORMAT_SINGLE = `Output format (strict, use these exact separators):
POST:
<full post text, ready to paste>
---
IMAGE_PROMPT:
<image prompt>`;

// Парсинг ответа Claude в структуру {post, imagePrompt}
function parsePostAndImage(raw: string): GeneratedPost {
  const match = raw.match(/POST:\s*([\s\S]*?)\n-{3,}\s*IMAGE_PROMPT:\s*([\s\S]+?)\s*$/i);
  if (!match) {
    // Fallback: формат не распознан — возвращаем весь текст как пост без картинки
    return { post: raw.trim(), imagePrompt: '' };
  }
  return { post: match[1].trim(), imagePrompt: match[2].trim() };
}

export async function generatePost(topic: string): Promise<GeneratedPost> {
  const prompt = `Write a LinkedIn post about the following topic/thesis:

"${topic}"

Requirements:
- Write in Danil's exact style (follow every rule in the system prompt)
- Strong clickbait hook in the first 1-2 lines
- Target length: 150-300 words
- End with an open question to the audience

After the post, also produce ${IMAGE_PROMPT_SPEC}

${OUTPUT_FORMAT_SINGLE}`;

  return parsePostAndImage(await callClaude(prompt, 2048));
}

export async function generateRandomPost(): Promise<GeneratedPost> {
  const prompt = `Write a LinkedIn post in Danil's exact style. I'm not giving you a topic — pick one yourself from the themes Danil typically writes about:
- AI tools and their real impact on dev work (Cursor, Claude Code, Copilot, etc.)
- Frontend / React / Next.js / TypeScript insights
- The gap between AI hype and reality
- Honest takes on tech industry trends, layoffs, junior vs senior devs
- JavaScript / browser internals (memory, GC, rendering, etc.)
- Personal workflow observations and contrarian opinions

Requirements:
- Pick ONE specific, concrete angle (not a generic topic)
- Strong clickbait hook in the first 1-2 lines
- Target length: 150-300 words
- End with an open question to the audience

After the post, also produce ${IMAGE_PROMPT_SPEC}

${OUTPUT_FORMAT_SINGLE}`;

  return parsePostAndImage(await callClaude(prompt, 2048));
}

export async function rewriteDraft(draft: string): Promise<GeneratedPost> {
  const prompt = `Rewrite the following draft into Danil's LinkedIn style. Keep the core idea and facts, but:
- Rewrite the hook to be strong and scroll-stopping
- Match Danil's rhythm, paragraph length, and tone exactly
- Replace corporate/AI-sounding phrases with honest, direct language
- Add an open question at the end if missing

DRAFT:
"""
${draft}
"""

After the rewritten post, also produce ${IMAGE_PROMPT_SPEC}

${OUTPUT_FORMAT_SINGLE}`;

  return parsePostAndImage(await callClaude(prompt, 2048));
}

export async function generateVariants(topic: string): Promise<GeneratedPost[]> {
  const prompt = `Write 3 DIFFERENT LinkedIn post variants about this topic:

"${topic}"

Each variant must:
- Have a completely different hook angle (e.g., one provocative claim, one question, one personal vulnerability)
- Follow Danil's style exactly
- Be 150-300 words
- End with an open question

For each variant also produce ${IMAGE_PROMPT_SPEC}

Format output EXACTLY like this (use the separators exactly):

===== VARIANT 1: [short label of the angle] =====
POST:
<post text>
---
IMAGE_PROMPT:
<image prompt>

===== VARIANT 2: [short label of the angle] =====
POST:
<post text>
---
IMAGE_PROMPT:
<image prompt>

===== VARIANT 3: [short label of the angle] =====
POST:
<post text>
---
IMAGE_PROMPT:
<image prompt>`;

  const raw = await callClaude(prompt, 4096);
  // Разбиваем на секции по разделителю ===== VARIANT N ... =====
  const sections = raw.split(/={5,}\s*VARIANT\s+\d+[^=]*={5,}/i).slice(1);
  return sections.map((section) => parsePostAndImage(section.trim()));
}

// Системный промпт для генерации в стиле произвольного автора — Danil-специфичный STYLE_SYSTEM_PROMPT не используется
const STYLE_MIMIC_SYSTEM_PROMPT = `You are an expert at analyzing LinkedIn writing styles and imitating them convincingly. Given sample posts from a specific author, you identify their distinctive patterns (hook style, rhythm, paragraph length, tone, vocabulary, typical topics, formatting quirks, emoji usage) and produce a new post that reads as if they wrote it themselves.

Match the language of the samples — if the author writes in English, write in English; if in Russian, write in Russian; and so on.

Rules:
- Read the samples carefully before writing
- Match the hook style exactly (bold claim / question / vulnerability / curiosity gap — whichever the author uses)
- Match paragraph length, line breaks, and rhythm
- Match tone precisely (corporate vs casual, serious vs playful, contrarian vs supportive)
- Pick a topic the author would plausibly write about, based on themes visible in the samples
- Do NOT invent biographical facts, company names, or metrics — only use what's derivable from the samples
- End the post the same way the samples end (open question, CTA, statement — whichever is typical)`;

export async function generatePostInStyle(
  samplePosts: string,
  profileUrl?: string,
): Promise<GeneratedPost> {
  const profileLine = profileUrl ? `the LinkedIn profile ${profileUrl}` : 'a LinkedIn author';
  const prompt = `Here are sample posts from ${profileLine}:

"""
${samplePosts}
"""

Analyze this author's writing style carefully, then write ONE new LinkedIn post in the SAME style on a topic they would plausibly write about. Match their language.

After the post, also produce ${IMAGE_PROMPT_SPEC}

${OUTPUT_FORMAT_SINGLE}`;

  return parsePostAndImage(await callClaude(prompt, 2048, STYLE_MIMIC_SYSTEM_PROMPT));
}

export async function generateHooks(topic: string): Promise<string> {
  const prompt = `Generate 5 different clickbait-style opening hooks (first 1-2 lines only) for a LinkedIn post about:

"${topic}"

Each hook must:
- Follow Danil's hook patterns (bold claim / provocative question / personal vulnerability / curiosity gap / surprising insight)
- Be 1-2 lines maximum
- Make people stop scrolling

Format:
1) [hook]
2) [hook]
3) [hook]
4) [hook]
5) [hook]`;

  return callClaude(prompt, 1024);
}
