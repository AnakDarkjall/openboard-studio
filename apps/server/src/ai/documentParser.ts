import type {
  DocumentOutlineBlueprint,
  DocumentOutlineBranch,
  DocumentSummaryDepth,
  ParsedDocumentPreview,
} from '@openboard/shared';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

const MAX_EXTRACTED_CHARS = 32_000;
const MAX_PDF_PAGES = 60;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'our',
  'are', 'was', 'were', 'will', 'have', 'has', 'had', 'not', 'but', 'all',
  'can', 'more', 'about', 'using', 'used', 'make', 'need', 'when', 'what',
  'how', 'why', 'who', 'where', 'their', 'them', 'they', 'should', 'would',
  'could', 'also', 'very', 'just', 'like', 'each', 'some', 'than', 'then',
  // Common Indonesian stopwords
  'yang', 'dan', 'untuk', 'dengan', 'dari', 'pada', 'dalam', 'adalah', 'itu',
  'ini', 'atau', 'juga', 'akan', 'dapat', 'bisa', 'oleh', 'sebagai', 'tidak',
  'lebih', 'agar', 'karena', 'bahwa', 'kita', 'kami', 'anda', 'mereka', 'ada',
  'tersebut', 'secara', 'harus', 'sudah', 'telah', 'masih', 'sangat', 'hanya',
]);

function isPdfBuffer(buf: Buffer): boolean {
  return (
    buf.byteLength >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-'
  );
}

