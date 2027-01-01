import type { User } from "firebase/auth";

interface HeaderProps {
  user: User;
  soundEnabled: boolean;
  onEnterMini: () => void;
  onToggleSound: () => void;
  onLogout: () => void;
}

export function Header({
  user,
  soundEnabled,
  onEnterMini,
  onToggleSound,
  onLogout
}: HeaderProps) {
  const displayName = user.displayName || user.email || "사용자";

  return (
    <header className="header">
      <div className="brand-wrap">
        <img
          src="./icon-192.png?v=3"
          alt="꼬박꼬박"
          width={40}
          height={40}
          decoding="async"
          className="brand-icon"
        />
        <div className="user-sub">
          <div className="user-identity">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt=""
                width={16}
                height={16}
                className="user-avatar"
                referrerPolicy="no-referrer"
              />
            ) : null}
            <span className="user-name">{displayName}</span>
          </div>
          <button
            type="button"
            className="logout-link"
            onClick={onLogout}
            title="로그아웃"
          >
            로그아웃
          </button>
        </div>
      </div>

      <div className="header-actions">
        <button className="icon-btn" type="button" onClick={onEnterMini}>
          미니모드
        </button>
        <button
          className={`sound-switch ${soundEnabled ? "is-on" : ""}`}
          type="button"
          role="switch"
          aria-checked={soundEnabled}
          onClick={onToggleSound}
        >
          <span>비프음</span>
          <span className="switch-track">
            <span className="switch-thumb" />
          </span>
        </button>
      </div>
    </header>
  );
}
