# Turn-Image

Turn any image into any other by moving its pixels. Nothing is recoloured, added or dropped.

**Live site:** https://turn-image.abhiroopverma.com

![The Starry Night, and a cat made from its pixels](assets/share.jpg)

## Credits

The algorithm is from **[obamify](https://github.com/Spu7Nix/obamify)**, created by **[Spu7Nix](https://github.com/Spu7Nix)**, which turns any image into Obama. Try the original at [obamify.com](https://obamify.com/) or watch [the video by Spu7Nix](https://www.youtube.com/watch?v=9q1uC5FilOs&t=231s). Turn-Image ports it to a website where you choose both images. Licences and other credits are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## How it works

The site has [an illustrated version of this](https://turn-image.abhiroopverma.com/how-it-works.html) in plain words.

1. **Crop.** Both images become squares of the same size, 128 × 128 by default.
2. **Assign.** Every source pixel gets a place in the target. A placement costs `colour difference × 255 + (distance² × proximity)²`, and the goal is the lowest total.
   - *Fast* tries random swaps and keeps the ones that lower the cost, over a shrinking radius.
   - *Exact* solves it perfectly with the Hungarian algorithm. Its time grows with the cube of the pixel count, so it runs at 64 × 64.
3. **Move.** Each pixel is pulled to its new place while it avoids its neighbours and drifts along with them, like a crowd.
4. **Draw.** Every point on the canvas takes the colour of the nearest pixel, found on the GPU with jump flooding.

Everything runs in the browser. Images are never uploaded.

## Differences from obamify

- Any target image, with equal weight on every pixel, as obamify does for custom targets.
- The animation ends after 14 seconds with every pixel exactly in place. obamify's keeps drifting.
- The random number generator is different, so results are not identical pixel for pixel.

## Run it

There is no build step. Any static file server works:

```sh
npm start   # http://localhost:8000
npm test    # needs Node 20 or newer
```

| Path | What it is |
| --- | --- |
| `js/main.js` | Connects the page |
| `js/core/` | Crop, assignment and crowd simulation, free of page code |
| `js/renderer.js` | Voronoi drawing in WebGL 2, with a plain canvas fallback |
| `js/export.js` | PNG, GIF and video |
| `how-it-works.html`, `js/how.js`, `js/figures/` | The explainer page and its illustrations |
| `js/glass.js` | The bending rim of the glass |
| `engine/` | The assignment engine in Rust |

`js/core/engine.wasm` is built from `engine/`. After changing the Rust, run `scripts/build-engine.sh`.

## Hosting on GitHub Pages

1. In the repository, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`.
2. At your DNS provider, add a `CNAME` record from `turn-image` to `abhiroopverma.github.io`.
3. Back in **Settings → Pages**, check that the custom domain is `turn-image.abhiroopverma.com` (the `CNAME` file sets it) and turn on **Enforce HTTPS** once it is available.
