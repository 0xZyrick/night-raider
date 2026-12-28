// tslint:disable
/* eslint-disable */
import {
  Gamepad,
  Home,
  Info,
  Play,
  RotateCw,
  Settings as SettingsIcon,
  Trophy,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {TacticalMinimap} from './components/TacticalMinimap';
import {
  BUILDING_STYLES,
  BUILDING_THEME_ORDER,
  getBuildingStyle,
} from './components/VaultTextures';
import {
  THEME,
  TOTAL_CAMPAIGN_LEVELS,
  getConfig,
} from './constants';
import {Game} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import {
  FloatingStick,
  HoldButton,
  TapButton,
  createTouchState,
  useTouchMode,
  useTouchReset,
} from './TouchControls';
import {SettingsPanel} from './components/SettingsPanel';
import {useGamepad} from './gamepad';
import {
  getProgress,
  getSettings,
  keyLabel,
  matchesBinding,
  saveProgress,
  updateSettings,
} from './settings';
import type {
  BuilderTool,
  BuildingThemeId,
  CameraZoomMode,
  EndingCinematicState,
  MinimapLiveData,
  MissionSummary,
  PlayMode,
  TileKind,
  VaultBlueprint,
  VaultHudSnapshot,
} from './types';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  type GameState,
  MenuOverlay,
  formatTime,
  gameAudio,
  useAutoFocus,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
} from './utils/usePlayground';
import {
  CAMPAIGN_VAULTS,
  computeVaultChecksum,
  createStarterCustomVault,
  validateVaultBlueprint,
} from './vaultData';

import {RAID_SECONDS, ReplayMap, decodeVault, encodeVault, readStats, recordRaid, type TrailPoint} from './raid';

import {PotPanel, api} from './onchain';

const BUILDER_GROUPS: Array<{name: string; tools: Array<{id: BuilderTool; label: string; hint: string}>}> = [
  {name: 'Layout', tools: [
      {id: 'wall', label: 'Wall', hint: 'Blocks movement and sight.'},
      {id: 'floor', label: 'Erase', hint: 'Clears a tile.'},
      {id: 'start', label: 'Entrance', hint: 'Where the raider begins.'},
      {id: 'exit', label: 'Exit', hint: 'Where the raider escapes.'},
  ]},
  {name: 'Defences', tools: [
      {id: 'guard', label: 'Guard', hint: 'A patrolling guard.'},
      {id: 'laser_h', label: 'Laser ↔', hint: 'A horizontal laser.'},
      {id: 'laser_v', label: 'Laser ↕', hint: 'A vertical laser.'},
      {id: 'tripwire_h', label: 'Tripwire', hint: 'Raises the alarm when crossed.'},
  ]},
  {name: 'Pickups', tools: [
      {id: 'loot', label: 'Loot', hint: 'Treasure to steal.'},
      {id: 'ammo', label: 'Ammo', hint: 'Ammunition for the raider.'},
  ]},
];

const INITIAL_HUD: VaultHudSnapshot = {
  lootCollected: 0,
  lootTotal: 3,
  ammo: getConfig('startingAmmo'),
  maxAmmo: getConfig('maxAmmo'),
  guardsDown: 0,
  guardsTotal: 4,
  exposedAim: false,
  dashReadyRatio: 1,
  alertLevel: 0,
  alarmActive: false,
  sneaking: false,
  dashing: false,
  elapsedSec: 0,
  raidersBlocked: 0,
  raidersEscaped: 0,
  raidersTotal: 0,
  raiderTrialDone: false,
  objectiveLabel: 'STEAL LOOT 0/3',
  lastEventText: '',
  lastEventTone: 'info',
  lastEventSeq: 0,
};

const INITIAL_MINIMAP: MinimapLiveData = {
  playerX: 0,
  playerZ: 0,
  playerRotY: 0,
  playerActive: true,
  lootCollected: [],
  ammoCollected: [],
  lasersActive: {},
  guards: [],
  raiders: [],
  witnessPair: null,
  allLootCollected: false,
};

