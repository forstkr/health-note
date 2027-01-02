import { useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import type { WeightUnit } from "../types/weight";

interface HeaderProps {
  user: User;
  soundEnabled: boolean;
  weightUnit: WeightUnit;
  routineTag?: string;
  onChangeWeightUnit: (unit: WeightUnit) => void;
  onEnterMini: () => void;
  onToggleSound: () => void;
  onLogout: () => void;
}

export function Header({
  user,
  soundEnabled,
  weightUnit,
  routineTag,
  onChangeWeightUnit,
  onEnterMini,
  onToggleSound,
  onLogout
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  const rawName = user.displayName || user.email?.split("@")[0] || "사용자";
  const initial = (rawName.trim()[0] || "U").toUpperCase();

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="header">
      <div className="hdr-profile-wrap" ref={menuWrapRef}>
        <button
          type="button"
          className="hdr-profile-btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              width={40}
              height={40}
              className="hdr-avatar-img"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="hdr-avatar-fallback" aria-hidden="true">
              {initial}
            </span>
          )}
          <span className="hdr-profile-text">
            <span className="hdr-profile-name-row">
              <span className="hdr-profile-name">{rawName}</span>
              <svg
                className={`hdr-chevron ${menuOpen ? "open" : ""}`}
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
            <span className="hdr-profile-meta">
              단위 {weightUnit}
              {routineTag ? ` · ${routineTag}` : ""}
            </span>
          </span>
        </button>

        {menuOpen && (
          <div className="hdr-popover" role="menu" aria-label="프로필 및 설정">
            <div className="hdr-popover-row">
              <span className="hdr-popover-label">무게 단위</span>
              <div className="hdr-unit-seg" role="group" aria-label="전역 무게 단위">
                <button
                  type="button"
                  className={`hdr-unit-opt ${weightUnit === "kg" ? "active" : ""}`}
                  aria-pressed={weightUnit === "kg"}
                  onClick={() => onChangeWeightUnit("kg")}
                >
                  kg
                </button>
                <button
                  type="button"
                  className={`hdr-unit-opt ${weightUnit === "lb" ? "active" : ""}`}
                  aria-pressed={weightUnit === "lb"}
                  onClick={() => onChangeWeightUnit("lb")}
                >
                  lb
                </button>
              </div>
            </div>

            <div className="hdr-popover-divider" />

            <button
              type="button"
              role="menuitem"
              className="hdr-popover-logout"
              onClick={() => {
                setMenuOpen(false);
                onLogout();
              }}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>로그아웃</span>
            </button>
          </div>
        )}
      </div>

      <div className="header-actions">
        <button className="hdr-mini-btn" type="button" onClick={onEnterMini}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="4 14 10 14 10 20" />
            <polyline points="20 10 14 10 14 4" />
            <line x1="14" y1="10" x2="21" y2="3" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </svg>
          <span>미니</span>
        </button>

        <button
          className={`hdr-sound-btn ${soundEnabled ? "is-on" : ""}`}
          type="button"
          role="switch"
          aria-checked={soundEnabled}
          aria-label={soundEnabled ? "비프음 끄기" : "비프음 켜기"}
          title={soundEnabled ? "비프음 켜짐" : "비프음 꺼짐"}
          onClick={onToggleSound}
        >
          {soundEnabled ? (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          ) : (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <line x1="22" y1="9" x2="16" y2="15" />
              <line x1="16" y1="9" x2="22" y2="15" />
            </svg>
          )}
        </button>
      </div>
    </header>
  );
}
