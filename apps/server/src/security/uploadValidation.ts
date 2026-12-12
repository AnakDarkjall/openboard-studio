/**
 * Verifies binary image signatures (magic bytes) and sanitizes SVG payloads
 * to neutralize spoofed MIME uploads and stored SVG XSS vectors.
 */

export type UploadValidationResult =
  | { ok: true; buffer: Buffer }
  | {
      ok: false;
      code:
        | 'INVALID_IMAGE_SIGNATURE'
        | 'INVALID_SVG'
        | 'INVALID_AUDIO_SIGNATURE'
        | 'INVALID_VIDEO_SIGNATURE';
      message: string;
    };

function isPng(buf: Buffer): boolean {
  return (
    buf.byteLength >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function isJpeg(buf: Buffer): boolean {
  return buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isGif(buf: Buffer): boolean {
  if (buf.byteLength < 6) return false;
  const sig = buf.subarray(0, 6).toString('ascii');
  return sig === 'GIF87a' || sig === 'GIF89a';
}

function isWebp(buf: Buffer): boolean {
  return (
    buf.byteLength >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

export function sanitizeSvgContent(svgText: string): string {
  return svgText
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<script[^>]*\/>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=""');
}

export function validateAndSanitizeImageUpload(
  mimeType: string,
  buffer: Buffer
): UploadValidationResult {
  if (mimeType === 'image/png') {
    if (!isPng(buffer)) {
      return {
        ok: false,
        code: 'INVALID_IMAGE_SIGNATURE',
        message: 'Uploaded file does not match PNG binary signature.',
      };
    }
    return { ok: true, buffer };
  }

  if (mimeType === 'image/jpeg') {
    if (!isJpeg(buffer)) {
      return {
        ok: false,
        code: 'INVALID_IMAGE_SIGNATURE',
        message: 'Uploaded file does not match JPEG binary signature.',
      };
    }
    return { ok: true, buffer };
  }

  if (mimeType === 'image/gif') {
    if (!isGif(buffer)) {
      return {
        ok: false,
        code: 'INVALID_IMAGE_SIGNATURE',
        message: 'Uploaded file does not match GIF binary signature.',
      };
    }
    return { ok: true, buffer };
  }

  if (mimeType === 'image/webp') {
    if (!isWebp(buffer)) {
      return {
        ok: false,
        code: 'INVALID_IMAGE_SIGNATURE',
        message: 'Uploaded file does not match WebP binary signature.',
      };
    }
    return { ok: true, buffer };
  }

  if (mimeType === 'image/svg+xml') {
    const raw = buffer.toString('utf8');
    if (!/<svg[\s>]/i.test(raw)) {
      return {
        ok: false,
        code: 'INVALID_SVG',
        message: 'Uploaded SVG must contain a valid <svg> root element.',
      };
    }
    const sanitized = sanitizeSvgContent(raw);
    return { ok: true, buffer: Buffer.from(sanitized, 'utf8') };
  }

  return {
    ok: false,
    code: 'INVALID_IMAGE_SIGNATURE',
    message: `Unsupported image MIME type "${mimeType}".`,
  };
}

function isWebmOrMatroska(buf: Buffer): boolean {
  return (
    buf.byteLength >= 4 &&
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3
  );
}

function isOgg(buf: Buffer): boolean {
  return buf.byteLength >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS';
}

function isWav(buf: Buffer): boolean {
  return (
    buf.byteLength >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE'
  );
}

function isMp3(buf: Buffer): boolean {
  if (buf.byteLength < 3) return false;
  if (buf.subarray(0, 3).toString('ascii') === 'ID3') return true;
  return buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0;
}

function isMp4Audio(buf: Buffer): boolean {
  return (
    buf.byteLength >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp'
  );
}

export function validateAudioUpload(
  baseMimeType: string,
  buffer: Buffer
): UploadValidationResult {
  if (baseMimeType === 'audio/webm' && isWebmOrMatroska(buffer)) {
    return { ok: true, buffer };
  }
  if (baseMimeType === 'audio/ogg' && isOgg(buffer)) {
    return { ok: true, buffer };
  }
  if (
    (baseMimeType === 'audio/wav' || baseMimeType === 'audio/x-wav') &&
    isWav(buffer)
  ) {
    return { ok: true, buffer };
  }
  if (baseMimeType === 'audio/mpeg' && isMp3(buffer)) {
    return { ok: true, buffer };
  }
  if (
    (baseMimeType === 'audio/mp4' || baseMimeType === 'audio/x-m4a') &&
    isMp4Audio(buffer)
  ) {
    return { ok: true, buffer };
  }
  return {
    ok: false,
    code: 'INVALID_AUDIO_SIGNATURE',
    message: `Uploaded audio file does not match "${baseMimeType}" binary signature.`,
  };
}

function isIsoBmffVideo(buf: Buffer): boolean {
  if (buf.byteLength < 8) return false;
  const boxType = buf.subarray(4, 8).toString('ascii');
  return boxType === 'ftyp' || boxType === 'moov' || boxType === 'mdat' || boxType === 'wide';
}

export function validateVideoUpload(
  baseMimeType: string,
  buffer: Buffer
): UploadValidationResult {
  if (
    (baseMimeType === 'video/mp4' || baseMimeType === 'video/quicktime') &&
    isIsoBmffVideo(buffer)
  ) {
    return { ok: true, buffer };
  }
  if (baseMimeType === 'video/webm' && isWebmOrMatroska(buffer)) {
    return { ok: true, buffer };
  }
  if (baseMimeType === 'video/ogg' && isOgg(buffer)) {
    return { ok: true, buffer };
  }
  return {
    ok: false,
    code: 'INVALID_VIDEO_SIGNATURE',
    message: `Uploaded video file does not match "${baseMimeType}" binary signature.`,
  };
}
