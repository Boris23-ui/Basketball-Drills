import {
  Activity,
  FlipHorizontal2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  CameraPreset,
  FormFeedbackSummary,
  STANCE_CONFIGS,
  StancePreset,
  TimingFeedback,
} from '../engine/biomechanics';
import { SoftBodyMode } from '../engine/softbody';
import { ViewportSettings } from './CourtViewport';

interface StudioHUDProps {
  settings: ViewportSettings;
  feedback: FormFeedbackSummary;
  repCount: number;
  livePhase: number;
  lastTiming: TimingFeedback | null;
  streak: number;
  sheetOpen: boolean;
  onToggleSheet: () => void;
  onCloseSheet: () => void;
  onTogglePlay: () => void;
  onCycleSpeed: () => void;
  onCameraChange: (preset: CameraPreset) => void;
  onStanceChange: (stance: StancePreset) => void;
  onSoftBodyChange: (mode: SoftBodyMode) => void;
  onToggleMocap: () => void;
  onToggleAudio: () => void;
  onToggleMirror: () => void;
  onSyncBeat: () => void;
  onScrubPhase: (phase: number) => void;
  onResetCamera: () => void;
}

const CAMERA_OPTIONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'portrait', label: 'Portrait' },
  { id: 'pocket', label: 'Hands' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
];

const STANCE_OPTIONS: StancePreset[] = ['pro', 'mid', 'high'];

const SOFTBODY_OPTIONS: Array<{ id: SoftBodyMode; label: string }> = [
  { id: 'natural', label: 'Natural' },
  { id: 'dynamic', label: 'Dynamic' },
  { id: 'off', label: 'Rigid' },
];

