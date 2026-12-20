/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GarageModal } from './components/GarageModal';
import { FinishModal, PauseModal } from './components/Modals';
import { PitStudioDrawer } from './components/PitStudioDrawer';
import { RaceHUD } from './components/RaceHUD';
import { CountdownOverlay } from './components/CountdownOverlay';
import { StoryCinematic } from './components/StoryCinematic';
import { SplashScreen } from './components/SplashScreen';
import { TitleScreen } from './components/TitleScreen';
import { LUXURY_CARS } from './game/carCatalog';
import { RacingEngine } from './game/RacingEngine';
import { type HudSnapshot, type RaceConfig, type TrackData } from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);

  const [config, setConfig] = useState<RaceConfig>({
    playerCarId: LUXURY_CARS[0].id,
    playerColorId: 'factory',
    circuitId: 'apex-gp',
    totalLaps: 3,
    theme: 'sunset',
  });
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [trackData, setTrackData] = useState<TrackData | null>(null);
  const [garageOpen, setGarageOpen] = useState(false);
  const [pitStudioOpen, setPitStudioOpen] = useState(false);
  const [storyActive, setStoryActive] = useState(false);

  // Splash studio Serika Game saat boot (?nosplash=1 untuk melewati)
  const skipSplash =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('nosplash') === '1';
  const [booted, setBooted] = useState(skipSplash);
  const [engineReady, setEngineReady] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let disposed = false;
    let engine: RacingEngine | null = null;

    // Tunda init engine sejenak supaya frame pertama splash ter-render mulus
    const bootTimer = window.setTimeout(() => {
      if (disposed) return;
      engine = new RacingEngine(
        el,
        (snapshot) => {
          setHud(snapshot);
        },
        (track) => {
          setTrackData(track);
        },
      );
      engineRef.current = engine;
      setTrackData(engine.track);
      setEngineReady(true);
      // Hook diagnostik (?debug=1) — untuk pengujian otomatis & debugging lapangan
      if (new URLSearchParams(window.location.search).get('debug') === '1') {
        (window as unknown as { __apex?: unknown }).__apex = engine;
      }

      // Support ?autostart=1, ?car=car-058, ?camera=cockpit for instant entry
      const params = new URLSearchParams(window.location.search);
      const urlCar = params.get('car');
      if (urlCar && LUXURY_CARS.some((c) => c.id === urlCar)) {
        setConfig((prev) => ({ ...prev, playerCarId: urlCar }));
        engine.setConfig({ playerCarId: urlCar });
      }
      const urlCamera = params.get('camera');
      if (urlCamera === 'cockpit' || urlCamera === 'chase_close' || urlCamera === 'chase_far' || urlCamera === 'hood') {
        engine.setCameraMode(urlCamera);
      }
      if (params.get('autostart') === '1') {
        engine.startRace(true);
      }
    }, 350);

    return () => {
      disposed = true;
      window.clearTimeout(bootTimer);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleChangeConfig = (partial: Partial<RaceConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.setConfig(partial);
      return next;
    });
  };

  const handleSelectCar = (carId: string) => {
    handleChangeConfig({ playerCarId: carId, playerColorId: 'factory' });
    engineRef.current?.revPreview(carId);
  };

  const handleRevCar = (carId?: string) => {
    engineRef.current?.revPreview(carId);
  };

  const handleStartRace = () => {
    setGarageOpen(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.startRace(false);
  };

  const handleStartStory = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setStoryActive(true);
  };

  const handleStoryFinish = () => {
    // Cerita selesai/dilewati → transisi mulus ke grid start (config aktif)
    setStoryActive(false);
    engineRef.current?.startRace(false);
  };

  const handleRestartRace = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.startRace(false);
  };

  const handleMainMenu = () => {
    engineRef.current?.goToTitle();
  };

  const handleTogglePause = () => {
    engineRef.current?.togglePause();
  };

  const handleToggleMute = () => {
    engineRef.current?.toggleMute();
  };

  const handleResetTrack = () => {
    engineRef.current?.resetPlayerOnTrack();
  };

  const handleCycleCamera = () => {
    engineRef.current?.cycleCamera();
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0d12]">
      {/* Isolated WebGL canvas host — never unmounted on HUD state updates */}
      <div ref={mountRef} className="fixed inset-0 z-0 h-full w-full" />

      {!booted && (
        <SplashScreen ready={engineReady} onComplete={() => setBooted(true)} />
      )}

      {storyActive && engineReady && engineRef.current && (
        <StoryCinematic
          engine={engineRef.current}
          canvasLayer={mountRef.current}
          onFinish={handleStoryFinish}
        />
      )}

      {booted && hud?.phase === 'title' && !storyActive && (
        <TitleScreen
          config={config}
          muted={hud.muted}
          onChangeConfig={handleChangeConfig}
          onStartRace={handleStartRace}
          onStartStory={handleStartStory}
          onToggleMute={handleToggleMute}
          onRevCar={handleRevCar}
          onOpenGarage={() => setGarageOpen(true)}
          onOpenPitStudio={() => setPitStudioOpen(true)}
        />
      )}

      {hud?.phase === 'title' && garageOpen && (
        <GarageModal
          selectedCarId={config.playerCarId}
          onSelectCar={handleSelectCar}
          onRevCar={handleRevCar}
          onClose={() => setGarageOpen(false)}
        />
      )}

      {hud && trackData && (hud.phase === 'countdown' || hud.phase === 'playing') && (
        <>
          <CountdownOverlay step={hud.countdownStep} />
        <RaceHUD
          hud={hud}
          track={trackData}
          onToggleMute={handleToggleMute}
          onTogglePause={handleTogglePause}
          onResetTrack={handleResetTrack}
          onCycleCamera={handleCycleCamera}
          onTouchInput={(p) => engineRef.current?.setTouchInput(p)}
        />
        </>
      )}

      {hud?.phase === 'paused' && (
        <PauseModal
          onResume={handleTogglePause}
          onRestart={handleRestartRace}
          onMainMenu={handleMainMenu}
        />
      )}

      {hud?.phase === 'finished' && (
        <FinishModal
          standings={hud.standings}
          playerRaceTimeMs={hud.raceTimeMs}
          playerBestLapMs={hud.bestLapMs}
          onRestart={handleRestartRace}
          onMainMenu={handleMainMenu}
        />
      )}

      {pitStudioOpen && (
        <PitStudioDrawer
          onClose={() => setPitStudioOpen(false)}
          onCaptureCarSnapshot={() => engineRef.current?.captureSnapshotDataUrl() ?? null}
        />
      )}
    </main>
  );
}
