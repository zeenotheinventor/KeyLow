import { AppState } from "react-native";

import { LargeSecureStore } from "../lib/LargeSecureStore";
import { DEFAULT_REQUEST_TIMEOUT_MS } from "../lib/requestTimeout/constants";

import type { AppStateStatus } from "react-native";

const mockAuth = { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() };
type ClientOptions = { global?: { fetch?: typeof fetch } };
const mockCreateClient = jest.fn((_url: string, _key: string, _options: ClientOptions) => ({
  auth: mockAuth,
}));

jest.mock("@supabase/supabase-js", () => ({
  createClient: (url: string, key: string, options: ClientOptions) =>
    mockCreateClient(url, key, options),
}));
jest.mock("../lib/LargeSecureStore", () => ({ LargeSecureStore: jest.fn() }));

const originalEnvironment = { ...process.env };
const originalFetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, "fetch");

function loadSupabaseModule(): void {
  jest.isolateModules(() => {
    jest.requireActual<object>("../lib/supabase");
  });
}

function loadFunctionsUrl(): string {
  let functionsUrl = "";
  jest.isolateModules(() => {
    functionsUrl =
      jest.requireActual<typeof import("../lib/supabase")>("../lib/supabase").functionsUrl;
  });
  return functionsUrl;
}

describe("supabase client", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockAuth.startAutoRefresh.mockReset();
    mockAuth.stopAutoRefresh.mockReset();
    mockCreateClient.mockClear();
    process.env.EXPO_PUBLIC_SUPABASE_URL = "http://192.168.1.10:54321";
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "publishable-key";
  });

  afterEach(() => {
    jest.useRealTimers();
    if (originalFetchDescriptor) {
      Object.defineProperty(globalThis, "fetch", originalFetchDescriptor);
    }
  });

  afterAll(() => {
    process.env = originalEnvironment;
  });

  it("should throw a clear error when the URL is missing", () => {
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;

    expect(loadSupabaseModule).toThrow("EXPO_PUBLIC_SUPABASE_URL");
  });

  it("should throw a clear error when the anon key is missing", () => {
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    expect(loadSupabaseModule).toThrow("EXPO_PUBLIC_SUPABASE_ANON_KEY");
  });

  it("should create the client with PKCE, persisted sessions and no URL detection", () => {
    loadSupabaseModule();

    const [url, key, options] = mockCreateClient.mock.calls[0] ?? [];
    const [storage] = jest.mocked(LargeSecureStore).mock.instances;
    expect(url).toBe("http://192.168.1.10:54321");
    expect(key).toBe("publishable-key");
    expect(options).toMatchObject({
      auth: {
        storage,
        storageKey: "sb-192-auth-token",
        flowType: "pkce",
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  });

  it("should give the client a fetch that ends a request nothing answers", async () => {
    jest.useFakeTimers();
    const platformFetch = jest.fn(
      (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    loadSupabaseModule();
    // After the load, which sets the platform fetch up again. The client looks `fetch` up per request.
    Object.defineProperty(globalThis, "fetch", { value: platformFetch, configurable: true });
    const [, , options] = mockCreateClient.mock.calls[0] ?? [];
    const clientFetch = options?.global?.fetch;

    const outcome = clientFetch?.("http://192.168.1.10:54321/rest/v1/profiles");
    jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);

    await expect(outcome).rejects.toHaveProperty("name", "AbortError");
    expect(platformFetch).toHaveBeenCalledTimes(1);
  });

  it("should give the base URL of the Edge Functions under the Supabase URL", () => {
    expect(loadFunctionsUrl()).toBe("http://192.168.1.10:54321/functions/v1");
  });

  it("should not double the slash when the Supabase URL ends with one", () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = "http://192.168.1.10:54321/";

    expect(loadFunctionsUrl()).toBe("http://192.168.1.10:54321/functions/v1");
  });

  it("should start auto-refresh when the app becomes active and stop it in the background", () => {
    let notify: (state: AppStateStatus) => void = () => undefined;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      notify = listener;
      return { remove: jest.fn() };
    });
    loadSupabaseModule();

    notify("active");
    notify("background");

    expect(mockAuth.startAutoRefresh).toHaveBeenCalledTimes(1);
    expect(mockAuth.stopAutoRefresh).toHaveBeenCalledTimes(1);
  });
});
