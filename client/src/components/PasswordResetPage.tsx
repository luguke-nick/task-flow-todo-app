import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, CheckSquare, KeyRound, Mail } from 'lucide-react';
import { ApiError, api } from '../lib/api';

function PageFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <header className="px-4 sm:px-8 py-4">
        <a href="/" className="inline-flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
            <CheckSquare className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            TaskFlow
          </span>
        </a>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <section className="w-full max-w-md">
          <div className="mb-6 text-center">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {title}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{description}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/50 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none sm:p-8">
            {children}
          </div>
        </section>
      </main>
    </div>
  );
}

function ErrorMessage({ children }: { children: string }) {
  return (
    <div
      role="alert"
      className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
    >
      {children}
    </div>
  );
}

const inputClassName =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

const submitClassName =
  'w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.auth.forgotPassword(email.trim());
      setSent(true);
      setEmail('');
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to connect to the server. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageFrame
      title="Forgot your password?"
      description="Enter the email address associated with your account."
    >
      {sent ? (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <Mail className="h-6 w-6" aria-hidden="true" />
          </div>
          <p role="status" className="text-sm leading-6 text-slate-600 dark:text-slate-300">
            If an account with that email exists, password reset instructions have been sent.
          </p>
          <a
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to log in
          </a>
        </div>
      ) : (
        <>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
            <div>
              <label
                htmlFor="forgot-email"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Email address
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className={inputClassName}
              />
            </div>
            <button type="submit" disabled={submitting} className={submitClassName}>
              {submitting ? 'Sending instructions...' : 'Send reset link'}
            </button>
          </form>
          <div className="mt-5 text-center">
            <a
              href="/"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to log in
            </a>
          </div>
        </>
      )}
    </PageFrame>
  );
}

export function ResetPasswordPage() {
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 8 || newPassword.length > 128) {
      setError('Password must be between 8 and 128 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.auth.resetPassword({ token, newPassword });
      window.history.replaceState(null, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to connect to the server. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageFrame
      title="Choose a new password"
      description="Create a new password for your TaskFlow account."
    >
      {!token ? (
        <>
          <ErrorMessage>This password reset link is invalid or has expired.</ErrorMessage>
          <a
            href="/forgot-password"
            className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Request another reset link
          </a>
        </>
      ) : (
        <>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
            <div>
              <label
                htmlFor="new-password"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="At least 8 characters"
                className={inputClassName}
              />
            </div>
            <div>
              <label
                htmlFor="confirm-password"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter your new password"
                className={inputClassName}
              />
            </div>
            <button type="submit" disabled={submitting} className={submitClassName}>
              <span className="inline-flex items-center justify-center gap-2">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Updating password...' : 'Reset password'}
              </span>
            </button>
          </form>
        </>
      )}
    </PageFrame>
  );
}
