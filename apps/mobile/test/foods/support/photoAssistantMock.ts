import { act } from "@testing-library/react-native";
import { useEffect, useState } from "react";

import { mockPhotoApiClient } from "./photoReadMock";

import type { AssistantNotice } from "@keylow/core";

/** What `useAssistantStatus` hands the screen: the part of a query result it reads. */
type StatusRead = {
  data: { notice: AssistantNotice | null } | undefined;
  isSuccess: boolean;
  isError: boolean;
  failureCount: number;
};

const openStatus: StatusRead = {
  data: { notice: null },
  isSuccess: true,
  isError: false,
  failureCount: 0,
};

/** The assistant as the screen sees it. A test changes it, and `resetPhotoAssistant` puts it back. */
export const photoAssistant = {
  status: openStatus,
  timeZone: undefined as string | null | undefined,
  consent: { isPending: false, mutate: jest.fn() },
};

const listeners = new Set<() => void>();

// A fake hook that renders again when a test changes what it answers, as a query does.
function useFake<Value>(read: () => Value): Value {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const listener = () => {
      setVersion((version) => version + 1);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return read();
}

async function change(update: () => void) {
  await act(() => {
    update();
    listeners.forEach((listener) => {
      listener();
    });
  });
}

export function resetPhotoAssistant(): void {
  photoAssistant.status = openStatus;
  photoAssistant.timeZone = undefined;
  photoAssistant.consent.isPending = false;
  photoAssistant.consent.mutate.mockReset();
}

/** The status read finished and answered with this notice, or with none for an open assistant. */
export function answerStatus(notice: AssistantNotice | null) {
  return change(() => {
    photoAssistant.status = { ...openStatus, data: { notice } };
  });
}

/** The status read has not answered, and has not failed either. */
export function leaveStatusUnanswered() {
  photoAssistant.status = { data: undefined, isSuccess: false, isError: false, failureCount: 0 };
}

/** The status read failed for good. */
export function failStatus() {
  photoAssistant.status = { data: undefined, isSuccess: false, isError: true, failureCount: 4 };
}

/** Turn on saves, the status is read again, and then the mutation reports its success, as the real one does. */
export function makeTurnOnSucceed() {
  photoAssistant.consent.mutate.mockImplementation(
    (_variables: unknown, options?: { onSuccess?: () => void }) => {
      void (async () => {
        await change(() => {
          photoAssistant.consent.isPending = true;
        });
        await change(() => {
          photoAssistant.consent.isPending = false;
          photoAssistant.status = { ...openStatus, data: { notice: null } };
          options?.onSuccess?.();
        });
      })();
    },
  );
}

/** Turn on is saving and does not finish. */
export function makeTurnOnPend() {
  photoAssistant.consent.isPending = true;
}

/** Turn on is refused, as a write that fails is. */
export function makeTurnOnFail() {
  photoAssistant.consent.mutate.mockImplementation(
    (_variables: unknown, options?: { onError?: () => void }) => {
      options?.onError?.();
    },
  );
}

// The real keys and helpers stay in place. The photo hook and the assistant's hooks are replaced, at the api-client boundary.
export const mockPhotoAssistantApiClient = {
  ...mockPhotoApiClient,
  useAssistantStatus: () => useFake(() => photoAssistant.status),
  useProfileTimeZone: () => useFake(() => ({ data: photoAssistant.timeZone })),
  useSetAssistantConsent: () =>
    useFake(() => ({
      mutate: photoAssistant.consent.mutate,
      isPending: photoAssistant.consent.isPending,
    })),
};
