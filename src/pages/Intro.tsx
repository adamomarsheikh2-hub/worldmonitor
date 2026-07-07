import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useIntroGlobe } from './useIntroGlobe';
import styles from './Intro.module.css';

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

  // Enter: fade the text, zoom + centre the globe, then hand off to the monitor.
  const enterMonitor = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => navigate('/app'), 560);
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
          UAE<span className={styles.sep}>·</span>World Monitor
        </div>
        <h1 className={styles.headline}>
          The world,
          <br />
          continuously watched.
        </h1>
        <p className={styles.sub}>
          Strategic news and country intelligence, read through a UAE lens — every signal scored,
          ranked, and surfaced the moment it moves.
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
