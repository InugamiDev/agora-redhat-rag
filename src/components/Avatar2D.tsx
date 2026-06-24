// intent: standalone 2D canvas avatar with text-driven viseme lip sync, FFT fallback
// status: done
// next: wire into VoiceSession VisualRenderer
// confidence: high

"use client";

import { useRef, useEffect } from "react";
import type { IRemoteAudioTrack } from "agora-rtc-sdk-ng";
import {
  VisemePlayer,
  textToVisemeSequence,
  type VisemeTickResult,
} from "@/lib/viseme-engine";
import type { AgentTextCallback } from "@/hooks/useAgoraVoice";

// ─── FFT audio level detection (kept for gating, NOT viseme selection) ───

const SILENCE_THRESHOLD = 0.02;

function detectAudioLevel(
  analyser: AnalyserNode,
  dataArray: Uint8Array<ArrayBuffer>,
): number {
  analyser.getByteFrequencyData(dataArray);
  let sum = 0;
  for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
  const audioLevel = sum / (dataArray.length * 255);
  if (audioLevel < SILENCE_THRESHOLD) return 0;
  return Math.min(audioLevel * 4, 1);
}

// ─── Formant-based viseme detection (fallback when no RTM text available) ───

interface FormantResult {
  viseme: string;
  audioLevel: number;
}

function detectVisemeFromFFT(
  analyser: AnalyserNode,
  dataArray: Uint8Array<ArrayBuffer>,
): FormantResult {
  analyser.getByteFrequencyData(dataArray);

  let sum = 0;
  for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
  const audioLevel = sum / (dataArray.length * 255);

  if (audioLevel < SILENCE_THRESHOLD) {
    return { viseme: "viseme_sil", audioLevel: 0 };
  }

  let f1 = 0,
    f2 = 0,
    f3 = 0,
    f4 = 0,
    highF = 0;
  for (let i = 0; i < 8; i++) f1 += dataArray[i];
  for (let i = 8; i < 20; i++) f2 += dataArray[i];
  for (let i = 20; i < 40; i++) f3 += dataArray[i];
  for (let i = 40; i < 70; i++) f4 += dataArray[i];
  for (let i = 70; i < 110; i++) highF += dataArray[i];

  f1 /= 8;
  f2 /= 12;
  f3 /= 20;
  f4 /= 30;
  highF /= 40;
  const total = f1 + f2 + f3 + f4 + highF + 0.001;

  const nf1 = f1 / total;
  const nf2 = f2 / total;
  const nf3 = f3 / total;
  const nhighF = highF / total;

  let viseme: string;
  if (nf1 > 0.25 && nf2 < 0.2) {
    viseme = "viseme_aa";
  } else if (nf2 > 0.25 && nhighF > 0.2) {
    viseme = "viseme_I";
  } else if (nf1 > 0.2 && nf2 > 0.2) {
    viseme = "viseme_E";
  } else if (nf1 < 0.15 && nf2 < 0.2 && nhighF > 0.25) {
    viseme = "viseme_U";
  } else if (nf1 < 0.2 && nf2 > 0.2 && nf3 > 0.2) {
    viseme = "viseme_O";
  } else if (nhighF > 0.35) {
    viseme = audioLevel > 0.15 ? "viseme_CH" : "viseme_SS";
  } else if (nhighF > 0.25) {
    viseme = audioLevel > 0.12 ? "viseme_TH" : "viseme_FF";
  } else if (nf1 < 0.15 && nf2 < 0.2 && nhighF < 0.2) {
    viseme = "viseme_PP";
  } else if (nf2 < 0.2 && nf3 > 0.2) {
    viseme = "viseme_kk";
  } else {
    viseme = "viseme_DD";
  }

  return { viseme, audioLevel: Math.min(audioLevel * 4, 1) };
}

// ─── Viseme mouth shape parameters: [openAmount, widthScale, roundAmount] ───

