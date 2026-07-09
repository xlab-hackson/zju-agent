import { create } from "zustand";

type LocalApiState = {
  token: string;
  setToken(token: string): void;
};

const tokenStorageKey = "zju-agent.local-api-token";

export const useLocalApiStore = create<LocalApiState>((set) => ({
  token: globalThis.localStorage?.getItem(tokenStorageKey) ?? "",
  setToken(token) {
    globalThis.localStorage?.setItem(tokenStorageKey, token);
    set({ token });
  }
}));
