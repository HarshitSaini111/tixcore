import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, getToken, setToken, handleUnauthorized } from "./api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!getToken()); // with a saved token, wait until /me answers

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    handleUnauthorized(logout);
    if (!getToken()) return;
    // Only a 401 (expired/invalid token) logs out; api.js handles that. A server restart or a
    // network blip just retries, so a hiccup never throws the user out.
    let stop = false;
    const check = (tries) =>
      api("/me")
        .then(({ data }) => { setUser(data); setReady(true); })
        .catch((err) => {
          if (err.status === 401 || tries <= 1) return setReady(true);
          if (!stop) setTimeout(() => check(tries - 1), 1500);
        });
    check(5);
    return () => { stop = true; };
  }, [logout]);

  const enter = async (path, body) => {
    const { data } = await api(path, { method: "POST", body });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const value = {
    user,
    ready,
    login: (email, password) => enter("/auth/login", { email, password }),
    signup: (fields) => enter("/auth/signup", fields),
    logout,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
