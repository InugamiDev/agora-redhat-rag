// intent: 3D GLB avatar with text-driven viseme lip sync, camera lock, and idle animations
// status: done
// next: rendered by VoiceSession for avatar-3d mode
// confidence: high

"use client";

import {
  useRef,
  useEffect,
  useMemo,
  Suspense,
  useCallback,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  useGLTF,
  Environment,
  ContactShadows,
  SpotLight,
  useTexture,
} from "@react-three/drei";
import type { IRemoteAudioTrack } from "agora-rtc-sdk-ng";
import * as THREE from "three";
import {
  VisemePlayer,
  textToVisemeSequence,
  type VisemeTickResult,
} from "@/lib/viseme-engine";
import type { AgentTextCallback } from "@/hooks/useAgoraVoice";

// ─── FFT audio level detection (kept for gating only, NOT for viseme selection) ───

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

// ─── Viseme -> mouth shape parameters ───
// [openAmount, widthAmount, roundAmount]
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

// ─── Viseme neighbor map for co-articulation blending ───
const VISEME_NEIGHBORS: Record<string, string[]> = {
  viseme_aa: ["viseme_E", "viseme_O"],
  viseme_E: ["viseme_aa", "viseme_I"],
  viseme_I: ["viseme_E", "viseme_SS"],
  viseme_O: ["viseme_aa", "viseme_U"],
  viseme_U: ["viseme_O", "viseme_PP"],
  viseme_PP: ["viseme_U", "viseme_FF"],
  viseme_FF: ["viseme_TH", "viseme_PP"],
  viseme_TH: ["viseme_FF", "viseme_SS"],
  viseme_DD: ["viseme_nn", "viseme_kk"],
  viseme_kk: ["viseme_DD", "viseme_CH"],
  viseme_CH: ["viseme_SS", "viseme_kk"],
  viseme_SS: ["viseme_TH", "viseme_CH"],
  viseme_nn: ["viseme_DD", "viseme_aa"],
  viseme_RR: ["viseme_aa", "viseme_DD"],
  viseme_sil: [],
};

// ─── Plosive, nasal, and fricative sets for micro-expressions ───
const PLOSIVE_VISEMES = new Set(["viseme_PP", "viseme_kk", "viseme_DD"]);
const NASAL_VISEMES = new Set(["viseme_nn"]);
const FRICATIVE_VISEMES = new Set(["viseme_FF", "viseme_TH", "viseme_SS"]);

// ─── GLB model path ───
const MODEL_PATH: string = "/models/avatar.glb";

// ─── Common bone name patterns for skeleton traversal ───
const HEAD_BONE_NAMES = ["Head", "head", "mixamorigHead", "Head_M", "Bip01_Head"];
const SPINE_BONE_NAMES = ["Spine", "Spine1", "Spine2", "spine", "mixamorigSpine", "Chest", "chest", "mixamorigSpine1"];
const HIPS_BONE_NAMES = ["Hips", "hips", "mixamorigHips", "Pelvis", "pelvis"];

function findBone(scene: THREE.Object3D, names: string[]): THREE.Bone | null {
  let found: THREE.Bone | null = null;
  scene.traverse((child) => {
    if (found) return;
    if (child instanceof THREE.Bone && names.includes(child.name)) {
      found = child;
    }
  });
  return found;
}

// ─── GLB Avatar with text-driven viseme lip sync, camera lock, idle animations ───
// intent: single GLB avatar component with text-driven viseme player (audio-gated),
//         fallback to FFT when no RTM text, jaw spring physics, head bone camera tracking,
//         improved blink system, and idle breathing/sway
// status: done
// confidence: high

