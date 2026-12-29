import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  getAuthClient,
  useChangePassword,
  useRenameUser,
  useSession,
  useSetLocalPassword,
  useWardLink,
  useWardSignOut,
  useWardUnlink,
  type AuthError,
} from "../../vendor/ward/ward-auth-react.js";
import { settingsMessage } from "../auth/messages";
import { clearDevice, clearIfSessionEnded, hasEnded, sessionIsSomebodyElses } from "../auth/session";
import { Button } from "../components/ui/Button";
import { Card } from "../layout/Card";
import { errorLine, field, fieldInput, fieldLabel } from "../layout/looks";

export function SignInMethods() {
  const session = useSession();
  const titleId = useId();
  if (session.status !== "signed_in") return null;
  const { user, ward } = session;
  return (
    <Card title="Sign in" titleId={titleId} className="gap-3">
      <ChangeUsername username={user.username} />
      {user.hasPassword ? <ChangePassword /> : <SetPassword />}
      {ward.enabled && (
        <WardAccount linked={ward.linked} hasPassword={user.hasPassword} fromWard={session.session.origin === "ward"} />
      )}
    </Card>
  );
}

function ErrorLine({ error }: { error: AuthError | null }) {
  return error === null ? null : (
    <p className={errorLine} role="alert">
      {settingsMessage(error)}
    </p>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  focusOn,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  focusOn?: unknown;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOn !== undefined && focusOn !== null) input.current?.focus();
  }, [focusOn]);
  return (
    <div className={field}>
      <label className={fieldLabel} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        ref={input}
        className={fieldInput}
        type="password"
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { changePassword, pending, error, done, reset } = useChangePassword();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending || current === "" || next === "") return;
    void changePassword(current, next).then((ok) => {
      if (ok) {
        setCurrent("");
        setNext("");
      }
    });
  };

  return (
    <form className="grid gap-3 border-t border-line pt-4" onSubmit={submit} onChange={reset}>
      <p className="text-muted">Your password signs you in even when Ward is down.</p>
      <PasswordField label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
      <PasswordField label="New password" value={next} onChange={setNext} autoComplete="new-password" />
      <ErrorLine error={error} />
      {done && error === null && (
        <p className="text-muted" role="status">
          Password changed. Your other sessions were signed out.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button variant="quiet" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Change password"}
        </Button>
      </div>
    </form>
  );
}

function SetPassword() {
  const [next, setNext] = useState("");
  const { setPassword, reauthenticate, reauthenticated, pending, error, reset } = useSetLocalPassword();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending || next === "") return;
    void setPassword(next).then((ok) => {
      if (ok) setNext("");
    });
  };

  return (
    <form className="grid gap-3 border-t border-line pt-4" onSubmit={submit} onChange={reset}>
      <p className="text-muted">
        You sign in with Ward. Set a password too, so you can still get in when Ward isn&rsquo;t answering.
      </p>
      {reauthenticated && (
        <p className="text-muted" role="status">
          Confirmed with Ward. Set the password now.
        </p>
      )}
      <PasswordField label="New password" value={next} onChange={setNext} autoComplete="new-password" />
      <ErrorLine error={error} />
      <div className="flex flex-wrap gap-3">
        <Button variant="quiet" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Set password"}
        </Button>
        {error?.code === "reauthentication_required" && (
          <Button variant="quiet" onClick={() => void reauthenticate()}>
            Sign in to Ward again
          </Button>
        )}
      </div>
    </form>
  );
}

function ChangeUsername({ username }: { username: string }) {
  const [next, setNext] = useState(username);
  const id = useId();
  const { renameUser, pending, error, done, reset } = useRenameUser();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = next.trim();
    if (pending || name === "" || name === username) return;
    void renameUser(name).then((ok) => {
      if (ok) setNext(name);
    });
  };

  return (
    <form className="grid gap-3" onSubmit={submit} onChange={reset}>
      <p className="text-muted">Everyone you chat with sees the new name, on old messages too.</p>
      <div className={field}>
        <label className={fieldLabel} htmlFor={id}>
          Username
        </label>
        <input
          id={id}
          className={fieldInput}
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
      </div>
      <ErrorLine error={error} />
      {done && error === null && (
        <p className="text-muted" role="status">
          Username changed.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button variant="quiet" type="submit" disabled={pending || next.trim() === username}>
          {pending ? "Saving…" : "Change username"}
        </Button>
      </div>
    </form>
  );
}

function WardAccount({ linked, hasPassword, fromWard }: { linked: boolean; hasPassword: boolean; fromWard: boolean }) {
  const link = useWardLink();
  const unlink = useWardUnlink();
  const out = useWardSignOut();
  const [asking, setAsking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");

  const submitLink = (event: FormEvent) => {
    event.preventDefault();
    if (link.pending || password === "") return;
    void link.link(password);
  };
  const submitUnlink = (event: FormEvent) => {
    event.preventDefault();
    if (unlink.pending || password === "") return;
    // An answer that is lost after its first line rejects, where one that never comes resolves false.
    void unlink
      .unlink(password)
      .catch(() => false)
      .then((ok) => {
        if (!ok) return clearIfSessionEnded();
        setConfirming(false);
        setPassword("");
        if (hasEnded(getAuthClient().getState())) clearDevice();
      });
  };
  const signOutOfWard = async () => {
    setAsking(true);
    const another = await sessionIsSomebodyElses();
    setAsking(false);
    if (another) return;
    const ok = await out.signOut().catch(() => false);
    await (ok ? clearDevice() : clearIfSessionEnded());
  };
  const cancel = () => {
    setConfirming(false);
    setPassword("");
    unlink.reset();
  };

  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <p className="text-muted">{linked ? "A Ward account is linked to this one." : "No Ward account is linked."}</p>
      {linked && !hasPassword && <p className="text-muted">Set a password above before you unlink Ward.</p>}
      {!linked && (
        <form className="grid gap-3" onSubmit={submitLink} onChange={link.reset}>
          <PasswordField
            label="Current password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            focusOn={link.error}
          />
          <ErrorLine error={link.error} />
          <div className="flex flex-wrap gap-3">
            <Button variant="quiet" type="submit" disabled={link.pending}>
              {link.pending ? "Going to Ward…" : "Link Ward"}
            </Button>
          </div>
        </form>
      )}
      {linked && !confirming && (
        <div className="flex flex-wrap gap-3">
          <Button variant="quiet" disabled={!hasPassword} onClick={() => setConfirming(true)}>
            Unlink Ward
          </Button>
        </div>
      )}
      {linked && confirming && (
        <form className="grid gap-3" onSubmit={submitUnlink} onChange={unlink.reset}>
          <PasswordField
            label="Current password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            focusOn={unlink.error}
          />
          <ErrorLine error={unlink.error} />
          <div className="flex flex-wrap gap-3">
            <Button variant="danger" type="submit" disabled={unlink.pending}>
              {unlink.pending ? "Unlinking…" : "Unlink Ward"}
            </Button>
            <Button variant="quiet" onClick={cancel}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      <ErrorLine error={out.error} />
      {fromWard && (
        <div className="flex flex-wrap gap-3">
          <Button variant="quiet" disabled={out.pending || asking} onClick={() => void signOutOfWard()}>
            Sign out of Ward too
          </Button>
        </div>
      )}
    </div>
  );
}
