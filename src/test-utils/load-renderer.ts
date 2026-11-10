// Import this FIRST in any spec that touches the controller/manager layer
// (UndoManager, TemplatesManager, BaseController, SelectionManager, ...).
//
// The renderer has an import cycle (ContainerController → TemplatesManager →
// PanelsManager → AssetHolderController → SelectionManager → UIUtils →
// BaseController → UndoManager → Interactions → ParticleController →
// SpriteController extends ContainerController). In the app, renderer.ts loads
// modules in an order where every base class is defined before its subclass.
// In a spec, importing e.g. ContainerController directly enters the cycle at the
// wrong point and fails with "Class extends value undefined". Loading UIUtils
// first reproduces a working order.
//
//   import "../../test-utils/load-renderer";
//   import { UndoManager } from "./UndoManager";
import "../renderer/utils/UIUtils";
