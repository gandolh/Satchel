import { useId } from "react";
import { useLogin, useSignInForm, useWardSignIn, type AuthError } from "../../vendor/ward/ward-auth-react.js";
import { Gate, GateMessage } from "../layout/Gate";
import { errorLine, field, fieldInput, fieldLabel } from "../layout/looks";
import { returnToFor } from "../ward";
import { loginMessage, sessionReasonMessage, wardSignInMessage } from "./messages";
import { Button } from "../components/ui/Button";

export interface LoginViewProps {
  wardEnabled: boolean;
  reason?: string;
  pending?: boolean;
  error?: AuthError | null;
  wardPending?: boolean;
  wardError?: AuthError | null;
  onLogin?: (username: string, password: string) => Promise<boolean>;
  onWard?: () => void;
  onDismissWard?: () => void;
}

export function LoginView({
  wardEnabled,
  reason,
  pending = false,
  error = null,
  wardPending = false,
  wardError = null,
  onLogin,
  onWard,
  onDismissWard,
}: LoginViewProps) {
  const id = useId();
  const { username, password, setUsername, setPassword, missing, usernameRef, passwordRef, submit } = useSignInForm({
    pending,
    ...(onLogin ? { login: onLogin } : {}),
  });
  const notice = sessionReasonMessage(reason);

  return (
    <Gate title="Sign in to Satchel" busy={pending || wardPending} className="w-full max-w-[340px]">
      {notice !== null && <GateMessage role="status">{notice}</GateMessage>}
      <form className="grid w-full gap-3 text-left" onSubmit={submit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor={`${id}-username`}>
            Username
          </label>
          <input
            id={`${id}-username`}
            className={fieldInput}
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            ref={usernameRef}
            aria-invalid={missing === "username" ? true : undefined}
            aria-describedby={missing === "username" ? `${id}-username-hint` : undefined}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          {missing === "username" && (
            <p id={`${id}-username-hint`} className={errorLine}>
              Enter your username.
            </p>
          )}
        </div>
        <div className={field}>
          <label className={fieldLabel} htmlFor={`${id}-password`}>
            Password
          </label>
          <input
            id={`${id}-password`}
            className={fieldInput}
            name="password"
            type="password"
            autoComplete="current-password"
            ref={passwordRef}
            aria-invalid={missing === "password" ? true : undefined}
            aria-describedby={missing === "password" ? `${id}-password-hint` : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {missing === "password" && (
            <p id={`${id}-password-hint`} className={errorLine}>
              Enter your password.
            </p>
          )}
        </div>
        {error !== null && (
          <p className={errorLine} role="alert">
            {loginMessage(error)}
          </p>
        )}
        <Button className="w-full" type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      {wardEnabled && (
        <>
          <p className="text-compact text-muted" aria-hidden="true">
            or
          </p>
          <Button variant="quiet" className="w-full" disabled={wardPending} onClick={onWard}>
            {wardPending ? "Opening Ward…" : "Sign in with Ward"}
          </Button>
          {wardError !== null && (
            <p className={errorLine} role="alert">
              {wardSignInMessage(wardError)}{" "}
              <button
                type="button"
                className="border-0 bg-transparent p-0 text-accent underline"
                onClick={onDismissWard}
              >
                Dismiss
              </button>
            </p>
          )}
        </>
      )}
    </Gate>
  );
}

export interface LoginPageProps {
  wardEnabled: boolean;
  reason: string | undefined;
}

export function LoginPage({ wardEnabled, reason }: LoginPageProps) {
  const { login, pending, error } = useLogin();
  const ward = useWardSignIn();
  return (
    <LoginView
      wardEnabled={wardEnabled}
      {...(reason !== undefined ? { reason } : {})}
      pending={pending}
      error={error}
      wardPending={ward.pending}
      wardError={ward.error}
      onLogin={login}
      onWard={() => void ward.signIn({ returnTo: returnToFor(window.location) })}
      onDismissWard={ward.reset}
    />
  );
}
