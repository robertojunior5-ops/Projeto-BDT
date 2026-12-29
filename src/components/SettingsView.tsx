import React from 'react';
import { Check, LogOut, Moon, Palette, Sun } from 'lucide-react';
import type { AuthUser } from '../lib/authClient';
import { formatRoleLabel } from '../lib/authClient';
import type { AppThemeDefinition, AppThemeId } from '../lib/theme';
import { BackupSection } from './BackupSection';
import { ScreenBanner } from './ScreenBanner';

interface SettingsViewProps {
  user: AuthUser;
  themes: AppThemeDefinition[];
  activeThemeId: AppThemeId;
  isDarkMode: boolean;
  onSelectTheme: (id: AppThemeId) => void;
  onToggleDarkLight: () => void;
  onSignOut: () => void;
  onDataRestored?: () => Promise<void> | void;
  autoBackupNotice?: string | null;
}

function ThemeMiniPreview({ theme }: { theme: AppThemeDefinition }) {
  const { bg, bgSecondary, panel, text, accent } = theme.swatch;
  const backgroundStyle = bgSecondary
    ? `linear-gradient(135deg, ${bg} 0%, ${bgSecondary} 100%)`
    : bg;

  return (
    <div
      className="w-full h-24 rounded-md p-2.5 flex flex-col justify-between border overflow-hidden"
      style={{
        background: backgroundStyle,
        borderColor: theme.mode === 'dark' ? 'rgba(255,255,255,0.14)' : '#cbd5e1',
      }}
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-2">
        <div
          className="h-2.5 w-16 rounded-sm opacity-90"
          style={{ backgroundColor: text }}
        />
        <div
          className="h-3.5 w-8 rounded-sm"
          style={{ backgroundColor: accent }}
        />
      </div>

      <div
        className="rounded p-2 border flex items-center justify-between gap-2"
        style={{
          backgroundColor: panel,
          borderColor:
            theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)',
          backdropFilter: theme.id === 'azul-marinho-vidro' ? 'blur(8px)' : undefined,
        }}
      >
        <div className="space-y-1 flex-1">
          <div
            className="h-2 w-3/4 rounded-sm opacity-85"
            style={{ backgroundColor: text }}
          />
          <div
            className="h-1.5 w-1/2 rounded-sm opacity-45"
            style={{ backgroundColor: text }}
          />
        </div>
        <div
          className="h-4 w-4 rounded-sm shrink-0"
          style={{ backgroundColor: accent }}
        />
      </div>
    </div>
  );
}

export function SettingsView({
  user,
  themes,
  activeThemeId,
  isDarkMode,
  onSelectTheme,
  onToggleDarkLight,
  onSignOut,
  onDataRestored,
  autoBackupNotice,
}: SettingsViewProps) {
  const activeDef = themes.find((t) => t.id === activeThemeId) ?? themes[0];

  return (
    <div className="space-y-6">
      <ScreenBanner
        image="/images/login-frota.webp"
        alt="Pátio da frota ao amanhecer com o Rio de Janeiro ao fundo"
        eyebrow="Configurações"
        title="Aparência e Segurança"
        subtitle="Tema, modo claro/escuro, backup e sua conta."
      />
      <div>
        <div className="text-xs font-medium bdt-text-muted">
          Preferências Visuais e Sessão
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Configurações</h1>
        <p className="mt-1 text-sm bdt-text-secondary">
          Personalize a aparência do sistema. O tema selecionado é aplicado imediatamente em todas as telas e salvo neste navegador.
        </p>
      </div>

      {/* Appearance & Theme Selector */}
      <section className="bdt-panel rounded-lg p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b bdt-border">
          <div className="space-y-1">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Palette className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
              <span>Aparência / Tema</span>
            </h2>
            <p className="text-xs bdt-text-muted">
              Tema ativo:{' '}
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {activeDef.name}
              </span>{' '}
              · {activeDef.mode === 'dark' ? 'Modo escuro' : 'Modo claro'}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleDarkLight}
            className="bdt-btn-secondary inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {isDarkMode ? (
              <>
                <Sun className="w-4 h-4 shrink-0" />
                <span>Alternar para Modo Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 shrink-0" />
                <span>Alternar para Modo Escuro</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {themes.map((theme) => {
            const isActive = theme.id === activeThemeId;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectTheme(theme.id)}
                aria-pressed={isActive}
                className={`text-left rounded-lg p-3.5 transition-all flex flex-col gap-3 min-h-[44px] border focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  isActive
                    ? 'ring-2'
                    : 'hover:opacity-95'
                }`}
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                  boxShadow: isActive ? '0 0 0 1px var(--accent)' : undefined,
                  outlineColor: 'var(--accent)',
                }}
              >
                <ThemeMiniPreview theme={theme} />

                <div className="space-y-1 flex-1 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{theme.name}</span>
                    {isActive ? (
                      <span
                        className="inline-flex items-center gap-1 text-xs font-semibold shrink-0"
                        style={{ color: 'var(--accent-soft-text)' }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Ativo</span>
                      </span>
                    ) : (
                      <span className="text-xs bdt-text-muted shrink-0">
                        {theme.mode === 'dark' ? 'Escuro' : 'Claro'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs bdt-text-secondary leading-relaxed">
                    {theme.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1 text-[11px] font-mono bdt-text-muted">
                  <span
                    className="inline-block w-3 h-3 rounded-sm border border-black/15"
                    style={{ backgroundColor: theme.swatch.bg }}
                  />
                  <span
                    className="inline-block w-3 h-3 rounded-sm border border-black/15"
                    style={{ backgroundColor: theme.swatch.panel }}
                  />
                  <span
                    className="inline-block w-3 h-3 rounded-sm border border-black/15"
                    style={{ backgroundColor: theme.swatch.accent }}
                  />
                  <span className="ml-auto">{theme.swatch.accent}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {user.role === 'admin' && (
        <BackupSection
          user={user}
          onSelectTheme={onSelectTheme}
          onDataRestored={onDataRestored || (() => {})}
          autoBackupNotice={autoBackupNotice}
        />
      )}

      {/* Account Summary */}
      <section className="bdt-panel rounded-lg p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 text-sm">
          <div className="font-semibold">Conta Conectada</div>
          <div className="text-xs bdt-text-secondary">
            {user.name || user.email} ·{' '}
            <span className="font-mono">{user.email}</span> ·{' '}
            <span>{formatRoleLabel(user.role)}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="bdt-btn-secondary inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sair da Conta</span>
        </button>
      </section>
    </div>
  );
}
