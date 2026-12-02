"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AudioLines,
  ChevronDown,
  ChevronRight,
  Layers,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
} from "lucide-react";
import ColorScale from "~/components/ColorScale";
import FeatureMap from "~/components/FeatureMap";
import LayerModal, { type InspectedLayer } from "~/components/LayerModal";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import Waveform from "~/components/Waveform";
import {
  arrayBufferToBase64,
  encodeWav,
  fileToWavBlob,
} from "~/lib/audio";
import { PALETTES, type PaletteId } from "~/lib/colors";

const API_BASE = "http://localhost:8000";

interface Prediction {
  class: string;
  confidence: number;
}

interface LayerData {
  shape: number[];
  values: number[][];
}

type VisualizationData = Record<string, LayerData>;

interface WaveformData {
  values: number[];
  sample_rate: number;
  duration: number;
}

interface ApiResponse {
  predictions: Prediction[];
  visualization: VisualizationData;
  input_spectrogram: LayerData;
  waveform: WaveformData;
}

const ESC50_EMOJI_MAP: Record<string, string> = {
  dog: "🐕",
  rain: "🌧️",
  crying_baby: "👶",
  door_wood_knock: "🚪",
  helicopter: "🚁",
  rooster: "🐓",
  sea_waves: "🌊",
  sneezing: "🤧",
  mouse_click: "🖱️",
  chainsaw: "🪚",
  pig: "🐷",
  crackling_fire: "🔥",
  clapping: "👏",
  keyboard_typing: "⌨️",
  siren: "🚨",
  cow: "🐄",
  crickets: "🦗",
  breathing: "💨",
  door_wood_creaks: "🚪",
  car_horn: "📯",
  frog: "🐸",
  chirping_birds: "🐦",
  coughing: "😷",
  can_opening: "🥫",
  engine: "🚗",
  cat: "🐱",
  water_drops: "💧",
  footsteps: "👣",
  washing_machine: "🧺",
  train: "🚂",
  hen: "🐔",
  wind: "💨",
  laughing: "😂",
  vacuum_cleaner: "🧹",
  church_bells: "🔔",
  insects: "🦟",
  pouring_water: "🚰",
  brushing_teeth: "🪥",
  clock_alarm: "⏰",
  airplane: "✈️",
  sheep: "🐑",
  toilet_flush: "🚽",
  snoring: "😴",
  clock_tick: "⏱️",
  fireworks: "🎆",
  crow: "🐦‍⬛",
  thunderstorm: "⛈️",
  drinking_sipping: "🥤",
  glass_breaking: "🔨",
  hand_saw: "🪚",
};

const getEmojiForClass = (className: string): string => {
  return ESC50_EMOJI_MAP[className] ?? "🔈";
};

const formatClassName = (className: string): string =>
  className.replaceAll("_", " ");

function splitLayers(visualization: VisualizationData) {
  const main: [string, LayerData][] = [];
  const internals: Record<string, [string, LayerData][]> = {};

  for (const [name, data] of Object.entries(visualization)) {
    if (!name.includes(".")) {
      main.push([name, data]);
    } else {
      const [parent] = name.split(".");
      if (parent === undefined) continue;

      internals[parent] ??= [];
      internals[parent].push([name, data]);
    }
  }

  return { main, internals };
}

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "0:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(1).padStart(4, "0");
  return `${mins}:${secs}`;
}

