"use client";

export function NoTripsIllustration() {
  return (
    <svg
      className="rbb-empty-illus"
      viewBox="0 0 180 124"
      width="160"
      height="110"
      fill="none"
      aria-hidden="true"
    >
      {/* Subtle ground shadow */}
      <ellipse
        cx="92"
        cy="113"
        rx="68"
        ry="7"
        fill="currentColor"
        opacity="0.08"
      />

      {/* Potted plant on left */}
      <path d="M35 84L38 110H52L55 84H35Z" fill="#B85348" />
      <rect x="33" y="80" width="24" height="5" rx="2.5" fill="#CF6558" />
      <path
        d="M45 80C45 66 36 59 31 54C39 54 45 61 45 70C46 58 53 50 61 48C58 59 50 69 45 80Z"
        fill="#2E9E5B"
      />
      <path d="M45 80C40 70 30 67 24 67C29 73 37 77 45 80Z" fill="#44B871" />

      {/* Bottom blue suitcase */}
      <rect x="57" y="82" width="82" height="29" rx="6" fill="#3D89C9" />
      <rect x="61" y="86" width="74" height="21" rx="4" fill="#529DDA" />
      <rect x="74" y="82" width="6" height="29" fill="#2A6CA3" />
      <rect x="116" y="82" width="6" height="29" fill="#2A6CA3" />
      <path
        d="M90 100C90 104 94 106 98 106C102 106 106 104 106 100"
        stroke="#1E4E79"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <rect x="64" y="109" width="7" height="4" rx="2" fill="#2C3545" />
      <rect x="125" y="109" width="7" height="4" rx="2" fill="#2C3545" />

      {/* Top crimson suitcase */}
      <rect x="63" y="55" width="72" height="27" rx="6" fill="#C9333C" />
      <rect x="67" y="59" width="64" height="19" rx="4" fill="#DE4750" />
      <rect x="79" y="55" width="6" height="27" fill="#9E222A" />
      <rect x="113" y="55" width="6" height="27" fill="#9E222A" />
      <rect x="92" y="65" width="14" height="7" rx="2" fill="#FDE6E5" />

      {/* Sleeping cat on top */}
      <path
        d="M72 52C72 41 82 34 95 34C106 34 114 39 116 47C121 47 127 42 130 33C132 30 136 32 135 37C133 46 125 54 116 55H76C73 55 72 54 72 52Z"
        fill="#E8922D"
      />
      <circle cx="80" cy="46" r="10" fill="#F3A23E" />
      <path d="M72 39L75 30L81 37Z" fill="#E8922D" />
      <path d="M82 37L88 30L89 39Z" fill="#E8922D" />
      <path
        d="M75 46C76 47.5 78 47.5 79 46"
        stroke="#4D2B0D"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M82 46C83 47.5 85 47.5 86 46"
        stroke="#4D2B0D"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <ellipse cx="75" cy="54" rx="5" ry="2.6" fill="#F8C27A" />
      <ellipse cx="107" cy="54" rx="6" ry="2.6" fill="#F8C27A" />
    </svg>
  );
}
