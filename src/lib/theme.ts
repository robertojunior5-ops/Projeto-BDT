import { useCallback, useEffect, useState } from 'react';

export type AppThemeId =
  | 'frota-prime'
  | 'grafite-azul'
  | 'central-operacoes'
  | 'azul-marinho-vidro'
  | 'infernalista'
  | 'claro-moderno';

export interface AppThemeDefinition {
  id: AppThemeId;
  name: string;
  mode: 'dark' | 'light';
  description: string;
  swatch: {
    bg: string;
    bgSecondary?: string;
    panel: string;
    text: string;
    accent: string;
  };
}

// v2: a repaginada Frota Prime vira o padrão para todos na primeira abertura.
export const THEME_STORAGE_KEY = 'bdt_theme_id_v2';
export const LAST_DARK_THEME_STORAGE_KEY = 'bdt_last_dark_theme_id';
export const DEFAULT_THEME_ID: AppThemeId = 'frota-prime';
export const DEFAULT_DARK_THEME_ID: AppThemeId = 'frota-prime';

export const APP_THEMES: AppThemeDefinition[] = [
  {
    id: 'frota-prime',
    name: 'Frota Prime',
    mode: 'dark',
    description: 'Azul-marinho premium com vidro fosco, brilho ciano e cartões flutuantes.',
    swatch: {
      bg: '#071426',
      bgSecondary: '#0a2e4a',
      panel: 'rgba(13, 38, 66, 0.72)',
      text: '#e6f2ff',
      accent: '#22d3ee',
    },
  },
  {
    id: 'grafite-azul',
    name: 'Grafite Azul',
    mode: 'dark',
    description: 'Fundo escuro ardósia/grafite com painéis elevados e destaque azul.',
    swatch: {
      bg: '#0f172a',
      panel: '#1e293b',
      text: '#e2e8f0',
      accent: '#38bdf8',
    },
  },
  {
    id: 'central-operacoes',
    name: 'Central de Operações',
    mode: 'dark',
    description: 'Preto profundo tático com leitura em esmeralda e destaque verde neon.',
    swatch: {
      bg: '#050807',
      panel: '#0d1512',
      text: '#d1fae5',
      accent: '#22c55e',
    },
  },
  {
    id: 'azul-marinho-vidro',
    name: 'Azul Marinho Vidro',
    mode: 'dark',
    description: 'Gradiente azul-marinho profundo com painéis translúcidos e destaque ciano.',
    swatch: {
      bg: '#0b1226',
      bgSecondary: '#112233',
      panel: 'rgba(17, 34, 51, 0.72)',
      text: '#e0f2fe',
      accent: '#22d3ee',
    },
  },
  {
    id: 'infernalista',
    name: 'Infernalista',
    mode: 'dark',
    description: 'Roxo escuro de alto contraste com painéis violeta e destaque laranja.',
    swatch: {
      bg: '#160a24',
      panel: '#251239',
      text: '#f3e8ff',
      accent: '#f97316',
    },
  },
  {
    id: 'claro-moderno',
    name: 'Claro Moderno',
    mode: 'light',
    description: 'Fundo claro limpo, painéis brancos e destaque verde-azulado.',
    swatch: {
      bg: '#f8fafc',
      panel: '#ffffff',
      text: '#0f172a',
      accent: '#0d9488',
    },
  },
];

const THEME_MAP = new Map<AppThemeId, AppThemeDefinition>(
  APP_THEMES.map((t) => [t.id, t])
);

export function isValidThemeId(raw: unknown): raw is AppThemeId {
  return typeof raw === 'string' && THEME_MAP.has(raw as AppThemeId);
}

export function getThemeDefinition(id: AppThemeId): AppThemeDefinition {
  return THEME_MAP.get(id) ?? THEME_MAP.get(DEFAULT_THEME_ID)!;
}

export function readStoredThemeId(): AppThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemeId(raw) ? raw : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function readLastDarkThemeId(): AppThemeId {
  if (typeof window === 'undefined') return DEFAULT_DARK_THEME_ID;
  try {
    const raw = window.localStorage.getItem(LAST_DARK_THEME_STORAGE_KEY);
    if (isValidThemeId(raw) && getThemeDefinition(raw).mode === 'dark') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DARK_THEME_ID;
}

export function applyThemeToDocument(themeId: AppThemeId) {
  if (typeof document === 'undefined') return;
  const def = getThemeDefinition(themeId);
  const root = document.documentElement;
  root.setAttribute('data-theme', def.id);
  if (def.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function useAppTheme() {
  const [themeId, setThemeId] = useState<AppThemeId>(() => readStoredThemeId());

  useEffect(() => {
    applyThemeToDocument(themeId);
  }, [themeId]);

  const selectTheme = useCallback((nextId: AppThemeId) => {
    const def = getThemeDefinition(nextId);
    setThemeId(def.id);
    applyThemeToDocument(def.id);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, def.id);
      if (def.mode === 'dark') {
        window.localStorage.setItem(LAST_DARK_THEME_STORAGE_KEY, def.id);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleDarkLightMode = useCallback(() => {
    const current = getThemeDefinition(themeId);
    if (current.mode === 'light') {
      selectTheme(readLastDarkThemeId());
    } else {
      selectTheme('claro-moderno');
    }
  }, [themeId, selectTheme]);

  const activeTheme = getThemeDefinition(themeId);

  return {
    themeId: activeTheme.id,
    activeTheme,
    isDarkMode: activeTheme.mode === 'dark',
    themes: APP_THEMES,
    selectTheme,
    toggleDarkLightMode,
  };
}
