import { Router, Request, Response } from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getSessionDir, cleanupSession } from '../utils/index.js';
import { createLogger } from '@studio/shared/src/services/infrastructure/logger.js';

const importLog = createLogger('Import');

const router = Router();

/**
 * Returns true if the hostname points at a loopback, link-local, private, or
 * otherwise internal address that should never be reachable via a user-supplied
 * download URL (SSRF hardening).
 */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host.endsWith('.local')
  ) {
    return true;
  }

  // IPv4 private / loopback / link-local / metadata ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true; // link-local incl. 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  }

  // IPv6 unique-local (fc00::/7) and link-local (fe80::/10)
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) {
    return true;
  }

  return false;
}

/**
 * Import from YouTube
 * Downloads audio from a YouTube URL using yt-dlp and streams it back.
 */
router.post('/youtube', async (req: Request, res: Response) => {
  const { url } = req.body;

  if (!url) {
    res.status(400).json({ error: 'Missing YouTube URL' });
    return;
  }

  // Validate URL: only allow http(s) and reject internal/private hosts to
  // prevent SSRF via yt-dlp pointed at localhost/metadata/private ranges.
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    res.status(400).json({ error: 'Invalid URL' });
    return;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    res.status(400).json({ error: 'URL must use http or https' });
    return;
  }

  if (isPrivateHost(parsedUrl.hostname)) {
    res.status(400).json({ error: 'URL host is not allowed' });
    return;
  }

  const sessionId = Date.now().toString();
  const sessionDir = getSessionDir(sessionId);

  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true });
  }

  const outputTemplate = path.join(sessionDir, 'audio.%(ext)s');
  const finalAudioPath = path.join(sessionDir, 'audio.mp3');

  importLog.info(`YouTube: Downloading: ${url}`);

  const args = [
    '-x',
    '--audio-format', 'mp3',
    '--audio-quality', '0',
    '-o', outputTemplate,
    // `--` terminates option parsing so a URL beginning with `-` cannot be
    // interpreted as a yt-dlp flag (argument injection).
    '--',
    url
  ];

  try {
    await new Promise<void>((resolve, reject) => {
      const ytdlp = spawn('yt-dlp', args);

      ytdlp.stderr.on('data', (data) => importLog.debug(`yt-dlp: ${data}`));

      ytdlp.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`yt-dlp exited with code ${code}`));
      });

      ytdlp.on('error', (err) => reject(err));
    });

    if (!fs.existsSync(finalAudioPath)) {
      throw new Error('Download failed, file not found');
    }

    importLog.info(`YouTube: Download complete for ${sessionId}`);

    const stat = fs.statSync(finalAudioPath);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Content-Disposition', 'attachment; filename="youtube_audio.mp3"');

    const readStream = fs.createReadStream(finalAudioPath);
    readStream.pipe(res);

    readStream.on('close', () => {
      cleanupSession(sessionId);
    });

    readStream.on('error', (err) => {
      importLog.error('Stream error:', err);
      cleanupSession(sessionId);
      if (!res.headersSent) res.status(500).end();
    });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to download from YouTube';
    importLog.error('YouTube import error:', error);
    cleanupSession(sessionId);
    res.status(500).json({ success: false, error: message });
  }
});

export default router;
