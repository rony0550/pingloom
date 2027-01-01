import dns from 'node:dns/promises';
import net from 'node:net';
import { ValidationError } from '../../utils/errors.ts';

const EMBEDDING_DIMS = 128;

const STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'for', 'with',
  'as', 'by', 'from', 'that', 'this', 'it', 'be', 'are', 'was', 'were', 'can', 'will', 'do',
  'does', 'did', 'has', 'have', 'had', 'what', 'when', 'where', 'who', 'why', 'how', 'your',
  'our', 'we', 'you', 'they', 'their', 'about', 'into', 'if', 'then', 'than',
]);

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }
  if (clean.startsWith('::ffff:')) {
    return isPrivateOrBlockedIp(clean.slice('::ffff:'.length));
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

export async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ValidationError('Invalid URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError('Only HTTP and HTTPS URLs are supported');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new ValidationError('Private or local network URLs are not allowed');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new ValidationError('Private IP addresses are not allowed');
    }
    return parsed;
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0 || resolved.some((entry) => isPrivateOrBlockedIp(entry.address))) {
      throw new ValidationError('Target host resolves to a restricted network address');
    }
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError('Unable to resolve website hostname');
  }

  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export async function fetchAndExtractUrlText(rawUrl: string): Promise<{ text: string; title?: string }> {
  const safeUrl = await assertSafePublicHttpUrl(rawUrl);

  const response = await fetch(safeUrl.toString(), {
    method: 'GET',
    redirect: 'manual',
    headers: {
      'User-Agent': 'Pingloom-KnowledgeCrawler/1.0 (+https://pingloom.app)',
      Accept: 'text/html,text/plain,text/markdown;q=0.9,*/*;q=0.1',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (response.status >= 300 && response.status < 400) {
    throw new ValidationError('URL redirects are blocked for security; please enter the final destination URL');
  }

  if (!response.ok) {
    throw new ValidationError(`Website returned HTTP ${response.status}`);
  }

  const rawText = (await response.text()).slice(0, 512_000);
  const contentType = response.headers.get('content-type')?.toLowerCase() || '';

  if (contentType.includes('text/html') || /<html|<body|<p/i.test(rawText)) {
    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : undefined;

    const cleaned = decodeHtmlEntities(
      rawText
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    );

    if (!cleaned) {
      throw new ValidationError('No readable text content found at that URL');
    }
    return { text: cleaned, title };
  }

  const plain = rawText.trim();
  if (!plain) {
    throw new ValidationError('The target URL returned empty content');
  }
  return { text: plain };
}

export function chunkKnowledgeText(rawText: string, maxChars = 600, overlapChars = 80): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < normalized.length) {
    let end = Math.min(cursor + maxChars, normalized.length);
    if (end < normalized.length) {
      const slice = normalized.slice(cursor, end);
      const breakIdx = Math.max(
        slice.lastIndexOf('\n\n'),
        slice.lastIndexOf('. '),
        slice.lastIndexOf('\n'),
        slice.lastIndexOf(' '),
      );
      if (breakIdx > Math.floor(maxChars * 0.45)) {
        end = cursor + breakIdx + 1;
      }
    }

    const chunk = normalized.slice(cursor, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }

    if (end >= normalized.length) break;
    cursor = Math.max(cursor + 1, end - overlapChars);
  }

  return chunks;
}

export function tokenizeKnowledgeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function hashToken(token: string, dims = EMBEDDING_DIMS): number {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % dims;
}

export function computeTextEmbedding(text: string, dims = EMBEDDING_DIMS): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = tokenizeKnowledgeText(text);
  const effectiveTokens = tokens.length > 0 ? tokens : text.toLowerCase().split(/\s+/).filter(Boolean);

  for (const token of effectiveTokens) {
    const idx = hashToken(token, dims);
    vec[idx] += 1;

    // Add character trigram features for partial & multilingual robustness
    if (token.length >= 3) {
      for (let i = 0; i <= token.length - 3; i++) {
        const tri = token.slice(i, i + 3);
        vec[hashToken(`tri:${tri}`, dims)] += 0.35;
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm === 0) return vec;

  for (let i = 0; i < dims; i++) {
    vec[i] = Number((vec[i] / norm).toFixed(6));
  }
  return vec;
}

export function scoreChunkRelevance(query: string, chunkContent: string, chunkEmbedding?: number[]): number {
  const queryEmbedding = computeTextEmbedding(query);
  const docEmbedding =
    chunkEmbedding && chunkEmbedding.length === queryEmbedding.length
      ? chunkEmbedding
      : computeTextEmbedding(chunkContent);

  let dot = 0;
  for (let i = 0; i < queryEmbedding.length; i++) {
    dot += queryEmbedding[i] * docEmbedding[i];
  }
  const cosine = Math.max(0, Math.min(1, dot));

  const queryTokens = tokenizeKnowledgeText(query);
  const lowerContent = chunkContent.toLowerCase();
  let lexical = 0;
  if (queryTokens.length > 0) {
    const matched = queryTokens.filter((t) => lowerContent.includes(t)).length;
    lexical = matched / queryTokens.length;
  } else if (lowerContent.includes(query.trim().toLowerCase())) {
    lexical = 1;
  }

  const combined = cosine * 0.65 + lexical * 0.35;
  return Number(Math.max(0, Math.min(1, combined)).toFixed(3));
}
