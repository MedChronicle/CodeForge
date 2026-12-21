import { useCallback, useId, useMemo, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff } from 'lucide-react';
import { AuthLayout } from '../components/auth/AuthLayout';
import { Button } from '../components/ui/Button';
import { useAuthStore } from '../store/authStore';
import { apiErrorMessage } from '../lib/utils';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INPUT_CLASS = 'mt-2 w-full rounded-xl border bg-white/[.05] px-4 py-3 outline-none transition focus:border-violet';

type FormState = { displayName: string; email: string; password: string };
type FieldErrors = Partial<Record<keyof FormState, string>>;

/* ------------------------------------------------------------------ */
/* Password rules: one source of truth for validation AND the checklist */
/* ------------------------------------------------------------------ */

const PASSWORD_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (p: string) => p.length >= 8 },
  { id: 'number', label: 'Contains a number', test: (p: string) => /\d/.test(p) },
  { id: 'letter', label: 'Contains a letter', test: (p: string) => /[a-zA-Z]/.test(p) },
] as const;

/** 0–4 score used for the strength bar; rewards length and variety. */
function passwordStrength(password: string) {
  if (!password) return 0;
  let score = PASSWORD_RULES.filter((rule) => rule.test(password)).length; // 0-3
  if (password.length >= 12) score += 1;
  if (/[^a-zA-Z0-9]/.test(password) && /[A-Z]/.test(password)) score += 1;
  return Math.min(4, Math.max(1, score - 1));
}

const STRENGTH = [
  { label: '', color: '' },
  { label: 'Weak', color: 'bg-coral' },
  { label: 'Fair', color: 'bg-amber' },
  { label: 'Good', color: 'bg-cyan' },
  { label: 'Strong', color: 'bg-mint' },
];

function validate(form: FormState): FieldErrors {
  const errors: FieldErrors = {};
  const name = form.displayName.trim();
  if (name.length < 2) errors.displayName = 'Enter your name (at least 2 characters).';
  if (!form.email.trim()) errors.email = 'Enter your email address.';
  else if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = 'That email doesn’t look right.';
  const failing = PASSWORD_RULES.find((rule) => !rule.test(form.password));
  if (failing) errors.password = `Password needs: ${failing.label.toLowerCase()}.`;
  return errors;
}

/* ------------------------------------------------------------------ */
/* Field (identical to the one in LoginPage: move both to a shared file) */
/* ------------------------------------------------------------------ */

function Field({ label, error, trailing, children, ...inputProps }: { label: string; error?: string; trailing?: ReactNode; children?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className={`${INPUT_CLASS} ${error ? 'border-coral/60' : 'border-white/10'} ${trailing ? 'pr-12' : ''}`}
          {...inputProps}
        />
        {trailing && <div className="absolute right-2 top-1/2 mt-1 -translate-y-1/2">{trailing}</div>}
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-coral">
          {error}
        </p>
      )}
      {children}
    </div>
  );
}

function PasswordFeedback({ password }: { password: string }) {
  const strength = passwordStrength(password);
  const { label, color } = STRENGTH[strength];

  if (!password) return null;
  return (
    <div className="mt-3 space-y-2" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" aria-hidden>
          {[1, 2, 3, 4].map((segment) => (
            <div key={segment} className={`h-1.5 flex-1 rounded-full transition-colors ${segment <= strength ? color : 'bg-white/[.08]'}`} />
          ))}
        </div>
        <span className="w-12 text-right text-xs text-slate-400">{label}</span>
      </div>
      <ul className="grid gap-1 text-xs sm:grid-cols-2">
        {PASSWORD_RULES.map((rule) => {
          const ok = rule.test(password);
          return (
            <li key={rule.id} className={`flex items-center gap-1.5 ${ok ? 'text-mint' : 'text-slate-500'}`}>
              <Check size={12} className={ok ? '' : 'opacity-30'} />
              {rule.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function RegisterPage() {
  const navigate = useNavigate();
  const signUp = useAuthStore((state) => state.signUp);

  const [form, setForm] = useState<FormState>({ displayName: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Typing in a field clears only that field's error.
  const update = useCallback(
    (key: keyof FormState) => (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setForm((prev) => ({ ...prev, [key]: value }));
      setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    },
    [],
  );

  const passwordOk = useMemo(() => PASSWORD_RULES.every((rule) => rule.test(form.password)), [form.password]);

  const submit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (loading) return;

      const errors = validate(form);
      setFieldErrors(errors);
      setError('');
      if (Object.keys(errors).length) {
        // Move focus to the first invalid field so keyboard users aren't left guessing.
        const first = (['displayName', 'email', 'password'] as const).find((key) => errors[key]);
        document.querySelector<HTMLInputElement>(`input[name="${first}"]`)?.focus();
        return;
      }

      setLoading(true);
      try {
        await signUp(form.email.trim(), form.password, form.displayName.trim());
        navigate('/onboarding', { replace: true });
      } catch (err) {
        setError(apiErrorMessage(err, 'Unable to create your account.'));
      } finally {
        setLoading(false);
      }
    },
    [form, loading, signUp, navigate],
  );

  return (
    <AuthLayout title="Build your edge." subtitle="A few honest answers. Then a practice system that meets you where you are.">
      <form onSubmit={submit} noValidate className="space-y-5">
        <Field label="Name" name="displayName" autoComplete="name" autoFocus required value={form.displayName} error={fieldErrors.displayName} onChange={update('displayName')} placeholder="Alex Morgan" />

        <Field label="Email" name="email" type="email" inputMode="email" autoComplete="email" required value={form.email} error={fieldErrors.email} onChange={update('email')} placeholder="you@example.com" />

        <Field
          label="Password"
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          required
          value={form.password}
          error={fieldErrors.password}
          onChange={update('password')}
          onKeyUp={(event) => setCapsLock(event.getModifierState('CapsLock'))}
          onBlur={() => setCapsLock(false)}
          placeholder="At least 8 characters + a number"
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="rounded-lg p-2 text-slate-500 transition hover:text-white"
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          }
        >
          {capsLock && (
            <p className="mt-1.5 text-xs text-amber" role="status">
              Caps Lock is on.
            </p>
          )}
          <PasswordFeedback password={form.password} />
        </Field>

        {error && (
          <div role="alert" className="rounded-xl border border-coral/25 bg-coral/10 p-3 text-sm text-coral">
            {error}
          </div>
        )}

        <Button type="submit" loading={loading} disabled={loading || (form.password.length > 0 && !passwordOk)} className="w-full">
          Create my account
        </Button>
      </form>

      <p className="mt-7 text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-cyan hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
