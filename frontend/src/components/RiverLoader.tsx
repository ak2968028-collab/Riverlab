"use client";

interface RiverLoaderProps {
  label?: string;
  sublabel?: string;
  overlay?: boolean;
}

export default function RiverLoader({
  label = "Loading river data…",
  sublabel = "Please wait…",
  overlay = false,
}: RiverLoaderProps) {
  return (
    <div
      className={overlay ? "river-loader-overlay" : "river-loader-inline"}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="river-loader-card">
        <div className="river-loader-visual" aria-hidden="true">
          <span className="river-ripple r1" />
          <span className="river-ripple r2" />
          <svg viewBox="0 0 88 88" className="river-loader-svg">
            <defs>
              <linearGradient id="riverWaveGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="50%" stopColor="#0ea5e9" />
                <stop offset="100%" stopColor="#14b8a6" />
              </linearGradient>
              <clipPath id="riverCircleClip">
                <circle cx="44" cy="44" r="34" />
              </clipPath>
            </defs>

            <circle cx="44" cy="44" r="35" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="2.5" />

            <g clipPath="url(#riverCircleClip)">
              {/* Meandering river ribbon */}
              <path
                d="M -10 54 Q 14 34, 38 46 T 98 38 L 98 88 L -10 88 Z"
                fill="url(#riverWaveGrad)"
                opacity="0.28"
              />
              {/* Animated flowing river waves */}
              <path
                className="river-wave-path w1"
                d="M -44 46 Q -22 36, 0 46 T 44 46 T 88 46 T 132 46"
                fill="none"
                stroke="#0284c7"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                className="river-wave-path w2"
                d="M -44 57 Q -22 47, 0 57 T 44 57 T 88 57 T 132 57"
                fill="none"
                stroke="#0d9488"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <path
                className="river-wave-path w3"
                d="M -44 67 Q -22 59, 0 67 T 44 67 T 88 67 T 132 67"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              {/* Water droplet / station pulse */}
              <path
                className="river-drop"
                d="M44 16 C44 16 35 26 35 31.5 A9 9 0 0 0 53 31.5 C53 26 44 16 44 16 Z"
                fill="#0284c7"
              />
            </g>
          </svg>
        </div>

        <div className="river-loader-text">
          <span className="river-loader-title">{label}</span>
          <span className="river-loader-wait">{sublabel}</span>
        </div>
      </div>
    </div>
  );
}
