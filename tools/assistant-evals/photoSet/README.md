# The public photo eval set

The set the photo eval (KEY-1143, KEY-1186) scores a model on: 45 photos of weighed plates, 43 of food and 2 blurred on purpose (kind `unclear`). No photo is committed. The workflow builds them on the runner from the dataset's public bucket, and the same script builds them on a laptop.

## What is here

- `manifest.json`: the manifest `check:photos` reads. Each entry names its source dish in `notes`, the foods with their weights in grams, and the aliases a grader accepts. It is the same manifest the local set at `keylow-wt/photo-eval` holds.
- `sources.sha256.json`: the SHA-256 of each dish's source `rgb.png` as downloaded, keyed by dish. The build refuses a file whose hash differs.
- `../scripts/buildPhotoSet.mjs`: downloads, checks and converts the photos.

## Build it

```sh
node tools/assistant-evals/scripts/buildPhotoSet.mjs --out <folder outside any git repository>
pnpm --filter @keylow/assistant-evals check:photos -- --dir <that folder> --validate-only
```

The build fails, naming the dish, when a source file is missing from the bucket or its hash differs from the sidecar. It refuses an `--out` inside a git repository, because the repository is public.

Each source file comes from `https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset/imagery/realsense_overhead/<dish>/rgb.png`, which is `gs://nutrition5k_dataset/nutrition5k_dataset/imagery/realsense_overhead/<dish>/rgb.png` in the dataset's own README.

## Attribution

Nutrition5k, by Google Research. Thames et al., "Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food", CVPR 2021. https://github.com/google-research-datasets/Nutrition5k

Released under Creative Commons Attribution 4.0 (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/

Changes made to the originals: each overhead `rgb.png` (640 x 480) is converted to JPEG and enlarged to 1280 x 960, so a photo costs about what an app photo will cost. The two `unclear` photos are also blurred until a vague blob on a plate remains and no food can be named. Each ingredient weight was rounded to the nearest gram. Aliases and the `visible` flag were added by hand.

## How the dishes were chosen

From 2,469 dishes with one to four visible foods of at least 15 g each and at most two small hidden ingredients, 53 with an overhead photo were downloaded and looked at one by one. Ten were dropped: two carry an ingredient the dataset marks "deprecated", five have a label the photo does not clearly show, one shows a shoe at the edge, one shows a second unlabelled plate, and one shows a card that could be a badge. Two of the dropped photos, blurred hard, stand in for the `unclear` kind.

## What this set cannot tell you

- These are overhead rig photos of cafeteria plates in California, not phone photos of home meals in the light people eat in.
- There is no `no_food` photo, and there are no bowls of soup, sandwiches, takeaway boxes or drinks.
- The photos are enlarged, so they are softer than a real 1280 pixel phone photo.
