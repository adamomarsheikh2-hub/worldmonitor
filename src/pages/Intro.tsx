import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useIntroGlobe } from './useIntroGlobe';
import styles from './Intro.module.css';
import { LS_THEME } from '../lib/constants';
import { LS_RAIL_MIN, globeFitK } from '../lib/globeHandoff';

const LS_INTRO_THEME = 'asteriaIntroTheme';

function readIntroTheme(): boolean {
  try {
    return localStorage.getItem(LS_INTRO_THEME) === 'light';
  } catch {
    return false;
  }
}

export function Intro() {
  const navigate = useNavigate();
  const [light, setLight] = useState<boolean>(readIntroTheme);
  const [exiting, setExiting] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useIntroGlobe(boxRef, canvasRef, light);

  // Enter: fade the text, then shrink + move the globe to exactly where the
  // dashboard globe sits, so the monitor builds around it seamlessly.
  const enterMonitor = () => {
    if (exiting) return;
    const box = boxRef.current;
    if (box) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // Dashboard globe geometry (mirrors the .stage layout + D3 sizing).
      let railMin = false;
      try {
        // The Markets rail can't be minimised.
        railMin = localStorage.getItem(LS_RAIL_MIN) === '1' && localStorage.getItem('wmMode') !== 'markets';
      } catch {
        /* ignore */
      }
      const stageRight = vw > 1180 && !railMin ? 392 : 0;
      const stageW = vw - stageRight;
      const dashCx = stageW / 2;
      const dashCy = vh / 2;
      // Top bar + Breaking strip above the globe (mirrors the .app spacing
      // tokens in index.css: --topbar-top, --topbar-h, 2 × --gap, --ticker-h).
      const chrome = vw <= 560 ? 10 + 92 + 16 + 30 : vw <= 1100 ? 18 + 108 + 24 + 30 : 18 + 66 + 24 + 30;
      const baseR = Math.min(stageW, vh) / 2 - 26;
      const dashR = baseR * globeFitK(vh, baseR, chrome);
      // Intro globe geometry (mirrors useIntroGlobe.sizeCanvas).
      const introCx = vw * (vw < 820 ? 1.02 : 0.985);
      const introCy = vh / 2;
      const introR = Math.max(220, Math.min(vh * 0.62, vw * 0.6));
      box.style.transform = `translate(${dashCx - introCx}px, ${dashCy - introCy}px) scale(${dashR / introR})`;
    }
    // Carry the intro's light/dark choice into the dashboard so entering doesn't
    // switch colour scheme.
    try {
      localStorage.setItem(LS_THEME, light ? 'warm' : 'navy');
    } catch {
      /* ignore */
    }
    setExiting(true);
    window.setTimeout(() => navigate('/app'), 700);
  };

  useEffect(() => {
    try {
      localStorage.setItem(LS_INTRO_THEME, light ? 'light' : 'navy');
    } catch {
      /* ignore */
    }
  }, [light]);

  return (
    <div
      className={`${styles.stage} ${light ? styles.light : ''} ${exiting ? styles.exiting : ''}`}
      data-screen-label="Intro"
    >
      <div className={styles.globeBox} ref={boxRef}>
        <div className={styles.glow} />
        <div className={styles.sphereFallback} />
        <canvas className={styles.globeCanvas} ref={canvasRef} />
      </div>

      <header className={styles.topbar}>
        <div className={styles.brand}>
          <span className={styles.mk}>✦</span>
          <div className={styles.bname}>Asteria Sentinel</div>
        </div>
      </header>

      <main className={styles.content}>
        <span className={styles.tick} />
        <div className={styles.eyebrow}>
          Global<span className={styles.sep}>·</span>World Monitor
        </div>
        <h1 className={styles.headline}>
          The world,
          <br />
          continuously watched.
        </h1>
        <p className={styles.sub}>
          Every country, every flashpoint — news, government, threat levels and markets,
          scored and surfaced the moment they move.
        </p>
        <button className={styles.cta} onClick={enterMonitor}>
          <span>Enter the monitor</span>
          <span className={styles.ln} />
        </button>
      </main>

      <button
        className={styles.navyToggle}
        onClick={() => setLight((v) => !v)}
        aria-label="Toggle theme"
      >
        <span className={styles.nd} />
        <span className={styles.nl}>{light ? 'LIGHT' : 'NAVY'}</span>
      </button>
    </div>
  );
}
