/**
 * Gamepad API support (desktop-first input improvement).
 *
 * Polls the first connected gamepad inside a requestAnimationFrame loop and
 * writes into its OWN channel on the shared InputSnapshot (`gamepad` + branch
 * of `analogMove`). It never writes into `actions`, so it can never clobber
 * keyboard state. Game.tsx composes keyboard + gamepad at the consumer, and
 * its existing edge detection works unchanged for both.
 *
 *   Left stick ....... analog movement   -> InputSnapshot.analogMove
 *   D-pad ............ digital movement  -> folded into analogMove
 *   A / RT ........... dash              -> InputSnapshot.gamepad.dash
 *   X / RB ........... fire pistol       -> InputSnapshot.gamepad.fire
 *   LB / LT .......... sneak (hold)      -> InputSnapshot.gamepad.sneak
 *   Start / Options .. pause menu        -> onMenuToggle()
 *   Y ................ tactical map      -> onMapToggle()
 *   B ................ camera preset     -> onCameraToggle()
 *   A (cinematic) .... skip ending       -> onSkip()
 */

import {useEffect, useRef, type MutableRefObject} from 'react';
import type {InputSnapshot} from './input';

export interface GamepadCallbacks {
  onMenuToggle?: () => void;
  onMapToggle?: () => void;
  onCameraToggle?: () => void;
  onSkip?: () => void;
  onConnectChange?: (connected: boolean) => void;
}

export interface UseGamepadOptions {
  inputRef: MutableRefObject<InputSnapshot>;
  /** Gameplay inputs are applied only while true (playing + no overlay). */
  active: boolean;
  /** UI buttons (pause/map/camera) fire while true. */
  uiActive: boolean;
  callbacks: GamepadCallbacks;
}

const DEADZONE = 0.18;
const EXPO = 1.4;

const BUTTON_DASH = [0, 7]; // A, RT
const BUTTON_FIRE = [2, 5]; // X, RB
const BUTTON_SNEAK = [4, 6]; // LB, LT
const BUTTON_MENU = [9]; // Start / Options
const BUTTON_MAP = [3]; // Y
const BUTTON_CAMERA = [1]; // B
const DPAD = {up: 12, down: 13, left: 14, right: 15};

function shapeAxis(value: number): number {
  const sign = value < 0 ? -1 : 1;
  const magnitude = Math.abs(value);
  if (magnitude <= DEADZONE) return 0;
  const shaped = Math.pow(
    Math.min(1, (magnitude - DEADZONE) / (1 - DEADZONE)),
    EXPO,
  );
  return sign * shaped;
}

export function useGamepad(options: UseGamepadOptions): MutableRefObject<boolean> {
  const {inputRef, active, uiActive, callbacks} = options;
  const connectedRef = useRef<boolean>(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    let rafId = 0;
    let prevButtons: boolean[] = [];
    let disposed = false;

    const wasPressed = (index: number, buttons: boolean[]): boolean =>
      Boolean(buttons[index]) && !prevButtons[index];

    const anyPressed = (indexes: number[], buttons: boolean[]): boolean =>
      indexes.some((i) => Boolean(buttons[i]));

    const tick = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);

      const nav = navigator as Navigator & {
        getGamepads?: () => (Gamepad | null)[];
      };
      const pads = nav.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((p) => p && p.connected) ?? null;
      const connected = Boolean(pad);
      if (connected !== connectedRef.current) {
        connectedRef.current = connected;
        optionsRef.current.callbacks.onConnectChange?.(connected);
      }
      if (!pad) {
        prevButtons = [];
        return;
      }

      const buttons = pad.buttons.map((b) => b.pressed);
      const {
        inputRef: input,
        active: isActive,
        uiActive: isUiActive,
        callbacks: cb,
      } = optionsRef.current;

      // UI buttons work whenever a run exists (playing or paused).
      if (isUiActive) {
        if (wasPressed(BUTTON_MENU[0], buttons)) cb.onMenuToggle?.();
        if (wasPressed(BUTTON_MAP[0], buttons)) cb.onMapToggle?.();
        if (wasPressed(BUTTON_CAMERA[0], buttons)) cb.onCameraToggle?.();
        if (wasPressed(BUTTON_DASH[0], buttons)) cb.onSkip?.();
      }

      const inputSnapshot = input.current;
      if (isActive) {
        // Analog stick, with D-pad folded in as a digital fallback.
        const gx = shapeAxis(pad.axes[0] ?? 0);
        const gy = shapeAxis(pad.axes[1] ?? 0);
        if (gx !== 0 || gy !== 0) {
          inputSnapshot.analogMove = {x: gx, y: gy};
        } else {
          const dx =
            (pad.buttons[DPAD.right]?.pressed ? 1 : 0) -
            (pad.buttons[DPAD.left]?.pressed ? 1 : 0);
          const dy =
            (pad.buttons[DPAD.down]?.pressed ? 1 : 0) -
            (pad.buttons[DPAD.up]?.pressed ? 1 : 0);
          inputSnapshot.analogMove = {x: dx, y: dy};
        }

        // Buttons ride their own channel; Game.tsx composes with keyboard.
        inputSnapshot.gamepad = {
          dash: anyPressed(BUTTON_DASH, buttons),
          fire: anyPressed(BUTTON_FIRE, buttons),
          sneak: anyPressed(BUTTON_SNEAK, buttons),
        };
      } else {
        // Release everything the pad was holding so nothing sticks into menus.
        if (inputSnapshot.analogMove) {
          inputSnapshot.analogMove = {x: 0, y: 0};
        }
        if (inputSnapshot.gamepad) {
          inputSnapshot.gamepad = {dash: false, fire: false, sneak: false};
        }
      }

      prevButtons = buttons;
    };

    const onConnect = () => {
      if (!connectedRef.current) {
        connectedRef.current = true;
        optionsRef.current.callbacks.onConnectChange?.(true);
      }
    };
    const onDisconnect = () => {
      if (connectedRef.current) {
        connectedRef.current = false;
        optionsRef.current.callbacks.onConnectChange?.(false);
      }
    };

    rafId = requestAnimationFrame(tick);
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, []);

  return connectedRef;
}
