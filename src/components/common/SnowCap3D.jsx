import { useId } from "react";

/**
 * Natural, asymmetric 3D snowdrift that settles organically on top edges
 * (heavier on one side, softly wind-tapered on the other) instead of uniform waves.
 */
export default function SnowCap3D({ variant = "card", className = "" }) {
  const uid = useId().replace(/:/g, "");
  const gradTopId = `snowTop_${uid}`;
  const gradMidId = `snowMid_${uid}`;
  const gradShadowId = `snowShadow_${uid}`;

  if (variant === "nav") {
    return (
      <svg
        viewBox="0 0 220 16"
        preserveAspectRatio="none"
        aria-hidden="true"
        className={`pointer-events-none block w-full h-2.5 snow-cap-3d ${className}`}
      >
        <defs>
          <linearGradient id={gradTopId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#f2f7fd" />
            <stop offset="100%" stopColor="#d2e2f4" />
          </linearGradient>
          <linearGradient id={gradShadowId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#c4d9f0" />
            <stop offset="100%" stopColor="#9ab6d8" />
          </linearGradient>
        </defs>
        {/* Soft natural drift shadow contour */}
        <path
          d="M3,14.5 C12,8.5 26,6 44,8.2 C62,10.5 76,5 98,5.8 C116,6.4 128,11.5 148,10.8 C168,10 182,6.2 199,8.4 C208,9.6 214,12 217,14.5 L217,15.5 L3,15.5 Z"
          fill={`url(#${gradShadowId})`}
          opacity="0.78"
        />
        {/* Natural wind-shaped settled snow crest */}
        <path
          d="M6,13.5 C16,8 30,6.2 46,8.2 C64,10.2 78,4.6 99,5.4 C118,6 130,10.8 149,10.2 C169,9.6 183,6 198,8.2 C206,9.4 211,11.4 214,13.5 C195,12.2 175,13.6 154,12.6 C132,11.6 112,13.8 89,12.8 C67,11.8 46,13.6 26,12.6 C17,12.2 11,12.9 6,13.5 Z"
          fill={`url(#${gradTopId})`}
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 600 30"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none block w-full h-4 sm:h-5 snow-cap-3d ${className}`}
    >
      <defs>
        <linearGradient id={gradShadowId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#bed3ec" />
          <stop offset="100%" stopColor="#90afd3" />
        </linearGradient>
        <linearGradient id={gradMidId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f5f9ff" />
          <stop offset="70%" stopColor="#dfecfa" />
          <stop offset="100%" stopColor="#c4d9f0" />
        </linearGradient>
        <linearGradient id={gradTopId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#f3f8ff" />
          <stop offset="100%" stopColor="#deebf9" />
        </linearGradient>
      </defs>

      {/* Organic asymmetric snowbank base shadow */}
      <path
        d="M6,28 C20,16 42,9 72,11 C102,13 122,19 156,16 C188,13 212,6 248,8 C282,10 304,19 342,17 C376,15 402,8 438,11 C472,14 494,18 526,14 C554,10 576,13 594,28 L594,29 L6,29 Z"
        fill={`url(#${gradShadowId})`}
        opacity="0.86"
      />

      {/* Natural soft mid-drift */}
      <path
        d="M10,26 C26,15 48,9.5 76,11.5 C106,13.5 126,19.5 160,16.5 C192,13.5 216,6.8 250,8.5 C284,10.2 308,18.8 345,16.8 C380,15 405,8.6 440,11.4 C474,14.2 496,17.8 528,14 C554,10.8 574,13.8 590,26 C552,24.2 518,26.5 478,24.4 C436,22.2 396,26.2 352,24.2 C308,22.2 268,26.5 224,24.4 C180,22.2 138,26.2 96,24.2 C62,22.6 34,25.6 10,26 Z"
        fill={`url(#${gradMidId})`}
      />

      {/* Sunlit upper snow pillow highlight (uneven natural thickness) */}
      <path
        d="M18,21 C34,13 54,9.8 80,11.6 C108,13.4 130,18.2 162,15.6 C194,13 218,7.2 252,8.8 C284,10.4 310,17.6 346,15.8 C380,14 406,8.8 440,11.4 C472,13.8 496,16.8 526,13.6 C550,11 568,13.6 582,21 C546,18.5 510,20.2 472,18.4 C430,16.5 390,19.8 346,18.2 C302,16.5 262,19.8 218,18 C174,16.2 132,19.6 92,17.8 C62,16.5 38,19.2 18,21 Z"
        fill={`url(#${gradTopId})`}
      />

      {/* Subtle settled snow flecks along the ridge */}
      <circle cx="96" cy="9.5" r="1.4" fill="#ffffff" opacity="0.85" />
      <circle cx="242" cy="5.8" r="1.6" fill="#ffffff" opacity="0.9" />
      <circle cx="426" cy="7.6" r="1.3" fill="#ffffff" opacity="0.8" />
      <circle cx="534" cy="10.2" r="1.5" fill="#ffffff" opacity="0.85" />
    </svg>
  );
}
