import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { syncUserRole, updateMyProfile } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(Boolean(isSupabaseConfigured && supabase));
  const [profileError, setProfileError] = useState(null);

  const inFlightRef = useRef(null);
  const verifiedUserIdRef = useRef(null);

  const verifyAndLoadProfile = useCallback(async (userId, { force = false } = {}) => {
    if (!userId) {
      verifiedUserIdRef.current = null;
      setProfile(null);
      setProfileError(null);
      return null;
    }

    if (!force && verifiedUserIdRef.current === userId && !inFlightRef.current) {
      return null;
    }

    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const promise = (async () => {
      try {
        setProfileError(null);
        const verifiedProfile = await syncUserRole();
        verifiedUserIdRef.current = userId;
        setProfile(verifiedProfile);
        return verifiedProfile;
      } catch (err) {
        console.error('Server role verification failed:', err);
        setProfileError(err.message || 'Unable to verify your Google account on the server.');
        setProfile(null);
        return null;
      } finally {
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data: { session: initialSession } }) => {
      if (!mounted) return;
      setSession(initialSession);
      if (initialSession?.user?.id) {
        await verifyAndLoadProfile(initialSession.user.id, { force: true });
      }
      if (mounted) setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);

      if (!nextSession?.user?.id) {
        verifiedUserIdRef.current = null;
        setProfile(null);
        setProfileError(null);
        setLoading(false);
        return;
      }

      if (event === 'SIGNED_IN') {
        verifyAndLoadProfile(nextSession.user.id, { force: false }).finally(() => {
          if (mounted) setLoading(false);
        });
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [verifyAndLoadProfile]);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/home`,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) throw new Error(error.message);
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    verifiedUserIdRef.current = null;
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setProfileError(null);
  }, []);

  const sessionUserId = session?.user?.id ?? null;

  const refreshProfile = useCallback(async () => {
    if (sessionUserId) return verifyAndLoadProfile(sessionUserId, { force: true });
    return null;
  }, [sessionUserId, verifyAndLoadProfile]);

  const saveProfile = useCallback(async (updates) => {
    if (!sessionUserId) throw new Error('Not signed in.');
    const updated = await updateMyProfile(sessionUserId, updates);
    setProfile(updated);
    return updated;
  }, [sessionUserId]);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role: profile?.role ?? null,
      isAdmin: profile?.role === 'admin',
      isFriend: profile?.role === 'friend',
      loading,
      profileError,
      signInWithGoogle,
      signOut,
      refreshProfile,
      saveProfile,
    }),
    [session, profile, loading, profileError, signInWithGoogle, signOut, refreshProfile, saveProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
