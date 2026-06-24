// intent: Web Audio API analyser for remote audio — powers visual reactivity
// status: done
// next: consumed by Orb, Avatar2D visuals
// confidence: high

"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { IRemoteAudioTrack } from "agora-rtc-sdk-ng";

interface AudioAnalysis {
  amplitude: number;
  frequencyData: Uint8Array;
}

const EMPTY_FREQ = new Uint8Array(0);

export function useRemoteAudioAnalyser(
  remoteAudioTrack: IRemoteAudioTrack | null
): AudioAnalysis {
  const [analysis, setAnalysis] = useState<AudioAnalysis>({
    amplitude: 0,
    frequencyData: EMPTY_FREQ,
  });

  const animFrameRef = useRef<number>(0);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const cleanup = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = 0;
    }
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    analyserRef.current?.disconnect();
    analyserRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close();
    }
    audioCtxRef.current = null;
    setAnalysis({ amplitude: 0, frequencyData: EMPTY_FREQ });
  }, []);

  useEffect(() => {
    if (!remoteAudioTrack) {
      cleanup();
      return;
    }

    const mediaStreamTrack = remoteAudioTrack.getMediaStreamTrack();
    if (!mediaStreamTrack) {
      cleanup();
      return;
    }

    const audioCtx = new AudioContext();
    audioCtxRef.current = audioCtx;

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    analyserRef.current = analyser;

    const stream = new MediaStream([mediaStreamTrack]);
    const source = audioCtx.createMediaStreamSource(stream);
    sourceRef.current = source;
    source.connect(analyser);

    const timeDomainData = new Uint8Array(analyser.fftSize);
    const freqData = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      analyser.getByteTimeDomainData(timeDomainData);
      analyser.getByteFrequencyData(freqData);

      let sum = 0;
      for (let i = 0; i < timeDomainData.length; i++) {
        const v = (timeDomainData[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / timeDomainData.length);

      setAnalysis({
        amplitude: Math.min(rms * 3, 1),
        frequencyData: new Uint8Array(freqData),
      });

      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
    return cleanup;
  }, [remoteAudioTrack, cleanup]);

  return analysis;
}
