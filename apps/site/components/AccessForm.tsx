'use client';

import { useId, useState, type FormEvent } from 'react';
import { access } from '@/lib/content';

type State = 'idle' | 'sending' | 'sent' | 'failed';

/** The early-access request. It confirms only after the endpoint has accepted it. */
export function AccessForm() {
  const [state, setState] = useState<State>('idle');
  const [email, setEmail] = useState('');
  const [building, setBuilding] = useState('');
  const [emailError, setEmailError] = useState('');
  const emailId = useId();
  const buildingId = useId();
  const errorId = useId();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    // A field people never see; a filled one means a bot.
    if ((form.elements.namedItem('website') as HTMLInputElement).value) return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setEmailError('Enter an email address, like name@example.com.');
      (form.elements.namedItem('email') as HTMLInputElement).focus();
      return;
    }
    setEmailError('');
    setState('sending');
    try {
      const res = await fetch(access.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: value, building: building.trim() }),
      });
      setState(res.ok ? 'sent' : 'failed');
    } catch {
      setState('failed');
    }
  }

  if (state === 'sent') {
    return (
      <p className="form__done" role="status">
        Request sent. We will write to {email.trim()}.
      </p>
    );
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="form__field">
        <label htmlFor={emailId}>Email</label>
        <input
          id={emailId}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? errorId : undefined}
        />
        {emailError && (
          <p id={errorId} className="form__error">
            {emailError}
          </p>
        )}
      </div>
      <div className="form__field">
        <label htmlFor={buildingId}>What your agent does (optional)</label>
        <input
          id={buildingId}
          name="building"
          type="text"
          maxLength={300}
          value={building}
          onChange={(e) => setBuilding(e.target.value)}
        />
      </div>
      <input
        className="form__trap"
        name="website"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />
      <button type="submit" className="btn btn--primary btn--xl" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending request…' : 'Request early access'}
      </button>
      {state === 'failed' && (
        <p className="form__error" role="alert">
          The request was not sent. Check your connection and send it again.
        </p>
      )}
      <p className="form__note">Your email is used only to reply about early access.</p>
    </form>
  );
}
