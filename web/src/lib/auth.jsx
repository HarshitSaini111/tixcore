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
    api("/me")
      .then(({ data }) => setUser(data))
      .catch(logout)
      .finally(() => setReady(true));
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
