# LensSweeper WebXR

A browser port of the Standard round from [LensSweeper](https://github.com/aribornstein/LensSweeper). The 3 × 3 m floor board has 36 tiles and six mines.

## Run in Chrome with IWER

```sh
npm ci
npm run dev
```

1. Open the Vite URL with `?emulate` or select **Open in the IWER emulator** on the home screen.
2. Select **Enter AR**, then choose **Play mode** in the IWER toolbar. A cyan outline marks where the board will land. Click to trigger the right controller and place it.
3. Use the mouse to aim the controller ray at the spatial **Start** card and click. Hold **left Shift** and use **WASD** to move across the floor. Aim the ray at a covered tile and click to flag or unflag it.
4. Clear all safe tiles to win. Stepping on an unflagged mine ends the round. Select **Replay** on the result card to start again.

## Run on a standalone headset

Run `npm run build` and serve `dist/` over HTTPS. Open that URL in Meta Quest Browser or the Snap Spectacles Browser Lens and select **Enter AR**. Use a controller trigger or a hand pinch to place the board, start, and flag tiles.

The session requires immersive AR and floor-level tracking. It uses surface hit testing when the browser provides it and a placement guide at the browser's floor level otherwise. Choose a clear floor area before placing the board.

## Deploy to GitHub Pages

In the repository's **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**. The Pages workflow builds the app and publishes `dist/` on pushes to `main`. You can also run it from the Actions tab. The build uses relative asset URLs so it works at a project path such as `/LSXR/`.