function isZipBuffer(buf: Buffer): boolean {
  return (
    buf.byteLength >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05) &&
    (buf[3] === 0x04 || buf[3] === 0x06)
  );
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function htmlToStructuredMarkdown(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
      .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
      .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
      .replace(/<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/gi, '\n### $1\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
      .replace(/<\/(p|div|tr|section|article)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function cleanBullet(text: string): string {
  return text
    .replace(/^[\s\-*•◦▪‣►\d.)]+\s*/, '')
    .replace(/^\[[ xX]\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
}

function splitSentences(block: string): string[] {
  return block
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => cleanBullet(s))
    .filter((s) => s.length >= 12);
}

function isLikelyHeading(line: string): { isHeading: boolean; text: string } {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 96) {
    return { isHeading: false, text: '' };
  }

  // Markdown heading (# / ## / ###)
  const mdMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
  if (mdMatch?.[1]) {
    return { isHeading: true, text: mdMatch[1].trim() };
  }

  // Numbered chapter or section heading: "1. Introduction", "BAB II: Metodologi", "Chapter 3 - Results"
  const chapterMatch = trimmed.match(
    /^(?:(?:bab|chapter|section|bagian|modul|part)\s+[ivxlcdm\d]+[:.\-\s]*|\d{1,2}(?:\.\d{1,2})?\.?\s+)([A-Za-z\u00c0-\u024f].{2,80})$/i
  );
  if (chapterMatch?.[1] && !/[.?!]$/.test(trimmed)) {
    return { isHeading: true, text: trimmed.replace(/^#+\s*/, '').trim() };
  }

  // Short Title-Case or ALL-CAPS line without ending sentence punctuation
  if (
    trimmed.length >= 4 &&
    trimmed.length <= 64 &&
    !/[.,;!?]$/.test(trimmed) &&
    !/^[-*•]/.test(trimmed) &&
    trimmed.split(/\s+/).length <= 8
  ) {
    const isAllCaps =
      trimmed === trimmed.toUpperCase() && /[A-Z]{3,}/.test(trimmed);
    if (isAllCaps) {
      return {
        isHeading: true,
        text: trimmed
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase()),
      };
    }
  }

  return { isHeading: false, text: '' };
}

function depthLimits(depth: DocumentSummaryDepth): {
  maxBranches: number;
  maxChildren: number;
  maxTakeaways: number;
} {
  if (depth === 'brief') {
    return { maxBranches: 4, maxChildren: 2, maxTakeaways: 3 };
  }
  if (depth === 'detailed') {
    return { maxBranches: 8, maxChildren: 5, maxTakeaways: 6 };
  }
  return { maxBranches: 6, maxChildren: 3, maxTakeaways: 4 };
}

/**
 * Intelligent deterministic local document structure & NLP extractor.
 * Works 100% free & offline for Indonesian and English documents.
 */
export function buildLocalDocumentOutline(
  rawText: string,
  depth: DocumentSummaryDepth = 'standard',
  fallbackTitle = 'Document Mind Map'
): DocumentOutlineBlueprint {
  const { maxBranches, maxChildren, maxTakeaways } = depthLimits(depth);
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return {
      title: fallbackTitle,
      overview: 'No readable text was found in this document.',
      keyTakeaways: ['Add readable text or upload a text-based PDF/DOCX file.'],
      actionItems: ['Review source file and regenerate visual summary'],
      branches: [
        {
          label: 'Overview',
          children: ['Paste text or upload PDF / DOCX / Markdown'],
        },
      ],
    };
  }

  const lines = normalized.split('\n');
  let detectedTitle = '';
  const sections: Array<{ heading: string; bullets: string[]; bodyLines: string[] }> = [];
  let currentSection: { heading: string; bullets: string[]; bodyLines: string[] } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // First H1 becomes document title if not set
    const h1Match = line.match(/^#\s+(.+)$/);
    if (h1Match?.[1] && !detectedTitle && sections.length === 0) {
      detectedTitle = truncateText(h1Match[1], 56);
      continue;
    }

    const headingCheck = isLikelyHeading(line);
    if (headingCheck.isHeading) {
      if (!detectedTitle && sections.length === 0 && !currentSection) {
        detectedTitle = truncateText(headingCheck.text, 56);
        continue;
      }
      currentSection = {
        heading: truncateText(headingCheck.text, 44),
        bullets: [],
        bodyLines: [],
      };
      sections.push(currentSection);
      continue;
    }

    if (!currentSection) {
      currentSection = {
        heading: 'Ringkasan Awal',
        bullets: [],
        bodyLines: [],
      };
      sections.push(currentSection);
    }

    if (/^[-*•◦▪]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      const cleaned = cleanBullet(line);
      if (cleaned.length >= 4) currentSection.bullets.push(cleaned);
    } else {
      currentSection.bodyLines.push(line);
    }
  }

  // Filter empty sections
  const populatedSections = sections.filter(
    (s) => s.bullets.length > 0 || s.bodyLines.length > 0
  );

  // Compute global keyword frequencies for sentence salience scoring
  const globalFreq = new Map<string, number>();
  for (const kw of extractKeywords(normalized)) {
    globalFreq.set(kw, (globalFreq.get(kw) ?? 0) + 1);
  }

  const scoreSentence = (sentence: string): number => {
    const words = extractKeywords(sentence);
    if (words.length === 0) return 0;
    let score = 0;
    for (const w of new Set(words)) {
      score += Math.min(8, globalFreq.get(w) ?? 0);
    }
    // Mild boost for medium-length informative sentences
    if (sentence.length >= 30 && sentence.length <= 150) score += 4;
    return score / Math.sqrt(words.length + 1);
  };

  let branches: DocumentOutlineBranch[] = [];

  if (populatedSections.length >= 2) {
    branches = populatedSections.slice(0, maxBranches).map((sec) => {
      const candidates: string[] = [];
      for (const b of sec.bullets) {
        candidates.push(truncateText(b, 68));
      }
      if (candidates.length < maxChildren && sec.bodyLines.length > 0) {
        const sentences = splitSentences(sec.bodyLines.join(' '));
        const ranked = [...sentences].sort(
          (a, b) => scoreSentence(b) - scoreSentence(a)
        );
        for (const s of ranked) {
          if (candidates.length >= maxChildren) break;
          candidates.push(truncateText(s, 72));
        }
      }
      const uniqueChildren = Array.from(new Set(candidates)).slice(
        0,
        maxChildren
      );
      return {
        label: sec.heading,
        summary: sec.bodyLines[0] ? truncateText(sec.bodyLines[0], 110) : undefined,
        children:
          uniqueChildren.length > 0
            ? uniqueChildren
            : ['Lihat detail bagian pada dokumen sumber'],
      };
    });
  } else {
    // Unstructured long prose: segment paragraphs into balanced thematic branches
    const paragraphs = normalized
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length >= 20);

    const allSentences = splitSentences(normalized);
    const desired = Math.min(
      maxBranches,
      Math.max(3, Math.ceil(Math.max(paragraphs.length, allSentences.length / 2) / 2))
    );

    const sourcePool = paragraphs.length >= desired ? paragraphs : allSentences;
    const chunkSize = Math.max(1, Math.ceil(sourcePool.length / desired));

    for (let i = 0; i < desired; i += 1) {
      const slice = sourcePool.slice(i * chunkSize, (i + 1) * chunkSize);
      if (slice.length === 0) continue;
      const chunkText = slice.join(' ');
      const chunkKeywords = extractKeywords(chunkText);
      const localCount = new Map<string, number>();
      for (const kw of chunkKeywords) {
        localCount.set(kw, (localCount.get(kw) ?? 0) + 1);
      }
      const topTerms = Array.from(localCount.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([term]) => term.charAt(0).toUpperCase() + term.slice(1));

      const branchLabel =
        topTerms.length > 0
          ? `${i + 1}. ${topTerms.join(' & ')}`
          : `Bagian ${i + 1}`;

      const chunkSentences = splitSentences(chunkText);
      const best = [...chunkSentences]
        .sort((a, b) => scoreSentence(b) - scoreSentence(a))
        .slice(0, maxChildren)
        .map((s) => truncateText(s, 72));

      branches.push({
        label: truncateText(branchLabel, 42),
        children:
          best.length > 0 ? best : [truncateText(chunkText, 72)],
      });
    }
  }

  // Clean document title
  const firstMeaningfulLine =
    lines.find((l) => l.trim().length >= 4)?.trim() ?? fallbackTitle;
  const finalTitle = truncateText(
    detectedTitle ||
      fallbackTitle.replace(/\.(pdf|docx|md|txt)$/i, '').replace(/[_-]+/g, ' ') ||
      firstMeaningfulLine,
    54
  );

  // Build concise executive overview & takeaways
  const allRankedSentences = [...splitSentences(normalized)].sort(
    (a, b) => scoreSentence(b) - scoreSentence(a)
  );
  const overview =
    allRankedSentences.slice(0, 2).map((s) => truncateText(s, 140)).join(' ') ||
    truncateText(normalized, 220);

  const keyTakeaways = branches
    .slice(0, maxTakeaways)
    .map((b) => `${b.label}: ${b.children[0] ?? 'Poin utama'}`)
    .slice(0, maxTakeaways);

  // Extract explicit action items or synthesize follow-up actions
  const explicitActions = lines
    .map((l) => l.trim())
    .filter((l) =>
      /^(- \[[ xX]\]|todo:|action:|langkah|rekomendasi|next step|tindak lanjut)/i.test(
        l
      )
    )
    .map((l) => truncateText(cleanBullet(l), 76))
    .slice(0, 5);

  const actionItems =
    explicitActions.length > 0
      ? explicitActions
      : branches.slice(0, 4).map((b) => `Tinjau & tindak lanjuti: ${b.label}`);

  return {
    title: finalTitle,
    overview,
    keyTakeaways,
    actionItems,
    branches,
  };
}

export type DocumentParseResult =
  | { ok: true; preview: ParsedDocumentPreview }
  | { ok: false; statusCode: number; code: string; message: string };

/**
 * Safely validates and extracts structured text from PDF, DOCX, Markdown, or TXT buffers.
 */
export async function parseUploadedDocument(options: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  depth?: DocumentSummaryDepth;
}): Promise<DocumentParseResult> {
  const { fileName, mimeType, buffer, depth = 'standard' } = options;
  const lowerName = fileName.toLowerCase();
  const baseMime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';

  let fileKind: ParsedDocumentPreview['fileKind'];
  if (lowerName.endsWith('.pdf') || baseMime === 'application/pdf') {
    fileKind = 'pdf';
  } else if (
    lowerName.endsWith('.docx') ||
    baseMime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    fileKind = 'docx';
  } else if (
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.markdown') ||
    baseMime === 'text/markdown'
  ) {
    fileKind = 'md';
  } else if (lowerName.endsWith('.txt') || baseMime === 'text/plain') {
    fileKind = 'txt';
  } else {
    return {
      ok: false,
      statusCode: 415,
      code: 'UNSUPPORTED_DOCUMENT_TYPE',
      message: `Format "${fileName}" belum didukung. Gunakan PDF (.pdf), Word (.docx), Markdown (.md), atau Text (.txt).`,
    };
  }

  let extractedRaw = '';
  let pageCount: number | undefined;
  let warning: string | undefined;

  try {
    if (fileKind === 'pdf') {
      if (!isPdfBuffer(buffer)) {
        return {
          ok: false,
          statusCode: 415,
          code: 'INVALID_PDF_SIGNATURE',
          message: 'File tidak memiliki header binary PDF (%PDF-) yang valid.',
        };
      }
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      pageCount = pdf.numPages;
      const result = await extractText(pdf, { mergePages: false });
      const pages = Array.isArray(result.text) ? result.text : [String(result.text ?? '')];
      const limitedPages = pages.slice(0, MAX_PDF_PAGES);
      extractedRaw = limitedPages
        .map((pageText) => pageText.replace(/\u0000/g, '').trim())
        .filter(Boolean)
        .join('\n\n');

      if (pages.length > MAX_PDF_PAGES) {
        warning = `PDF memiliki ${pages.length} halaman — diproses ${MAX_PDF_PAGES} halaman pertama agar cepat.`;
      }
      if (extractedRaw.trim().length < 25) {
        warning =
          'Teks PDF sangat sedikit atau kosong. Kemungkinan ini PDF hasil scan gambar (belum memiliki layer teks digital).';
      }
    } else if (fileKind === 'docx') {
      if (!isZipBuffer(buffer)) {
        return {
          ok: false,
          statusCode: 415,
          code: 'INVALID_DOCX_SIGNATURE',
          message: 'File DOCX tidak memiliki struktur ZIP/OOXML yang valid.',
        };
      }
      const htmlRes = await mammoth.convertToHtml({ buffer });
      extractedRaw = htmlToStructuredMarkdown(htmlRes.value);
      if (!extractedRaw.trim()) {
        const plainRes = await mammoth.extractRawText({ buffer });
        extractedRaw = plainRes.value.trim();
      }
    } else {
      // Plain text or Markdown — reject binary files containing NUL bytes
      if (buffer.includes(0x00)) {
        return {
          ok: false,
          statusCode: 415,
          code: 'INVALID_TEXT_FILE',
          message: 'File teks mengandung data biner yang tidak valid.',
        };
      }
      extractedRaw = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
    }
  } catch (err) {
    return {
      ok: false,
      statusCode: 422,
      code: 'DOCUMENT_PARSE_ERROR',
      message:
        err instanceof Error
          ? `Gagal membaca dokumen: ${err.message}`
          : 'Gagal mengekstrak teks dari dokumen.',
    };
  }

  const truncated = extractedRaw.length > MAX_EXTRACTED_CHARS;
  const extractedText = truncated
    ? extractedRaw.slice(0, MAX_EXTRACTED_CHARS)
    : extractedRaw;

  const fallbackTitle = fileName
    .replace(/\.(pdf|docx|md|markdown|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const detectedOutline = buildLocalDocumentOutline(
    extractedText,
    depth,
    fallbackTitle || 'Document Mind Map'
  );

  return {
    ok: true,
    preview: {
      fileName,
      fileKind,
      pageCount,
      wordCount: countWords(extractedText),
      charCount: extractedText.length,
      truncated,
      extractedText,
      warning,
      detectedOutline,
    },
  };
}
