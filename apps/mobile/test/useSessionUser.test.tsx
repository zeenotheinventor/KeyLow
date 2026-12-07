import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { emailAccount, signInAs, signInAsWhileOffline } from "./support/sessionUser";
import {
  emitAuthStateChange,
  fakeSession,
  mockSupabaseClient,
  mockReadStoredUser,
  resetSupabaseMock,
} from "./support/supabaseMock";
import { useSessionUser } from "../lib/useSessionUser";

jest.mock("../lib/supabase", () => {
  const support =
    jest.requireActual<typeof import("./support/supabaseMock")>("./support/supabaseMock");
  return { supabase: support.mockSupabaseClient, readStoredUser: support.mockReadStoredUser };
});

const address = "sam.taylor@example.com";

type SessionAnswer = Awaited<ReturnType<typeof mockSupabaseClient.auth.getSession>>;

describe("useSessionUser", () => {
  beforeEach(() => {
    resetSupabaseMock();
  });

  it("should be the stored account once the session is read", async () => {
    signInAs(address, emailAccount);

    const { result } = await renderHook(() => useSessionUser());

    await waitFor(() => {
      expect(result.current?.email).toBe(address);
    });
  });

  it("should not let an empty start event undo the stored account", async () => {
    signInAs(address, emailAccount);

    const { result } = await renderHook(() => useSessionUser());
    await act(() => {
      emitAuthStateChange("INITIAL_SESSION", null);
    });

    await waitFor(() => {
      expect(result.current?.email).toBe(address);
    });
  });

  it("should be null after a sign out", async () => {
    signInAs(address, emailAccount);
    const { result } = await renderHook(() => useSessionUser());
    await waitFor(() => {
      expect(result.current).not.toBeNull();
    });

    await act(() => {
      emitAuthStateChange("SIGNED_OUT", null);
    });

    expect(result.current).toBeNull();
  });

  it("should keep the account a sign in announced when an earlier read answers with no session", async () => {
    // The screen mounted while the sign in was still being stored: its read started before the session was
    // written, and answers after the SIGNED_IN event has already named the account.
    let answerTheRead: (answer: SessionAnswer) => void = () => undefined;
    mockSupabaseClient.auth.getSession.mockReturnValue(
      new Promise<SessionAnswer>((resolve) => {
        answerTheRead = resolve;
      }),
    );

    const { result } = await renderHook(() => useSessionUser());
    await act(() => {
      emitAuthStateChange("SIGNED_IN", fakeSession);
    });
    await act(() => {
      answerTheRead({ data: { session: null }, error: null });
    });

    await waitFor(() => {
      expect(mockSupabaseClient.auth.getSession).toHaveBeenCalledTimes(1);
    });
    expect(result.current?.id).toBe(fakeSession.user.id);
  });

  describe("when the session cannot be refreshed", () => {
    it("should be the account stored on the phone when the answer is a network error", async () => {
      signInAsWhileOffline(address, emailAccount);

      const { result } = await renderHook(() => useSessionUser());

      await waitFor(() => {
        expect(result.current?.email).toBe(address);
      });
      expect(result.current?.app_metadata).toEqual(emailAccount);
    });

    it("should be null when the answer is an error that is not a network error", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: new AuthApiError("Invalid Refresh Token", 400, "refresh_token_not_found"),
      });
      mockReadStoredUser.mockResolvedValue(fakeSession.user);

      const { result } = await renderHook(() => useSessionUser());

      await waitFor(() => {
        expect(mockSupabaseClient.auth.getSession).toHaveBeenCalled();
      });
      expect(result.current).toBeNull();
    });

    it("should be null when a network error comes with nothing stored", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: new AuthRetryableFetchError("Failed to fetch", 0),
      });

      const { result } = await renderHook(() => useSessionUser());

      await waitFor(() => {
        expect(mockReadStoredUser).toHaveBeenCalled();
      });
      expect(result.current).toBeNull();
    });

    it("should be null, with nothing left unhandled, when the stored account cannot be read", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: new AuthRetryableFetchError("Failed to fetch", 0),
      });
      mockReadStoredUser.mockRejectedValue(new Error("storage unavailable"));
      const unhandledRejections: unknown[] = [];
      const recordRejection = (reason: unknown) => {
        unhandledRejections.push(reason);
      };
      process.on("unhandledRejection", recordRejection);

      const { result } = await renderHook(() => useSessionUser());
      await waitFor(() => {
        expect(mockReadStoredUser).toHaveBeenCalled();
      });
      // An unhandled rejection is reported by Node on a later turn of the event loop.
      await new Promise((resolve) => setImmediate(resolve));
      process.off("unhandledRejection", recordRejection);

      expect(result.current).toBeNull();
      expect(unhandledRejections).toEqual([]);
    });

    it("should be replaced by the account of a later refresh", async () => {
      signInAsWhileOffline(address, emailAccount);
      const { result } = await renderHook(() => useSessionUser());
      await waitFor(() => {
        expect(result.current?.email).toBe(address);
      });

      await act(() => {
        emitAuthStateChange("TOKEN_REFRESHED", {
          ...fakeSession,
          user: { ...fakeSession.user, email: "alex.morgan@example.com" },
        });
      });

      expect(result.current?.email).toBe("alex.morgan@example.com");
    });
  });
});
