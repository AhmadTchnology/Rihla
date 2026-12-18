import { useEffect, useState } from 'react';
import { scenes } from './Scenes';
import { useI18n } from '../lib/i18n';

/**
 * Background slideshow. Slides are lightweight SVG scenes; to use photos instead,
 * replace `<Scene />` with an <img src=... /> (keep width/height 100% and object-fit: cover).
 */
export function HeroSlides() {
  const { lang, tr } = useI18n();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) setI((n) => (n + 1) % scenes.length); }, 6500);
    return () => clearInterval(t);
  }, [paused]);

  return (
    <>
      <div className="hero-bg" aria-hidden="true">
        {scenes.map(({ id, Scene }, n) => (
          <div key={id} className="hero-slide" data-active={n === i}><Scene /></div>
        ))}
      </div>
      <div className="hero-dots" role="group" aria-label={tr('صور الخلفية', 'Background slides')}>
        <span className="hero-cap" aria-live="off">{lang === 'ar' ? scenes[i].ar : scenes[i].en}</span>
        {scenes.map((s, n) => (
          <button key={s.id} className="dot" data-active={n === i} onClick={() => { setI(n); setPaused(true); }} aria-label={lang === 'ar' ? s.ar : s.en} aria-current={n === i} />
        ))}
      </div>
    </>
  );
}