export default function HomePage() {
  const [vizData, setVizData] = useState<ApiResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Backend health status
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">(
    "checking",
  );

  // Palette & Inspector modal
  const [palette, setPalette] = useState<PaletteId>("magma");
  const [inspectedLayer, setInspectedLayer] = useState<InspectedLayer | null>(
    null,
  );
  const [expandedInternals, setExpandedInternals] = useState<
    Record<string, boolean>
  >({});

  // Audio playback state
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Microphone recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const micCleanupRef = useRef<(() => void) | null>(null);

  const checkHealth = useCallback(async () => {
    setApiStatus("checking");
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (!res.ok) throw new Error("Health check failed");
      const data = (await res.json()) as { model_loaded?: boolean };
      setApiStatus(data.model_loaded ? "online" : "offline");
    } catch {
      setApiStatus("offline");
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      micCleanupRef.current?.();
    };
  }, []);

  const analyzeWavBlob = useCallback(
    async (wavBlob: Blob, displayName: string) => {
      setFileName(displayName);
      setIsLoading(true);
      setError(null);
      setVizData(null);
      setIsPlaying(false);
      setPlaybackProgress(0);
      setCurrentTime(0);

      const nextUrl = URL.createObjectURL(wavBlob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });

      try {
        const arrayBuffer = await wavBlob.arrayBuffer();
        const base64String = arrayBufferToBase64(arrayBuffer);

        const response = await fetch(`${API_BASE}/inference`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audio_data: base64String }),
        });

        if (!response.ok) {
          throw new Error(`API error (${response.status}): ${response.statusText}`);
        }

        const data = (await response.json()) as ApiResponse;
        setVizData(data);
        setAudioDuration(data.waveform.duration);
        setApiStatus("online");

        // Expand first two residual groups by default for quick exploration
        setExpandedInternals({ layer1: true, layer2: true });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "An unknown error occurred",
        );
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  const processSelectedFile = useCallback(
    async (file: File) => {
      try {
        setError(null);
        setIsLoading(true);
        const wavBlob = await fileToWavBlob(file);
        await analyzeWavBlob(wavBlob, file.name);
      } catch (err) {
        setIsLoading(false);
        setError(
          err instanceof Error
            ? `Could not decode audio file: ${err.message}`
            : "Failed to read the file.",
        );
      }
    },
    [analyzeWavBlob],
  );

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    void processSelectedFile(file);
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isLoading || isRecording) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const startMicRecording = async () => {
    if (isRecording) {
      micCleanupRef.current?.();
      return;
    }

    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const chunks: Float32Array[] = [];

      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);

      setIsRecording(true);
      setRecordingSeconds(0);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      let rafId = 0;
      const updateLevel = () => {
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (const val of freqData) sum += val;
        setMicLevel(Math.min(1, sum / (freqData.length * 140)));
        rafId = requestAnimationFrame(updateLevel);
      };
      rafId = requestAnimationFrame(updateLevel);

      const startTime = Date.now();
      let stopped = false;

      const stopAndSubmit = () => {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(rafId);
        clearInterval(timerId);
        clearTimeout(autoStopId);

        processor.disconnect();
        source.disconnect();
        analyser.disconnect();
        stream.getTracks().forEach((t) => t.stop());

        const sampleRate = audioCtx.sampleRate;
        void audioCtx.close();

        setIsRecording(false);
        setMicLevel(0);
        micCleanupRef.current = null;

        const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
        if (totalLength === 0) return;

        const merged = new Float32Array(totalLength);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }

        const wavBlob = encodeWav(merged, sampleRate);
        const timestamp = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        void analyzeWavBlob(wavBlob, `mic-capture-${timestamp}.wav`);
      };

      const timerId = window.setInterval(() => {
        setRecordingSeconds((Date.now() - startTime) / 1000);
      }, 100);

      const autoStopId = window.setTimeout(stopAndSubmit, 5000);
      micCleanupRef.current = stopAndSubmit;
    } catch (err) {
      setIsRecording(false);
      setError(
        err instanceof Error
          ? `Microphone error: ${err.message}`
          : "Could not access microphone.",
      );
    }
  };

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
    } else {
      void audio.play();
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = ratio * audio.duration;
    setCurrentTime(audio.currentTime);
    setPlaybackProgress(ratio);
  };

  const { main, internals } = useMemo(
    () =>
      vizData
        ? splitLayers(vizData.visualization)
        : { main: [], internals: {} },
    [vizData],
  );

  const topPrediction = vizData?.predictions[0];

  return (
    <main className="studio-grid-bg relative min-h-screen overflow-x-hidden pb-16">
      {/* Ambient studio glow */}
      <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.16),rgba(99,102,241,0.08)_45%,transparent_75%)]" />

      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setPlaybackProgress(0);
            setCurrentTime(0);
          }}
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration;
            if (isFinite(dur) && dur > 0) setAudioDuration(dur);
          }}
          onTimeUpdate={(e) => {
            const dur = e.currentTarget.duration || audioDuration;
            const curr = e.currentTarget.currentTime;
            setCurrentTime(curr);
            if (dur > 0) setPlaybackProgress(curr / dur);
          }}
        />
      )}

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-8">
        {/* Top Studio Navbar */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-slate-900/70 px-5 py-3.5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-indigo-500/20 ring-1 ring-cyan-400/40">
              <div className="flex h-5 items-end gap-0.5">
                <span
                  className="animate-eq-bar w-1 rounded-full bg-cyan-400"
                  style={{ height: "100%", animationDelay: "0ms" }}
                />
                <span
                  className="animate-eq-bar w-1 rounded-full bg-indigo-400"
                  style={{ height: "75%", animationDelay: "180ms" }}
                />
                <span
                  className="animate-eq-bar w-1 rounded-full bg-amber-400"
                  style={{ height: "90%", animationDelay: "360ms" }}
                />
                <span
                  className="animate-eq-bar w-1 rounded-full bg-cyan-300"
                  style={{ height: "60%", animationDelay: "520ms" }}
                />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  SonicLens
                </h1>
                <Badge className="border-cyan-400/30 bg-cyan-400/10 font-mono text-[10px] text-cyan-300">
                  ResNet Audio CNN
                </Badge>
              </div>
              <p className="text-xs text-slate-400">
                Real-time environmental sound classifier &amp; feature map X-ray
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Palette switcher */}
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/70 p-1">
              {(Object.keys(PALETTES) as PaletteId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPalette(id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                    palette === id
                      ? "bg-white/15 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {PALETTES[id].label}
                </button>
              ))}
            </div>

            {/* API Health Pill */}
            <button
              type="button"
              onClick={() => void checkHealth()}
              title="Click to re-check backend status"
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-1.5 text-xs transition-colors hover:border-white/20"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  apiStatus === "online"
                    ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                    : apiStatus === "checking"
                      ? "animate-pulse bg-amber-400"
                      : "bg-rose-500"
                }`}
              />
              <span className="font-mono text-slate-300">
                {apiStatus === "online"
                  ? "Model Ready"
                  : apiStatus === "checking"
                    ? "Connecting..."
                    : "API Offline"}
              </span>
              <RefreshCw className="h-3 w-3 text-slate-500" />
            </button>
          </div>
        </header>

        {/* Hero Dropzone & Mic Capture */}
        <section className="mb-8">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`relative overflow-hidden rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-200 ${
              isDragging
                ? "scale-[1.01] border-cyan-400 bg-cyan-500/10 shadow-[0_0_40px_-10px_rgba(34,211,238,0.4)]"
                : "border-white/15 bg-slate-900/55 hover:border-white/25"
            }`}
          >
            {isLoading && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden bg-slate-800">
                <div className="animate-scan-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-cyan-400 to-transparent" />
              </div>
            )}

            <div className="mx-auto max-w-xl">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-gradient-to-br from-cyan-500/20 via-indigo-500/20 to-amber-500/10 shadow-inner">
                {isRecording ? (
                  <Mic className="h-6 w-6 animate-pulse text-rose-400" />
                ) : isLoading ? (
                  <Activity className="h-6 w-6 animate-pulse text-cyan-300" />
                ) : (
                  <AudioLines className="h-6 w-6 text-cyan-300" />
                )}
              </div>

              <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {isRecording
                  ? `Listening... ${recordingSeconds.toFixed(1)}s / 5.0s`
                  : isLoading
                    ? "Extracting Mel Spectrogram & Feature Maps..."
                    : "Drop an audio clip to see inside the CNN"}
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Supports <span className="font-mono text-slate-300">.wav</span>{" "}
                (plus <span className="font-mono text-slate-300">.mp3</span>,{" "}
                <span className="font-mono text-slate-300">.m4a</span>,{" "}
                <span className="font-mono text-slate-300">.ogg</span>) or record
                up to 5 seconds live from your microphone.
              </p>

              {/* Live Mic Level Meter */}
              {isRecording && (
                <div className="mx-auto mt-5 flex h-10 max-w-xs items-center justify-center gap-1.5">
                  {Array.from({ length: 16 }).map((_, idx) => {
                    const threshold = (idx + 1) / 16;
                    const active = micLevel >= threshold * 0.7;
                    return (
                      <div
                        key={idx}
                        className={`w-2 rounded-full transition-all duration-75 ${
                          active
                            ? idx > 11
                              ? "bg-rose-400 shadow-[0_0_8px_#fb7185]"
                              : "bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
                            : "bg-slate-800"
                        }`}
                        style={{
                          height: active
                            ? `${Math.max(25, Math.min(100, micLevel * 120 + (idx % 3) * 12))}%`
                            : "20%",
                        }}
                      />
                    );
                  })}
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <div className="relative">
                  <input
                    type="file"
                    accept="audio/*,.wav,.mp3,.ogg,.m4a"
                    id="file-upload"
                    onChange={handleFileChange}
                    disabled={isLoading || isRecording}
                    className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
                  />
                  <Button
                    disabled={isLoading || isRecording}
                    size="lg"
                    className="gap-2 bg-gradient-to-r from-cyan-500 to-indigo-500 font-medium text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-indigo-400"
                  >
                    <Upload className="h-4 w-4" />
                    {isLoading ? "Analysing..." : "Choose Audio File"}
                  </Button>
                </div>

                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  disabled={isLoading}
                  onClick={() => void startMicRecording()}
                  className={`gap-2 border-white/15 bg-slate-950/60 hover:bg-white/10 ${
                    isRecording
                      ? "border-rose-500/60 text-rose-300 hover:text-rose-200"
                      : "text-slate-200"
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="h-4 w-4 fill-current" />
                      Stop &amp; Classify
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4 text-rose-400" />
                      Record 5s Clip
                    </>
                  )}
                </Button>

                {vizData && (
                  <Button
                    type="button"
                    size="lg"
                    variant="ghost"
                    onClick={() => {
                      setVizData(null);
                      setFileName("");
                      setError(null);
                      setIsPlaying(false);
                    }}
                    className="gap-2 text-slate-400 hover:text-white"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reset
                  </Button>
                )}
              </div>

              {fileName && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <Badge
                    variant="secondary"
                    className="border border-white/10 bg-slate-950/80 font-mono text-xs text-cyan-200"
                  >
                    {fileName}
                  </Badge>
                </div>
              )}
            </div>
          </div>
        </section>

        {error && (
          <Card className="animate-fade-up mb-8 border-rose-500/40 bg-rose-950/30">
            <CardContent className="py-4">
              <p className="font-mono text-sm text-rose-300">Error: {error}</p>
            </CardContent>
          </Card>
        )}

        {/* Results Dashboard */}
        {vizData && (
          <div className="animate-fade-up space-y-6">
            {/* Winner + Top 3 Predictions */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {topPrediction && (
                <Card className="relative overflow-hidden border-cyan-400/30 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-cyan-950/40 lg:col-span-5">
                  <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-cyan-500/15 blur-2xl" />
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-cyan-400">
                        <Sparkles className="h-3.5 w-3.5" />
                        Top Match
                      </span>
                      <Badge className="border-emerald-400/30 bg-emerald-400/15 font-mono text-emerald-300">
                        {(topPrediction.confidence * 100).toFixed(1)}% confident
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col justify-between gap-4 pt-2">
                    <div className="flex items-center gap-4">
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-slate-950/80 text-5xl shadow-inner">
                        {getEmojiForClass(topPrediction.class)}
                      </div>
                      <div>
                        <h3 className="text-2xl font-bold capitalize tracking-tight text-white sm:text-3xl">
                          {formatClassName(topPrediction.class)}
                        </h3>
                        <p className="mt-1 font-mono text-xs text-slate-400">
                          ESC-50 Environmental Sound Class
                        </p>
                      </div>
                    </div>

                    {audioUrl && (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/70 px-3.5 py-2.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={togglePlayback}
                          className="gap-2 bg-cyan-500 text-slate-950 hover:bg-cyan-400"
                        >
                          {isPlaying ? (
                            <>
                              <Pause className="h-3.5 w-3.5 fill-current" />
                              Pause
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5 fill-current" />
                              Play Clip
                            </>
                          )}
                        </Button>
                        <span className="font-mono text-xs text-slate-300">
                          {formatTime(currentTime)} / {formatTime(audioDuration)}
                        </span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              <Card className="border-white/10 bg-slate-900/75 backdrop-blur-sm lg:col-span-7">
                <CardHeader>
                  <CardTitle className="text-base font-semibold text-white">
                    Confidence Distribution (Top 3)
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {vizData.predictions.slice(0, 3).map((pred, i) => {
                    const pct = Math.min(100, Math.max(0, pred.confidence * 100));
                    return (
                      <div key={pred.class} className="space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2.5 font-medium text-slate-200">
                            <span className="font-mono text-xs text-slate-500">
                              #{i + 1}
                            </span>
                            <span className="text-lg">
                              {getEmojiForClass(pred.class)}
                            </span>
                            <span className="capitalize">
                              {formatClassName(pred.class)}
                            </span>
                          </div>
                          <span className="font-mono text-xs font-semibold text-cyan-300">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950/90 ring-1 ring-white/5">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ease-out ${
                              i === 0
                                ? "bg-gradient-to-r from-cyan-400 to-indigo-400 shadow-[0_0_12px_rgba(34,211,238,0.5)]"
                                : i === 1
                                  ? "bg-indigo-400/75"
                                  : "bg-slate-500/75"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </div>

            {/* Waveform & Input Spectrogram */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card className="border-white/10 bg-slate-900/75 backdrop-blur-sm">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle className="text-base font-semibold text-white">
                      Audio Waveform
                    </CardTitle>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Click anywhere on the waveform to seek playback
                    </p>
                  </div>
                  {audioUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={togglePlayback}
                      className="gap-1.5 border-white/15 bg-slate-950/60 text-slate-200 hover:bg-white/10"
                    >
                      {isPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      {isPlaying ? "Pause" : "Play"}
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  <Waveform
                    data={vizData.waveform.values}
                    title={`${vizData.waveform.duration.toFixed(2)}s • ${vizData.waveform.sample_rate.toLocaleString()} Hz`}
                    progress={playbackProgress}
                    isPlaying={isPlaying}
                    onSeek={handleSeek}
                  />
                </CardContent>
              </Card>

              <Card className="border-white/10 bg-slate-900/75 backdrop-blur-sm">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle className="text-base font-semibold text-white">
                      Input Mel Spectrogram
                    </CardTitle>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Hover to inspect dB values • click to zoom
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className="border-white/15 font-mono text-[11px] text-slate-300"
                  >
                    128 Mel Bins
                  </Badge>
                </CardHeader>
                <CardContent>
                  <FeatureMap
                    data={vizData.input_spectrogram.values}
                    title={`${vizData.input_spectrogram.shape.join(" × ")}`}
                    spectrogram
                    palette={palette}
                    onInspect={() =>
                      setInspectedLayer({
                        name: "Input Mel Spectrogram",
                        shape: vizData.input_spectrogram.shape,
                        values: vizData.input_spectrogram.values,
                        spectrogram: true,
                      })
                    }
                  />
                  <div className="mt-3 flex justify-end">
                    <ColorScale width={190} height={10} palette={palette} />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* CNN Layer Pipeline & Feature Maps */}
            <Card className="border-white/10 bg-slate-900/75 backdrop-blur-sm">
              <CardHeader className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-cyan-400" />
                    <CardTitle className="text-base font-semibold text-white">
                      Convolutional Layer Activations
                    </CardTitle>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Mean channel activations across each ResNet stage — click any
                    map to open the layer inspector
                  </p>
                </div>

                {/* Flow breadcumb */}
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                  {main.map(([name, data], idx) => (
                    <div key={name} className="flex items-center gap-1.5">
                      <span className="rounded-md border border-white/10 bg-slate-950/80 px-2 py-1 text-slate-300">
                        <span className="text-cyan-300">{name}</span>{" "}
                        <span className="text-slate-500">
                          {data.shape.join("×")}
                        </span>
                      </span>
                      {idx < main.length - 1 && (
                        <ChevronRight className="h-3 w-3 text-slate-600" />
                      )}
                    </div>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="pt-6">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-5">
                  {main.map(([mainName, mainData]) => {
                    const layerInternals = internals[mainName];
                    const isOpen = !!expandedInternals[mainName];

                    return (
                      <div
                        key={mainName}
                        className="flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-950/45 p-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="font-mono text-sm font-semibold text-cyan-300">
                            {mainName}
                          </h4>
                          <Badge
                            variant="outline"
                            className="border-white/10 font-mono text-[10px] text-slate-400"
                          >
                            {mainData.shape.join(" × ")}
                          </Badge>
                        </div>

                        <FeatureMap
                          data={mainData.values}
                          title={`Stage output`}
                          palette={palette}
                          onInspect={() =>
                            setInspectedLayer({
                              name: mainName,
                              shape: mainData.shape,
                              values: mainData.values,
                            })
                          }
                        />

                        {layerInternals && layerInternals.length > 0 && (
                          <div className="mt-1 border-t border-white/10 pt-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedInternals((prev) => ({
                                  ...prev,
                                  [mainName]: !prev[mainName],
                                }))
                              }
                              className="flex w-full items-center justify-between rounded-lg px-1.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                            >
                              <span>
                                Residual blocks ({layerInternals.length})
                              </span>
                              {isOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                              )}
                            </button>

                            {isOpen && (
                              <div className="mt-2 max-h-72 space-y-2.5 overflow-y-auto pr-1">
                                {[...layerInternals]
                                  .sort(([a], [b]) => a.localeCompare(b))
                                  .map(([layerName, layerData]) => (
                                    <FeatureMap
                                      key={layerName}
                                      data={layerData.values}
                                      title={layerName.replace(
                                        `${mainName}.`,
                                        "",
                                      )}
                                      internal
                                      palette={palette}
                                      onInspect={() =>
                                        setInspectedLayer({
                                          name: layerName,
                                          shape: layerData.shape,
                                          values: layerData.values,
                                        })
                                      }
                                    />
                                  ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 flex justify-end">
                  <ColorScale width={200} height={10} palette={palette} />
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <LayerModal
        layer={inspectedLayer}
        palette={palette}
        onClose={() => setInspectedLayer(null)}
      />
    </main>
  );
}
