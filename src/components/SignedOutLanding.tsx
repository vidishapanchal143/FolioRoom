import { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, FolderOpen, Layers, MessageSquareText, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types';

import HERO_IMAGE from '../assets/images/dealroom_connect_hero_1798305569335.jpg';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
  theme,
  onChangeTheme,
}: SignedOutLandingProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      {/* Strict 3-zone top bar */}
      <header className="sticky top-0 z-30 w-full border-b border-[var(--border)] surface-glass">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-semibold tracking-tight text-[var(--foreground)] whitespace-nowrap shrink-0">
            FolioRoom
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--muted)]">
            <a
              href="#capabilities"
              className="hover:text-[var(--foreground)] transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#organization"
              className="hover:text-[var(--foreground)] transition-colors whitespace-nowrap shrink-0"
            >
              Organization
            </a>
            <a
              href="#privacy"
              className="hover:text-[var(--foreground)] transition-colors whitespace-nowrap shrink-0"
            >
              Permissions
            </a>
          </nav>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="btn-sheen px-4 py-2 text-sm font-medium rounded-lg bg-[var(--foreground)] text-[var(--background)] hover:opacity-90 transition-opacity disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSigningIn ? 'Connecting…' : 'Connect Drive'}
            </button>
          </div>
        </div>
      </header>

      {/* Main editorial split hero */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <motion.div
              className="lg:col-span-6 flex flex-col justify-center"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
            >
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.06, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                className="text-xs font-medium tracking-wide text-[var(--muted)] mb-4"
              >
                Google Drive Client Workspace
              </motion.p>
              <motion.h1
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.12, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="font-display text-4xl sm:text-5xl font-medium tracking-tight leading-[1.08] text-[var(--foreground)] text-balance mb-5"
              >
                Every project folder, ready for the client room.
              </motion.h1>
              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2, duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
                className="text-base text-[var(--foreground-secondary)] leading-relaxed max-w-xl mb-8"
              >
                Connect your Google Drive to turn nested project folders into curated, searchable
                deal rooms—complete with live deliverable previews, structured phase groupings,
                uploads, and review notes.
              </motion.p>

              <div className="flex flex-wrap items-center gap-4 mb-6">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="block w-full h-full"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isSigningIn ? 'Signing in…' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeTheme(theme === 'dark' ? 'editorial' : 'dark')}
                  className="inline-flex items-center gap-2 px-3.5 h-11 rounded-md border border-[var(--border)] text-sm font-medium text-[var(--foreground-secondary)] hover:bg-[var(--surface)] transition-colors whitespace-nowrap shrink-0"
                  aria-label="Toggle color theme"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-4 h-4" />
                      Light view
                    </>
                  ) : (
                    <>
                      <Moon className="w-4 h-4" />
                      Dark view
                    </>
                  )}
                </button>
              </div>

              {notice && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-lg border border-red-300 dark:border-red-800/80 bg-[var(--surface)] text-sm text-red-800 dark:text-red-300 max-w-xl"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
              )}

              <p className="text-xs text-[var(--muted)] mt-4">
                Accesses your Google Drive only with your permission · Tokens remain strictly in
                memory for your session.
              </p>
            </motion.div>

            <motion.div
              className="lg:col-span-6"
              initial={{ opacity: 0, scale: 0.97, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: 0.14, duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="group relative h-full min-h-[320px] lg:min-h-[420px] rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--surface-subtle)] shadow-[var(--shadow-card-hover)]">
                {!imageError ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Minimalist architectural desk with linen presentation folios in natural daylight"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="w-full h-full object-cover animate-cover-breath"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-10 text-center bg-gradient-to-br from-[var(--surface)] to-[var(--surface-subtle)]">
                    <FolderOpen className="w-10 h-10 text-[var(--muted)] mb-3" />
                    <p className="font-display text-lg text-[var(--foreground)]">
                      FolioRoom Workspace
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </section>

        {/* Quiet 3-column capability band */}
        <section
          id="capabilities"
          className="border-t border-[var(--border)] bg-[var(--surface)]"
        >
          <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-3 gap-6">
            <motion.div
              id="organization"
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="card-interactive p-6 rounded-xl border border-[var(--border)] bg-[var(--background)]/50 hover:border-[var(--border-strong)]"
            >
              <Layers className="w-5 h-5 text-[var(--accent)] mb-3" />
              <h2 className="text-base font-semibold text-[var(--foreground)] mb-1.5">
                Three presentation views
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Switch effortlessly between visual deliverable cards, a sortable index table with
                a folder tree, and curated project phase sections.
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ delay: 0.08, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="card-interactive p-6 rounded-xl border border-[var(--border)] bg-[var(--background)]/50 hover:border-[var(--border-strong)]"
            >
              <FolderOpen className="w-5 h-5 text-[var(--accent)] mb-3" />
              <h2 className="text-base font-semibold text-[var(--foreground)] mb-1.5">
                Direct Google Drive sync
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Files stay inside your Google Drive. Browse subfolders, upload deliverables,
                create folders, rename, move, or trash items with explicit confirmation dialogs.
              </p>
            </motion.div>
            <motion.div
              id="privacy"
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ delay: 0.16, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="card-interactive p-6 rounded-xl border border-[var(--border)] bg-[var(--background)]/50 hover:border-[var(--border-strong)]"
            >
              <MessageSquareText className="w-5 h-5 text-[var(--accent)] mb-3" />
              <h2 className="text-base font-semibold text-[var(--foreground)] mb-1.5">
                Multi-room cloud directory
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Save multiple client deal rooms, custom phase tags, and file-level review notes
                securely to your private account across devices.
              </p>
            </motion.div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] py-6">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--muted)]">
          <span>FolioRoom</span>
          <span>Connected directly to Google Drive · No sample or placeholder files</span>
        </div>
      </footer>
    </div>
  );
}