export default function App() {
  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const minimapDataRef = useRef<MinimapLiveData>(INITIAL_MINIMAP);
  const showTouchControls = useTouchMode(touchRef);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = Math.min(Math.max(1, initialLevel), TOTAL_CAMPAIGN_LEVELS);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);
  // Last HUD snapshot pushed by Game — used to skip identical renders.
  const lastHudSnapshotRef = useRef<VaultHudSnapshot | null>(null);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
    lives: getConfig('startingLives'),
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  // Separate overlay & camera states (never change gameState.status for Game Menu / How To Play)
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [confirmQuitOpen, setConfirmQuitOpen] = useState(false);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [cameraZoomMode, setCameraZoomMode] = useState<CameraZoomMode>('close');
  const initialSettings = useMemo(() => getSettings(), []);
  const [sfxMuted, setSfxMuted] = useState(initialSettings.sfxMuted);
  const [musicMuted, setMusicMuted] = useState(initialSettings.musicMuted);
  const [assistOn, setAssistOn] = useState(initialSettings.assistOn);
  // Bumped by the Settings screen so binding-dependent UI text re-renders.
  const [bindingsVersion, setBindingsVersion] = useState(0);
  const [gameKey, setGameKey] = useState(0);

  // Progression, Mission Debrief & Vault Builder state
  const initialProgress = useMemo(() => getProgress(), []);
  const [selectedStage, setSelectedStage] = useState<number>(startLevel);
  const [completedStages, setCompletedStages] = useState<number[]>(
    initialProgress.completedStages,
  );
  const [missionSummary, setMissionSummary] = useState<MissionSummary | null>(null);
  const [endingCinematic, setEndingCinematic] =
    useState<EndingCinematicState | null>(null);
  const skipCinematicRef = useRef(false);
  const [playMode, setPlayMode] = useState<PlayMode>('campaign');
  const [customVault, setCustomVault] = useState<VaultBlueprint>(() =>
    createStarterCustomVault(),
  );
  const [customVerifiedChecksum, setCustomVerifiedChecksum] = useState<string | null>(
    null,
  );
  const [raidVault, setRaidVault] = useState<VaultBlueprint | null>(() => decodeVault(window.location.hash));
  const [raidCode, setRaidCode] = useState(() => (decodeVault(window.location.hash) ? window.location.hash : ''));
  const [shareText, setShareText] = useState('');
  const [raidWon, setRaidWon] = useState(false);
  const [timeLeft, setTimeLeft] = useState(RAID_SECONDS);
  const elapsedRef = useRef(0);
  const [potOpen, setPotOpen] = useState(false);
  const paidRef = useRef(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [raidPot, setRaidPot] = useState('');
  const [scout, setScout] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const trailRef = useRef<TrailPoint[]>([]);
  const [builderTool, setBuilderTool] = useState<BuilderTool>('laser_h');
  const [practiceCoins, setPracticeCoins] = useState(initialProgress.practiceCoins);
  const [raidersStoppedTotal, setRaidersStoppedTotal] = useState(
    initialProgress.raidersStoppedTotal,
  );
  const [hud, setHud] = useState<VaultHudSnapshot>(INITIAL_HUD);
  const [toast, setToast] = useState<{
    text: string;
    tone: VaultHudSnapshot['lastEventTone'];
  } | null>(null);
  const lastToastSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const transitionTimerRef = useRef<number | null>(null);

  const startButtonRef = useAutoFocus<HTMLButtonElement>(
    gameState.status === 'START' && !autoStartPending && !isHowToPlayOpen,
  );

  // Inject distinctive noir typography
  useEffect(() => {
    const id = 'night-raid-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=JetBrains+Mono:wght@600;700&family=Oswald:wght@600;700&family=Orbitron:wght@800;900&display=swap';
    document.head.appendChild(link);
  }, []);

  useTouchReset(
    touchRef,
    `${gameState.status}-${playMode}`,
    showTouchControls,
    isGameMenuOpen || isHowToPlayOpen,
  );

  // Mirror overlay flags so stable event handlers can read current values.
  const isGameMenuOpenRef = useRef(false);
  const isHowToPlayOpenRef = useRef(false);
  const isSettingsOpenRef = useRef(false);
  const isMapExpandedRef = useRef(false);
  const confirmQuitOpenRef = useRef(false);
  const playModeRef = useRef<PlayMode>(playMode);
  useEffect(() => {
    isGameMenuOpenRef.current = isGameMenuOpen;
  }, [isGameMenuOpen]);
  useEffect(() => {
    isHowToPlayOpenRef.current = isHowToPlayOpen;
  }, [isHowToPlayOpen]);
  useEffect(() => {
    isSettingsOpenRef.current = isSettingsOpen;
  }, [isSettingsOpen]);
  useEffect(() => {
    isMapExpandedRef.current = isMapExpanded;
  }, [isMapExpanded]);
  useEffect(() => {
    confirmQuitOpenRef.current = confirmQuitOpen;
  }, [confirmQuitOpen]);
  useEffect(() => {
    playModeRef.current = playMode;
  }, [playMode]);

  // Clear held keyboard/gamepad/touch state whenever an overlay opens, so
  // nothing keeps driving the operative underneath a menu.
  useEffect(() => {
    if (isGameMenuOpen || isHowToPlayOpen || isSettingsOpen) {
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
    }
  }, [isGameMenuOpen, isHowToPlayOpen, isSettingsOpen]);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
  }, []);

  // Persist settings + meta progress so they survive reloads.
  useEffect(() => {
    updateSettings({sfxMuted, musicMuted, assistOn});
  }, [sfxMuted, musicMuted, assistOn]);
  useEffect(() => {
    gameAudio.setMuted(sfxMuted);
  }, [sfxMuted]);
  useEffect(() => {
    saveProgress({completedStages, practiceCoins, raidersStoppedTotal});
  }, [completedStages, practiceCoins, raidersStoppedTotal]);
  // While the Settings screen owns the store, sync its result back into state
  // when it closes (audio/assist toggles moved there from the pause menu).
  useEffect(() => {
    if (isSettingsOpen) return;
    const stored = getSettings();
    setSfxMuted(stored.sfxMuted);
    setMusicMuted(stored.musicMuted);
    setAssistOn(stored.assistOn);
  }, [isSettingsOpen]);

  // Mouse wheel toggles Close/Wide camera during runs (desktop convenience).
  const lastWheelToggleRef = useRef(0);
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const inModal = (e.target as Element | null)?.closest?.(
        '[data-playground-modal="true"], [data-overlay-container], dialog, [role="dialog"]',
      );
      if (inModal) return;
      if (gameStateRef.current.status !== 'PLAYING') return;
      if (
        isGameMenuOpenRef.current ||
        isHowToPlayOpenRef.current ||
        isSettingsOpenRef.current
      ) {
        return;
      }
      const mode = playModeRef.current;
      if (mode !== 'campaign' && mode !== 'builder_verify') return;
      const now = Date.now();
      if (now - lastWheelToggleRef.current < 350) return;
      if (Math.abs(e.deltaY) < 8) return;
      lastWheelToggleRef.current = now;
      setCameraZoomMode((m) => (m === 'close' ? 'wide' : 'close'));
    };
    window.addEventListener('wheel', onWheel, {passive: true});
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    };
  }, []);

  const showToast = useCallback(
    (text: string, tone: VaultHudSnapshot['lastEventTone'] = 'info') => {
      if (!text) return;
      setToast({text, tone});
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 2400);
    },
    [],
  );

  useEffect(() => {
    const canHandleBackKey = ['PLAYING', 'PAUSED'].includes(gameState.status);
    (window as unknown as Record<string, unknown>).canHandleBackKey =
      canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status]);

  // UI hotkeys: pause/menu, map, camera — all rebindable via Settings.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (
        e.isComposing ||
        el?.isContentEditable ||
        el?.closest?.('input, textarea, select')
      ) {
        return;
      }
      if (
        endingCinematic?.active &&
        (e.key === ' ' ||
          e.code === 'Space' ||
          e.key === 'Enter' ||
          matchesBinding(e, 'menu') ||
          e.code === 'Escape')
      ) {
        if (endingCinematic.progress >= 0.18) {
          skipCinematicRef.current = true;
        }
        return;
      }
      if (confirmQuitOpenRef.current) {
        if (matchesBinding(e, 'menu') || e.code === 'Escape') {
          setConfirmQuitOpen(false);
        }
        return;
      }
      if (
        matchesBinding(e, 'menu') ||
        e.code === 'Escape' ||
        e.code === 'KeyP'
      ) {
        if (isHowToPlayOpenRef.current) {
          setIsHowToPlayOpen(false);
          return;
        }
        if (isSettingsOpenRef.current) {
          setIsSettingsOpen(false);
          return;
        }
        if (isMapExpandedRef.current) {
          setIsMapExpanded(false);
          return;
        }
        if (gameStateRef.current.status === 'PLAYING') {
          setIsGameMenuOpen((open) => !open);
        }
      } else if (
        matchesBinding(e, 'map') &&
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current
      ) {
        setIsMapExpanded((v) => !v);
      } else if (
        matchesBinding(e, 'camera') &&
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current
      ) {
        setCameraZoomMode((mode) => (mode === 'close' ? 'wide' : 'close'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [endingCinematic]);

  // --- Run Control ---
  const startRun = useCallback(
    (level: number, score: number, mode: PlayMode = 'campaign') => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      const clampedLevel = Math.min(Math.max(1, level), TOTAL_CAMPAIGN_LEVELS);
      levelStartScoreRef.current = score;
      prevLevelRef.current = clampedLevel;
      runWonRef.current = false;
      elapsedRef.current = 0;
      trailRef.current = [];
      setRaidWon(false);
      setTimeLeft(RAID_SECONDS);
      setScout(mode === 'raid' ? 5 : 0);
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      setMissionSummary(null);
      setEndingCinematic(null);
      skipCinematicRef.current = false;
      setIsMapExpanded(false);
      setPlayMode(mode);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsSettingsOpen(false);
      setConfirmQuitOpen(false);
      lastHudSnapshotRef.current = null;
      setHud(INITIAL_HUD);
      setGameState({
        status: 'PLAYING',
        level: clampedLevel,
        score,
        lives: getConfig('startingLives'),
      });
      setGameKey((k) => k + 1);

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk],
  );

  const initGame = useCallback(() => {
    gameAudio.playConfirmSelect();
    if (persistenceEnabled && !runWonRef.current) {
      startRun(
        gameStateRef.current.status === 'START'
          ? selectedStage
          : gameStateRef.current.level,
        levelStartScoreRef.current,
        'campaign',
      );
    } else {
      startRun(selectedStage || 1, 0, 'campaign');
    }
  }, [startRun, persistenceEnabled, selectedStage]);

  const resetGame = useCallback(() => {
    gameAudio.playConfirmSelect();
    setSelectedStage(1);
    startRun(1, 0, 'campaign');
  }, [startRun]);

  const openBuilder = useCallback(() => {
    gameAudio.playConfirmSelect();
    startRun(gameStateRef.current.level, gameStateRef.current.score, 'builder_edit');
    showToast('Tap tiles to build your 17×15 vault', 'info');
  }, [showToast, startRun]);

  // --- Playground SDK Lifecycle ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is present in URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  const activeBlueprint = useMemo(() => {
    if (playMode === 'raid' && raidVault) return raidVault;
    if (playMode === 'campaign') {
      const idx = Math.min(
        Math.max(0, (gameState.level || 1) - 1),
        CAMPAIGN_VAULTS.length - 1,
      );
      return CAMPAIGN_VAULTS[idx];
    }
    return customVault;
  }, [playMode, gameState.level, customVault]);

  const builderValidation = useMemo(
    () => validateVaultBlueprint(customVault),
    [customVault],
  );
  const isCustomVerified =
    customVerifiedChecksum !== null &&
    customVerifiedChecksum === customVault.checksum &&
    builderValidation.valid;

  const handleChangeBuildingTheme = useCallback(
    (themeId: BuildingThemeId) => {
      gameAudio.playCrispClick();
      const style = getBuildingStyle(themeId);
      setCustomVault((prev) => ({
        ...prev,
        buildingTheme: themeId,
        buildingLabel: style.label,
      }));
      showToast(`Building style: ${style.label}`, 'info');
    },
    [showToast],
  );

  const handleBuilderTileClick = useCallback(
    (col: number, row: number) => {
      if (playMode !== 'builder_edit') return;
      gameAudio.playCrispClick();
      setCustomVault((prev) => {
        const nextTiles: TileKind[] = [...prev.tiles];
        const idx = row * prev.cols + col;

        if (builderTool === 'start') {
          for (let i = 0; i < nextTiles.length; i++) {
            if (nextTiles[i] === 'start') nextTiles[i] = 'floor';
          }
          nextTiles[idx] = 'start';
        } else if (builderTool === 'exit') {
          for (let i = 0; i < nextTiles.length; i++) {
            if (nextTiles[i] === 'exit') nextTiles[i] = 'floor';
          }
          nextTiles[idx] = 'exit';
        } else {
          if (nextTiles[idx] === 'start' || nextTiles[idx] === 'exit') {
            return prev;
          }
          nextTiles[idx] = nextTiles[idx] === builderTool ? 'floor' : builderTool;
        }

        const checksum = computeVaultChecksum(nextTiles, prev.cols, prev.rows);
        return {
          ...prev,
          tiles: nextTiles,
          guards: [],
          checksum,
        };
      });
    },
    [playMode, builderTool],
  );

  // Drag-paint variant of the builder click: SET the tool instead of toggling.
  const handleBuilderTilePaint = useCallback(
    (col: number, row: number) => {
      if (playMode !== 'builder_edit') return;
      setCustomVault((prev) => {
        const idx = row * prev.cols + col;
        if (
          idx < 0 ||
          idx >= prev.tiles.length ||
          col <= 0 ||
          col >= prev.cols - 1 ||
          row <= 0 ||
          row >= prev.rows - 1
        ) {
          return prev;
        }
        const nextTiles: TileKind[] = [...prev.tiles];
        if (builderTool === 'start' || builderTool === 'exit') {
          if (nextTiles[idx] === builderTool) return prev;
          for (let i = 0; i < nextTiles.length; i++) {
            if (nextTiles[i] === builderTool) nextTiles[i] = 'floor';
          }
          nextTiles[idx] = builderTool;
        } else {
          if (
            nextTiles[idx] === builderTool ||
            nextTiles[idx] === 'start' ||
            nextTiles[idx] === 'exit'
          ) {
            return prev;
          }
          nextTiles[idx] = builderTool;
        }
        const checksum = computeVaultChecksum(nextTiles, prev.cols, prev.rows);
        return {
          ...prev,
          tiles: nextTiles,
          guards: [],
          checksum,
        };
      });
    },
    [playMode, builderTool],
  );

  const handleStartVerifyRun = useCallback(() => {
    if (!builderValidation.valid) {
      gameAudio.playErrorBuzz();
      showToast(builderValidation.reason, 'danger');
      return;
    }
    gameAudio.playConfirmSelect();
    startRun(gameStateRef.current.level, gameStateRef.current.score, 'builder_verify');
    showToast('Beat your own vault to verify it!', 'info');
  }, [builderValidation, showToast, startRun]);

  const handleCustomVaultVerified = useCallback(() => {
    setCustomVerifiedChecksum(customVault.checksum);
    setPracticeCoins((c) => c + 80);
    setGameState((prev) => ({...prev, score: prev.score + 250}));
    showToast(`Verified #${customVault.checksum}! +80 coins`, 'emerald');
    transitionTimerRef.current = window.setTimeout(() => {
      setPlayMode('builder_edit');
      setGameKey((k) => k + 1);
      transitionTimerRef.current = null;
    }, 1100);
  }, [customVault.checksum, showToast]);

  const handleLaunchRaiderTrial = useCallback(() => {
    if (!isCustomVerified) {
      gameAudio.playErrorBuzz();
      showToast('Beat your own vault first to verify!', 'danger');
      return;
    }
    gameAudio.playConfirmSelect();
    lastHudSnapshotRef.current = null;
    setHud(INITIAL_HUD);
    setPlayMode('raider_trial');
    setGameKey((k) => k + 1);
    showToast('3 AI Raiders infiltrating your vault!', 'info');
  }, [isCustomVerified, showToast]);

  // Skip redundant HUD pushes (identical snapshots) to avoid wasted renders.
  const handleHudUpdate = useCallback(
    (snapshot: VaultHudSnapshot) => {
      const prev = lastHudSnapshotRef.current;
      if (prev) {
        let identical = true;
        for (const key of Object.keys(snapshot) as Array<keyof VaultHudSnapshot>) {
          if (prev[key] !== snapshot[key]) {
            identical = false;
            break;
          }
        }
        if (identical) return;
      }
      lastHudSnapshotRef.current = snapshot;
      setHud(snapshot);
      if (snapshot.lastEventSeq > lastToastSeqRef.current && snapshot.lastEventText) {
        lastToastSeqRef.current = snapshot.lastEventSeq;
        showToast(snapshot.lastEventText, snapshot.lastEventTone);
      }
    },
    [showToast],
  );

  const handlePracticeCoinsEarned = useCallback((amount: number, reason: string) => {
    setPracticeCoins((c) => c + amount);
    if (reason.toLowerCase().includes('raider')) {
      setRaidersStoppedTotal((n) => n + 1);
    }
  }, []);

  const handleMissionComplete = useCallback(
    (summary: MissionSummary, isFinalVictory: boolean) => {
      setMissionSummary(summary);
      if (playMode === 'raid' && raidVault) {
        recordRaid(raidVault, true, Math.round(elapsedRef.current));
        setRaidWon(true);
        setGameState((prev) => ({...prev, status: 'GAME_OVER'}));
        return;
      }
      setCompletedStages((prev) =>
        prev.includes(summary.levelNumber) ? prev : [...prev, summary.levelNumber],
      );
      if (isFinalVictory) {
        setGameState((prev) => ({
          ...prev,
          score: prev.score + 500,
          status: 'VICTORY',
        }));
      } else {
        setGameState((prev) => ({
          ...prev,
          score: prev.score + 350,
          status: 'LEVEL_COMPLETE',
        }));
      }
    },
    [playMode, raidVault],
  );

  const handleBusted = useCallback((summary: MissionSummary) => {
    setMissionSummary(summary);
    if (playMode === 'raid' && raidVault) recordRaid(raidVault, false, Math.round(elapsedRef.current));
    setGameState((prev) => ({
      ...prev,
      lives: 0,
      status: 'GAME_OVER',
    }));
  }, [playMode, raidVault]);

  const handleNextVault = useCallback(() => {
    gameAudio.playConfirmSelect();
    const nextLevel = Math.min(
      (gameStateRef.current.level || 1) + 1,
      TOTAL_CAMPAIGN_LEVELS,
    );
    setSelectedStage(nextLevel);
    startRun(nextLevel, gameStateRef.current.score, 'campaign');
  }, [startRun]);

  const handleTryLevelAgain = useCallback(() => {
    if (paidRef.current) return; // each paid raid needs a new fee
    gameAudio.playConfirmSelect();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    startRun(
      gameStateRef.current.level,
      levelStartScoreRef.current,
      playMode,
    );
  }, [playMode, startRun]);

  const handleQuitToMenu = useCallback(() => {
    gameAudio.playCrispClick();
    setConfirmQuitOpen(false);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsSettingsOpen(false);
    setIsMapExpanded(false);
    paidRef.current = false;
    setPlayMode('campaign');
    setGameState((prev) => ({
      ...prev,
      status: 'START',
    }));
  }, []);

  // 5-second look from above before a raid.
  useEffect(() => {
    if (!scout || gameState.status !== 'PLAYING' || isGameMenuOpen || isHowToPlayOpen) return;
    const id = window.setTimeout(() => setScout(scout - 1), 1000);
    return () => window.clearTimeout(id);
  }, [scout, gameState.status, isGameMenuOpen, isHowToPlayOpen]);

  // 90-second clock for shared raids; it stops while paused.
  useEffect(() => {
    if (scout > 0 || playMode !== 'raid' || gameState.status !== 'PLAYING' || isGameMenuOpen || isHowToPlayOpen || endingCinematic?.active) return;
    const id = window.setInterval(() => {
      elapsedRef.current += 0.25;
      const left = Math.max(0, Math.ceil(RAID_SECONDS - elapsedRef.current));
      setTimeLeft(left);
      if (left === 0 && raidVault) {
        recordRaid(raidVault, false, RAID_SECONDS);
        setGameState((prev) => ({...prev, lives: 0, status: 'GAME_OVER'}));
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [playMode, gameState.status, isGameMenuOpen, isHowToPlayOpen, endingCinematic, raidVault, scout]);

  useEffect(() => {
    if (gameState.status !== 'GAME_OVER') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyR') handleTryLevelAgain();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameState.status, handleTryLevelAgain]);

  // Report a paid raid once: on the result screen, or as a loss if abandoned.
  useEffect(() => {
    const token = tokenRef.current;
    if (!token || (gameState.status !== 'GAME_OVER' && gameState.status !== 'START')) return;
    tokenRef.current = null;
    api<{won: boolean}>('/api/result', {token, won: gameState.status === 'GAME_OVER' && raidWon}).then(
      (r) => showToast(r.won ? 'Pot paid to your wallet' : 'Fee paid to the builder', 'emerald'),
      (e) => showToast(`Not settled: ${e.message}. Refund after the time limit.`, 'danger'),
    );
  }, [gameState.status, raidWon, showToast]);

  const startPaidRaid = (code: string, token: string, pot: string) => {
    setRaidPot(pot);
    setPracticeOpen(false);
    const v = decodeVault(code);
    if (!v) return;
    paidRef.current = true;
    tokenRef.current = token;
    setRaidVault(v);
    setPotOpen(false);
    startRun(1, 0, 'raid');
  };

  const startRaid = () => {
    paidRef.current = false;
    setRaidPot('');
    const v = decodeVault(raidCode);
    if (!v) {
      showToast('That vault code is not valid.', 'danger');
      return;
    }
    setRaidVault(v);
    startRun(1, 0, 'raid');
  };

  const shareVault = () => {
    const link = `${window.location.href.split('#')[0]}#v=${encodeVault(customVault)}`;
    setShareText(link);
    navigator.clipboard?.writeText(link).then(() => showToast('Vault link copied', 'emerald'), () => {});
  };

  const isMusicPlaying =
    ['PLAYING', 'PAUSED'].includes(gameState.status) && !isGameMenuOpen;

  const isCinematicActive = Boolean(endingCinematic?.active);
  const isStealthControlActive =
    showTouchControls &&
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isCinematicActive &&
    (playMode !== 'builder_edit' && playMode !== 'raider_trial');

  // Gamepad support (desktop-first): stick moves, buttons act, Start pauses.
  const gamepadActive =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isSettingsOpen &&
    !isCinematicActive &&
    (playMode !== 'builder_edit' && playMode !== 'raider_trial');
  const gamepadUiActive =
    ['PLAYING', 'PAUSED'].includes(gameState.status) &&
    !isHowToPlayOpen &&
    !isSettingsOpen;
  useGamepad({
    inputRef: sharedInputRef,
    active: gamepadActive,
    uiActive: gamepadUiActive,
    callbacks: {
      onMenuToggle: () => {
        setIsGameMenuOpen((open) =>
          gameStateRef.current.status === 'PLAYING' && !confirmQuitOpenRef.current
            ? !open
            : open,
        );
      },
      onMapToggle: () => {
        if (
          gameStateRef.current.status === 'PLAYING' &&
          !isGameMenuOpenRef.current
        ) {
          setIsMapExpanded((v) => !v);
        }
      },
      onCameraToggle: () => {
        if (
          gameStateRef.current.status === 'PLAYING' &&
          !isGameMenuOpenRef.current
        ) {
          setCameraZoomMode((m) => (m === 'close' ? 'wide' : 'close'));
        }
      },
      onSkip: () => {
        skipCinematicRef.current = true;
      },
      onConnectChange: (connected) => {
        showToast(
          connected
            ? 'Gamepad connected — stick move, A dash, X fire'
            : 'Gamepad disconnected',
          'info',
        );
      },
    },
  });

  const dashPct = Math.round(hud.dashReadyRatio * 100);
  // Read once per render; Settings screen bumps bindingsVersion to refresh.
  const bindings = useMemo(() => getSettings().bindings, [bindingsVersion]);
  const showOverlayHud =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isCinematicActive;

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex flex-col bg-[#070b14] text-slate-100 select-none"
      style={{fontFamily: THEME.fontBody}}>
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={musicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {gameState.status === 'PLAYING' && !isCinematicActive && playMode !== 'builder_edit' && playMode !== 'raider_trial' && (
        <header className="absolute inset-x-0 top-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-2 bg-gradient-to-b from-black/80 to-transparent z-30 drop-shadow-lg" style={{fontFamily: THEME.fontDisplay}}>
          <span className="justify-self-start text-xl sm:text-2xl font-bold uppercase text-amber-300">
            {playMode === 'raid' && raidPot ? `Pot $${raidPot}` : playMode === 'raid' ? 'Raid' : playMode === 'builder_verify' ? 'Test run' : `Practice ${gameState.level}/${TOTAL_CAMPAIGN_LEVELS}`}
          </span>
          <span className={`text-4xl font-black tabular-nums ${playMode === 'raid' && timeLeft <= 15 ? 'text-rose-400' : 'text-white'}`} style={{fontFamily: "'Orbitron', sans-serif"}}>
            {playMode === 'raid' ? `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}` : formatTime(hud.elapsedSec)}
          </span>
          <button type="button" data-testid="menu-button" onClick={() => { gameAudio.playCrispClick(); setIsGameMenuOpen(true); }}
            className="justify-self-end min-h-[44px] px-4 rounded-md border-2 border-white/40 text-lg font-bold uppercase">Menu</button>
        </header>
      )}

      {/* Compact AAA Tactical Top HUD Header (zero overflow at 360px, Menu reserved top-right) */}
      {gameState.status === 'PLAYING' && !isCinematicActive && (playMode === 'builder_edit' || playMode === 'raider_trial') && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-[#090f1d]/95 border-b border-slate-700/80 z-30 shrink-0 shadow-md">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {/* Threat status: CALM → SUSPICIOUS → ALARM (was computed but never shown) */}
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] sm:text-xs font-bold whitespace-nowrap ${
                hud.alarmActive
                  ? 'bg-rose-950 border-rose-400 text-rose-300 animate-pulse'
                  : hud.alertLevel > 0
                    ? 'bg-amber-950 border-amber-400/70 text-amber-300'
                    : 'bg-slate-900 border-slate-600 text-slate-400'
              }`}
              style={{fontFamily: THEME.fontMono}}>
              {hud.alarmActive ? 'ALARM' : hud.alertLevel > 0 ? 'SUSPICIOUS' : 'CALM'}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] sm:text-xs font-bold whitespace-nowrap ${getBuildingStyle(activeBlueprint.buildingTheme).badgeClass}`}
              style={{fontFamily: THEME.fontMono}}>
              {playMode === 'campaign'
                ? `${getBuildingStyle(activeBlueprint.buildingTheme).shortLabel.toUpperCase()} ${gameState.level}/${TOTAL_CAMPAIGN_LEVELS}`
                : playMode === 'builder_edit'
                  ? `BUILD · ${getBuildingStyle(activeBlueprint.buildingTheme).shortLabel.toUpperCase()}`
                  : playMode === 'builder_verify'
                    ? `VERIFY · ${getBuildingStyle(activeBlueprint.buildingTheme).shortLabel.toUpperCase()}`
                    : playMode === 'raid'
                      ? `RAID · ${timeLeft}s`
                      : 'RAIDERS'}
            </span>
            <span
              className="px-1.5 py-0.5 rounded bg-slate-900 border border-amber-500/40 text-[10px] sm:text-xs font-bold whitespace-nowrap text-amber-300"
              style={{fontFamily: THEME.fontMono}}>
              {gameState.score}
              <span className="max-[420px]:hidden"> PTS</span>
            </span>
            <span
              className="px-1.5 py-0.5 rounded bg-slate-900 border border-yellow-500/30 text-[10px] sm:text-xs font-bold whitespace-nowrap text-yellow-300"
              style={{fontFamily: THEME.fontMono}}>
              ${practiceCoins}
            </span>
            {(playMode !== 'builder_edit' && playMode !== 'raider_trial') && (
              <>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[10px] sm:text-xs font-bold whitespace-nowrap ${
                    hud.lootCollected >= hud.lootTotal
                      ? 'bg-emerald-950 border-emerald-400/70 text-emerald-300'
                      : 'bg-slate-900 border-amber-400/40 text-amber-200'
                  }`}
                  style={{fontFamily: THEME.fontMono}}>
                  {hud.objectiveLabel}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-cyan-500/30 text-[10px] sm:text-xs font-bold whitespace-nowrap text-cyan-200"
                  style={{fontFamily: THEME.fontMono}}>
                  GUARDS {hud.guardsTotal - hud.guardsDown}/{hud.guardsTotal}
                </span>
                {hud.sneaking && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-400/60 text-[10px] sm:text-xs font-bold whitespace-nowrap text-emerald-300">
                    SNEAKING
                  </span>
                )}
                <span
                  className={`px-1.5 py-0.5 rounded border text-[10px] sm:text-xs font-bold whitespace-nowrap flex items-center gap-0.5 ${
                    hud.ammo === 0
                      ? 'bg-rose-950 border-rose-500/70 text-rose-300'
                      : 'bg-slate-900 border-sky-400/40 text-sky-300'
                  }`}
                  style={{fontFamily: THEME.fontMono}}
                  title={
                    hud.ammo === 0
                      ? 'Out of rounds — grab an ammo crate'
                      : 'Suppressed pistol rounds'
                  }>
                  <span className="max-[480px]:hidden">AMMO </span>
                  {Array.from({length: hud.maxAmmo}).map((_, i) => (
                    <span
                      key={i}
                      className={`inline-block w-1.5 h-2.5 rounded-[1px] ${
                        i < hud.ammo ? 'bg-sky-300' : 'bg-slate-700'
                      }`}
                    />
                  ))}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-rose-500/40 text-[10px] sm:text-xs font-bold whitespace-nowrap text-rose-300"
                  style={{fontFamily: THEME.fontMono}}>
                  HP {gameState.lives ?? 3}
                </span>
              </>
            )}
            {playMode === 'raider_trial' && (
              <span
                className="px-1.5 py-0.5 rounded bg-slate-900 border border-emerald-400/40 text-[10px] sm:text-xs font-bold whitespace-nowrap text-emerald-300"
                style={{fontFamily: THEME.fontMono}}>
                STOPPED {hud.raidersBlocked}/{hud.raidersTotal}
              </span>
            )}
          </div>

          <button
            type="button"
            aria-label="Open Game Menu"
            data-testid="menu-button"
            onClick={() => {
              gameAudio.playCrispClick();
              setIsGameMenuOpen(true);
            }}
            className="shrink-0 min-h-[34px] px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] sm:text-xs font-bold text-white tracking-wide">
            Menu
          </button>
        </header>
      )}

      {/* Vault Builder panel: bottom-docked, tools grouped, one next step */}
      {gameState.status === 'PLAYING' && playMode === 'builder_edit' && !isGameMenuOpen && (
        <div className="order-last w-full max-h-[45dvh] overflow-y-auto touch-auto bg-[#0f172a] border-t border-slate-700 p-2 z-20 shrink-0 flex flex-col gap-2 text-xs">
          <p className="font-bold text-white" aria-live="polite">
            {!builderValidation.valid
              ? `Step 1 of 3, build: ${builderValidation.reason}`
              : !isCustomVerified
                ? 'Step 2 of 3: beat your own vault to prove it can be won.'
                : 'Step 3 of 3: verified. Send raiders against it.'}
          </p>
          {isCustomVerified && shareText && (
            <input readOnly aria-label="Vault link" value={shareText} onFocus={(e) => e.target.select()} className="w-full rounded-lg bg-slate-800 text-white p-2" />
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {BUILDER_GROUPS.map((g) => (
              <div key={g.name} role="group" aria-label={g.name} className="flex flex-wrap items-center gap-1">
                <span className="text-slate-400 mr-1">{g.name}</span>
                {g.tools.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={builderTool === t.id}
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setBuilderTool(t.id);
                    }}
                    className={`min-h-[40px] px-3 rounded-lg font-bold ${builderTool === t.id ? 'bg-cyan-300 text-slate-950' : 'bg-slate-800 text-slate-100'}`}>
                    {t.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <p className="text-slate-300">
            {BUILDER_GROUPS.flatMap((g) => g.tools).find((t) => t.id === builderTool)?.hint} Tap to place, tap again to remove, drag to paint.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-slate-400">
              Building{' '}
              <select
                value={customVault.buildingTheme}
                onChange={(e) => handleChangeBuildingTheme(e.target.value as Parameters<typeof handleChangeBuildingTheme>[0])}
                className="min-h-[40px] rounded-lg bg-slate-800 text-white px-2">
                {BUILDING_THEME_ORDER.map((tid) => (
                  <option key={tid} value={tid}>{BUILDING_STYLES[tid].shortLabel}</option>
                ))}
              </select>
            </label>
            <span className="flex-1" />
            {isCustomVerified && (
              <button type="button" onClick={shareVault} className="min-h-[44px] px-4 rounded-lg bg-cyan-300 text-slate-950 font-bold">
                Share vault
              </button>
            )}
            {isCustomVerified && (
              <button type="button" onClick={() => setPotOpen(true)} className="min-h-[44px] px-4 rounded-lg bg-cyan-300 text-slate-950 font-bold">
                Put a pot on it
              </button>
            )}
            <button type="button" onClick={handleQuitToMenu} className="min-h-[44px] px-4 rounded-lg border border-slate-600 text-slate-200 font-bold">
              Exit builder
            </button>
            <button
              type="button"
              onClick={isCustomVerified ? handleLaunchRaiderTrial : handleStartVerifyRun}
              disabled={!builderValidation.valid}
              className="min-h-[44px] px-5 rounded-lg bg-amber-400 text-slate-950 font-bold disabled:opacity-40">
              {isCustomVerified ? 'Send raiders' : 'Test run my vault'}
            </button>
          </div>
        </div>
      )}

      {/* Main 3D Viewport Wrapper */}
      <div className="flex-1 w-full min-h-0 relative flex items-center justify-center bg-[#070b14] overflow-hidden">
        <Game
          runKey={gameKey}
          gameState={gameState}
          setGameState={setGameState}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          minimapDataRef={minimapDataRef}
          cameraZoomMode={scout > 0 ? 'scout' : cameraZoomMode}
          paused={isGameMenuOpen || isHowToPlayOpen || scout > 0}
          assistOn={assistOn}
          playMode={playMode}
          trailRef={trailRef}
          blueprint={activeBlueprint}
          builderTool={builderTool}
          onBuilderTileClick={handleBuilderTileClick}
          onBuilderTilePaint={handleBuilderTilePaint}
          onHudUpdate={handleHudUpdate}
          onPracticeCoinsEarned={handlePracticeCoinsEarned}
          onCustomVaultVerified={handleCustomVaultVerified}
          onMissionComplete={handleMissionComplete}
          onBusted={handleBusted}
          onEndingCinematicChange={setEndingCinematic}
          skipCinematicRef={skipCinematicRef}
        />

        {/* Top-Left Tactical Minimap (safely below header, NEVER in bottom touch zones!) */}
        {showOverlayHud && playMode !== 'builder_edit' && (
          <div className="absolute top-20 left-2.5 z-20 pointer-events-none flex flex-col gap-1.5">
            <TacticalMinimap
              blueprint={activeBlueprint}
              liveDataRef={minimapDataRef}
              expanded={isMapExpanded}
              onToggleExpand={() => setIsMapExpanded((v) => !v)}
            />
          </div>
        )}

        {/* Witness Danger Warning Pill while aiming at a watched guard */}
        {showOverlayHud &&
          hud.exposedAim &&
          (playMode !== 'builder_edit' && playMode !== 'raider_trial') && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 pointer-events-none z-20 px-3 py-1 rounded-full bg-orange-950/95 border border-orange-400 text-[11px] font-bold text-orange-200 shadow-xl animate-pulse whitespace-nowrap">
              WITNESS IN SIGHT — SHOOTING BUSTS YOU!
            </div>
          )}

        {/* Auto-fading Event Toast */}
        {showOverlayHud && toast && (
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 pointer-events-none z-20 px-3 py-1 rounded-full border text-[11px] sm:text-xs font-bold shadow-lg whitespace-nowrap bg-slate-950/90 border-slate-600">
            <span
              className={
                toast.tone === 'gold'
                  ? 'text-amber-300'
                  : toast.tone === 'danger'
                    ? 'text-rose-300'
                    : toast.tone === 'emerald'
                      ? 'text-emerald-300'
                      : 'text-cyan-200'
              }>
              {toast.text}
            </span>
          </div>
        )}

        {/* Raider Trial completion action pill */}
        {gameState.status === 'PLAYING' &&
          playMode === 'raider_trial' &&
          !isGameMenuOpen && (
            <div
              className="absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 pointer-events-auto"
              style={{bottom: 'calc(112px + env(safe-area-inset-bottom, 0px))'}}>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setPlayMode('builder_edit');
                  setGameKey((k) => k + 1);
                }}
                className="min-h-[44px] px-4 py-2 rounded-full bg-slate-900/95 hover:bg-slate-800 border border-slate-500 text-xs font-bold text-white shadow-lg">
                Edit Vault
              </button>
              <button
                type="button"
                onClick={handleLaunchRaiderTrial}
                className="min-h-[44px] px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shadow-lg">
                Send Wave Again
              </button>
            </div>
          )}

        {/* Desktop Compact Key Strip (strictly hidden on touch controls active) */}
        {showOverlayHud &&
          !showTouchControls &&
          (playMode !== 'builder_edit' && playMode !== 'raider_trial') && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-none z-10 flex items-center gap-2 px-3 py-1 rounded-full bg-slate-950/80 border border-slate-700/80 text-[10px] text-slate-300 whitespace-nowrap shadow">
              <span>
                {`${keyLabel(bindings.up)}${keyLabel(bindings.left)}${keyLabel(bindings.down)}${keyLabel(bindings.right)} Move · ${keyLabel(bindings.sneak)} Sneak · ${keyLabel(bindings.dash)} Dash (${dashPct}%) · ${keyLabel(bindings.fire)}/Click Fire · ${keyLabel(bindings.map)} Map · ${keyLabel(bindings.camera)} Cam · ${keyLabel(bindings.menu)} Menu`}
              </span>
              {playMode === 'campaign' && (
                <button
                  type="button"
                  onClick={openBuilder}
                  className="pointer-events-auto ml-1 px-2 py-0.5 rounded bg-amber-500/90 hover:bg-amber-400 text-slate-950 font-bold">
                  Builder
                </button>
              )}
            </div>
          )}
      </div>

      {showOverlayHud && playMode !== 'builder_edit' && playMode !== 'raider_trial' && (
        <footer className="absolute inset-x-0 bottom-0 grid grid-cols-3 gap-4 px-4 pt-6 pb-3 bg-gradient-to-t from-black/80 to-transparent z-20 pointer-events-none text-center text-xl sm:text-2xl font-bold uppercase" style={{fontFamily: THEME.fontDisplay}}>
          <div className={`py-1 border-t ${hud.lootCollected >= hud.lootTotal ? 'border-emerald-400 text-emerald-300' : 'border-amber-400/60 text-amber-200'}`}>Loot {hud.lootCollected}/{hud.lootTotal}</div>
          <div className={`py-1 rounded ${hud.alarmActive ? 'bg-rose-600 text-white animate-pulse' : hud.alertLevel > 0 ? 'bg-amber-400 text-slate-950' : 'border-t border-emerald-400 text-emerald-300'}`}>
            {hud.alarmActive ? 'Alarm' : hud.alertLevel > 0 ? 'Suspicious' : 'Calm'}
          </div>
          <div className="py-1 border-t border-sky-400/60 text-sky-200" aria-label={`${hud.ammo} rounds, ${gameState.lives ?? 3} health`}>
            Ammo {'▮'.repeat(hud.ammo)}{'▯'.repeat(Math.max(0, hud.maxAmmo - hud.ammo))} <span className="text-rose-300 text-sm">HP {gameState.lives ?? 3}</span>
          </div>
        </footer>
      )}
      {scout > 0 && gameState.status === 'PLAYING' && (
        <p role="status" className="absolute inset-x-0 top-24 z-40 text-center text-3xl font-bold uppercase text-amber-300 pointer-events-none drop-shadow-lg" style={{fontFamily: THEME.fontDisplay}}>
          Study the vault: {scout}
        </p>
      )}

      {/* Real-Time Ending Cinematic Overlay (Letterbox bars, strobe tint, title stamp) */}
      {isCinematicActive && endingCinematic && (
        <div
          onPointerDown={() => {
            if (endingCinematic.progress >= 0.18) {
              skipCinematicRef.current = true;
            }
          }}
          className="fixed inset-0 z-40 flex flex-col justify-between pointer-events-auto cursor-pointer select-none overflow-hidden">
          {/* Atmospheric edge vignette matched to outcome */}
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-300"
            style={{
              background:
                endingCinematic.kind === 'caught' ||
                endingCinematic.kind === 'busted'
                  ? 'radial-gradient(circle at center, rgba(0,0,0,0) 28%, rgba(160,18,45,0.45) 75%, rgba(12,18,48,0.85) 100%)'
                  : 'radial-gradient(circle at center, rgba(16,185,129,0.06) 24%, rgba(6,40,36,0.42) 78%, rgba(4,12,18,0.82) 100%)',
              opacity: Math.min(1, endingCinematic.progress * 2.5),
            }}
          />

          {/* Top Cinema Letterbox Bar */}
          <div
            className="relative z-10 w-full bg-black transition-all duration-500 flex items-end justify-center pb-2"
            style={{
              height: `${Math.min(13, 2 + endingCinematic.progress * 22)}vh`,
            }}>
            <span className="text-[10px] tracking-[0.35em] uppercase text-slate-400/85 font-semibold">
              {endingCinematic.kind === 'caught' ||
              endingCinematic.kind === 'busted'
                ? 'Security Alert · Lock Down'
                : `${activeBlueprint.buildingLabel} · Extraction Confirmed`}
            </span>
          </div>

          {/* Center Dramatic Stamp */}
          <div className="relative z-10 flex flex-col items-center justify-center px-4 text-center">
            {endingCinematic.rankBadge && (
              <div
                className="mb-2 px-3 py-0.5 rounded-full border border-amber-300/70 bg-amber-500/25 text-amber-200 text-xs font-bold tracking-[0.25em] uppercase shadow-lg"
                style={{
                  transform: `scale(${0.85 + Math.min(0.15, endingCinematic.progress * 0.4)})`,
                  opacity: Math.min(1, endingCinematic.progress * 3),
                }}>
                RANK {endingCinematic.rankBadge}
              </div>
            )}
            <h2
              className={`text-5xl sm:text-7xl font-bold uppercase tracking-[0.16em] drop-shadow-[0_6px_28px_rgba(0,0,0,0.95)] ${
                endingCinematic.kind === 'caught' ||
                endingCinematic.kind === 'busted'
                  ? 'text-rose-400'
                  : endingCinematic.kind === 'victory'
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
              style={{
                fontFamily: THEME.fontDisplay,
                transform: `scale(${1.22 - Math.min(0.22, endingCinematic.progress * 0.7)})`,
                opacity: Math.min(1, endingCinematic.progress * 3.8),
              }}>
              {endingCinematic.title}
            </h2>
            <p
              className="mt-2 px-4 py-1 rounded-full bg-black/65 border border-white/15 text-xs sm:text-base font-semibold text-slate-100 tracking-wide shadow-xl"
              style={{
                opacity: Math.min(1, Math.max(0, (endingCinematic.progress - 0.12) * 3.2)),
              }}>
              {endingCinematic.subtitle}
            </p>
          </div>

          {/* Bottom Cinema Letterbox Bar */}
          <div
            className="relative z-10 w-full bg-black transition-all duration-500 flex items-start justify-center pt-2"
            style={{
              height: `${Math.min(13, 2 + endingCinematic.progress * 22)}vh`,
            }}>
            {endingCinematic.progress >= 0.2 && (
              <span className="text-[10px] tracking-[0.25em] uppercase text-slate-400/80 animate-pulse">
                Tap to continue
              </span>
            )}
          </div>
        </div>
      )}

      {/* Input-following Two-Thumb Touch Controls (<= 3 right-thumb buttons, <= 1 HoldButton, left-8/right-8) */}
      {isStealthControlActive && scout === 0 && (
        <div className="absolute inset-0 z-30 pointer-events-none">
          <FloatingStick
            touch={touchRef}
            radius={getConfig('stickRadiusPx')}
            axis="xy"
            className="left-8 w-[calc(50%-40px)] max-w-[200px] h-[45%] max-h-[200px] min-h-[120px]"
            style={{bottom: 'calc(112px + env(safe-area-inset-bottom, 0px))'}}
          />
          <div
            className="absolute right-8 flex flex-wrap justify-end items-end gap-2.5 max-w-[calc(50%-40px)]"
            style={{bottom: 'calc(112px + env(safe-area-inset-bottom, 0px))'}}>
            <TapButton
              touch={touchRef}
              name="fire"
              className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full border-2 border-amber-200/90 bg-amber-600/85 text-white text-xs font-bold shrink-0 shadow-lg flex flex-col items-center justify-center">
              <span className="leading-tight">FIRE</span>
              <span className="text-[10px] text-amber-100 leading-none">{hud.ammo}</span>
            </TapButton>
            <HoldButton
              touch={touchRef}
              name="sneak"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-emerald-200/80 bg-emerald-700/75 text-white text-[11px] font-bold shrink-0 shadow-lg flex flex-col items-center justify-center">
              <span>SNEAK</span>
            </HoldButton>
            <TapButton
              touch={touchRef}
              name="dash"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-cyan-200/80 bg-cyan-600/80 text-white text-[11px] font-bold shrink-0 shadow-lg flex flex-col items-center justify-center">
              <Zap size={15} />
              <span className="text-[10px] leading-none">
                {dashPct >= 100 ? 'DASH' : `${dashPct}%`}
              </span>
            </TapButton>
          </div>
        </div>
      )}

      {/* AAA START Screen with Campaign Stage Progression Dossier */}
      {gameState.status === 'START' && practiceOpen && !autoStartPending && !isHowToPlayOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={40}
          backdropClassName="bg-[#050912]/82 backdrop-blur-[3px]">
          <div className="w-full max-w-lg max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0f172a] border-2 border-amber-500/60 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="[@media(max-height:450px)]:hidden flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-bold tracking-widest uppercase">
              <Gamepad size={13} />
              Tactical Noir Stealth · 3-Stage Heist
            </div>
            <h1
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-bold text-amber-400 tracking-wider uppercase text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              {getConfig('title')}
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm text-center">
              Neutralize isolated patrols silently — but if another guard sees you, you get <strong className="text-rose-300">BUSTED</strong>.
            </p>

            {/* Interactive 3-Vault Campaign Progression Selector */}
            <div className="[@media(max-height:450px)]:hidden w-full grid grid-cols-3 gap-2">
              {CAMPAIGN_VAULTS.map((vault, i) => {
                const num = i + 1;
                const active = selectedStage === num;
                const cleared = completedStages.includes(num);
                return (
                  <button
                    key={vault.id}
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setSelectedStage(num);
                    }}
                    className={`rounded-xl p-2 border text-left transition-all ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 ring-1 ring-amber-400/50'
                        : 'bg-slate-900/90 border-slate-700 hover:border-slate-500'
                    }`}>
                    <div className="flex items-center justify-between text-[10px] font-bold mb-0.5">
                      <span className="text-amber-300">0{num}</span>
                      {cleared ? (
                        <span className="text-emerald-400">OK</span>
                      ) : (
                        <span className="text-slate-500">{vault.difficulty}</span>
                      )}
                    </div>
                    <div className="text-[11px] font-bold text-white truncate">
                      {vault.name}
                    </div>
                    <div
                      className={`mt-1 inline-block px-1.5 py-0.5 rounded text-[9px] font-bold border ${getBuildingStyle(vault.buildingTheme).badgeClass}`}>
                      {getBuildingStyle(vault.buildingTheme).shortLabel}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                ref={startButtonRef}
                type="button"
                data-testid="start-button"
                onClick={() => (paidRef.current ? (handleQuitToMenu(), setPotOpen(true)) : handleTryLevelAgain())}
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-base sm:text-lg [@media(max-height:450px)]:text-sm flex items-center justify-center gap-2 shadow-lg">
                <Play size={20} />
                Play {CAMPAIGN_VAULTS[selectedStage - 1]?.name}
              </button>
              <button
                type="button"
                onClick={openBuilder}
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base sm:text-lg [@media(max-height:450px)]:text-sm flex items-center justify-center gap-2 shadow-lg">
                <Trophy size={18} />
                Build your own vault
              </button>
            <div className="w-full flex gap-2">
              <input
                value={raidCode}
                onChange={(e) => setRaidCode(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Paste a friend's vault link"
                aria-label="Vault link"
                className="min-w-0 flex-1 min-h-[44px] rounded-lg bg-slate-800 text-white px-3 text-sm"
              />
              <button type="button" onClick={startRaid} disabled={!raidCode} className="min-h-[44px] px-4 rounded-lg bg-cyan-300 text-slate-950 font-bold disabled:opacity-40">
                Raid it
              </button>
            </div>
            <button type="button" onClick={() => setPracticeOpen(false)} className="w-full min-h-[44px] rounded-lg border border-cyan-300 text-cyan-200 font-bold">
              Back to vault board
            </button>
            </div>

            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsHowToPlayOpen(true)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2">
                <Info size={16} />
                How to play
              </button>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2">
                <SettingsIcon size={16} />
                Settings
              </button>
            </div>

          </div>
        </MenuOverlay>
      )}

      {/* LEVEL COMPLETE / Mission Debrief Screen (Vaults 1 & 2) */}
      {gameState.status === 'LEVEL_COMPLETE' && (
        <MenuOverlay
          tone="victory"
          zIndex={45}
          backdropClassName="bg-emerald-950/55 backdrop-blur-[2px]">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0d1f1d]/92 border-2 border-emerald-400/75 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <span className="px-3 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold tracking-widest uppercase">
              Stage {missionSummary?.levelNumber ?? gameState.level} Cleared
            </span>
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-bold text-emerald-300 uppercase tracking-wider"
              style={{fontFamily: THEME.fontDisplay}}>
              {missionSummary?.levelName ?? 'Vault Cleared'}
            </h2>
            {missionSummary && (
              <div className="w-full grid grid-cols-2 gap-2 text-xs bg-slate-950/60 p-3 rounded-xl border border-emerald-500/30">
                <div>Rank: <strong className="text-amber-300">{missionSummary.stealthRank} — {missionSummary.rankLabel}</strong></div>
                <div>Time: <strong className="text-white">{formatTime(missionSummary.elapsedSec)}</strong></div>
                <div>Loot: <strong className="text-yellow-300">{missionSummary.lootCollected}/{missionSummary.lootTotal}</strong></div>
                <div>Takedowns: <strong className="text-cyan-300">{missionSummary.guardsDown}/{missionSummary.guardsTotal}</strong></div>
                <div>Bonus Coins: <strong className="text-emerald-300">+${missionSummary.coinsBonus}</strong></div>
                <div>Score: <strong className="text-amber-300">{gameState.score}</strong></div>
              </div>
            )}
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={handleNextVault}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-base flex items-center justify-center gap-2">
                <Play size={18} />
                NEXT VAULT
              </button>
              <button
                type="button"
                onClick={handleTryLevelAgain}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-sm flex items-center justify-center gap-2">
                <RotateCw size={15} />
                Replay Stage
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* PAUSE / GAME MENU Overlay (Resume full-width + 2-col grid, <= 4 rows) */}
      {isGameMenuOpen && !isHowToPlayOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={40}
          backdropClassName="bg-black/80 backdrop-blur-[2px]">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0f172a] border-2 border-slate-600 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-bold text-amber-400 tracking-wider uppercase"
              style={{fontFamily: THEME.fontDisplay}}>
              Game Menu
            </h2>

            <button
              type="button"
              autoFocus
              onClick={() => setIsGameMenuOpen(false)}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-base sm:text-lg [@media(max-height:450px)]:text-sm flex items-center justify-center gap-2">
              <Play size={18} />
              Resume
            </button>

            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <SettingsIcon size={15} />
                Settings
              </button>
              <button
                type="button"
                onClick={() => setIsHowToPlayOpen(true)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <Info size={15} />
                How to Play
              </button>
              {playMode !== 'builder_edit' && (
              <button
                type="button"
                onClick={handleTryLevelAgain}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <RotateCw size={15} />
                Restart level
              </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmQuitOpen(true)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-rose-900/80 hover:bg-rose-800 border border-rose-500/50 text-rose-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <Home size={15} />
                Main menu
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY Overlay */}
      {isHowToPlayOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={60}
          backdropClassName="bg-black/90 backdrop-blur-[3px]">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0f172a] border-2 border-cyan-500/60 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <h2
              className="text-2xl font-bold text-cyan-300 tracking-wider uppercase"
              style={{fontFamily: THEME.fontDisplay}}>
              Mission Briefing
            </h2>
            <div className="w-full flex flex-col gap-3 text-xs sm:text-sm text-slate-200">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="text-[10px] font-bold tracking-widest uppercase text-amber-300 mb-1">Objective</div>
                <p className="leading-relaxed">
                  Infiltrate 3 distinct buildings — <span className="text-amber-200">Art-Deco Bank</span> (Outer Wing) → <span className="text-cyan-200">Glass Museum</span> (Central Atrium) → <span className="text-orange-200">Bullion Bunker</span> (Grand Bullion). Steal all loot, then extract at the exit.
                </p>
              </div>
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3">
                <div className="text-[10px] font-bold tracking-widest uppercase text-cyan-300 mb-1">Controls</div>
                <p className="leading-relaxed">
                  Move with <strong>{keyLabel(bindings.up)}{keyLabel(bindings.left)}{keyLabel(bindings.down)}{keyLabel(bindings.right)}</strong> / Arrows or the left thumbstick. Hold <strong>{keyLabel(bindings.sneak)}</strong> / SNEAK to tread softly. Tap <strong>{keyLabel(bindings.dash)}</strong> / DASH to roll through lasers and tripwires. Press <strong>{keyLabel(bindings.fire)}</strong> / Click / FIRE to shoot your suppressed pistol. <strong>{keyLabel(bindings.map)}</strong> expands the tactical map, <strong>{keyLabel(bindings.camera)}</strong> (or mouse wheel) flips the camera, <strong>{keyLabel(bindings.menu)}</strong> pauses. Gamepads: stick to move, A dash, X fire, LB/LT sneak, Y map, B camera, Start pause.
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3">
                <div className="text-[10px] font-bold tracking-widest uppercase text-rose-300 mb-1">Stealth Rules</div>
                <p className="leading-relaxed">
                  Guards wearing an <strong className="text-orange-400">orange ring</strong> are being watched by another guard. Taking them down in sight of another guard immediately triggers <strong className="text-rose-400">BUSTED!</strong> The header shows the facility status: <strong className="text-slate-300">CALM</strong>, <strong className="text-amber-300">SUSPICIOUS</strong> (a guard is searching) or <strong className="text-rose-300">ALARM</strong>.
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                <div className="text-[10px] font-bold tracking-widest uppercase text-emerald-300 mb-1">Vault Builder</div>
                <p className="leading-relaxed">
                  Pick any building style (Bank, Museum, Bunker, Tower), paint tiles — <strong>click</strong> places or removes one, <strong>drag</strong> paints continuously — build a 17×15 vault, beat your own run to verify it (#checksum), then send AI raiders.
                </p>
              </div>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => setIsHowToPlayOpen(false)}
              className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-sm sm:text-base">
              Close
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* SETTINGS Overlay (audio, assists, key rebinding, controller help) */}
      {isSettingsOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={55}
          backdropClassName="bg-black/90 backdrop-blur-[3px]">
          <SettingsPanel
            onClose={() => {
              setIsSettingsOpen(false);
              // Refresh binding-dependent HUD/briefing text after edits.
              setBindingsVersion((v) => v + 1);
            }}
            onProgressCleared={() => {
              const fresh = getProgress();
              setCompletedStages(fresh.completedStages);
              setPracticeCoins(fresh.practiceCoins);
              setRaidersStoppedTotal(fresh.raidersStoppedTotal);
              setBindingsVersion((v) => v + 1);
            }}
            showToast={showToast}
          />
        </MenuOverlay>
      )}

      {/* QUIT CONFIRMATION (protects in-run progress) */}
      {confirmQuitOpen && (
        <MenuOverlay
          tone="danger"
          zIndex={58}
          backdropClassName="bg-black/85 backdrop-blur-[2px]">
          <div className="w-full max-w-sm max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#18101c]/95 border-2 border-rose-500/75 rounded-2xl p-5 gap-3 shadow-2xl">
            <h2
              className="text-xl sm:text-2xl font-bold text-rose-300 uppercase tracking-wider"
              style={{fontFamily: THEME.fontDisplay}}>
              Quit to Menu?
            </h2>
            <p className="text-rose-100/90 text-xs sm:text-sm text-center leading-relaxed">
              Your current run will be lost. Cleared stages, coins and settings
              are kept.
            </p>
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={handleQuitToMenu}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center gap-1.5">
                <Home size={15} />
                Quit
              </button>
              <button
                type="button"
                onClick={() => setConfirmQuitOpen(false)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-sm flex items-center justify-center gap-1.5">
                Keep Playing
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GAME OVER / BUSTED Overlay */}
      {(potOpen || (gameState.status === 'START' && !practiceOpen && !autoStartPending && !isHowToPlayOpen)) && (
        <PotPanel
          vaultCode={playMode === 'builder_edit' && gameState.status === 'PLAYING' && isCustomVerified ? encodeVault(customVault) : null}
          onRaid={startPaidRaid}
          onClose={() => setPotOpen(false)}
          onBuild={() => { setPotOpen(false); startRun(1, 0, 'builder_edit'); }}
          onPractice={() => { setPotOpen(false); setPracticeOpen(true); }}
        />
      )}

      {gameState.status === 'GAME_OVER' && (
        <MenuOverlay
          tone="danger"
          zIndex={45}
          backdropClassName="bg-red-950/55 backdrop-blur-[2px]">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#18101c]/92 border-2 border-rose-500/75 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-bold text-rose-400 uppercase tracking-wider"
              style={{fontFamily: THEME.fontDisplay}}>
              {raidWon
                ? 'Vault cracked!'
                : playMode === 'raid' && timeLeft === 0
                  ? "Time's up"
                  : missionSummary?.bustedReason?.includes('BUSTED')
                ? 'BUSTED!'
                : 'Compromised!'}
            </h2>
            <p className="text-rose-100 text-xs sm:text-sm text-center font-semibold">
              {raidWon
                ? `Escaped in ${Math.round(elapsedRef.current)}s.`
                : missionSummary?.bustedReason ?? 'Your infiltration was compromised.'}
            </p>
            <div className="w-full flex items-center justify-around text-xs bg-slate-950/60 px-3 py-2 rounded-xl border border-rose-500/30">
              <span>Score: <strong className="text-amber-300">{gameState.score}</strong></span>
              <span>Loot: <strong className="text-yellow-300">{hud.lootCollected}/{hud.lootTotal}</strong></span>
              <span>Coins: <strong className="text-yellow-300">${practiceCoins}</strong></span>
            </div>
            {paidRef.current && (
              <p className="text-white text-sm text-center font-bold">
                {raidWon ? `You take the $${raidPot} pot and your fee back.` : 'Your fee goes to the builder. The vault stays open.'}
              </p>
            )}
            <ReplayMap vault={activeBlueprint} trail={trailRef.current} won={raidWon} />
            {playMode === 'raid' && raidVault && (() => {
              const st = readStats(raidVault);
              return (
                <p className="text-white text-xs">
                  On this device: {st.raids} raids, {Math.round((st.fails / Math.max(1, st.raids)) * 100)}% failed, fastest escape {st.best === null ? 'none yet' : `${st.best}s`}
                </p>
              );
            })()}
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={paidRef.current ? handleQuitToMenu : initGame}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-white hover:bg-amber-300 text-slate-950 font-bold text-base flex items-center justify-center gap-2">
                <RotateCw size={18} />
                {paidRef.current ? 'Back to vaults' : 'Retry (R)'}
              </button>
              <button
                type="button"
                onClick={handleQuitToMenu}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-sm flex items-center justify-center gap-2">
                <Home size={16} />
                Quit to Menu
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GRAND VICTORY Overlay (after clearing Vault 3) */}
      {gameState.status === 'VICTORY' && (
        <MenuOverlay
          tone="victory"
          zIndex={45}
          backdropClassName="bg-emerald-950/55 backdrop-blur-[2px]">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0f1d1d]/92 border-2 border-emerald-400/75 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <span className="px-3 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-bold tracking-widest uppercase">
              All 3 Vaults Cleared
            </span>
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-bold text-emerald-300 uppercase tracking-wider"
              style={{fontFamily: THEME.fontDisplay}}>
              Heist Complete!
            </h2>
            {missionSummary && (
              <div className="w-full grid grid-cols-2 gap-2 text-xs bg-slate-950/60 p-3 rounded-xl border border-emerald-500/30">
                <div>Final Rank: <strong className="text-amber-300">{missionSummary.stealthRank} — {missionSummary.rankLabel}</strong></div>
                <div>Final Score: <strong className="text-amber-300">{gameState.score}</strong></div>
                <div>Practice Coins: <strong className="text-yellow-300">${practiceCoins}</strong></div>
                <div>Takedowns: <strong className="text-cyan-300">{missionSummary.guardsDown}/{missionSummary.guardsTotal}</strong></div>
              </div>
            )}
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={resetGame}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-base flex items-center justify-center gap-2">
                <RotateCw size={18} />
                PLAY AGAIN
              </button>
              <button
                type="button"
                onClick={openBuilder}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2">
                <Trophy size={16} />
                VAULT BUILDER
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}
