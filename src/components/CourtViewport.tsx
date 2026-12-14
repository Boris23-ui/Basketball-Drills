import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraPreset,
  FormFeedbackSummary,
  IMPACT_PHASES,
  StancePreset,
  TimingFeedback,
  computeFormFeedback,
  computeResponsiveCameraPose,
  evaluateDribblePose,
  evaluateTimingTap,
} from '../engine/biomechanics';
import { createAthleteRig } from '../scene/athleteRig';
import { createCourtEnvironment } from '../scene/courtEnvironment';
import { CourtAudioEngine } from '../audio/courtAudio';
import { SoftBodyAthletePhysics, SoftBodyMode } from '../engine/softbody';

export interface ViewportSettings {
  playing: boolean;
  speed: number;
  tempoBpm: number;
  stance: StancePreset;
  cameraPreset: CameraPreset;
  softBodyMode: SoftBodyMode;
  showMocap: boolean;
  audioEnabled: boolean;
  mirror: boolean;
  manualPhase: number;
}

export interface LiveTelemetry {
  phase: number;
  feedback: FormFeedbackSummary;
  repCount: number;
}

export interface ViewportActions {
  triggerSyncBeat: () => TimingFeedback;
  setPhase: (phase: number) => void;
  resetCamera: () => void;
}