const VISEME_SHAPES: Record<string, [number, number, number]> = {
  viseme_sil: [0, 0, 0],
  viseme_PP: [0.05, -0.3, 0],
  viseme_FF: [0.1, 0.3, 0],
  viseme_TH: [0.15, 0.2, 0],
  viseme_DD: [0.25, 0.1, 0],
  viseme_kk: [0.3, 0, 0],
  viseme_CH: [0.2, -0.1, 0.3],
  viseme_SS: [0.1, 0.4, 0],
  viseme_nn: [0.15, 0, 0],
  viseme_RR: [0.25, -0.1, 0.4],
  viseme_aa: [0.8, 0.3, 0],
  viseme_E: [0.5, 0.5, 0],
  viseme_I: [0.3, 0.6, 0],
  viseme_O: [0.6, -0.2, 0.8],
  viseme_U: [0.35, -0.3, 0.9],
};

// ─── Mouth drawing with bezier curves ───

function drawMouth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  open: number,
  width: number,
  round: number,
) {
  const baseWidth = 35;
  const w = baseWidth * (1 + width * 0.3);
  const h = open * 25;
  const cornerRound = round * 0.5;

  ctx.beginPath();
  if (open < 0.08) {
    // Closed mouth -- simple smile line
    ctx.moveTo(cx - w / 2, cy);
    ctx.quadraticCurveTo(cx, cy + 3, cx + w / 2, cy);
    ctx.strokeStyle = "#c47a6a";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    // Upper lip
    ctx.moveTo(cx - w / 2, cy);
    ctx.bezierCurveTo(
      cx - w / 4, cy - h * 0.15,
      cx + w / 4, cy - h * 0.15,
      cx + w / 2, cy,
    );
    // Lower lip (returns to start)
    ctx.bezierCurveTo(
      cx + (w / 3) * (1 - cornerRound), cy + h,
      cx - (w / 3) * (1 - cornerRound), cy + h,
      cx - w / 2, cy,
    );
    ctx.closePath();

    // Mouth interior
    ctx.fillStyle = "#2a1a1a";
    ctx.fill();

    // Lip outline
    ctx.strokeStyle = "#c47a6a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Tongue hint for large openings
    if (open > 0.5) {
      ctx.beginPath();
      ctx.ellipse(cx, cy + h * 0.6, w * 0.25, h * 0.2, 0, 0, Math.PI);
      ctx.fillStyle = "#d47a6a";
      ctx.fill();
    }

    // Teeth hint for medium openings
    if (open > 0.2 && open < 0.7) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
      ctx.fillRect(cx - w * 0.25, cy, w * 0.5, Math.min(h * 0.2, 4));
    }
  }
}

// ─── Avatar2D component ───

interface Avatar2DProps {
  status: string;
  remoteAudioTrack: IRemoteAudioTrack | null;
  onAgentText?: (cb: AgentTextCallback) => () => void;
}

