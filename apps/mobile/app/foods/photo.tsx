import { Redirect, useRouter } from "expo-router";

import { PhotoCapture } from "../../components/PhotoCapture";

/**
 * The photo of your food, pushed over Log food as the barcode scanner is. In this ticket every way out goes back
 * to Log food with the plate untouched: the way in ticket wires the foods to the plate and Search instead to the
 * search field. The screen is reached only by its link, `keylow://foods/photo`, until the camera button exists, so
 * a build that is not a development build sends the link to Log food and never opens the camera. The way in
 * ticket replaces that check with its own gate: the server's answer, the build flag and the seen notice.
 */
export default function PhotoRoute() {
  const router = useRouter();

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/foods");
    }
  }

  if (!__DEV__) {
    return <Redirect href="/foods" />;
  }

  return <PhotoCapture onFoods={goBack} onLeave={goBack} onSearchInstead={goBack} />;
}
