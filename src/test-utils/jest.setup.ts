// Global Jest setup, loaded via `setupFilesAfterEnv` in jest.config.js.
//
// jsdom ships without a working <canvas> 2D context, which PIXI reaches for the
// moment you construct a Graphics (via Texture.WHITE) or a Text (for measuring).
// jest-canvas-mock installs a no-op 2D context so those objects can be built
// headlessly — no WebGL, no real GPU. See src/test-utils/pixi.ts for the
// factory helpers that lean on this.
import "jest-canvas-mock";

// zStudio logs verbosely through DebugUtils (default LOG/WARN on). That noise
// buries real test output, so mute it globally for the test run. Flip a flag
// back on in an individual spec if you need to assert on logging.
import { DebugUtils } from "../DebugUtils";
DebugUtils.LOG = false;
DebugUtils.WARN = false;
