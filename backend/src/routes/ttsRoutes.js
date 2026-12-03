const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { synthesize } = require('../utils/tts');

const router = express.Router();

// Each Listen press asks for a few short pieces; this stops anyone using the server as a free voice service
const ttsLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
});

// Public: GET /api/tts?lang=si&text=... returns an MP3 of the text read aloud
router.get('/', ttsLimiter, async (req, res) => {
  const lang = String(req.query.lang || '');
  const text = typeof req.query.text === 'string' ? req.query.text : '';
  try {
    const { audio, provider, key } = await synthesize(text, lang);
    const etag = `"${key.slice(0, 32)}"`;
    res.set({
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'public, max-age=604800, immutable',
      ETag: etag,
      'X-TTS-Provider': provider,
    });
    if (req.get('if-none-match') === etag) return res.status(304).end();
    return res.send(audio);
  } catch (error) {
    if (['TTS_BAD_LANG', 'TTS_BAD_TEXT'].includes(error.code)) {
      return res.status(400).json({ code: error.code, message: error.message });
    }
    if (['TTS_OFF', 'TTS_NOT_CONFIGURED'].includes(error.code)) {
      return res.status(503).json({ code: error.code, message: error.message });
    }
    console.warn(`Text-to-speech failed (${lang}): ${error.message}`);
    return res.status(502).json({ code: 'TTS_FAILED', message: 'The voice service is not available right now.' });
  }
});

module.exports = router;
