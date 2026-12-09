import { useCallback, useEffect, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User
} from "firebase/auth";
import { auth, googleProvider } from "../lib/firebase";

export interface UseAuthResult {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

function mapAuthError(err: unknown): string {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";

  switch (code) {
    case "auth/popup-closed-by-user":
      return "로그인 창이 닫혔어요. 다시 시도해 주세요.";
    case "auth/popup-blocked":
      return "브라우저 팝업이 차단되었어요. 팝업 허용 후 다시 눌러주세요.";
    case "auth/unauthorized-domain":
      return "현재 도메인이 Firebase 승인된 도메인에 등록되지 않았어요. Firebase 콘솔 > Authentication > 설정 > 승인된 도메인에 현재 주소를 추가해 주세요.";
    case "auth/network-request-failed":
      return "네트워크 연결을 확인한 뒤 다시 시도해 주세요.";
    default:
      return "Google 로그인 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.";
  }
}

export function useAuth(): UseAuthResult {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
    });
    return unsub;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    await signOut(auth);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    user,
    loading,
    signingIn,
    error,
    signInWithGoogle,
    logout,
    clearError
  };
}
