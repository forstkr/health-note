interface LoginScreenProps {
  signingIn: boolean;
  error: string | null;
  onSignIn: () => void;
}

export function LoginScreen({ signingIn, error, onSignIn }: LoginScreenProps) {
  return (
    <div className="login-shell">
      <div className="card login-card">
        <img
          src="./icon-192.png?v=2"
          alt="꼬박꼬박 아이콘"
          className="login-icon"
          width={68}
          height={68}
        />
        <h1 className="login-title">꼬박꼬박</h1>
        <p className="login-desc">
          Google 계정으로 로그인하면 나만의 운동 루틴, 운동 일지, 식단 기록이 클라우드에 실시간으로 안전하게 저장됩니다.
        </p>

        <ul className="login-features">
          <li>웨이트 루틴 타이머 · 인클라인 런닝머신 미니모드</li>
          <li>운동 기록 자동 저장 · 종목별 성장 추이 그래프</li>
          <li>식단 기록 · AI 칼로리 및 주간 영양 코칭</li>
          <li>스마트폰 · PC 어디서나 실시간 동기화</li>
        </ul>

        {error && <div className="login-error">{error}</div>}

        <button
          type="button"
          className="google-btn"
          disabled={signingIn}
          onClick={onSignIn}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.09A12 12 0 0 0 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.62H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.09C6.23 6.87 8.88 4.76 12 4.76z"
            />
          </svg>
          <span>{signingIn ? "로그인 중..." : "Google 계정으로 시작하기"}</span>
        </button>
      </div>
    </div>
  );
}
