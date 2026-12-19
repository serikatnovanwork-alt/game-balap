import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '25mb' }));

function getApiKey(): string | null {
  const k = process.env.GEMINI_API_KEY?.trim();
  if (!k || k === 'MY_GEMINI_API_KEY') return null;
  return k;
}

// Shared server-side SDK clients (created lazily once key is present)
let aiClient: GoogleGenAI | null = null;
let mediaBetaClient: GoogleGenAI | null = null;
let liveBetaClient: GoogleGenAI | null = null;

function getAi(): GoogleGenAI | null {
  const key = getApiKey();
  if (!key) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({ apiKey: key });
  }
  return aiClient;
}

function getMediaBetaAi(): GoogleGenAI | null {
  const key = getApiKey();
  if (!key) return null;
  if (!mediaBetaClient) {
    mediaBetaClient = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { timeout: 300_000, headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return mediaBetaClient;
}

function getLiveAi(): GoogleGenAI | null {
  const key = getApiKey();
  if (!key) return null;
  if (!liveBetaClient) {
    liveBetaClient = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return liveBetaClient;
}

// 1. High-Quality Image Generation (gemini-nano-banana-3, 1K / 2K / 4K)
app.post('/api/ai/image', async (req, res) => {
  const ai = getAi();
  if (!ai) {
    res.status(503).json({ error: 'GEMINI_API_KEY belum dikonfigurasi di server Secrets.' });
    return;
  }
  const { prompt, imageSize = '1K', aspectRatio = '16:9' } = req.body ?? {};
  if (!prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'Prompt gambar wajib diisi.' });
    return;
  }
  const validSize = ['1K', '2K', '4K'].includes(imageSize) ? imageSize : '1K';
  const validAspect = ['16:9', '1:1', '9:16', '4:3', '3:4'].includes(aspectRatio) ? aspectRatio : '16:9';

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-nano-banana-3',
      input: prompt,
      response_format: {
        type: 'image',
        aspect_ratio: validAspect,
        image_size: validSize,
      },
    });
    let imageUrl: string | null = null;
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'image' && block.data) {
            const mimeType = block.mime_type || 'image/png';
            imageUrl = `data:${mimeType};base64,${block.data}`;
          }
        }
      }
    }
    if (!imageUrl) {
      res.status(502).json({ error: 'Model tidak mengembalikan data gambar.' });
      return;
    }
    res.json({ imageUrl });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat gambar.' });
  }
});

// 2. Animate Image into Video (gemini-omni-1.2-flash, 16:9 / 9:16)
app.post('/api/ai/video', async (req, res) => {
  const betaAi = getMediaBetaAi();
  if (!betaAi) {
    res.status(503).json({ error: 'GEMINI_API_KEY belum dikonfigurasi di server Secrets.' });
    return;
  }
  const { imageBase64, mimeType = 'image/png', prompt = 'Animate this racing scene smoothly.', aspectRatio = '16:9' } = req.body ?? {};
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    res.status(400).json({ error: 'Gambar sumber wajib diunggah.' });
    return;
  }
  const validAspect = aspectRatio === '9:16' ? '9:16' : '16:9';

  try {
    const interaction = await betaAi.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: [
          {
            type: 'image',
            mime_type: typeof mimeType === 'string' ? mimeType : 'image/png',
            data: imageBase64,
          },
          {
            type: 'text',
            text: typeof prompt === 'string' ? prompt : 'Animate this racing scene smoothly.',
          },
        ],
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: validAspect,
        },
      },
      { timeout: 300_000 },
    );

    const videoPart = interaction.output_video;
    if (!videoPart?.data) {
      res.status(502).json({ error: 'Model tidak mengembalikan data video.' });
      return;
    }
    const videoMime = videoPart.mime_type || 'video/mp4';
    res.json({ videoUrl: `data:${videoMime};base64,${videoPart.data}` });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat video.' });
  }
});

// 3. Race Strategy High Thinking Mode (gemini-4-carbon, thinking_level: 'high', no max_output_tokens)
app.post('/api/ai/strategy', async (req, res) => {
  const ai = getAi();
  if (!ai) {
    res.status(503).json({ error: 'GEMINI_API_KEY belum dikonfigurasi di server Secrets.' });
    return;
  }
  const { prompt } = req.body ?? {};
  if (!prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'Pertanyaan strategi wajib diisi.' });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-carbon',
      input: prompt,
      system_instruction:
        'Anda adalah kepala insinyur strategi motorsport profesional. Berikan panduan teknis balap yang jelas, ringkas, dan praktis dalam Bahasa Indonesia.',
      generation_config: {
        thinking_level: 'high',
      },
    });

    let fullOutput = '';
    const thoughts: string[] = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'thought' && Array.isArray(step.summary)) {
        const text = step.summary
          .filter((c) => c.type === 'text' && 'text' in c && c.text)
          .map((c) => (c as { text: string }).text)
          .join('');
        if (text) thoughts.push(text);
      }
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const c of step.content) {
          if (c.type === 'text' && 'text' in c && c.text) {
            fullOutput += c.text;
          }
        }
      }
    }
    res.json({
      answer: fullOutput || interaction.output_text || '',
      thoughtSummary: thoughts.join('\n').trim() || null,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menjalankan analisis.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const parentDist = path.resolve(__dirname, '../dist');
    const localDist = path.resolve(__dirname, 'dist');
    const distPath = fs.existsSync(parentDist) ? parentDist : localDist;
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // 4. WebSocket bridge for gemini-4-live Voice Race Engineer (/live)
  const wss = new WebSocketServer({ server, path: '/live' });
  wss.on('connection', async (clientWs) => {
    const liveAi = getLiveAi();
    if (!liveAi) {
      clientWs.send(JSON.stringify({ error: 'GEMINI_API_KEY belum dikonfigurasi di server Secrets.' }));
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data && clientWs.readyState === 1) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.outputTranscription?.text && clientWs.readyState === 1) {
              clientWs.send(JSON.stringify({ transcript: content.outputTranscription.text }));
            }
            if (content?.interrupted && clientWs.readyState === 1) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: () => {
            if (clientWs.readyState === 1) {
              clientWs.send(JSON.stringify({ error: 'Koneksi Live API terputus.' }));
            }
          },
        },
        config: {
          responseModalities: [Modality.AUDIO],
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          systemInstruction:
            'Anda adalah Race Engineer di radio pit balap mobil GT3. Jawab singkat, tajam, energetik dalam Bahasa Indonesia.',
        },
      });
    } catch (err) {
      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify({ error: err instanceof Error ? err.message : 'Gagal membuka sesi Live API.' }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString());
        if (parsed.audio && session) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // ignore invalid packets
      }
    });

    clientWs.on('close', () => {
      session?.close();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Horizon server listening on http://localhost:${PORT}`);
  });
}

void startServer();
