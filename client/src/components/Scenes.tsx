import type { ReactNode } from 'react';

const Svg = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">{children}</svg>
);
const Sky = ({ id, stops }: { id: string; stops: [number, string][] }) => (
  <>
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        {stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
      </linearGradient>
    </defs>
    <rect width="1600" height="900" fill={`url(#${id})`} />
  </>
);

export function Istanbul() {
  return (
    <Svg>
      <Sky id="sk-ist" stops={[[0, '#0f3b57'], [0.62, '#e58e63'], [1, '#f6c38a']]} />
      <circle cx="1180" cy="540" r="110" fill="#ffe2ad" opacity=".9" />
      <path d="M0 650 Q320 600 640 650 T1280 640 T1600 630 V900 H0Z" fill="#a8573f" opacity=".45" />
      <rect y="700" width="1600" height="200" fill="#0d3047" />
      <g fill="#ffe2ad" opacity=".16"><rect x="1100" y="716" width="160" height="6" /><rect x="1120" y="736" width="120" height="6" /><rect x="1140" y="756" width="80" height="6" /></g>
      <g fill="#0b2a3f">
        <rect x="330" y="600" width="380" height="100" />
        <path d="M360 600 A160 135 0 0 1 680 600Z" />
        <path d="M270 700 V650 A70 60 0 0 1 410 650 V700Z" /><path d="M630 700 V650 A70 60 0 0 1 770 650 V700Z" />
        <rect x="516" y="440" width="8" height="40" />
        <rect x="244" y="420" width="18" height="280" /><path d="M244 420 L253 372 L262 420Z" /><rect x="239" y="500" width="28" height="8" />
        <rect x="778" y="420" width="18" height="280" /><path d="M778 420 L787 372 L796 420Z" /><rect x="773" y="500" width="28" height="8" />
        <rect x="980" y="470" width="40" height="230" /><path d="M972 470 L1000 396 L1028 470Z" /><rect x="974" y="450" width="52" height="20" />
        <path d="M1130 700 V650 A70 60 0 0 1 1270 650 V700Z" />
        <rect x="1118" y="560" width="12" height="140" /><path d="M1118 560 L1124 520 L1130 560Z" />
        <rect x="1270" y="560" width="12" height="140" /><path d="M1270 560 L1276 520 L1282 560Z" />
        <rect x="0" y="680" width="1600" height="20" />
      </g>
    </Svg>
  );
}

export function Paris() {
  return (
    <Svg>
      <Sky id="sk-par" stops={[[0, '#2b2f6b'], [0.55, '#c96b8a'], [1, '#f4b183']]} />
      <circle cx="380" cy="650" r="100" fill="#ffd9b0" opacity=".85" />
      <g fill="#fff" opacity=".7"><circle cx="1200" cy="120" r="2" /><circle cx="1380" cy="210" r="2" /><circle cx="260" cy="150" r="2" /><circle cx="640" cy="90" r="2" /></g>
      <g fill="#22224f">
        <rect x="0" y="650" width="260" height="150" /><path d="M0 650 L20 610 H240 L260 650Z" />
        <rect x="270" y="680" width="200" height="120" /><path d="M270 680 L286 648 H454 L470 680Z" />
        <rect x="1410" y="640" width="190" height="160" /><path d="M1410 640 L1428 600 H1582 L1600 640Z" />
      </g>
      <path fill="#16163a" d="M780 800 L860 520 H880 L890 330 L896 250 L900 150 L904 250 L910 330 L920 520 H940 L1020 800 H990 L955 650 H845 L810 800Z" />
      <path fill="#16163a" d="M845 520 h110 v14 h-110z M876 330 h48 v10 h-48z M899 90 h2 v60 h-2z" />
      <path fill="#c96b8a" opacity=".0" d="M850 800 Q900 660 950 800Z" />
      <rect y="790" width="1600" height="110" fill="#16163a" />
    </Svg>
  );
}

export function Dubai() {
  return (
    <Svg>
      <Sky id="sk-dxb" stops={[[0, '#0b4a6f'], [0.55, '#3aa7b9'], [1, '#f7d9a8']]} />
      <circle cx="1280" cy="520" r="95" fill="#fff3cf" opacity=".92" />
      <g fill="#2b6f8a" opacity=".55">
        <rect x="120" y="500" width="70" height="240" /><rect x="200" y="440" width="60" height="300" /><rect x="1000" y="470" width="80" height="270" /><rect x="1090" y="520" width="70" height="220" /><rect x="520" y="520" width="80" height="220" />
      </g>
      <g fill="#123f5a">
        <rect x="30" y="580" width="80" height="160" /><rect x="270" y="540" width="70" height="200" /><rect x="350" y="600" width="90" height="140" /><rect x="450" y="480" width="64" height="260" />
        <rect x="610" y="560" width="70" height="180" /><rect x="900" y="520" width="80" height="220" /><rect x="1170" y="590" width="90" height="150" /><rect x="1280" y="540" width="70" height="200" /><rect x="1370" y="610" width="100" height="130" /><rect x="1480" y="560" width="120" height="180" />
        <path transform="translate(-13 0)" d="M772 740 V520 H788 V400 H798 V300 H804 V200 L808 120 L810 60 L812 120 L816 200 V300 H822 V400 H832 V520 H848 V740Z" />
        <path transform="translate(-13 0)" d="M790 740 V470 H830 V740Z" opacity=".5" />
      </g>
      <rect y="740" width="1600" height="160" fill="#0b3550" />
      <g fill="#f7d9a8" opacity=".18"><rect x="1220" y="756" width="140" height="6" /><rect x="1240" y="778" width="100" height="6" /></g>
    </Svg>
  );
}

export function Giza() {
  return (
    <Svg>
      <Sky id="sk-giz" stops={[[0, '#d9884a'], [0.6, '#f4c27d'], [1, '#fbe3b2']]} />
      <circle cx="800" cy="520" r="170" fill="#fff2d0" opacity=".85" />
      <path d="M560 740 L960 300 L1360 740Z" fill="#c98a4b" /><path d="M960 300 L1360 740 H960Z" fill="#a8703a" />
      <path d="M180 770 L520 420 L860 770Z" fill="#bb7a3c" /><path d="M520 420 L860 770 H520Z" fill="#9a5f2e" />
      <path d="M1180 780 L1380 560 L1580 780Z" fill="#a96a30" /><path d="M1380 560 L1580 780 H1380Z" fill="#8c5524" />
      <path d="M0 770 Q400 700 800 770 T1600 750 V900 H0Z" fill="#8e5424" />
      <path d="M0 840 Q500 780 1000 850 T1600 830 V900 H0Z" fill="#6f3f1a" />
    </Svg>
  );
}

export const scenes = [
  { id: 'ist', Scene: Istanbul, en: 'Istanbul, Türkiye', ar: 'إسطنبول، تركيا' },
  { id: 'par', Scene: Paris, en: 'Paris, France', ar: 'باريس، فرنسا' },
  { id: 'dxb', Scene: Dubai, en: 'Dubai, UAE', ar: 'دبي، الإمارات' },
  { id: 'giz', Scene: Giza, en: 'Giza, Egypt', ar: 'الجيزة، مصر' },
];
