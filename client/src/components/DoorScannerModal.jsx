import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { AlertCircle, Camera, CheckCircle2, ImagePlus, QrCode, ShieldAlert, Ticket, X } from 'lucide-react';
import { api } from '../utils/api.js';

const canScan = (role) => role === 'organizer' || role === 'admin';

const getTicketCode = (rawValue) => {
  const raw = String(rawValue || '').trim();
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      const code = url.searchParams.get('ticketCode');
      if (code) return code.trim().toUpperCase();
    } catch {
      // Fall through to the standard QR payload checks.
    }
  }
  if (!raw.startsWith('{')) return raw.toUpperCase();
  try {
    const payload = JSON.parse(raw);
    const key = Object.keys(payload).find((name) => name.toLowerCase() === 'ticketcode');
    return typeof payload[key] === 'string' ? payload[key].trim().toUpperCase() : raw.toUpperCase();
  } catch {
    return raw.toUpperCase();
  }
};

export const DoorScannerModal = ({ onClose, onScanSuccess, userRole }) => {
  const [activeTab, setActiveTab] = useState('camera');
  const [inputCode, setInputCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [cameraState, setCameraState] = useState('idle');
  const [cameraMessage, setCameraMessage] = useState('');
  const [result, setResult] = useState(null);
  const scannerRef = useRef(null);
  const scanLockRef = useRef(false);
  const allowed = canScan(userRole);

  const stopCamera = async () => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    try {
      if (scanner.isScanning) await scanner.stop();
    } catch {
      // The camera can already be stopped after a successful scan.
    }
    try {
      scanner.clear();
    } catch {
      // The reader may already have been cleared during modal close.
    }
    scannerRef.current = null;
    setCameraState('idle');
  };

  const handleVerify = async (value, lockAlreadyHeld = false) => {
    if (!allowed || (scanLockRef.current && !lockAlreadyHeld)) return;
    const code = getTicketCode(value || inputCode);
    if (!code) return;

    scanLockRef.current = true;
    setLoading(true);
    setResult(null);
    try {
      const data = await api.verifyTicket(code);
      if (data.success && !data.alreadyCheckedIn) {
        setResult({ status: 'success', message: data.message, attendee: data.registration });
        onScanSuccess?.(data.registration);
      } else if (data.alreadyCheckedIn) {
        setResult({ status: 'duplicate', message: data.message, attendee: data.registration });
      }
    } catch (err) {
      setResult({
        status: err.status === 403 ? 'protected' : 'error',
        message: err.message || 'This ticket could not be verified.'
      });
    } finally {
      setLoading(false);
      setInputCode('');
      scanLockRef.current = false;
    }
  };

  const startCamera = async () => {
    if (!allowed || cameraState === 'starting' || cameraState === 'scanning') return;
    setResult(null);
    setCameraMessage('');
    setCameraState('starting');
    try {
      await stopCamera();
      const scanner = new Html5Qrcode('qr-reader', { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: (width, height) => {
          const side = Math.max(160, Math.min(260, Math.floor(Math.min(width, height) * 0.72)));
          return { width: side, height: side };
        } },
        async (decodedText) => {
          if (scanLockRef.current) return;
          scanLockRef.current = true;
          setCameraState('checking');
          await stopCamera();
          await handleVerify(decodedText, true);
        },
        () => {}
      );
      setCameraState('scanning');
    } catch (err) {
      await stopCamera();
      setCameraState('idle');
      setCameraMessage(err.message?.toLowerCase().includes('permission')
        ? 'Allow camera access in your browser, then try again.'
        : 'Could not start the camera. Try uploading the QR image or entering the ticket code.');
    }
  };

  const scanImage = async (file) => {
    if (!file || !allowed || scanLockRef.current) return;
    scanLockRef.current = true;
    setResult(null);
    setCameraMessage('Reading QR image…');
    try {
      await stopCamera();
      const scanner = new Html5Qrcode('qr-reader', { verbose: false });
      scannerRef.current = scanner;
      const decoded = await scanner.scanFile(file, true);
      await stopCamera();
      setCameraMessage('');
      await handleVerify(decoded, true);
    } catch {
      await stopCamera();
      setCameraMessage('No readable QR code found in that image. Try a clearer image or use the camera.');
    } finally {
      scanLockRef.current = false;
    }
  };

  useEffect(() => () => {
    const scanner = scannerRef.current;
    if (scanner) {
      if (scanner.isScanning) scanner.stop().catch(() => {});
      try { scanner.clear(); } catch {}
      scannerRef.current = null;
    }
  }, []);

  const resultTone = result?.status === 'success' ? 'success'
    : result?.status === 'duplicate' ? 'warning'
      : result?.status === 'protected' ? 'protected' : 'error';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal-content scanner-modal" onClick={(event) => event.stopPropagation()} aria-labelledby="scanner-title">
        <header className="scanner-header">
          <div className="scanner-title-group">
            <span className="scanner-title-icon"><QrCode size={20} /></span>
            <div>
              <h2 id="scanner-title">Door check-in</h2>
              <p>Scan a student ticket to verify entry</p>
            </div>
          </div>
          <button type="button" className="scanner-close" onClick={onClose} aria-label="Close scanner"><X size={20} /></button>
        </header>

        {!allowed ? (
          <div className="scanner-protected" role="alert">
            <ShieldAlert size={28} />
            <div>
              <strong>QR check-in is protected</strong>
              <p>Sorry, only organizers and the dean can scan tickets and approve entry.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="scanner-tabs" role="tablist" aria-label="Ticket verification method">
              <button type="button" role="tab" aria-selected={activeTab === 'camera'} className={activeTab === 'camera' ? 'is-active' : ''} onClick={() => { setActiveTab('camera'); setResult(null); }}>
                <Camera size={16} /> Scan QR
              </button>
              <button type="button" role="tab" aria-selected={activeTab === 'code'} className={activeTab === 'code' ? 'is-active' : ''} onClick={() => { stopCamera(); setActiveTab('code'); setResult(null); }}>
                <Ticket size={16} /> Enter code
              </button>
            </div>

            {activeTab === 'camera' ? (
              <div className="scanner-camera-panel">
                <div className={`scanner-viewfinder ${cameraState === 'scanning' ? 'is-scanning' : ''}`}>
                  <div id="qr-reader" className="scanner-reader" />
                  {cameraState !== 'scanning' && cameraState !== 'checking' && (
                    <div className="scanner-camera-placeholder">
                      <QrCode size={38} />
                      <strong>{cameraState === 'starting' ? 'Starting camera…' : 'Camera is off'}</strong>
                      <span>Position the ticket QR inside the frame</span>
                    </div>
                  )}
                  {cameraState === 'scanning' && <span className="scanner-frame" aria-hidden="true" />}
                </div>
                <div className="scanner-actions">
                  {cameraState === 'scanning' ? (
                    <button type="button" className="btn btn-secondary scanner-primary-action" onClick={stopCamera}>Stop camera</button>
                  ) : (
                    <button type="button" className="btn btn-primary scanner-primary-action" onClick={startCamera} disabled={cameraState === 'starting' || cameraState === 'checking'}>
                      <Camera size={17} /> {cameraState === 'starting' ? 'Starting…' : 'Start camera'}
                    </button>
                  )}
                  <label className="btn btn-outline scanner-upload-action">
                    <ImagePlus size={17} /> Upload QR image
                    <input type="file" accept="image/*" onChange={(event) => { scanImage(event.target.files?.[0]); event.target.value = ''; }} />
                  </label>
                </div>
                <p className="scanner-hint">Camera access is requested only after you tap Start camera.</p>
                {cameraMessage && <p className="scanner-camera-message" role="status">{cameraMessage}</p>}
              </div>
            ) : (
              <form className="scanner-manual-form" onSubmit={(event) => { event.preventDefault(); handleVerify(); }}>
                <label htmlFor="ticket-code">Ticket code</label>
                <div className="scanner-manual-row">
                  <input id="ticket-code" type="text" className="input" placeholder="e.g. VEN-8906" value={inputCode} onChange={(event) => setInputCode(event.target.value)} autoComplete="off" />
                  <button type="submit" className="btn btn-primary" disabled={loading || !inputCode.trim()}>{loading ? 'Checking…' : 'Verify'}</button>
                </div>
                <p className="scanner-hint">You can also use the QR tab to scan with a camera or image.</p>
              </form>
            )}

            {result && (
              <div className={`scanner-result is-${resultTone}`} role={result.status === 'success' ? 'status' : 'alert'}>
                <div className="scanner-result-heading">
                  {result.status === 'success' ? <CheckCircle2 size={21} /> : <AlertCircle size={21} />}
                  <strong>{result.status === 'success' ? 'Entry approved' : result.status === 'duplicate' ? 'Already checked in' : result.status === 'protected' ? 'Check-in protected' : 'Entry denied'}</strong>
                </div>
                <p>{result.message}</p>
                {result.attendee && <div className="scanner-attendee">{result.attendee.userName} · {result.attendee.userUsn}<span>{result.attendee.eventTitle}</span></div>}
                {result.status !== 'protected' && <button type="button" className="scanner-scan-again" onClick={() => { setResult(null); setActiveTab('camera'); }}>Scan another ticket</button>}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
