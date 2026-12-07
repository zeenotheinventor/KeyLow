import { act, renderHook, waitFor } from "@testing-library/react-native";

import { emailAccount, signInAs } from "./support/sessionUser";
import {
  emitAuthStateChange,
  fakeSession,
  mockSupabaseClient,
  resetSupabaseMock,
} from "./support/supabaseMock";
import { useSessionUser } from "../lib/useSessionUser";

jest.mock("../lib/supabase", () => ({
  supabase: jest.requireActual<{ mockSupabaseClient: unknown }>("./support/supabaseMock")
    .mockSupabaseClient,
}));

const address = "sam.taylor@example.com";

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
    let answerTheRead: (answer: unknown) => void = () => undefined;
    mockSupabaseClient.auth.getSession.mockReturnValue(
      new Promise((resolve) => {
        answerTheRead = resolve;
      }),
    );

    const { result } = await renderHook(() => useSessionUser());
    await act(() => {
      emitAuthStateChange("SIGNED_IN", fakeSession);
    });
    await act(async () => {
      answerTheRead({ data: { session: null }, error: null });
      await Promise.resolve();
    });

    expect(result.current?.id).toBe(fakeSession.user.id);
  });
});
