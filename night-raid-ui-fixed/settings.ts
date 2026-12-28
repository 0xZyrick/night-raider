/**
 * Persistent UI settings + key bindings store.
 *
 * A tiny localStorage-backed singleton so that audio toggles, assist mode and
 * desktop key bindings survive page reloads. All access is wrapped in
 * try/catch because storage APIs throw in sandboxed iframes and private mode.
 */

/** Actions the player can rebind in Settings. */
export type BindableAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'sneak'
  | 'dash'
  | 'fire'
  | 'map'
  | 'camera'
  | 'menu';

export interface Settings {
  sfxMuted: boolean;
  musicMuted: boolean;
  assistOn: boolean;
  bindings: Record<BindableAction, string>;
}

export interface Progress {
  completedStages: number[];
  practiceCoins: number;
  raidersStoppedTotal: number;
}

export const BINDABLE_ACTION_LABELS: Record<BindableAction, string> = {
  up: 'Move Up',
  down: 'Move Down',
  left: 'Move Left',
  right: 'Move Right',
  sneak: 'Sneak (hold)',
  dash: 'Dash',
  fire: 'Fire Pistol',
  map: 'Tactical Map',
  camera: 'Camera View',
  menu: 'Pause / Menu',
};

export const DEFAULT_BINDINGS: Record<BindableAction, string> = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sneak: 'ShiftLeft',
  dash: 'Space',
  fire: 'KeyF',
  map: 'KeyM',
  camera: 'KeyZ',
  menu: 'Escape',
};

const DEFAULT_SETTINGS: Settings = {
  sfxMuted: false,
  musicMuted: false,
  assistOn: false,
  bindings: {...DEFAULT_BINDINGS},
};

const DEFAULT_PROGRESS: Progress = {
  completedStages: [],
  practiceCoins: 120,
  raidersStoppedTotal: 0,
};

const SETTINGS_KEY = 'night-raid-settings-v1';
const PROGRESS_KEY = 'night-raid-progress-v1';

let cachedSettings: Settings | null = null;
let cachedProgress: Progress | null = null;

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable (sandboxed iframe / private mode) — keep memory-only.
  }
}

export function getSettings(): Settings {
  if (cachedSettings) return cachedSettings;
  const stored = readJson<Partial<Settings>>(SETTINGS_KEY);
  cachedSettings = {
    ...DEFAULT_SETTINGS,
    ...(stored ?? {}),
    bindings: {...DEFAULT_BINDINGS, ...(stored?.bindings ?? {})},
  };
  return cachedSettings;
}

export function updateSettings(patch: Partial<Omit<Settings, 'bindings'>>): Settings {
  const next = {...getSettings(), ...patch};
  cachedSettings = next;
  writeJson(SETTINGS_KEY, next);
  return next;
}

/** Rebind one action; if the key is already used elsewhere the other action moves to this one's old key (swap). */
export function setBinding(action: BindableAction, code: string): Settings {
  const current = getSettings();
  const bindings = {...current.bindings};
  const previous = bindings[action];
  for (const other of Object.keys(bindings) as BindableAction[]) {
    if (other !== action && bindings[other] === code) {
      bindings[other] = previous;
      break;
    }
  }
  bindings[action] = code;
  const next = {...current, bindings};
  cachedSettings = next;
  writeJson(SETTINGS_KEY, next);
  return next;
}

export function resetBindings(): Settings {
  const next = {...getSettings(), bindings: {...DEFAULT_BINDINGS}};
  cachedSettings = next;
  writeJson(SETTINGS_KEY, next);
  return next;
}

/** True when the keyboard event's code matches the current binding for the action. */
export function matchesBinding(event: KeyboardEvent, action: BindableAction): boolean {
  return event.code === getSettings().bindings[action];
}

export function getProgress(): Progress {
  if (cachedProgress) return cachedProgress;
  const stored = readJson<Partial<Progress>>(PROGRESS_KEY);
  cachedProgress = {...DEFAULT_PROGRESS, ...(stored ?? {})};
  return cachedProgress;
}

export function saveProgress(patch: Partial<Progress>): void {
  const next = {...getProgress(), ...patch};
  cachedProgress = next;
  writeJson(PROGRESS_KEY, next);
}

export function clearProgress(): Progress {
  cachedProgress = {...DEFAULT_PROGRESS};
  writeJson(PROGRESS_KEY, cachedProgress);
  return cachedProgress;
}

/** Human label for a KeyboardEvent.code, e.g. 'KeyW' → 'W', 'ShiftLeft' → 'L-Shift'. */
export function keyLabel(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  const map: Record<string, string> = {
    Space: 'Space',
    Escape: 'Esc',
    Enter: 'Enter',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    Tab: 'Tab',
    CapsLock: 'Caps',
    Backspace: 'Bksp',
    Delete: 'Del',
    Home: 'Home',
    End: 'End',
    PageUp: 'PgUp',
    PageDown: 'PgDn',
    Insert: 'Ins',
  };
  return map[code] ?? code;
}