interface CourtViewportProps {
  settings: ViewportSettings;
  actionsRef: React.MutableRefObject<ViewportActions | null>;
  onTelemetry: (telemetry: LiveTelemetry) => void;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  portrait: { pos: [0.34, 1.24, 3.92], target: [0.0, 0.8, 0.04] },
  pocket: { pos: [0.16, 0.72, 2.34], target: [0.0, 0.58, 0.12] },
  side: { pos: [3.48, 1.18, 0.45], target: [0.0, 0.82, 0.04] },
  top: { pos: [0.22, 3.25, 2.25], target: [0.0, 0.52, 0.04] },
};

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function CourtViewport({ settings, actionsRef, onTelemetry }: CourtViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<ViewportSettings>(settings);
  const onTelemetryRef = useRef(onTelemetry);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Sync mutable props to refs without remounting WebGL
  settingsRef.current = settings;
  onTelemetryRef.current = onTelemetry;

  // Trigger camera transition when cameraPreset changes
  const cameraPresetRequestRef = useRef<{ preset: CameraPreset; version: number }>({
    preset: settings.cameraPreset,
    version: 0,
  });
  const prevPresetRef = useRef<CameraPreset>(settings.cameraPreset);
  if (prevPresetRef.current !== settings.cameraPreset) {
    prevPresetRef.current = settings.cameraPreset;
    cameraPresetRequestRef.current = {
      preset: settings.cameraPreset,
      version: cameraPresetRequestRef.current.version + 1,
    };
  }

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    const initAspect = initW / Math.max(1, initH);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Procedural Studio Environment reflections via RoomEnvironment (all devices)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const getResponsivePreset = (presetId: CameraPreset, aspect: number) => {
      const base = CAMERA_PRESETS[presetId];
      return computeResponsiveCameraPose(base.pos, base.target, aspect);
    };

    const camera = new THREE.PerspectiveCamera(38, initAspect, 0.1, 45);
    const initialCam = getResponsivePreset(settingsRef.current.cameraPreset, initAspect);
    camera.position.set(...initialCam.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialCam.target);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.65;
    controls.maxDistance = 7.4;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.update();

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const courtEnv = createCourtEnvironment(scene, maxAnisotropy, isSoftwareGl);
    const athleteRig = createAthleteRig(maxAnisotropy);
    scene.add(athleteRig.root);

    const audioEngine = new CourtAudioEngine();
    const softBodyPhysics = new SoftBodyAthletePhysics();

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Internal animation state (zero React state churn)
    let phase = 0.08;
    let repCount = 0;
    let elapsedSec = 0;
    let needsSoftBodyReset = false;
    let lastStance: StancePreset = settingsRef.current.stance;
    let lastMocap = settingsRef.current.showMocap;
    let lastAudio = settingsRef.current.audioEnabled;
    let lastCamVersion = cameraPresetRequestRef.current.version;
    let cameraTransitionActive = false;

    const desiredCamPos = new THREE.Vector3(...initialCam.pos);
    const desiredCamTarget = new THREE.Vector3(...initialCam.target);

    // Timing feedback ring pulse state
    let timingPulse = 0;
    let timingColorHex = 0xf97316;

    const onControlStart = () => {
      cameraTransitionActive = false;
    };
    controls.addEventListener('start', onControlStart);

    // Expose imperative actions to parent React shell
    actionsRef.current = {
      triggerSyncBeat: () => {
        const result = evaluateTimingTap(phase, settingsRef.current.tempoBpm);
        timingPulse = 1.0;
        timingColorHex =
          result.grade === 'perfect'
            ? 0x10b981
            : result.grade === 'good'
              ? 0x38bdf8
              : 0xf59e0b;
        audioEngine.playTimingCue(result.grade);
        return result;
      },
      setPhase: (nextPhase: number) => {
        phase = ((nextPhase % 1) + 1) % 1;
        needsSoftBodyReset = true;
      },
      resetCamera: () => {
        const preset = getResponsivePreset(settingsRef.current.cameraPreset, camera.aspect);
        desiredCamPos.set(...preset.pos);
        desiredCamTarget.set(...preset.target);
        cameraTransitionActive = true;
      },
    };

    // Context loss safety
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Reload to resume.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const nextAspect = w / Math.max(1, h);
      const crossedPortraitBoundary =
        (camera.aspect >= 0.85 && nextAspect < 0.85) ||
        (camera.aspect < 0.85 && nextAspect >= 0.85);
      camera.aspect = nextAspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (crossedPortraitBoundary) {
        const fitted = getResponsivePreset(settingsRef.current.cameraPreset, nextAspect);
        camera.position.set(...fitted.pos);
        controls.target.set(...fitted.target);
        desiredCamPos.set(...fitted.pos);
        desiredCamTarget.set(...fitted.target);
        controls.update();
      }
    };
    window.addEventListener('resize', handleResize);

    // Software WebGL loop pacing via WebGL2 fenceSync + 80ms breather
    let frameId = 0;
    let disposed = false;
    let lastTimeMs = performance.now();
    let lastHudPushMs = 0;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function crossedPhase(prev: number, next: number, target: number): boolean {
      if (next >= prev) {
        return prev < target && next >= target;
      }
      // Wrapped around 1.0 -> 0.0
      return prev < target || next >= target;
    }

    function tick() {
      if (disposed) return;

      const nowMs = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;

      const cfg = settingsRef.current;

      // Sync audio & mocap settings
      if (cfg.audioEnabled !== lastAudio) {
        lastAudio = cfg.audioEnabled;
        audioEngine.setEnabled(lastAudio);
      }
      if (cfg.showMocap !== lastMocap) {
        lastMocap = cfg.showMocap;
        athleteRig.setMocapVisible(lastMocap);
      }
      if (cfg.stance !== lastStance) {
        lastStance = cfg.stance;
        athleteRig.rebuildTrajectory(lastStance);
      }

      // Check camera preset transitions
      if (cameraPresetRequestRef.current.version !== lastCamVersion) {
        lastCamVersion = cameraPresetRequestRef.current.version;
        const preset = getResponsivePreset(cameraPresetRequestRef.current.preset, camera.aspect);
        desiredCamPos.set(...preset.pos);
        desiredCamTarget.set(...preset.target);
        cameraTransitionActive = true;
      }

      if (cameraTransitionActive) {
        const lambda = 7.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, lambda, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredCamTarget.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredCamTarget.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredCamTarget.z, lambda, dt);

        if (
          camera.position.distanceTo(desiredCamPos) < 0.01 &&
          controls.target.distanceTo(desiredCamTarget) < 0.01
        ) {
          camera.position.copy(desiredCamPos);
          controls.target.copy(desiredCamTarget);
          cameraTransitionActive = false;
        }
      }

      controls.update();

      // Advance dribble cycle (each full cycle = 2 beats: right->left + left->right)
      const prevPhase = phase;
      if (cfg.playing) {
        const cyclesPerSecond = (cfg.tempoBpm / 60) * 0.5 * cfg.speed;
        phase = (phase + dt * cyclesPerSecond) % 1;

        for (const impactPhase of IMPACT_PHASES) {
          if (crossedPhase(prevPhase, phase, impactPhase)) {
            repCount += 1;
            audioEngine.playBounce(cfg.stance === 'pro' ? 1.0 : cfg.stance === 'mid' ? 0.85 : 0.7);
          }
        }
      } else {
        phase = cfg.manualPhase;
      }

      // Decay user timing pulse smoothly
      if (timingPulse > 0) {
        timingPulse = Math.max(0, timingPulse - dt * 2.4);
      }

      // Evaluate kinematics, step soft-body tissue/hair/cloth physics, and update 3D scene
      elapsedSec += dt;
      const pose = evaluateDribblePose(phase, cfg.stance, cfg.tempoBpm);
      if (needsSoftBodyReset) {
        softBodyPhysics.reset(pose);
        needsSoftBodyReset = false;
      }
      const softBodySnap = softBodyPhysics.step(pose, dt, cfg.softBodyMode);
      athleteRig.updatePose(pose, softBodySnap, elapsedSec);
      courtEnv.updateGrounding(pose, timingPulse, timingColorHex);

      renderer.render(scene, camera);

      // Throttled HUD telemetry push (<= 7Hz)
      if (nowMs - lastHudPushMs > 140) {
        lastHudPushMs = nowMs;
        onTelemetryRef.current({
          phase,
          feedback: computeFormFeedback(pose, cfg.stance),
          repCount,
        });
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    // Start render loop
    if (isSoftwareGl) {
      // Draw first frame immediately, then pace via afterDraw
      const initialPose = evaluateDribblePose(phase, settingsRef.current.stance, settingsRef.current.tempoBpm);
      softBodyPhysics.reset(initialPose);
      const initialSoftBody = softBodyPhysics.step(
        initialPose,
        0.016,
        settingsRef.current.softBodyMode
      );
      athleteRig.setMocapVisible(settingsRef.current.showMocap);
      athleteRig.updatePose(initialPose, initialSoftBody, 0);
      courtEnv.updateGrounding(initialPose, 0, 0xf97316);
      renderer.render(scene, camera);
      onTelemetryRef.current({
        phase,
        feedback: computeFormFeedback(initialPose, settingsRef.current.stance),
        repCount,
      });
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      actionsRef.current = null;
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      athleteRig.dispose();
      courtEnv.dispose();
      audioEngine.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [actionsRef]);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0b0e14] p-6 text-center">
        <div className="max-w-md space-y-2 border border-white/10 bg-[#121620] p-6 rounded-xl">
          <h2 className="font-display text-2xl font-semibold tracking-wide text-zinc-100">
            3D Viewport Unavailable
          </h2>
          <p className="text-sm text-zinc-400">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="court-canvas-mount"
      className={`h-full w-full touch-none cursor-grab active:cursor-grabbing ${
        settings.mirror ? 'scale-x-[-1]' : ''
      }`}
      aria-label="Interactive 3D basketball between-the-legs dribble viewport"
    />
  );
}
