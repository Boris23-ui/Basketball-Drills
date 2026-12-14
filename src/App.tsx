import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraPreset,
  FormFeedbackSummary,
  StancePreset,
  TimingFeedback,
  computeFormFeedback,
  evaluateDribblePose,
} from './engine/biomechanics';
import { SoftBodyMode } from './engine/softbody';
import {
  CourtViewport,
  LiveTelemetry,
  ViewportActions,
  ViewportSettings,
} from './components/CourtViewport';
import { StudioHUD } from './components/StudioHUD';

const INITIAL_POSE = evaluateDribblePose(0.08, 'pro', 116);
const INITIAL_FEEDBACK: FormFeedbackSummary = computeFormFeedback(INITIAL_POSE, 'pro');
const SPEED_CYCLE = [1, 0.5, 0.25] as const;

export default function App() {
  const actionsRef = useRef<ViewportActions | null>(null);
  const timingClearRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<ViewportSettings>({
    playing: true,
    speed: 1,
    tempoBpm: 116,
    stance: 'pro',
    cameraPreset: 'portrait',
    softBodyMode: 'natural',
    showMocap: false,
    audioEnabled: false,
    mirror: false,
    manualPhase: 0.08,
  });

  const [sheetOpen, setSheetOpen] = useState(false);
  const [livePhase, setLivePhase] = useState(0.08);
  const [repCount, setRepCount] = useState(0);
  const [feedback, setFeedback] = useState<FormFeedbackSummary>(INITIAL_FEEDBACK);
  const [lastTiming, setLastTiming] = useState<TimingFeedback | null>(null);
  const [streak, setStreak] = useState(0);

  const handleTelemetry = useCallback((t: LiveTelemetry) => {
    setLivePhase(t.phase);
    setFeedback(t.feedback);
    setRepCount(t.repCount);
  }, []);

  const handleSyncBeat = useCallback(() => {
    const result = actionsRef.current?.triggerSyncBeat();
    if (!result) return;
    setLastTiming(result);
    setStreak((prev) =>
      result.grade === 'perfect' || result.grade === 'good' ? prev + 1 : 0
    );

    if (timingClearRef.current !== null) {
      window.clearTimeout(timingClearRef.current);
    }
    timingClearRef.current = window.setTimeout(() => {
      setLastTiming(null);
    }, 3200);
  }, []);

  const handleTogglePlay = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      playing: !prev.playing,
      manualPhase: livePhase,
    }));
  }, [livePhase]);

  const handleCycleSpeed = useCallback(() => {
    setSettings((prev) => {
      const idx = SPEED_CYCLE.indexOf(prev.speed as (typeof SPEED_CYCLE)[number]);
      const nextSpeed = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
      return { ...prev, speed: nextSpeed, playing: true };
    });
  }, []);

  const handleCameraChange = useCallback((cameraPreset: CameraPreset) => {
    setSettings((prev) => ({ ...prev, cameraPreset }));
  }, []);

  const handleStanceChange = useCallback((stance: StancePreset) => {
    setSettings((prev) => ({ ...prev, stance }));
    setLastTiming(null);
  }, []);

  const handleSoftBodyChange = useCallback((softBodyMode: SoftBodyMode) => {
    setSettings((prev) => ({ ...prev, softBodyMode }));
  }, []);

  const handleToggleMocap = useCallback(() => {
    setSettings((prev) => ({ ...prev, showMocap: !prev.showMocap }));
  }, []);

  const handleToggleAudio = useCallback(() => {
    setSettings((prev) => ({ ...prev, audioEnabled: !prev.audioEnabled }));
  }, []);

  const handleToggleMirror = useCallback(() => {
    setSettings((prev) => ({ ...prev, mirror: !prev.mirror }));
  }, []);

  const handleScrubPhase = useCallback((phase: number) => {
    setSettings((prev) => ({ ...prev, playing: false, manualPhase: phase }));
    setLivePhase(phase);
    actionsRef.current?.setPhase(phase);
  }, []);

  const handleResetCamera = useCallback(() => {
    actionsRef.current?.resetCamera();
    setSheetOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleSyncBeat();
      } else if (e.key === 'Escape') {
        setSheetOpen(false);
      } else if (e.key === 'm' || e.key === 'M') {
        setSettings((prev) => ({ ...prev, showMocap: !prev.showMocap }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (timingClearRef.current !== null) {
        window.clearTimeout(timingClearRef.current);
      }
    };
  }, [handleSyncBeat]);

  return (
    <main
      className="relative h-dvh w-screen overflow-hidden bg-[#0b0e14]"
      data-state={settings.playing ? 'playing' : 'paused'}
      data-mocap={settings.showMocap ? 'on' : 'off'}
      data-stance={settings.stance}
      data-softbody={settings.softBodyMode}
      data-mirror={settings.mirror ? 'on' : 'off'}
    >
      <CourtViewport
        settings={settings}
        actionsRef={actionsRef}
        onTelemetry={handleTelemetry}
      />

      <StudioHUD
        settings={settings}
        feedback={feedback}
        repCount={repCount}
        livePhase={livePhase}
        lastTiming={lastTiming}
        streak={streak}
        sheetOpen={sheetOpen}
        onToggleSheet={() => setSheetOpen((prev) => !prev)}
        onCloseSheet={() => setSheetOpen(false)}
        onTogglePlay={handleTogglePlay}
        onCycleSpeed={handleCycleSpeed}
        onCameraChange={handleCameraChange}
        onStanceChange={handleStanceChange}
        onSoftBodyChange={handleSoftBodyChange}
        onToggleMocap={handleToggleMocap}
        onToggleAudio={handleToggleAudio}
        onToggleMirror={handleToggleMirror}
        onSyncBeat={handleSyncBeat}
        onScrubPhase={handleScrubPhase}
        onResetCamera={handleResetCamera}
      />
    </main>
  );
}
