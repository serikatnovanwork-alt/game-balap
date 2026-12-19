import { Brain, Film, Image as ImageIcon, Loader2, Mic, MicOff, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface PitStudioDrawerProps {
  onClose: () => void;
  onCaptureCarSnapshot: () => string | null;
}

type StudioTab = 'voice' | 'image' | 'video' | 'strategy';

function float32ToPcm16Base64(input: Float32Array): string {
  const buf = new ArrayBuffer(input.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToPcm24Float32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const samples = Math.floor(len / 2);
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function PitStudioDrawer({ onClose, onCaptureCarSnapshot }: PitStudioDrawerProps) {
  const [tab, setTab] = useState<StudioTab>('voice');

  // 1. Voice Engineer (gemini-4-live)
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('Siap terhubung ke Race Engineer suara.');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceLogs, setVoiceLogs] = useState<string[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartRef = useRef(0);

  // 2. Image Studio (gemini-nano-banana-3, 1K/2K/4K)
  const [imgPrompt, setImgPrompt] = useState(
    'Poster motorsport sinematik mobil sport GT3 merah melaju di sirkuit saat matahari terbenam, percikan api di aspal, pencahayaan dramatis.',
  );
  const [imgSize, setImgSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [imgAspect, setImgAspect] = useState<'16:9' | '1:1' | '9:16'>('16:9');
  const [imgLoading, setImgLoading] = useState(false);
  const [imgResult, setImgResult] = useState<string | null>(null);
  const [imgError, setImgError] = useState<string | null>(null);

  // 3. Video Animator (gemini-omni-1.2-flash, 16:9 / 9:16)
  const [vidImage, setVidImage] = useState<string | null>(null);
  const [vidMime, setVidMime] = useState<string>('image/png');
  const [vidPrompt, setVidPrompt] = useState(
    'Kamera mengejar mobil balap ini secara sinematik, roda berputar cepat, asap ban mengepul tipis, efek motion blur kecepatan tinggi.',
  );
  const [vidAspect, setVidAspect] = useState<'16:9' | '9:16'>('16:9');
  const [vidLoading, setVidLoading] = useState(false);
  const [vidResult, setVidResult] = useState<string | null>(null);
  const [vidError, setVidError] = useState<string | null>(null);

  // 4. High Thinking Strategy (gemini-4-carbon, ThinkingLevel.HIGH)
  const [stratPrompt, setStratPrompt] = useState(
    'Susun strategi pengereman, teknik trail-braking di hairpin, serta distribusi penggunaan Nitro selama 3 lap di sirkuit Apex Horizon agar mendapat waktu lap terbaik.',
  );
  const [stratLoading, setStratLoading] = useState(false);
  const [stratAnswer, setStratAnswer] = useState<string | null>(null);
  const [stratThought, setStratThought] = useState<string | null>(null);
  const [stratError, setStratError] = useState<string | null>(null);

  const stopVoice = () => {
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (mediaSourceRef.current) {
      mediaSourceRef.current.disconnect();
      mediaSourceRef.current = null;
    }
    wsRef.current?.close();
    wsRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (inputCtxRef.current) {
      if (inputCtxRef.current.state !== 'closed') {
        void inputCtxRef.current.close().catch(() => {});
      }
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      if (outputCtxRef.current.state !== 'closed') {
        void outputCtxRef.current.close().catch(() => {});
      }
      outputCtxRef.current = null;
    }
    setVoiceActive(false);
    setVoiceStatus('Koneksi suara dihentikan.');
  };

  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, []);

  const startVoice = async () => {
    setVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Browser atau izin halaman ini tidak mendukung akses mikrofon.');
      return;
    }
    setVoiceStatus('Menghubungkan ke radio pit...');
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${protocol}://${window.location.host}/live`);
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartRef.current = 0;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      ws.onopen = () => {
        setVoiceActive(true);
        setVoiceStatus('Radio Pit aktif — silakan bicara.');
        const src = inputCtx.createMediaStreamSource(stream);
        const proc = inputCtx.createScriptProcessor(4096, 1, 1);
        mediaSourceRef.current = src;
        processorRef.current = proc;
        src.connect(proc);
        proc.connect(inputCtx.destination);
        proc.onaudioprocess = (ev) => {
          if (ws.readyState === WebSocket.OPEN) {
            const b64 = float32ToPcm16Base64(ev.inputBuffer.getChannelData(0));
            ws.send(JSON.stringify({ audio: b64 }));
          }
        };
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.error) {
            setVoiceError(msg.error);
            stopVoice();
            return;
          }
          if (msg.audio && outputCtx.state !== 'closed') {
            const samples = base64ToPcm24Float32(msg.audio);
            const buf = outputCtx.createBuffer(1, samples.length, 24000);
            buf.copyToChannel(new Float32Array(samples), 0);
            const srcNode = outputCtx.createBufferSource();
            srcNode.buffer = buf;
            srcNode.connect(outputCtx.destination);
            const now = outputCtx.currentTime;
            const start = Math.max(now, nextStartRef.current);
            srcNode.start(start);
            nextStartRef.current = start + buf.duration;
          }
          if (msg.transcript) {
            setVoiceLogs((prev) => [...prev.slice(-6), msg.transcript]);
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        setVoiceError('Gagal terhubung ke layanan radio suara.');
        stopVoice();
      };
      ws.onclose = () => {
        setVoiceActive(false);
      };
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Izin mikrofon diperlukan.');
      stopVoice();
    }
  };

  const handleGenerateImage = async () => {
    setImgLoading(true);
    setImgError(null);
    setImgResult(null);
    try {
      const res = await fetch('/api/ai/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: imgPrompt, imageSize: imgSize, aspectRatio: imgAspect }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat gambar.');
      setImgResult(data.imageUrl);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setImgLoading(false);
    }
  };

  const handleVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVidMime(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => setVidImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleCaptureCar = () => {
    const snap = onCaptureCarSnapshot();
    if (snap) {
      setVidImage(snap);
      setVidMime('image/png');
    }
  };

  const handleGenerateVideo = async () => {
    if (!vidImage) {
      setVidError('Unggah foto atau ambil snapshot mobil terlebih dahulu.');
      return;
    }
    setVidLoading(true);
    setVidError(null);
    setVidResult(null);
    try {
      const base64 = vidImage.includes(',') ? vidImage.split(',')[1] : vidImage;
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: vidMime,
          prompt: vidPrompt,
          aspectRatio: vidAspect,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat video.');
      setVidResult(data.videoUrl);
    } catch (err) {
      setVidError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setVidLoading(false);
    }
  };

  const handleRunStrategy = async () => {
    setStratLoading(true);
    setStratError(null);
    setStratAnswer(null);
    setStratThought(null);
    try {
      const res = await fetch('/api/ai/strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: stratPrompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menganalisis strategi.');
      setStratAnswer(data.answer);
      setStratThought(data.thoughtSummary || null);
    } catch (err) {
      setStratError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setStratLoading(false);
    }
  };

  const tabs: Array<{ id: StudioTab; label: string; icon: React.ReactNode }> = [
    { id: 'voice', label: 'Radio Suara', icon: <Mic className="h-4 w-4" /> },
    { id: 'image', label: 'Poster HD', icon: <ImageIcon className="h-4 w-4" /> },
    { id: 'video', label: 'Klip Video', icon: <Film className="h-4 w-4" /> },
    { id: 'strategy', label: 'Strategi AI', icon: <Brain className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pit Studio AI"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e131e] text-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wide text-white">Pit Studio AI</h2>
            <p className="text-xs text-slate-400">Opsional — game balapan tetap 100% bisa dimainkan tanpa kunci API.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pit Studio AI"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex gap-1 border-b border-white/10 bg-[#0a0e17] px-4 py-2 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === t.id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/8'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'voice' && (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-slate-300">
                Bicara langsung dengan Race Engineer real-time untuk tips tikungan, strategi pit, atau coaching balap.
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={voiceActive ? stopVoice : startVoice}
                  className={`flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold ${
                    voiceActive ? 'bg-red-600 text-white hover:bg-red-500' : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                  }`}
                >
                  {voiceActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {voiceActive ? 'Hentikan Radio' : 'Mulai Radio Suara'}
                </button>
                <span className="text-xs text-slate-300">{voiceStatus}</span>
              </div>
              {voiceError && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
                  {voiceError}
                </div>
              )}
              {voiceLogs.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-slate-200">
                  {voiceLogs.map((l, i) => (
                    <div key={i}>{l}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'image' && (
            <div className="flex flex-col gap-4">
              <textarea
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-white/15 bg-black/35 p-3 text-sm text-white focus:border-amber-400 focus:outline-none"
                placeholder="Deskripsikan poster atau desain livery mobil..."
              />
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-400">Resolusi</span>
                  {(['1K', '2K', '4K'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setImgSize(sz)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                        imgSize === sz ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-400">Rasio</span>
                  {(['16:9', '1:1', '9:16'] as const).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setImgAspect(ar)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                        imgAspect === ar ? 'bg-white text-slate-950' : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {ar}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                disabled={imgLoading}
                onClick={handleGenerateImage}
                className="flex w-fit items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60"
              >
                {imgLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Buat Poster ({imgSize})
              </button>
              {imgError && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">{imgError}</div>
              )}
              {imgResult && (
                <div className="overflow-hidden rounded-xl border border-white/12">
                  <img src={imgResult} alt="Poster balapan AI" className="max-h-72 w-full object-contain bg-black" />
                </div>
              )}
            </div>
          )}

          {tab === 'video' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-white/8 px-4 py-2 text-xs font-semibold text-white hover:bg-white/14">
                  <Upload className="h-4 w-4" />
                  Unggah Foto
                  <input type="file" accept="image/*" onChange={handleVideoFile} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={handleCaptureCar}
                  className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                >
                  Ambil Snapshot Mobil 3D
                </button>
                <div className="ml-auto flex items-center gap-1.5">
                  <span className="text-xs text-slate-400">Rasio</span>
                  {(['16:9', '9:16'] as const).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setVidAspect(ar)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                        vidAspect === ar ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {ar}
                    </button>
                  ))}
                </div>
              </div>
              {vidImage && (
                <img src={vidImage} alt="Preview gambar awal" className="max-h-40 w-full rounded-lg object-cover border border-white/10" />
              )}
              <textarea
                value={vidPrompt}
                onChange={(e) => setVidPrompt(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-white/15 bg-black/35 p-3 text-sm text-white focus:border-amber-400 focus:outline-none"
                placeholder="Instruksi gerakan video..."
              />
              <button
                type="button"
                disabled={vidLoading}
                onClick={handleGenerateVideo}
                className="flex w-fit items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60"
              >
                {vidLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Animasikan Jadi Video ({vidAspect})
              </button>
              {vidError && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">{vidError}</div>
              )}
              {vidResult && (
                <video src={vidResult} controls className="max-h-72 w-full rounded-xl border border-white/12 bg-black" />
              )}
            </div>
          )}

          {tab === 'strategy' && (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-slate-300">
                Analisis mendalam setup, titik pengereman, dan manajemen Nitro dengan mode penalaran tinggi.
              </p>
              <textarea
                value={stratPrompt}
                onChange={(e) => setStratPrompt(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-white/15 bg-black/35 p-3 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={stratLoading}
                onClick={handleRunStrategy}
                className="flex w-fit items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
              >
                {stratLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Analisis Strategi
              </button>
              {stratError && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">{stratError}</div>
              )}
              {stratThought && (
                <details className="rounded-lg border border-white/12 bg-black/30 p-3 text-xs text-slate-300">
                  <summary className="cursor-pointer font-semibold text-sky-300">Ringkasan Penalaran</summary>
                  <p className="mt-2 whitespace-pre-wrap leading-relaxed">{stratThought}</p>
                </details>
              )}
              {stratAnswer && (
                <div className="rounded-lg border border-white/12 bg-white/5 p-4 text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                  {stratAnswer}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
