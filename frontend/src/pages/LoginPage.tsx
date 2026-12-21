import { useCallback, useId, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { AuthLayout } from '../components/auth/AuthLayout';
import { Button } from '../components/ui/Button';
import { useAuthStore } from '../store/authStore';
import { apiErrorMessage } from '../lib/utils';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INPUT_CLASS =
  'mt-2 w-full rounded-xl border bg-white/[.05] px-4 py-3 outline-none transition focus:border-violet';

interface FieldErrors {
  email?: string;
  password?: string;
}

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!email.trim()) errors.email = 'Enter your email address.';
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'That email doesn’t look right.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
}

/** Only allow in-app redirects, never an external URL (open-redirect protection). */
function safeRedirect(from: unknown): string {
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/app';
}

/* ------------------------------------------------------------------ */
/* Accessible field with inline error                                   */
/* ------------------------------------------------------------------ */

function Field({
  label,
  error,
  trailing,
  ...inputProps
}: { label: string; error?: string; trailing?: React.ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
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
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useAuthStore((state) => state.signIn);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const submit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (loading) return; // guards against double-submit (e.g. Enter key spam)

      const errors = validate(email, password);
      setFieldErrors(errors);
      setError('');
      if (Object.keys(errors).length) return;

      setLoading(true);
      try {
        await signIn(email.trim(), password);
        // Send the user back to the page that bounced them to /login, if any.
        navigate(safeRedirect((location.state as { from?: string } | null)?.from), { replace: true });
      } catch (err) {
        setError(apiErrorMessage(err, 'Unable to sign in. Check your details.'));
        setPassword(''); // don't leave a failed password sitting in state
      } finally {
        setLoading(false);
      }
    },
    [email, password, loading, signIn, navigate, location.state],
  );

  return (
    <AuthLayout title="Welcome back." subtitle="Pick up exactly where your momentum left off.">
      <form onSubmit={submit} noValidate className="space-y-5">
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoFocus
          required
          value={email}
          error={fieldErrors.email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
          placeholder="you@example.com"
        />

        <div>
          <Field
            label="Password"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            required
            value={password}
            error={fieldErrors.password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }}
            onKeyUp={(event) => setCapsLock(event.getModifierState('CapsLock'))}
            onBlur={() => setCapsLock(false)}
            placeholder="••••••••"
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
          />
          {capsLock && (
            <p className="mt-1.5 text-xs text-amber" role="status">
              Caps Lock is on.
            </p>
          )}
        </div>

        {/* role="alert" makes screen readers announce the failure immediately */}
        {error && (
          <div role="alert" className="rounded-xl border border-coral/25 bg-coral/10 p-3 text-sm text-coral">
            {error}
          </div>
        )}

        <Button type="submit" loading={loading} disabled={loading} className="w-full">
          Enter the forge
        </Button>
      </form>

      <p className="mt-7 text-center text-sm text-slate-500">
        New here?{' '}
        <Link to="/register" className="font-semibold text-cyan hover:underline">
          Create your sheet
        </Link>
      </p>
    </AuthLayout>
  );
}