function GLBAvatar({
  remoteAudioTrack,
  onAgentText,
}: {
  remoteAudioTrack: IRemoteAudioTrack | null;
  onAgentText?: (cb: AgentTextCallback) => () => void;
}) {
  const { scene, animations } = useGLTF(MODEL_PATH);
  const { camera } = useThree();

  // Audio refs
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Mesh/skeleton refs
  const meshesRef = useRef<THREE.SkinnedMesh[]>([]);
  const headBoneRef = useRef<THREE.Bone | null>(null);
  const spineBoneRef = useRef<THREE.Bone | null>(null);
  const hipsBoneRef = useRef<THREE.Bone | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  // intent: text-driven viseme player instance for lip sync
  // status: done
  // confidence: high
  const visemePlayerRef = useRef<VisemePlayer>(new VisemePlayer());
  const hasTextDrivenViseme = useRef(false);

  // Lip sync state
  const currentInfluences = useRef<Record<string, number>>({});
  const prevViseme = useRef<string>("viseme_sil");
  const prevVisemeDecay = useRef<number>(0);

  // Jaw spring physics state
  const jawVelocity = useRef<number>(0);
  const jawPosition = useRef<number>(0);

  // Blink state
  const blinkTimer = useRef(2.5 + Math.random() * 2.5);
  const blinkPhase = useRef<"idle" | "closing" | "opening" | "double_wait" | "double_closing" | "double_opening">("idle");
  const blinkPhaseTimer = useRef(0);
  const isDoubleBlink = useRef(false);
  const silenceDuration = useRef(0);

  // Eye saccade state (camera-biased micro-saccades)
  const eyeOffsetX = useRef(0);
  const eyeOffsetY = useRef(0);
  const eyeSaccadeTimer = useRef(0);

  // Idle animation state
  const breathPhase = useRef(0);
  const headTiltTimer = useRef(3 + Math.random() * 2);
  const headTiltTargetX = useRef(0);
  const headTiltTargetY = useRef(0);
  const headTiltCurrentX = useRef(0);
  const headTiltCurrentY = useRef(0);
  const hipsShiftTimer = useRef(0);
  const hipsShiftTarget = useRef(0);
  const hipsShiftCurrent = useRef(0);

  // Store the head bone's original (rest) quaternion so idle tilts are relative to rest pose
  const headRestQuat = useRef<THREE.Quaternion | null>(null);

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

  // intent: find meshes, override mouth/tongue/teeth materials to dark unlit
  // status: done
  // confidence: high
  const mouthDarkMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1a0505), side: THREE.FrontSide }),
    [],
  );
  const teethMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd8d0c8), side: THREE.FrontSide }),
    [],
  );

  useMemo(() => {
    const meshes: THREE.SkinnedMesh[] = [];
    const MOUTH_NAMES = ["tongue", "teeth", "gum", "mouth_interior", "oral", "wolf3d_teeth", "wolf3d_tongue"];

    scene.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.SkinnedMesh) {
        child.frustumCulled = false;
        const nameLower = child.name.toLowerCase();

        // Override mouth interior meshes with unlit dark/teeth materials
        if (MOUTH_NAMES.some((n) => nameLower.includes(n))) {
          if (nameLower.includes("teeth")) {
            child.material = teethMat;
          } else {
            child.material = mouthDarkMat;
          }
        }
      }
      if (
        child instanceof THREE.SkinnedMesh &&
        child.morphTargetDictionary &&
        child.morphTargetInfluences
      ) {
        meshes.push(child);
      }
    });
    meshesRef.current = meshes;

    // Find skeleton bones
    headBoneRef.current = findBone(scene, HEAD_BONE_NAMES);
    spineBoneRef.current = findBone(scene, SPINE_BONE_NAMES);
    hipsBoneRef.current = findBone(scene, HIPS_BONE_NAMES);

    // Capture the head bone's rest quaternion on first discovery
    if (headBoneRef.current && !headRestQuat.current) {
      headRestQuat.current = headBoneRef.current.quaternion.clone();
    }
  }, [scene]);

  // Play idle animation if available
  useEffect(() => {
    if (animations.length > 0) {
      const mixer = new THREE.AnimationMixer(scene);
      mixerRef.current = mixer;
      const action = mixer.clipAction(animations[0]);
      action.play();
      return () => {
        mixer.stopAllAction();
      };
    }
  }, [scene, animations]);

  // Connect Web Audio analyser to remote audio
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

  // Helper to set a morph target across all meshes
  const setMorph = (name: string, value: number, speed: number) => {
    for (const mesh of meshesRef.current) {
      if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) continue;
      const idx = mesh.morphTargetDictionary[name];
      if (idx === undefined) continue;
      mesh.morphTargetInfluences[idx] = THREE.MathUtils.lerp(
        mesh.morphTargetInfluences[idx],
        value,
        speed,
      );
    }
  };

  // Reusable THREE objects to avoid per-frame allocations
  const _worldPos = useMemo(() => new THREE.Vector3(), []);
  const _targetQuat = useMemo(() => new THREE.Quaternion(), []);
  const _parentQuat = useMemo(() => new THREE.Quaternion(), []);
  const _idleTiltQuat = useMemo(() => new THREE.Quaternion(), []);
  const _euler = useMemo(() => new THREE.Euler(), []);
  const _dir = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    // Clamp delta to avoid huge jumps on tab-switch
    const dt = Math.min(delta, 0.05);

    // Update animation mixer
    mixerRef.current?.update(dt);

    const speed = 1 - Math.exp(-20 * dt);
    const slowSpeed = 1 - Math.exp(-8 * dt);

    // ── Section: Lip sync — text-driven viseme player with FFT fallback ──
    // intent: use VisemePlayer for text-driven lip sync when RTM text is available,
    //         fall back to FFT formant analysis when no text data
    // status: done
    // confidence: high

    let audioLevel = 0;
    let currentViseme = "viseme_sil";
    let useTextDriven = false;
    // intent: track effective mouth width/round for ARKit morph target mapping
    // status: done
    // confidence: high
    let effectiveWidth = 0;
    let effectiveRound = 0;

    if (analyserRef.current && dataArrayRef.current) {
      // Always get audio level from FFT (used for gating and intensity)
      audioLevel = detectAudioLevel(analyserRef.current, dataArrayRef.current);

      // Try text-driven viseme player first
      const player = visemePlayerRef.current;
      if (player.isPlaying()) {
        const tick: VisemeTickResult = player.tick(dt, audioLevel);
        useTextDriven = true;

        // Blend between current and next viseme from the player
        const curShape = VISEME_SHAPES[tick.viseme] || VISEME_SHAPES.viseme_sil;
        const nextShape = VISEME_SHAPES[tick.nextViseme] || VISEME_SHAPES.viseme_sil;

        // Compute blended target for each viseme morph
        for (const key of Object.keys(VISEME_SHAPES)) {
          let target = 0;
          if (key === tick.viseme) {
            target = tick.intensity * 0.5 * (1 - tick.blend);
          } else if (key === tick.nextViseme && tick.blend > 0) {
            target = tick.intensity * 0.5 * tick.blend;
          }

          const current = currentInfluences.current[key] ?? 0;
          const next = THREE.MathUtils.lerp(current, target, speed);
          currentInfluences.current[key] = next;
          setMorph(key, next, 1);
        }

        currentViseme = tick.viseme;

        // Compute blended width/round from current+next viseme shapes
        effectiveWidth = (curShape[1] * (1 - tick.blend) + nextShape[1] * tick.blend) * tick.intensity;
        effectiveRound = (curShape[2] * (1 - tick.blend) + nextShape[2] * tick.blend) * tick.intensity;
      } else if (hasTextDrivenViseme.current && audioLevel < SILENCE_THRESHOLD * 2) {
        // Text-driven mode active but player finished and audio quiet — decay to silence
        for (const key of Object.keys(VISEME_SHAPES)) {
          currentInfluences.current[key] = THREE.MathUtils.lerp(
            currentInfluences.current[key] ?? 0,
            0,
            speed,
          );
          setMorph(key, currentInfluences.current[key], 1);
        }
      }

      // Fallback: FFT-based viseme detection when no text-driven data
      if (!useTextDriven && !hasTextDrivenViseme.current) {
        const result = detectVisemeFromFFT(analyserRef.current, dataArrayRef.current);
        audioLevel = result.audioLevel;
        currentViseme = result.viseme;

        const neighbors = VISEME_NEIGHBORS[currentViseme] || [];
        const prevVis = prevViseme.current;

        for (const key of Object.keys(VISEME_SHAPES)) {
          let target = 0;
          if (key === currentViseme) {
            target = audioLevel * 0.5;
          } else if (neighbors.includes(key)) {
            target = audioLevel * 0.08;
          } else if (key === prevVis && prevVis !== currentViseme) {
            target = prevVisemeDecay.current;
          }

          const current = currentInfluences.current[key] ?? 0;
          const next = THREE.MathUtils.lerp(current, target, speed);
          currentInfluences.current[key] = next;
          setMorph(key, next, 1);
        }

        if (prevViseme.current !== currentViseme) {
          prevVisemeDecay.current = audioLevel * 0.4;
          prevViseme.current = currentViseme;
        }
        prevVisemeDecay.current *= (1 - 0.15);

        // Width/round from current viseme shape
        const fftShape = VISEME_SHAPES[currentViseme] || VISEME_SHAPES.viseme_sil;
        effectiveWidth = fftShape[1] * audioLevel;
        effectiveRound = fftShape[2] * audioLevel;
      } else if (!useTextDriven && hasTextDrivenViseme.current && audioLevel > SILENCE_THRESHOLD * 2) {
        // Text-driven mode was active, player finished, but audio still playing
        // Re-use FFT as a temporary fallback until next text arrives
        const result = detectVisemeFromFFT(analyserRef.current, dataArrayRef.current);
        audioLevel = result.audioLevel;
        currentViseme = result.viseme;

        for (const key of Object.keys(VISEME_SHAPES)) {
          let target = 0;
          if (key === currentViseme) {
            target = audioLevel * 0.35;
          }
          const current = currentInfluences.current[key] ?? 0;
          const next = THREE.MathUtils.lerp(current, target, speed);
          currentInfluences.current[key] = next;
          setMorph(key, next, 1);
        }

        const hybridShape = VISEME_SHAPES[currentViseme] || VISEME_SHAPES.viseme_sil;
        effectiveWidth = hybridShape[1] * audioLevel;
        effectiveRound = hybridShape[2] * audioLevel;
      }

      // Jaw spring physics: target = audioLevel * 0.35 (subtle jaw, not wide open)
      const jawTarget = audioLevel * 0.35;
      const jawSpringK = 180;
      const jawDamping = 12;
      const jawForce = jawSpringK * (jawTarget - jawPosition.current) - jawDamping * jawVelocity.current;
      jawVelocity.current += jawForce * dt;
      jawPosition.current += jawVelocity.current * dt;
      jawPosition.current = THREE.MathUtils.clamp(jawPosition.current, 0, 1);
      setMorph("jawOpen", jawPosition.current, 1);
      setMorph("mouthOpen", jawPosition.current * 0.4, 1);

      // ── Mouth width & rounding from VISEME_SHAPES ──
      // intent: map widthAmount/roundAmount to actual ARKit morph targets for lateral mouth shape
      // status: done
      // confidence: high

      // Wide/stretch: positive widthAmount (e.g. "ee" viseme_I widthAmount=0.6)
      setMorph("mouthStretchLeft", Math.max(0, effectiveWidth) * 0.5, speed);
      setMorph("mouthStretchRight", Math.max(0, effectiveWidth) * 0.5, speed);

      // Narrow/compressed: negative widthAmount (e.g. "pp" viseme_PP widthAmount=-0.3)
      setMorph("mouthShrugUpper", Math.max(0, -effectiveWidth) * 0.4, speed);
      setMorph("mouthShrugLower", Math.max(0, -effectiveWidth) * 0.3, speed);

      // Rounded: roundAmount (e.g. "oo" viseme_U roundAmount=0.9)
      setMorph("mouthPucker", effectiveRound * 0.5, speed);
      setMorph("mouthFunnel", effectiveRound * 0.35, speed);

      // Micro-expressions during speech
      if (PLOSIVE_VISEMES.has(currentViseme)) {
        setMorph("cheekPuff", 0.1 * audioLevel, speed);
      } else {
        setMorph("cheekPuff", 0, slowSpeed);
      }

      if (NASAL_VISEMES.has(currentViseme)) {
        setMorph("noseSneerLeft", 0.08 * audioLevel, speed);
        setMorph("noseSneerRight", 0.08 * audioLevel, speed);
      } else {
        setMorph("noseSneerLeft", 0, slowSpeed);
        setMorph("noseSneerRight", 0, slowSpeed);
      }

      if (FRICATIVE_VISEMES.has(currentViseme)) {
        setMorph("mouthPressLeft", 0.1 * audioLevel, speed);
        setMorph("mouthPressRight", 0.1 * audioLevel, speed);
      } else {
        setMorph("mouthPressLeft", 0, slowSpeed);
        setMorph("mouthPressRight", 0, slowSpeed);
      }

      // Track silence duration for micro-blinks
      if (audioLevel < SILENCE_THRESHOLD * 2) {
        silenceDuration.current += dt;
      } else {
        silenceDuration.current = 0;
      }
    } else {
      // Reset when no audio
      silenceDuration.current += dt;
      for (const key of Object.keys(VISEME_SHAPES)) {
        currentInfluences.current[key] = THREE.MathUtils.lerp(
          currentInfluences.current[key] ?? 0,
          0,
          speed,
        );
        setMorph(key, currentInfluences.current[key], 1);
      }
      // Spring jaw back to closed
      const jawForce = 180 * (0 - jawPosition.current) - 12 * jawVelocity.current;
      jawVelocity.current += jawForce * dt;
      jawPosition.current += jawVelocity.current * dt;
      jawPosition.current = THREE.MathUtils.clamp(jawPosition.current, 0, 1);
      setMorph("jawOpen", jawPosition.current, 1);
      setMorph("mouthOpen", jawPosition.current * 0.4, 1);
      setMorph("cheekPuff", 0, slowSpeed);
      setMorph("noseSneerLeft", 0, slowSpeed);
      setMorph("noseSneerRight", 0, slowSpeed);
      setMorph("mouthPressLeft", 0, slowSpeed);
      setMorph("mouthPressRight", 0, slowSpeed);
      // Reset width/round morphs
      setMorph("mouthStretchLeft", 0, slowSpeed);
      setMorph("mouthStretchRight", 0, slowSpeed);
      setMorph("mouthShrugUpper", 0, slowSpeed);
      setMorph("mouthShrugLower", 0, slowSpeed);
      setMorph("mouthPucker", 0, slowSpeed);
      setMorph("mouthFunnel", 0, slowSpeed);
    }

    // ── Section: Improved blink system ──
    // intent: natural blinks with double-blink chance, micro-blinks when listening, suppression during speech
    // status: done
    // confidence: high

    const isSpeaking = audioLevel > 0.3;

    switch (blinkPhase.current) {
      case "idle": {
        blinkTimer.current -= dt;
        if (silenceDuration.current > 1.0 && blinkTimer.current > 0.5) {
          if (Math.random() < 0.003) {
            setMorph("eyeBlinkLeft", 0.4, 0.5);
            setMorph("eyeBlinkRight", 0.4, 0.5);
          } else {
            setMorph("eyeBlinkLeft", 0, 0.3);
            setMorph("eyeBlinkRight", 0, 0.3);
          }
        } else {
          setMorph("eyeBlinkLeft", 0, 0.3);
          setMorph("eyeBlinkRight", 0, 0.3);
        }

        if (blinkTimer.current <= 0) {
          if (isSpeaking) {
            blinkTimer.current = 0.3 + Math.random() * 0.5;
            break;
          }
          blinkPhase.current = "closing";
          blinkPhaseTimer.current = 0;
          isDoubleBlink.current = Math.random() < 0.12;
        }
        break;
      }
      case "closing": {
        blinkPhaseTimer.current += dt;
        const t = Math.min(blinkPhaseTimer.current / 0.06, 1);
        setMorph("eyeBlinkLeft", t, 0.7);
        setMorph("eyeBlinkRight", t, 0.7);
        if (t >= 1) {
          blinkPhase.current = "opening";
          blinkPhaseTimer.current = 0;
        }
        break;
      }
      case "opening": {
        blinkPhaseTimer.current += dt;
        const t = Math.min(blinkPhaseTimer.current / 0.08, 1);
        setMorph("eyeBlinkLeft", 1 - t, 0.5);
        setMorph("eyeBlinkRight", 1 - t, 0.5);
        if (t >= 1) {
          if (isDoubleBlink.current) {
            blinkPhase.current = "double_wait";
            blinkPhaseTimer.current = 0;
          } else {
            blinkPhase.current = "idle";
            blinkTimer.current = 2.5 + Math.random() * 2.5;
          }
        }
        break;
      }
      case "double_wait": {
        blinkPhaseTimer.current += dt;
        setMorph("eyeBlinkLeft", 0, 0.4);
        setMorph("eyeBlinkRight", 0, 0.4);
        if (blinkPhaseTimer.current >= 0.15) {
          blinkPhase.current = "double_closing";
          blinkPhaseTimer.current = 0;
        }
        break;
      }
      case "double_closing": {
        blinkPhaseTimer.current += dt;
        const t = Math.min(blinkPhaseTimer.current / 0.06, 1);
        setMorph("eyeBlinkLeft", t, 0.7);
        setMorph("eyeBlinkRight", t, 0.7);
        if (t >= 1) {
          blinkPhase.current = "double_opening";
          blinkPhaseTimer.current = 0;
        }
        break;
      }
      case "double_opening": {
        blinkPhaseTimer.current += dt;
        const t = Math.min(blinkPhaseTimer.current / 0.08, 1);
        setMorph("eyeBlinkLeft", 1 - t, 0.5);
        setMorph("eyeBlinkRight", 1 - t, 0.5);
        if (t >= 1) {
          blinkPhase.current = "idle";
          blinkTimer.current = 2.5 + Math.random() * 2.5;
          isDoubleBlink.current = false;
        }
        break;
      }
    }

    // ── Section: Eyes look at camera ──
    // intent: reset all eye look morphs to 0 (centered = looking at camera) with tiny saccades
    // status: done
    // confidence: high

    eyeSaccadeTimer.current -= dt;
    if (eyeSaccadeTimer.current <= 0) {
      eyeOffsetX.current = (Math.random() - 0.5) * 0.04;
      eyeOffsetY.current = (Math.random() - 0.5) * 0.03;
      eyeSaccadeTimer.current = 1.0 + Math.random() * 2.0;
    }

    const ex = eyeOffsetX.current;
    const ey = eyeOffsetY.current;
    setMorph("eyeLookInLeft", Math.max(0, ex), slowSpeed);
    setMorph("eyeLookOutLeft", Math.max(0, -ex), slowSpeed);
    setMorph("eyeLookInRight", Math.max(0, -ex), slowSpeed);
    setMorph("eyeLookOutRight", Math.max(0, ex), slowSpeed);
    setMorph("eyeLookUpLeft", Math.max(0, ey), slowSpeed);
    setMorph("eyeLookUpRight", Math.max(0, ey), slowSpeed);
    setMorph("eyeLookDownLeft", Math.max(0, -ey), slowSpeed);
    setMorph("eyeLookDownRight", Math.max(0, -ey), slowSpeed);

    // ── Brow lift when speaking ──
    const browLift = audioLevel > 0.3 ? 0.25 : 0;
    setMorph("browInnerUp", browLift, slowSpeed);

    // ── Subtle smile when speaking ──
    const smileTarget = audioLevel > 0.1 ? 0.15 : 0.05;
    setMorph("mouthSmile", smileTarget, slowSpeed);
    setMorph("mouthSmileLeft", smileTarget, slowSpeed);
    setMorph("mouthSmileRight", smileTarget, slowSpeed);

    // ── Section: Head tracks camera (world-to-local conversion) ──
    // intent: head bone faces camera using proper parent-relative quaternion math
    // status: done
    // confidence: high

    const headBone = headBoneRef.current;
    if (headBone) {
      headBone.getWorldPosition(_worldPos);
      _dir.copy(camera.position).sub(_worldPos).normalize();
      _targetQuat.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        _dir,
      );

      if (headBone.parent) {
        headBone.parent.getWorldQuaternion(_parentQuat);
        _parentQuat.invert();
        _targetQuat.premultiply(_parentQuat);
      }

      headTiltTimer.current -= dt;
      if (headTiltTimer.current <= 0) {
        const deg2rad = Math.PI / 180;
        headTiltTargetX.current = (Math.random() - 0.5) * 3 * deg2rad;
        headTiltTargetY.current = (Math.random() - 0.5) * 3 * deg2rad;
        headTiltTimer.current = 3 + Math.random() * 2;
      }
      headTiltCurrentX.current = THREE.MathUtils.lerp(headTiltCurrentX.current, headTiltTargetX.current, 0.02);
      headTiltCurrentY.current = THREE.MathUtils.lerp(headTiltCurrentY.current, headTiltTargetY.current, 0.02);

      const nodAmount = audioLevel > 0.2 ? Math.sin(Date.now() * 0.005) * 0.015 * audioLevel : 0;

      _euler.set(headTiltCurrentX.current + nodAmount, headTiltCurrentY.current, 0);
      _idleTiltQuat.setFromEuler(_euler);
      _targetQuat.multiply(_idleTiltQuat);

      headBone.quaternion.slerp(_targetQuat, 0.08);
    }

    // ── Section: Idle animation -- breathing, weight shift ──
    // intent: subtle breathing on spine bone, weight shift on hips
    // status: done
    // confidence: high

    const spineBone = spineBoneRef.current;
    if (spineBone) {
      breathPhase.current += dt * 0.3 * Math.PI * 2;
      const breathOffset = Math.sin(breathPhase.current) * 0.003;
      spineBone.scale.y = 1 + breathOffset;
    }

    const hipsBone = hipsBoneRef.current;
    if (hipsBone) {
      hipsShiftTimer.current -= dt;
      if (hipsShiftTimer.current <= 0) {
        hipsShiftTarget.current = (Math.random() - 0.5) * 0.01;
        hipsShiftTimer.current = 4 + Math.random() * 3;
      }
      hipsShiftCurrent.current = THREE.MathUtils.lerp(
        hipsShiftCurrent.current,
        hipsShiftTarget.current,
        0.01,
      );
      hipsBone.position.x = hipsShiftCurrent.current;
    }
  });

  return <primitive object={scene} position={[0, -1.2, 0]} />;
}