export default function Avatar2D({ status, remoteAudioTrack, onAgentText }: Avatar2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef(0);

  // Audio analyser refs
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // intent: text-driven viseme player for 2D avatar lip sync
  // status: done
  // confidence: high
  const visemePlayerRef = useRef<VisemePlayer>(new VisemePlayer());
  const hasTextDrivenViseme = useRef(false);

  // Animation state refs
  const mouthState = useRef({ open: 0, width: 0, round: 0 });
  const smoothAudioLevel = useRef(0);
  const blinkTimer = useRef(Math.random() * 4);
  const breathTimer = useRef(0);
  const pupilDriftX = useRef(0);
  const pupilDriftY = useRef(0);
  const pupilDriftTimer = useRef(0);
  const particlesRef = useRef<
    { x: number; y: number; angle: number; dist: number; life: number; maxLife: number; size: number }[]
  >([]);

  const isActive = status === "connected";
  const isBusy = status === "connecting" || status === "disconnecting";

  // intent: subscribe to agent text updates from RTM and feed to viseme player
  // status: done
  // confidence: high
  useEffect(() => {
    if (!onAgentText) return;
    const unsubscribe = onAgentText((text: string) => {
      const sequence = textToVisemeSequence(text);
      if (sequence.length > 0) {
        visemePlayerRef.current.play(sequence);
        hasTextDrivenViseme.current = true;
      }
    });
    return unsubscribe;
  }, [onAgentText]);

  // ─── Connect Web Audio analyser to remoteAudioTrack ───
  useEffect(() => {
    if (!remoteAudioTrack) {
      analyserRef.current = null;
      dataArrayRef.current = null;
      if (audioCtxRef.current?.state !== "closed") audioCtxRef.current?.close();
      audioCtxRef.current = null;
      return;
    }

    const mst = remoteAudioTrack.getMediaStreamTrack();
    if (!mst) return;

    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.5;
    const source = ctx.createMediaStreamSource(new MediaStream([mst]));
    source.connect(analyser);

    audioCtxRef.current = ctx;
    analyserRef.current = analyser;
    dataArrayRef.current = new Uint8Array(analyser.frequencyBinCount);

    return () => {
      source.disconnect();
      if (ctx.state !== "closed") ctx.close();
    };
  }, [remoteAudioTrack]);

  // ─── Canvas render loop ───
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const size = 340;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const cx = size / 2;
    const cy = size / 2;
    const faceR = 72;

    // Initialize particles if empty
    if (particlesRef.current.length === 0) {
      for (let i = 0; i < 40; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = faceR * 1.2 + Math.random() * faceR * 0.8;
        particlesRef.current.push({
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          angle,
          dist,
          life: Math.random() * 200,
          maxLife: 150 + Math.random() * 100,
          size: 1 + Math.random() * 2,
        });
      }
    }

    let lastTime = performance.now();

    const draw = () => {
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05); // seconds, clamped
      lastTime = now;
      const time = Date.now() / 1000;

      // Detect viseme from audio — text-driven or FFT fallback
      let targetOpen = 0;
      let targetWidth = 0;
      let targetRound = 0;
      let audioLevel = 0;

      if (isActive && analyserRef.current && dataArrayRef.current) {
        // Always get audio level for gating
        audioLevel = detectAudioLevel(analyserRef.current, dataArrayRef.current);

        const player = visemePlayerRef.current;

        if (player.isPlaying()) {
          // Text-driven: use viseme player
          const tick: VisemeTickResult = player.tick(dt, audioLevel);

          const curShape = VISEME_SHAPES[tick.viseme] || VISEME_SHAPES.viseme_sil;
          const nextShape = VISEME_SHAPES[tick.nextViseme] || VISEME_SHAPES.viseme_sil;

          // Blend between current and next viseme shapes
          targetOpen = (curShape[0] * (1 - tick.blend) + nextShape[0] * tick.blend) * tick.intensity;
          targetWidth = curShape[1] * (1 - tick.blend) + nextShape[1] * tick.blend;
          targetRound = curShape[2] * (1 - tick.blend) + nextShape[2] * tick.blend;
        } else if (!hasTextDrivenViseme.current) {
          // No text data ever received — use FFT fallback
          const result = detectVisemeFromFFT(analyserRef.current, dataArrayRef.current);
          audioLevel = result.audioLevel;
          const shape = VISEME_SHAPES[result.viseme] || VISEME_SHAPES.viseme_sil;
          targetOpen = shape[0];
          targetWidth = shape[1];
          targetRound = shape[2];
        } else if (audioLevel > SILENCE_THRESHOLD * 2) {
          // Text-driven was active, player finished, audio still playing — light FFT fallback
          const result = detectVisemeFromFFT(analyserRef.current, dataArrayRef.current);
          audioLevel = result.audioLevel;
          const shape = VISEME_SHAPES[result.viseme] || VISEME_SHAPES.viseme_sil;
          targetOpen = shape[0] * 0.7; // reduced intensity for smoother transition
          targetWidth = shape[1] * 0.7;
          targetRound = shape[2] * 0.7;
        }
        // else: player done + silence -> targets stay at 0 (mouth closes)
      }

      // Smooth audio level
      smoothAudioLevel.current += (audioLevel - smoothAudioLevel.current) * 0.18;
      const amp = smoothAudioLevel.current;

      // Lerp mouth params toward target
      const ms = mouthState.current;
      ms.open += (targetOpen - ms.open) * 0.15;
      ms.width += (targetWidth - ms.width) * 0.15;
      ms.round += (targetRound - ms.round) * 0.15;

      // Update timers
      breathTimer.current += 0.016;
      blinkTimer.current -= 0.016;
      if (blinkTimer.current < 0) blinkTimer.current = 2.5 + Math.random() * 3;

      // Pupil drift
      pupilDriftTimer.current -= 0.016;
      if (pupilDriftTimer.current < 0) {
        pupilDriftX.current = (Math.random() - 0.5) * 4;
        pupilDriftY.current = (Math.random() - 0.5) * 4;
        pupilDriftTimer.current = 1.5 + Math.random() * 3;
      }

      // Clear canvas
      ctx.clearRect(0, 0, size, size);

      // ── Background gradient ──
      const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.7);
      bgGrad.addColorStop(0, "#141824");
      bgGrad.addColorStop(1, "#0a0e18");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, size, size);

      // ── Ambient glow ──
      for (let i = 2; i >= 0; i--) {
        const gR = faceR * (2.0 + i * 0.4) + amp * 20;
        const alpha = isActive ? 0.08 + amp * 0.06 - i * 0.02 : isBusy ? 0.05 : 0.03;
        const g = ctx.createRadialGradient(cx, cy, faceR * 0.3, cx, cy, gR);
        g.addColorStop(0, `rgba(9,157,253,${alpha})`);
        g.addColorStop(0.5, `rgba(99,102,241,${alpha * 0.5})`);
        g.addColorStop(1, "transparent");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }

      // ── Particles ──
      const particles = particlesRef.current;
      for (const p of particles) {
        p.life++;
        if (p.life > p.maxLife) {
          const angle = Math.random() * Math.PI * 2;
          const dist = faceR * 1.1 + Math.random() * faceR * 0.9;
          p.x = cx + Math.cos(angle) * dist;
          p.y = cy + Math.sin(angle) * dist;
          p.life = 0;
          p.maxLife = 150 + Math.random() * 100;
        }

        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        const orbitSpeed = 0.003 + amp * 0.008;
        p.x = cx + Math.cos(angle + orbitSpeed) * (dist + amp * 0.5);
        p.y = cy + Math.sin(angle + orbitSpeed) * (dist + amp * 0.5);

        const lifeRatio = 1 - Math.abs(p.life / p.maxLife - 0.5) * 2;
        const pAlpha = isActive ? lifeRatio * (0.4 + amp * 0.4) : lifeRatio * 0.15;
        const pSize = p.size * (1 + amp * 0.5);

        ctx.beginPath();
        ctx.arc(p.x, p.y, pSize, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(56,189,248,${pAlpha})`;
        ctx.fill();
      }

      // ── Pulsing ring ──
      if (isActive || isBusy) {
        const ringR = faceR + 8 + Math.sin(breathTimer.current * 2) * 3 + amp * 10;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(9,157,253,${0.15 + amp * 0.15})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (isActive) {
          const ringR2 = faceR + 18 + Math.sin(breathTimer.current * 1.5 + 1) * 4 + amp * 14;
          ctx.beginPath();
          ctx.arc(cx, cy, ringR2, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(99,102,241,${0.08 + amp * 0.08})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // ── Face ──
      const breathe = Math.sin(breathTimer.current * 1.2) * 1.5;
      const fR = faceR + breathe;
      const fg = ctx.createRadialGradient(cx - fR * 0.2, cy - fR * 0.2, 0, cx, cy, fR);
      if (isActive) {
        fg.addColorStop(0, "#93C5FD");
        fg.addColorStop(0.4, "#60A5FA");
        fg.addColorStop(1, "#2563EB");
      } else if (isBusy) {
        fg.addColorStop(0, "#93C5FD");
        fg.addColorStop(1, "#3B82F6");
      } else {
        fg.addColorStop(0, "#CBD5E1");
        fg.addColorStop(1, "#94A3B8");
      }
      ctx.beginPath();
      ctx.arc(cx, cy, fR, 0, Math.PI * 2);
      ctx.fillStyle = fg;
      ctx.fill();

      // Face shadow edge
      const edgeShadow = ctx.createRadialGradient(cx, cy, fR * 0.7, cx, cy, fR);
      edgeShadow.addColorStop(0, "transparent");
      edgeShadow.addColorStop(1, "rgba(15,23,42,0.15)");
      ctx.beginPath();
      ctx.arc(cx, cy, fR, 0, Math.PI * 2);
      ctx.fillStyle = edgeShadow;
      ctx.fill();

      // ── Eyes ──
      const eyeY = cy - fR * 0.12;
      const eyeSpacing = fR * 0.32;
      const eyeW = 8;
      const eyeH = 7;
      const blinkCycle = Math.sin(time * 0.25);
      const isBlink = blinkCycle > 0.97;
      const blinkSquish = isBlink ? Math.max(0.05, 1 - (blinkCycle - 0.97) * 33) : 1;

      // Eyebrows
      if (!isBlink && isActive) {
        ctx.strokeStyle = "rgba(30,58,138,0.25)";
        ctx.lineWidth = 1.5;
        ctx.lineCap = "round";
        for (const side of [-1, 1]) {
          const bx = cx + side * eyeSpacing;
          const by = eyeY - eyeH - 5 - amp * 2;
          ctx.beginPath();
          ctx.moveTo(bx - 7, by + 1 * side);
          ctx.quadraticCurveTo(bx, by - 2, bx + 7, by + 1 * -side);
          ctx.stroke();
        }
      }

      const currentDriftX = pupilDriftX.current;
      const currentDriftY = pupilDriftY.current;

      for (const side of [-1, 1]) {
        const ex = cx + side * eyeSpacing;

        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeW, eyeH * blinkSquish, 0, 0, Math.PI * 2);
        ctx.fill();

        if (!isBlink) {
          const irisR = 4.5;
          const lookX = currentDriftX * 0.5;
          const lookY = currentDriftY * 0.3;
          const irisG = ctx.createRadialGradient(
            ex + lookX - 0.5, eyeY + lookY - 0.5, 0,
            ex + lookX, eyeY + lookY, irisR,
          );
          irisG.addColorStop(0, isActive ? "#1D4ED8" : "#475569");
          irisG.addColorStop(0.7, isActive ? "#1E3A8A" : "#334155");
          irisG.addColorStop(1, "#0F172A");
          ctx.beginPath();
          ctx.arc(ex + lookX, eyeY + lookY, irisR, 0, Math.PI * 2);
          ctx.fillStyle = irisG;
          ctx.fill();

          const pupilR = 2 + (isActive ? amp * 0.8 : 0);
          ctx.beginPath();
          ctx.arc(ex + lookX, eyeY + lookY, pupilR, 0, Math.PI * 2);
          ctx.fillStyle = "#020617";
          ctx.fill();

          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.beginPath();
          ctx.arc(ex + lookX - 2, eyeY + lookY - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(ex + lookX + 1.5, eyeY + lookY + 1, 0.8, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.5)";
          ctx.fill();
        }
      }

      // ── Nose hint ──
      const noseY = cy + fR * 0.08;
      ctx.beginPath();
      ctx.moveTo(cx - 3, noseY);
      ctx.quadraticCurveTo(cx, noseY + 4, cx + 3, noseY);
      ctx.strokeStyle = "rgba(30,58,138,0.12)";
      ctx.lineWidth = 1.2;
      ctx.lineCap = "round";
      ctx.stroke();

      // ── Mouth -- viseme-driven bezier shapes ──
      const mouthY = cy + fR * 0.3;
      drawMouth(ctx, cx, mouthY, ms.open, ms.width, ms.round);

      // ── Cheek blush ──
      if (isActive && amp > 0.05) {
        const blushAlpha = amp * 0.12;
        for (const side of [-1, 1]) {
          const bx = cx + side * (fR * 0.48);
          const by = cy + fR * 0.15;
          const blush = ctx.createRadialGradient(bx, by, 0, bx, by, 12);
          blush.addColorStop(0, `rgba(248,113,113,${blushAlpha})`);
          blush.addColorStop(1, "transparent");
          ctx.fillStyle = blush;
          ctx.beginPath();
          ctx.arc(bx, by, 12, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // ── Specular highlight ──
      const spec = ctx.createRadialGradient(
        cx - fR * 0.28, cy - fR * 0.28, 0,
        cx - fR * 0.28, cy - fR * 0.28, fR * 0.35,
      );
      spec.addColorStop(0, "rgba(255,255,255,0.12)");
      spec.addColorStop(1, "transparent");
      ctx.beginPath();
      ctx.arc(cx, cy, fR, 0, Math.PI * 2);
      ctx.fillStyle = spec;
      ctx.fill();

      animRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animRef.current);
  }, [isActive, isBusy]);

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <canvas
        ref={canvasRef}
        style={{ width: 340, height: 340 }}
      />
    </div>
  );
}