export function StudioHUD({
  settings,
  feedback,
  repCount,
  livePhase,
  lastTiming,
  streak,
  sheetOpen,
  onToggleSheet,
  onCloseSheet,
  onTogglePlay,
  onCycleSpeed,
  onCameraChange,
  onStanceChange,
  onSoftBodyChange,
  onToggleMocap,
  onToggleAudio,
  onToggleMirror,
  onSyncBeat,
  onScrubPhase,
  onResetCamera,
}: StudioHUDProps) {
  const timingToneClass =
    lastTiming?.grade === 'perfect'
      ? 'text-emerald-400'
      : lastTiming?.grade === 'good'
        ? 'text-sky-400'
        : 'text-amber-400';

  const postureToneClass =
    feedback.postureStatus === 'Optimal'
      ? 'text-emerald-400'
      : feedback.postureStatus === 'Moderate'
        ? 'text-amber-300'
        : 'text-orange-400';

  const speedLabel = settings.speed === 1 ? '1×' : settings.speed === 0.5 ? '0.5×' : '0.25×';

  return (
    <>
      {/* Compact Phone Safe-Area Top Bar (keeps >= 85% of viewport open for the 3D athlete) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-start justify-between gap-2 px-4 pt-3 sm:px-6 sm:pt-5">
        <div className="pointer-events-auto min-w-0 max-w-[300px] space-y-0.5 sm:max-w-md">
          <div className="flex items-baseline gap-2">
            <h1 className="font-display text-xl font-bold tracking-wide text-zinc-50 sm:text-2xl whitespace-nowrap">
              COURTFORM
            </h1>
            <span className="truncate text-[11px] font-medium text-zinc-400">
              BJD Studio · Between-the-Legs{settings.mirror ? ' · Mirror' : ''}
            </span>
          </div>

          {/* Glanceable unboxed metrics readable from court distance */}
          <div
            data-testid="live-metrics"
            className="flex items-center gap-2 text-[11px] text-zinc-400 font-mono-tabular whitespace-nowrap"
          >
            <span>
              Knee <strong className="font-medium text-zinc-100">{feedback.kneeAngleDeg}°</strong>
            </span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span>
              <strong className="font-medium text-zinc-100">{feedback.pocketHeightCm} cm</strong>
            </span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span className={postureToneClass}>{feedback.postureStatus}</span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span>
              Reps <strong className="font-medium text-zinc-100">{repCount}</strong>
            </span>
          </div>

          {/* Concise live hand-contact / beat-sync coaching feedback */}
          <p
            data-testid="coaching-feedback"
            className="truncate text-xs text-zinc-200 sm:whitespace-normal"
          >
            {lastTiming ? (
              <>
                <span className={`font-semibold ${timingToneClass}`}>{lastTiming.label}</span>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span>{lastTiming.cue}</span>
                {streak > 0 && (
                  <>
                    <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono-tabular text-zinc-100">Streak {streak}</span>
                  </>
                )}
              </>
            ) : (
              <>
                <span className="font-medium text-zinc-100">{feedback.handContactLabel}</span>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-zinc-300">{feedback.coachingCue}</span>
              </>
            )}
          </p>
        </div>

        {/* Single 44x44px Top-Right Quick Audio Button */}
        <button
          type="button"
          onClick={onToggleAudio}
          aria-pressed={settings.audioEnabled}
          aria-label={settings.audioEnabled ? 'Mute court audio' : 'Enable court audio'}
          className={`pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
            settings.audioEnabled
              ? 'border-orange-500/60 bg-orange-500/18 text-orange-200'
              : 'border-white/10 bg-[#10141d]/92 text-zinc-300 hover:text-white'
          }`}
        >
          {settings.audioEnabled ? (
            <Volume2 className="h-[18px] w-[18px]" />
          ) : (
            <VolumeX className="h-[18px] w-[18px]" />
          )}
        </button>
      </header>

      {/* Slide-Up Mobile Practice Options Bottom Sheet (no backdrop-blur over WebGL) */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-end"
          onClick={onCloseSheet}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Practice settings"
            data-testid="practice-sheet"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] rounded-t-3xl border-t border-white/12 bg-[#111621] px-5 pb-6 pt-3 shadow-2xl sm:mb-4 sm:rounded-3xl sm:border"
          >
            {/* Mobile Sheet Grab Handle */}
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20" aria-hidden="true" />

            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold tracking-wide text-zinc-50">
                Practice Controls
              </h2>
              <button
                type="button"
                onClick={onCloseSheet}
                aria-label="Close practice controls"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Frame-by-Frame Scrub Control */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="mobile-phase-scrubber" className="font-medium text-zinc-300">
                    Step Through Move
                  </label>
                  <span className="font-mono-tabular text-zinc-400">
                    {Math.round(livePhase * 100)}%
                  </span>
                </div>
                <input
                  id="mobile-phase-scrubber"
                  type="range"
                  min={0}
                  max={0.999}
                  step={0.005}
                  value={Number(livePhase.toFixed(3))}
                  onChange={(e) => onScrubPhase(parseFloat(e.target.value))}
                  className="studio-slider h-6 w-full"
                />
              </div>

              {/* Camera Angle Presets */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Camera Angle</span>
                <div
                  role="group"
                  aria-label="Camera angle"
                  className="grid grid-cols-4 gap-1.5"
                >
                  {CAMERA_OPTIONS.map((cam) => {
                    const active = settings.cameraPreset === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onCameraChange(cam.id)}
                        aria-pressed={active}
                        className={`flex h-11 items-center justify-center rounded-xl border text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                          active
                            ? 'border-orange-500/70 bg-orange-500/20 text-orange-100'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stance Depth Comparison */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Stance Depth</span>
                <div
                  role="group"
                  aria-label="Stance depth"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {STANCE_OPTIONS.map((id) => {
                    const active = settings.stance === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onStanceChange(id)}
                        aria-pressed={active}
                        className={`flex h-11 items-center justify-center rounded-xl border text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                          active
                            ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {STANCE_CONFIGS[id].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Soft-Body Physics Mode */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Soft-Body Physics</span>
                <div
                  role="group"
                  aria-label="Soft-body physics"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {SOFTBODY_OPTIONS.map((opt) => {
                    const active = settings.softBodyMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSoftBodyChange(opt.id)}
                        aria-pressed={active}
                        className={`flex h-11 items-center justify-center rounded-xl border text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                          active
                            ? 'border-orange-500/70 bg-orange-500/20 text-orange-100'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mirror Mode & Reset View */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onToggleMirror}
                  aria-pressed={settings.mirror}
                  className={`flex h-11 items-center justify-center gap-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                    settings.mirror
                      ? 'border-orange-500/70 bg-orange-500/20 text-orange-100'
                      : 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <FlipHorizontal2 className="h-4 w-4" />
                  <span>{settings.mirror ? 'Mirror On' : 'Mirror View'}</span>
                </button>

                <button
                  type="button"
                  onClick={onResetCamera}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Reset Angle</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Sleek Single-Row Phone Thumb Action Bar (h-16, 44px+ hitboxes, <= 15% mobile sticky cap) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center sm:bottom-4 sm:px-4">
        <nav
          aria-label="Practice thumb bar"
          data-testid="thumb-bar"
          className="pointer-events-auto flex h-16 w-full items-center gap-2 border-t border-white/10 bg-[#10141d]/96 px-3 sm:max-w-[460px] sm:rounded-2xl sm:border sm:shadow-2xl"
        >
          {/* 1. Play / Pause */}
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={settings.playing ? 'Pause drill' : 'Play drill'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/6 text-zinc-100 transition-colors active:scale-95 hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            {settings.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          {/* 2. One-Tap Speed Cycle (1x -> 0.5x -> 0.25x) */}
          <button
            type="button"
            onClick={onCycleSpeed}
            aria-label={`Playback speed ${speedLabel}, tap to change`}
            className="flex h-11 min-w-[48px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/6 px-2 text-xs font-semibold text-zinc-100 font-mono-tabular transition-colors active:scale-95 hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            {speedLabel}
          </button>

          {/* 3. Primary Thumb CTA: Sync Beat */}
          <button
            type="button"
            onClick={onSyncBeat}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 text-sm font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 whitespace-nowrap"
          >
            <Zap className="h-4 w-4 shrink-0" />
            <span>Sync Beat</span>
          </button>

          {/* 4. MoCap Quick Toggle */}
          <button
            type="button"
            onClick={onToggleMocap}
            aria-pressed={settings.showMocap}
            aria-label={settings.showMocap ? 'Hide motion capture overlay' : 'Show motion capture overlay'}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
              settings.showMocap
                ? 'border-orange-500/70 bg-orange-500/20 text-orange-200'
                : 'border-white/10 bg-white/6 text-zinc-200 hover:bg-white/12'
            }`}
          >
            <Activity className="h-[18px] w-[18px]" />
          </button>

          {/* 5. Slide-Up Options Sheet Trigger */}
          <button
            type="button"
            onClick={onToggleSheet}
            aria-expanded={sheetOpen}
            aria-label="Open practice controls"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
              sheetOpen
                ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                : 'border-white/10 bg-white/6 text-zinc-200 hover:bg-white/12'
            }`}
          >
            <SlidersHorizontal className="h-[18px] w-[18px]" />
          </button>
        </nav>
      </div>
    </>
  );
}