// ─── Studio scene: lighting rig + ground + backdrop ───

function SceneBackground() {
  const texture = useTexture("/models/bg.jpg");
  const { scene } = useThree();

  useEffect(() => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = texture;
    return () => {
      scene.background = null;
    };
  }, [texture, scene]);

  return null;
}

function StudioScene() {
  return (
    <>
      <SceneBackground />
      <Environment preset="studio" environmentIntensity={0.25} />
      <SpotLight
        position={[1.5, 2, 3]}
        angle={0.4}
        penumbra={1}
        intensity={40}
        color="#fff5e6"
        castShadow
        shadow-mapSize={1024}
      />
      <directionalLight position={[-2, 1.5, 2]} intensity={0.4} color="#b8c8d8" />
      <SpotLight
        position={[-1.5, 2.5, -2]}
        angle={0.6}
        penumbra={1}
        intensity={20}
        color="#7da8e0"
        castShadow={false}
      />
      <pointLight
        position={[0, 3, 0.5]}
        intensity={0.4}
        color="#ffe8cc"
        decay={2}
      />
      <ambientLight intensity={0.15} color="#c8d4e4" />
      <ContactShadows
        position={[0, -1.25, 0]}
        opacity={0.6}
        scale={6}
        blur={2.5}
        far={4}
        color="#050810"
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -1.25, 0]}
        receiveShadow
      >
        <planeGeometry args={[14, 14]} />
        <meshStandardMaterial
          color="#0e1420"
          roughness={0.15}
          metalness={0.3}
          transparent
          opacity={0.7}
        />
      </mesh>
    </>
  );
}

