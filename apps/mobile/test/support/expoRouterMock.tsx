import { createElement, useEffect } from "react";
import { Text } from "react-native";

import type { EffectCallback } from "expo-router";
import type { ReactNode } from "react";

const noSegments: string[] = [];
const noSearchParams: Record<string, string | string[]> = {};

export const routerMock = {
  navigate: jest.fn<undefined, [string]>(),
  push: jest.fn<undefined, [string]>(),
  replace: jest.fn<undefined, [string]>(),
  dismissTo: jest.fn<undefined, [string]>(),
  // Pops that many screens off the stack the screen is in.
  dismiss: jest.fn<undefined, [number | undefined]>(),
  setParams: jest.fn<undefined, [Record<string, string | undefined>]>(),
  back: jest.fn<undefined, []>(),
  // Goes back in the navigator above the screen's own, which is how a screen closes the whole sheet it is in.
  parentGoBack: jest.fn<undefined, []>(),
  // Whether there is a navigator above the screen's own, and whether it has anything to go back to.
  hasParentNavigator: true,
  parentCanGoBack: jest.fn<boolean, []>(),
  canGoBack: jest.fn<boolean, []>(),
  // The names of the routes in the stack the screen under test is in, such as "index" when the Goal screen is
  // the first of the goal flow's stack.
  stackRouteNames: [] as string[],
  // The params of those routes by position, such as the question number of a `[step]` route.
  stackRouteParams: [] as (Record<string, string> | undefined)[],
  // Whether the screen under test is the focused one. A test changes it, then rerenders.
  isFocused: true,
  redirect: jest.fn<undefined, [string]>(),
  segments: noSegments,
  // The address of the screen in front, as `usePathname` gives it to every screen, whichever it is on.
  pathname: "",
  searchParams: noSearchParams,
  // The options each rendered `Stack.Screen` set, so a test can read how a screen presents itself.
  screenOptions: [] as unknown[],
};

export function resetRouterMock(): void {
  routerMock.navigate.mockReset();
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
  routerMock.dismissTo.mockReset();
  routerMock.dismiss.mockReset();
  routerMock.setParams.mockReset();
  routerMock.back.mockReset();
  routerMock.parentGoBack.mockReset();
  routerMock.hasParentNavigator = true;
  routerMock.parentCanGoBack.mockReset();
  routerMock.parentCanGoBack.mockReturnValue(true);
  routerMock.canGoBack.mockReset();
  routerMock.canGoBack.mockReturnValue(true);
  routerMock.stackRouteNames = [];
  routerMock.stackRouteParams = [];
  routerMock.isFocused = true;
  routerMock.redirect.mockReset();
  routerMock.segments = [];
  routerMock.pathname = "";
  routerMock.searchParams = {};
  routerMock.screenOptions = [];
}

// The real useRouter returns one stable object, so effects that depend on it do not rerun.
const router = {
  navigate: routerMock.navigate,
  replace: routerMock.replace,
  dismissTo: routerMock.dismissTo,
  dismiss: routerMock.dismiss,
  setParams: routerMock.setParams,
  push: routerMock.push,
  back: routerMock.back,
  canGoBack: routerMock.canGoBack,
};

// The same object every render, like the real hook's, so an effect that depends on it does not rerun.
const navigation = {
  getState: () => ({
    routes: routerMock.stackRouteNames.map((name, position) => ({
      name,
      params: routerMock.stackRouteParams[position],
    })),
  }),
  getParent: () =>
    routerMock.hasParentNavigator
      ? { goBack: routerMock.parentGoBack, canGoBack: routerMock.parentCanGoBack }
      : undefined,
};

function useIsFocused(): boolean {
  return routerMock.isFocused;
}

// Runs the effect while the screen is focused and its cleanup when focus goes, as the real hook does.
function useFocusEffect(effect: EffectCallback): void {
  const isFocused = routerMock.isFocused;
  useEffect(() => (isFocused ? effect() : undefined), [effect, isFocused]);
}

// A screen sets its own presentation through `Stack.Screen`, which draws nothing.
const Stack = {
  Screen: ({ options }: { options?: unknown }) => {
    routerMock.screenOptions.push(options);
    return null;
  },
};

export const mockExpoRouter = {
  Stack,
  useRouter: () => router,
  useNavigation: () => navigation,
  useIsFocused,
  useFocusEffect,
  useSegments: () => routerMock.segments,
  usePathname: () => routerMock.pathname,
  useLocalSearchParams: () => routerMock.searchParams,
  // With `asChild` the link is its child, which is how the real one hands over its role and its press.
  Link: ({ children, asChild }: { children: ReactNode; asChild?: boolean }) =>
    asChild === true ? children : createElement(Text, { accessibilityRole: "link" }, children),
  Redirect: ({ href }: { href: string }) => {
    routerMock.redirect(href);
    return null;
  },
};
