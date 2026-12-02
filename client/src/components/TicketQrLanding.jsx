import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert, Ticket } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../utils/api.js';

export const TicketQrLanding = () => {
  const { user, loading: authLoading } = useAuth();
  const ticketCode = new URLSearchParams(window.location.search).get('ticketCode')?.trim();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const isStaff = user?.role === 'organizer' || user?.role === 'admin';

  const verifyTicket = async () => {
    if (!ticketCode || !isStaff || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const response = await api.verifyTicket(ticketCode);
      setResult({ kind: response.alreadyCheckedIn ? 'warning' : 'success', message: response.message });
    } catch (error) {
      setResult({ kind: 'error', message: error.message || 'This ticket could not be verified.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="ticket-qr-page">
      <section className="glass-card ticket-qr-card" aria-live="polite">
        {authLoading ? (
          <p className="ticket-qr-eyebrow">Checking RVU access…</p>
        ) : !isStaff ? (
          <>
            <ShieldAlert className="ticket-qr-icon is-protected" size={34} />
            <p className="ticket-qr-eyebrow">RV University · Protected check-in</p>
            <h1>QR check-in is restricted</h1>
            <p className="ticket-qr-message">Sorry, you cannot access or scan this QR code because you are not an organizer from RVU.</p>
          </>
        ) : (
          <>
            <Ticket className="ticket-qr-icon" size={34} />
            <p className="ticket-qr-eyebrow">RV University · Staff verification</p>
            <h1>Verify ticket entry</h1>
            {ticketCode ? <p className="ticket-qr-message">Ticket code: <strong>{ticketCode}</strong></p> : <p className="ticket-qr-message">This ticket link is missing its ticket code.</p>}
            {ticketCode && <button type="button" className="btn btn-primary ticket-qr-verify" onClick={verifyTicket} disabled={busy}>{busy ? 'Verifying…' : 'Verify ticket'}</button>}
            {result && <p className={`ticket-qr-result is-${result.kind}`} role="status">{result.kind === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}{result.message}</p>}
          </>
        )}
      </section>
    </main>
  );
};