// ─── Fixed camera controller (no orbit controls, upper body framing) ───

function CameraController() {
  const { camera } = useThree();

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = 26;
      camera.near = 0.001;
      camera.updateProjectionMatrix();
    }
  }, [camera]);

  useFrame(() => {
    camera.position.set(0, 0.1, 1.6);
    camera.lookAt(0, -0.1, 0);
  });

  return null;
}

// ─── Main export ───

interface Avatar3DProps {
  status: string;
  remoteAudioTrack: IRemoteAudioTrack | null;
  onAgentText?: (cb: AgentTextCallback) => () => void;
}

export default function Avatar3D({ status, remoteAudioTrack, onAgentText }: Avatar3DProps) {
  const isActive = status === "connected";
  const track = isActive ? remoteAudioTrack : null;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: "#0a0e18",
        borderRadius: 16,
        overflow: "hidden",
        position: "relative",
      }}
    >
      <Canvas
        camera={{ position: [0, 0.1, 1.6], fov: 26, near: 0.0001, far: 200 }}
        shadows
        gl={{
          antialias: true,
          logarithmicDepthBuffer: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.9,
        }}
        style={{ width: "100%", height: "100%" }}
      >
        <StudioScene />

        <Suspense fallback={null}>
          <GLBAvatar remoteAudioTrack={track} onAgentText={onAgentText} />
        </Suspense>
        <CameraController />
      </Canvas>

      {/* Status hint */}
      {!isActive && (
        <div
          style={{
            position: "absolute",
            bottom: 16,
            left: "50%",
            transform: "translateX(-50%)",
            padding: "6px 16px",
            background: "rgba(0,0,0,0.6)",
            borderRadius: 20,
            color: "#94A3B8",
            fontSize: 13,
            backdropFilter: "blur(8px)",
          }}
        >
          Start the call to activate lip sync
        </div>
      )}
    </div>
  );
}
