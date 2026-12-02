import { BaseInspector } from "../../BaseInspector";
import { Model } from "../../../Model";
import { AccelerationBehavior, AlphaBehavior, BlendModeBehavior, ColorBehavior, MoveAccelerationBehavior, MovePathBehavior, MoveSpeedBehavior, ParticleController, RotationSpeedBehavior, RotationStaticBehavior, ScaleBehavior, SpawnBurstBehavior, SpawnPointBehavior, SpawnShapeBehavior } from "../../../entities/ParticleController";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { MouseEvents } from "../../../Events";
import * as PIXI from "pixi.js";
import { BaseController } from "../../../entities/BaseController";
import { AssetsMap } from "../../../utils/AssetsMap";
//import { AlphaBehavior } from "@pixi/particle-emitter/lib/behaviors";

export class ParticleInspector extends BaseInspector {

    private isLooping: boolean = false;
    private currentAnimation: string = "";

    checkRender(target: PIXI.Container<PIXI.DisplayObject> | null, y: number, inputCallback: Function,
        inputBlurCallback: Function): number {
        y = this.buildUI(
            y,
            target,
            inputCallback,
            inputBlurCallback
        );
        return y;
    }


    buildUI(
        startY: number,
        target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ) {
        this.startY = startY;
        this.view.y = startY;
        let y = 0;
        this.target = target;
        this.view.name = "ParticleInspector";

        let model: Model = Model.getInstance();

        this.removeAllListenersRecursive(this.view);
        this.view.y = startY;
        if (target === null) {
            return startY;
        }

        let baseController: BaseController = AssetsMap.get(target) as BaseController;
        if (baseController instanceof ParticleController) {

            this.view.visible = true;
            let particleController: ParticleController = AssetsMap.get(target) as ParticleController;

            ComponentUtils.createLabel(this.view, "Particle Section", y, true);
            y += ComponentSpacing.LABEL_SPACE;

            //create buttons to play, pause, stop animations
            let stopBTN = ComponentUtils.createButton("Toggle Anim");
            this.view.addChild(stopBTN.view);
            stopBTN.view.x = 10;
            stopBTN.view.y = y;
            stopBTN.view.on(MouseEvents.POINTER_DOWN, () => {
                particleController.toggleEmitter();
            });
            y += ComponentSpacing.BUTTON_SPACE;

            ComponentUtils.createLabel(this.view, "Lifetime", y, true);
            y += ComponentSpacing.LABEL_SPACE;
            let minCB = (v: string) => {
                particleController.emitterConfig.lifetime.min = parseFloat(v);
                particleController.forceChange();
            };
            ComponentUtils.createInputField(
                this.view,
                "min",
                y,
                particleController.emitterConfig.lifetime.min.toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    minCB(v);
                },
                (v: string) => {
                    minCB(v);
                    inputBlurCallback();
                },

                (v: number) => {
                    particleController.emitterConfig.lifetime.min += v;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
            let maxCB = (v: string) => {
                particleController.emitterConfig.lifetime.max = parseFloat(v);
                particleController.forceChange();
            };
            ComponentUtils.createInputField(
                this.view,
                "max",
                y,
                particleController.emitterConfig.lifetime.max.toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    maxCB(v);
                },
                (v: string) => {
                    maxCB(v);
                    inputBlurCallback();
                },
                (v: number) => {
                    particleController.emitterConfig.lifetime.max += v;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
            ComponentUtils.createInputField(
                this.view,
                "Frequency",
                y,
                particleController.emitterConfig.frequency.toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    particleController.emitterConfig.frequency = parseFloat(v);
                    particleController.forceChange();
                },
                (v: string) => {
                    particleController.emitterConfig.frequency = parseFloat(v);
                    particleController.forceChange();
                    inputBlurCallback();
                }
                ,
                (v: number) => {
                    particleController.emitterConfig.frequency += v;
                    particleController.forceChange();
                }, true, false, null, undefined, 0.001
            );
            y += ComponentSpacing.INPUT_SPACE;
            ComponentUtils.createInputField(
                this.view,
                "Emitter Lifetime",
                y,
                particleController.emitterConfig.emitterLifetime?.toString() || "-1",
                () => {
                    inputCallback();
                },
                (v: string) => {
                    particleController.emitterConfig.emitterLifetime = parseFloat(v);
                    particleController.forceChange();
                },
                (v: string) => {
                    particleController.emitterConfig.emitterLifetime = parseFloat(v);
                    particleController.forceChange();
                    inputBlurCallback();
                }
                ,
                (v: number) => {
                    if (particleController.emitterConfig.emitterLifetime !== undefined) {
                        particleController.emitterConfig.emitterLifetime += v;
                        particleController.forceChange();
                    }

                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
            ComponentUtils.createInputField(
                this.view,
                "Max Particles",
                y,
                particleController.emitterConfig.maxParticles?.toString() || "-1",
                () => {
                    inputCallback();
                },
                (v: string) => {
                    particleController.emitterConfig.maxParticles = parseFloat(v);
                    particleController.forceChange();
                }, (v: string) => {
                    particleController.emitterConfig.maxParticles = parseFloat(v);
                    particleController.forceChange();
                    inputBlurCallback();
                },

                (v: number) => {
                    if (particleController.emitterConfig.maxParticles === undefined) {
                        return;
                    }
                    particleController.emitterConfig.maxParticles += v;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            // Custom Ease (advanced) — an optional array of {s, cp, e} segments applied to
            // all interpolated/stepped behavior values across the particle's lifetime.
            // Free-text JSON since this is a rarely-used, advanced override; invalid
            // input is simply ignored rather than applied.
            let easeCB = (v: string) => {
                let txt = v.trim();
                if (txt.length === 0) {
                    delete particleController.emitterConfig.ease;
                    particleController.forceChange();
                    return;
                }
                try {
                    particleController.emitterConfig.ease = JSON.parse(txt);
                    particleController.forceChange();
                } catch (e) {
                    console.warn("Invalid custom ease JSON:", e);
                }
            };
            ComponentUtils.createInputField(
                this.view,
                "Custom Ease (JSON, advanced)",
                y,
                particleController.emitterConfig.ease ? JSON.stringify(particleController.emitterConfig.ease) : "",
                () => {
                    inputCallback();
                },
                (v: string) => { },
                (v: string) => {
                    easeCB(v);
                    inputBlurCallback();
                },
                null, false
            );
            y += ComponentSpacing.INPUT_SPACE;

            //BEHAVIOURS:
            ComponentUtils.createLabel(this.view, "Behaviours", y, true, 16);
            y += ComponentSpacing.LABEL_SPACE;
            y = this.renderAlphaSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderTintSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderScaleSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderSpeedSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderBurstSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderMoveAccelerationSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderRotationSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderMovePathSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderSpawnShapeSection(particleController, y, inputCallback, inputBlurCallback);
            y = this.renderBlendModeSection(particleController, y, inputCallback, inputBlurCallback);
        }
        return startY + y;
    }

    // Renders the Static/List mode dropdown shared by Alpha, Scale, and Tint. Switching to
    // "static" always collapses the underlying list down to exactly 2 entries at time 0/1
    // (first/last value survive) so the Start/End UI has well-defined data to edit.
    renderModeDropdown(y: number, mode: "static" | "list", onModeChange: (mode: "static" | "list") => void): number {
        ComponentUtils.createDropdown(
            this.view,
            "Mode",
            ["Static", "List"],
            y,
            mode === "list" ? "List" : "Static",
            (val: string) => {
                onModeChange(val === "List" ? "list" : "static");
            }
        );
        return y + ComponentSpacing.DROPDOWN_SPACE;
    }

    normalizeListToStatic(list: { time: number; value: any }[]): void {
        let sorted = [...list].sort((a, b) => a.time - b.time);
        if (sorted.length === 0) {
            return;
        }
        list.length = 0;
        list.push({ time: 0, value: sorted[0].value }, { time: 1, value: sorted[sorted.length - 1].value });
    }

    // Renders an arbitrary-length keyframe list: one row per {time, value} entry (a 0-1 time
    // field plus a caller-supplied value editor), a Remove button per row once there are more
    // than 2 entries (fewer would collapse the list to a single node, which crashes the
    // engine's interpolator — see ParticleController.buildSanitizedConfig), and an Add Step button.
    // Fixed column x-offset for a keyframe list row's value editor (Time always starts at the
    // default x=10). Remove sits far enough right to clear the widest value editor — the Tint
    // row's color swatch, whose left edge floats based on the "Color" label's rendered width
    // because ComponentUtils.createColorPicker's x offset is additive to that label's position,
    // not an absolute column like the input-field-based Alpha/Scale editors use.
    static readonly LIST_VALUE_COLUMN_X = 90;
    static readonly LIST_REMOVE_COLUMN_X = 200;
    // Nudge used when cascading a step's time past a neighbor (see cascadeStepTime) — keeps
    // adjacent nodes' times numerically distinct so @pixi/particle-emitter's interpolator, which
    // divides by the gap between two nodes' times, never divides by zero.
    static readonly LIST_TIME_EPSILON = 0.001;
    // Button height is fixed at 25 in ComponentUtils.createButton. Different value editors have
    // different internal vertical layouts, so the Remove button's y-offset (from the row's start)
    // has to be tuned per editor rather than shared — see the two constants below.
    //
    // Alpha/Scale rows: createInputField stacks a label then an input BOX below it (same shape
    // as the Time field), so centering against that box's height looks right.
    static readonly LIST_REMOVE_BUTTON_Y_OFFSET_INPUT_ROW = (ComponentSpacing.INPUT_SPACE - 25) / 2;
    // Tint rows: createColorPicker draws its label and 40x20 swatch on a single line at the row's
    // start y (no stacking) — much shorter content sitting higher in the row than an input box.
    static readonly LIST_REMOVE_BUTTON_Y_OFFSET_COLOR_ROW = (20 - 25) / 2;

    narrowInputStyle(width: string) {
        let style = StyleUtils.textInputObjComponent;
        style.input.width = width;
        return style;
    }

    // Keeps a step's time from crossing a neighbor's instead of clamping it back to that
    // neighbor's value. Clamping to the neighbor would let two adjacent steps land on the exact
    // same time, which produces a divide-by-zero (NaN) in the interpolator, and it would silently
    // cap whatever the user typed. Pushing the neighbor forward/backward by LIST_TIME_EPSILON
    // keeps the edited value intact — e.g. raising step 0 from 0 to 0.3 while step 1 sits at 0.25
    // pushes step 1 to ~0.301 instead of clamping step 0 back down to 0.25 — and cascades further
    // if that push in turn crosses the next neighbor. The edited step's positional index in the
    // array never changes, so each row keeps editing the same step across renders.
    cascadeStepTime(
        list: { time: number; value: any }[],
        timeFields: ReturnType<typeof ComponentUtils.createInputField>[],
        index: number
    ): void {
        for (let j = index + 1; j < list.length; j++) {
            if (list[j].time <= list[j - 1].time) {
                list[j].time = Math.min(1, list[j - 1].time + ParticleInspector.LIST_TIME_EPSILON);
                timeFields[j].input.text = list[j].time.toFixed(2);
            } else {
                break;
            }
        }
        for (let k = index - 1; k >= 0; k--) {
            if (list[k].time >= list[k + 1].time) {
                list[k].time = Math.max(0, list[k + 1].time - ParticleInspector.LIST_TIME_EPSILON);
                timeFields[k].input.text = list[k].time.toFixed(2);
            } else {
                break;
            }
        }
    }

    renderKeyframeListEditor(
        particleController: ParticleController,
        y: number,
        list: { time: number; value: any }[],
        defaultValue: any,
        renderValue: (rowY: number, value: any, onChange: (v: any) => void) => void,
        removeButtonYOffset: number = ParticleInspector.LIST_REMOVE_BUTTON_Y_OFFSET_INPUT_ROW
    ): number {
        const clampTime = (t: number) => Math.max(0, Math.min(1, t));
        const timeFields: ReturnType<typeof ComponentUtils.createInputField>[] = [];

        for (let i = 0; i < list.length; i++) {
            const step = list[i];

            let timeField = ComponentUtils.createInputField(
                this.view,
                "Time",
                y,
                step.time.toFixed(2),
                () => { },
                (v: string) => { },
                (v: string) => {
                    let t = parseFloat(v);
                    step.time = clampTime(isNaN(t) ? step.time : t);
                    timeField.input.text = step.time.toFixed(2);
                    this.cascadeStepTime(list, timeFields, i);
                    particleController.forceChange();
                },
                (delta: number) => {
                    step.time = clampTime(step.time + delta * 0.01);
                    timeField.input.text = step.time.toFixed(2);
                    this.cascadeStepTime(list, timeFields, i);
                    particleController.forceChange();
                }, true, false, null, this.narrowInputStyle("55px"), 1
            );
            timeFields.push(timeField);

            renderValue(y, step.value, (v: any) => {
                step.value = v;
                particleController.forceChange();
            });

            if (list.length > 2) {
                let removeBtn = ComponentUtils.createButton("Remove");
                this.view.addChild(removeBtn.view);
                removeBtn.view.x = ParticleInspector.LIST_REMOVE_COLUMN_X;
                removeBtn.view.y = y + removeButtonYOffset;
                removeBtn.view.on(MouseEvents.POINTER_DOWN, () => {
                    list.splice(i, 1);
                    particleController.forceChange();
                    this.dispatchEvent("RE_RENDER", particleController.getView());
                });
            }

            y += ComponentSpacing.INPUT_SPACE;
        }

        let addBtn = ComponentUtils.createButton("+ Add Step");
        this.view.addChild(addBtn.view);
        addBtn.view.x = 10;
        addBtn.view.y = y;
        addBtn.view.on(MouseEvents.POINTER_DOWN, () => {
            let last = list[list.length - 1];
            let secondLast = list.length > 1 ? list[list.length - 2] : undefined;
            let newTime = secondLast ? (secondLast.time + last.time) / 2 : 0.5;
            list.push({ time: newTime, value: defaultValue });
            list.sort((a, b) => a.time - b.time);
            particleController.forceChange();
            this.dispatchEvent("RE_RENDER", particleController.getView());
        });
        y += ComponentSpacing.BUTTON_SPACE;

        return y;
    }

    renderAlphaSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Alpha",
            y,
            particleController.getExistingBehaviour("alpha") !== undefined,
            (v: boolean) => {
                if (v) {
                    let alphaBehavior: AlphaBehavior = particleController.createOrGetBehaviour("alpha") as AlphaBehavior;
                    particleController.addBehaviour("alpha", alphaBehavior);
                } else {
                    particleController.removeBehavior("alpha");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );

        y += ComponentSpacing.TOGGLE_SPACE;
        let alphaBehavior = particleController.getExistingBehaviour("alpha") as AlphaBehavior | undefined;
        if (alphaBehavior) {
            //explanation:Controls transparency over time (1 = fully visible, 0 = invisible).
            ComponentUtils.createLabel(this.view, "Alpha", y, true);
            y += ComponentSpacing.LABEL_SPACE;

            let mode = alphaBehavior.config.editorMode ?? "static";
            y = this.renderModeDropdown(y, mode, (newMode) => {
                let behavior = particleController.getExistingBehaviour("alpha") as AlphaBehavior;
                if (newMode === "static") {
                    this.normalizeListToStatic(behavior.config.alpha.list);
                }
                behavior.config.editorMode = newMode;
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            });

            if (mode === "list") {
                y = this.renderKeyframeListEditor(
                    particleController,
                    y,
                    alphaBehavior.config.alpha.list,
                    0.5,
                    (rowY: number, value: number, onChange: (v: number) => void) => {
                        let field = ComponentUtils.createInputField(
                            this.view, "Alpha", rowY, value.toFixed(2),
                            () => { },
                            (v: string) => { },
                            (v: string) => {
                                let n = parseFloat(v);
                                let clamped = Math.max(0, Math.min(1, isNaN(n) ? value : n));
                                field.input.text = clamped.toFixed(2);
                                onChange(clamped);
                            },
                            (delta: number) => {
                                let clamped = Math.max(0, Math.min(1, value + delta));
                                field.input.text = clamped.toFixed(2);
                                onChange(clamped);
                            }, true, false, null, this.narrowInputStyle("60px"), 0.01
                        );
                        field.header.x = ParticleInspector.LIST_VALUE_COLUMN_X;
                        field.input.x = ParticleInspector.LIST_VALUE_COLUMN_X;
                    }
                );
            } else {
                ComponentUtils.createSlider(this.view, "Start", 0, 1, alphaBehavior.config.alpha.list[0].value, y, false, () => { }, (value: number) => {
                    let behavior = particleController.getExistingBehaviour("alpha") as AlphaBehavior | undefined;
                    behavior!.config.alpha.list[0].value = value;
                    particleController.forceChange();
                }, (t: number) => {

                });
                y += ComponentSpacing.SLIDER_SPACE;
                //alpha end slider
                ComponentUtils.createSlider(this.view, "End", 0, 1, alphaBehavior.config.alpha.list[1].value, y, false, () => { }, (val: number) => {
                    let behavior = particleController.getExistingBehaviour("alpha") as AlphaBehavior | undefined;
                    behavior!.config.alpha.list[1].value = val;
                    particleController.forceChange();
                }, (t: number) => {

                });
                y += ComponentSpacing.SLIDER_SPACE;
            }
        }
        return y;
    }

    renderTintSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Tint",
            y,
            particleController.getExistingBehaviour("color") !== undefined,
            (v: boolean) => {
                if (v) {
                    let colorBehavior: ColorBehavior = particleController.createOrGetBehaviour("color") as ColorBehavior;
                    particleController.addBehaviour("color", colorBehavior);
                } else {
                    particleController.removeBehavior("color");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );

        y += ComponentSpacing.TOGGLE_SPACE;
        let colorBehavior = particleController.getExistingBehaviour("color") as ColorBehavior | undefined;
        if (colorBehavior) {
            //Tints particles a color over their lifetime (interpolates from start to end color).
            ComponentUtils.createLabel(this.view, "Tint", y, true);
            y += ComponentSpacing.LABEL_SPACE;

            let mode = colorBehavior.config.editorMode ?? "static";
            y = this.renderModeDropdown(y, mode, (newMode) => {
                let behavior = particleController.getExistingBehaviour("color") as ColorBehavior;
                if (newMode === "static") {
                    this.normalizeListToStatic(behavior.config.color.list);
                }
                behavior.config.editorMode = newMode;
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            });

            if (mode === "list") {
                y = this.renderKeyframeListEditor(
                    particleController,
                    y,
                    colorBehavior.config.color.list,
                    "#ffffff",
                    (rowY: number, value: string, onChange: (v: string) => void) => {
                        ComponentUtils.createColorPicker(
                            this.view,
                            "Color",
                            rowY,
                            value,
                            (v: number) => {
                                onChange("#" + v.toString(16).padStart(6, "0"));
                            },
                            ParticleInspector.LIST_VALUE_COLUMN_X
                        );
                    },
                    ParticleInspector.LIST_REMOVE_BUTTON_Y_OFFSET_COLOR_ROW
                );
            } else {
                ComponentUtils.createColorPicker(
                    this.view,
                    "Start",
                    y,
                    colorBehavior.config.color.list[0].value,
                    (v: number) => {
                        let behavior = particleController.getExistingBehaviour("color") as ColorBehavior | undefined;
                        behavior!.config.color.list[0].value = "#" + v.toString(16).padStart(6, "0");
                        particleController.forceChange();
                    }
                );

                ComponentUtils.createColorPicker(
                    this.view,
                    "End",
                    y,
                    colorBehavior.config.color.list[1].value,
                    (v: number) => {
                        let behavior = particleController.getExistingBehaviour("color") as ColorBehavior | undefined;
                        behavior!.config.color.list[1].value = "#" + v.toString(16).padStart(6, "0");
                        particleController.forceChange();
                    },
                    125
                );
                y += ComponentSpacing.INPUT_SPACE;
            }
        }
        return y;
    }

    renderScaleSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Scale",
            y,
            particleController.getExistingBehaviour("scale") !== undefined,
            (v: boolean) => {
                if (v) {
                    let scaleBehavior: ScaleBehavior = particleController.createOrGetBehaviour("scale") as ScaleBehavior;
                    particleController.addBehaviour("scale", scaleBehavior);
                } else {
                    particleController.removeBehavior("scale");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );

        y += ComponentSpacing.TOGGLE_SPACE;

        let scaleBehavior = particleController.getExistingBehaviour("scale") as ScaleBehavior | undefined;
        if (scaleBehavior) {
            //explanation:Changes particle size over time.
            ComponentUtils.createLabel(this.view, "Scale", y, true);
            y += ComponentSpacing.LABEL_SPACE;

            let mode = scaleBehavior.config.editorMode ?? "static";
            y = this.renderModeDropdown(y, mode, (newMode) => {
                let behavior = particleController.getExistingBehaviour("scale") as ScaleBehavior;
                if (newMode === "static") {
                    this.normalizeListToStatic(behavior.config.scale.list);
                }
                behavior.config.editorMode = newMode;
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            });

            if (mode === "list") {
                y = this.renderKeyframeListEditor(
                    particleController,
                    y,
                    scaleBehavior.config.scale.list,
                    1,
                    (rowY: number, value: number, onChange: (v: number) => void) => {
                        let field = ComponentUtils.createInputField(
                            this.view, "Scale", rowY, value.toFixed(2),
                            () => { },
                            (v: string) => { },
                            (v: string) => {
                                let n = parseFloat(v);
                                let clamped = isNaN(n) || n <= 0 ? 0.01 : n;
                                field.input.text = clamped.toFixed(2);
                                onChange(clamped);
                            },
                            (delta: number) => {
                                let n = value + delta;
                                let clamped = n <= 0 ? 0.01 : n;
                                field.input.text = clamped.toFixed(2);
                                onChange(clamped);
                            }, true, false, null, this.narrowInputStyle("60px"), 0.01
                        );
                        field.header.x = ParticleInspector.LIST_VALUE_COLUMN_X;
                        field.input.x = ParticleInspector.LIST_VALUE_COLUMN_X;
                    }
                );
            } else {
                let cb = (v: string) => {
                    let startVal = parseFloat(v);
                    if (startVal <= 0) {
                        startVal = 0.01; // Ensure speed is not negative
                    }
                    let behavior = particleController.getExistingBehaviour("scale") as ScaleBehavior | undefined;

                    behavior!.config.scale.list[0].value = startVal;
                    particleController.forceChange();

                }
                ComponentUtils.createInputField(
                    this.view,
                    "Start Scale",
                    y,
                    scaleBehavior.config.scale.list[0].value.toString(),
                    () => {
                        inputCallback();
                    },
                    (v: string) => {
                        cb(v);

                    },
                    (v: string) => {
                        cb(v);
                        inputBlurCallback();

                    },

                    (delta: number) => {
                        let behavior = particleController.getExistingBehaviour("scale") as ScaleBehavior | undefined;

                        behavior!.config.scale.list[0].value += delta;
                        particleController.forceChange();
                    }, true, false, null, undefined, 0.01
                );

                y += ComponentSpacing.INPUT_SPACE;
                let endSCaleCB = (v: string) => {
                    let behavior = particleController.getExistingBehaviour("scale") as ScaleBehavior | undefined;
                    behavior!.config.scale.list[1].value = parseFloat(v);
                    particleController.forceChange();
                }
                ComponentUtils.createInputField(
                    this.view,
                    "End Scale",
                    y,
                    scaleBehavior.config.scale.list[1].value.toString(),
                    () => {
                        inputCallback();
                    },
                    (v: string) => {
                        endSCaleCB(v);

                    },
                    (v: string) => {
                        endSCaleCB(v);
                        inputBlurCallback();
                    },
                    (delta: number) => {
                        let behavior = particleController.getExistingBehaviour("scale") as ScaleBehavior | undefined;
                        behavior!.config.scale.list[1].value += delta;
                        particleController.forceChange();
                    }, true, false, null, undefined, 0.01
                );

                y += ComponentSpacing.INPUT_SPACE;
            }

            let maxSCaleCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("scale") as ScaleBehavior | undefined;

                behavior!.config.minMult = parseFloat(v);
                particleController.forceChange();
            };
            ComponentUtils.createInputField(
                this.view,
                "Minimum Scale Multiplier",
                y,
                (scaleBehavior?.config.minMult ?? 0.5).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    maxSCaleCB(v);

                },
                (v: string) => {
                    maxSCaleCB(v);
                    inputBlurCallback();
                },

                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("scale") as ScaleBehavior | undefined;
                    behavior!.config.minMult += delta;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
        }
        return y;

    }

    renderSpeedSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Speed",
            y,
            particleController.getExistingBehaviour("moveSpeed") !== undefined,
            (v: boolean) => {
                if (v) {
                    let moveSpeedBehavior: MoveSpeedBehavior = particleController.createOrGetBehaviour("moveSpeed") as MoveSpeedBehavior;
                    particleController.addBehaviour("moveSpeed", moveSpeedBehavior);
                } else {
                    particleController.removeBehavior("moveSpeed");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );

        y += ComponentSpacing.TOGGLE_SPACE;

        if (particleController.getExistingBehaviour("moveSpeed")) {
            //Moves particles at a given speed, which can change over time.
            ComponentUtils.createLabel(this.view, "Speed", y, true);
            y += ComponentSpacing.LABEL_SPACE;
            let moveSpeedBehavior = particleController.getExistingBehaviour("moveSpeed") as MoveSpeedBehavior | undefined;
            let moveSpeedCB = (v: string) => {
                let startVal = parseFloat(v);
                if (startVal <= 0) {
                    startVal = 0.01; // Ensure speed is not negative
                }
                let moveSpeedBehavior = particleController.getExistingBehaviour("moveSpeed") as MoveSpeedBehavior | undefined;

                moveSpeedBehavior!.config.speed.list[0].value = startVal;
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "Start Speed",
                y,
                (moveSpeedBehavior?.config.speed.list[0].value ?? 1).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    moveSpeedCB(v);

                },
                (v: string) => {
                    moveSpeedCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let moveSpeedBehavior = particleController.getExistingBehaviour("moveSpeed") as MoveSpeedBehavior | undefined;
                    moveSpeedBehavior!.config.speed.list[0].value += delta;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
            let endSpeedCB = (v: string) => {
                let moveSpeedBehavior = particleController.getExistingBehaviour("moveSpeed") as MoveSpeedBehavior | undefined;
                moveSpeedBehavior!.config.speed.list[1].value = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "End Speed",
                y,
                String(moveSpeedBehavior?.config.speed.list[1].value ?? 1),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    endSpeedCB(v);

                },
                (v: string) => {
                    endSpeedCB(v);
                    inputBlurCallback();
                }
                , (delta: number) => {
                    let moveSpeedBehavior = particleController.getExistingBehaviour("moveSpeed") as MoveSpeedBehavior | undefined;
                    moveSpeedBehavior!.config.speed.list[1].value += delta;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
            let maxSCaleCB = (v: string) => {
                let moveSpeedBehavior = particleController.getExistingBehaviour("moveSpeed") as MoveSpeedBehavior | undefined;
                let minSpeed = parseFloat(v);
                if (minSpeed < 1) {
                    minSpeed = 1;
                }

                moveSpeedBehavior!.config.minMult = minSpeed;
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "Minimum Speed Multiplier",
                y,
                String(moveSpeedBehavior?.config.minMult ?? 1),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    maxSCaleCB(v);
                },
                (v: string) => {
                    maxSCaleCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let moveSpeedBehavior = particleController.getExistingBehaviour("moveSpeed") as MoveSpeedBehavior | undefined;
                    moveSpeedBehavior!.config.minMult += delta;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
        }
        return y;
    }

    renderBurstSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Spawn Burst",
            y,
            particleController.getExistingBehaviour("spawnBurst") !== undefined,
            (v: boolean) => {
                if (v) {
                    let spawnBurstBehavior: SpawnBurstBehavior = particleController.createOrGetBehaviour("spawnBurst") as SpawnBurstBehavior;
                    particleController.addBehaviour("spawnBurst", spawnBurstBehavior);
                } else {
                    particleController.removeBehavior("spawnBurst");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );
        y += ComponentSpacing.TOGGLE_SPACE;


        if (particleController.getExistingBehaviour("spawnBurst")) {
            //Emits a set number of particles in bursts at a given interval or pattern.
            ComponentUtils.createLabel(this.view, "Spawn Burst", y, true);
            y += ComponentSpacing.LABEL_SPACE;
            let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
            let spawnBurstCallback = (v: string) => {
                let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;

                spawnBurstBehavior!.config.start = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "start",
                y,
                (spawnBurstBehavior?.config.start ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    spawnBurstCallback(v);
                },
                (v: string) => {
                    spawnBurstCallback(v);
                    inputBlurCallback();
                }
                , (delta: number) => {
                    let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
                    spawnBurstBehavior!.config.start += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
            let spacingCB = (v: string) => {
                let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;

                spawnBurstBehavior!.config.spacing = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "spacing",
                y,
                (spawnBurstBehavior?.config.spacing ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    spacingCB(v);
                },
                (v: string) => {
                    spacingCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
                    spawnBurstBehavior!.config.spacing += delta;
                    particleController.forceChange();
                }, true);

            y += ComponentSpacing.INPUT_SPACE;
            let radiusCB = (v: string) => {
                let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;

                spawnBurstBehavior!.config.radius = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "radius",
                y,
                (spawnBurstBehavior?.config.radius ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    radiusCB(v);
                },
                (v: string) => {
                    radiusCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
                    spawnBurstBehavior!.config.radius += delta;
                    particleController.forceChange();
                }, true);
            y += ComponentSpacing.INPUT_SPACE;
            let particlesPerWaveCB = (v: string) => {
                let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
                spawnBurstBehavior!.config.particlesPerWave = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "particlesPerWave",
                y,
                (spawnBurstBehavior?.config.particlesPerWave ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    particlesPerWaveCB(v);
                },
                (v: string) => {
                    particlesPerWaveCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
                    spawnBurstBehavior!.config.particlesPerWave += delta;
                    particleController.forceChange();
                }, true);
            y += ComponentSpacing.INPUT_SPACE;
            let minAngleCB = (v: string) => {
                let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;

                spawnBurstBehavior!.config.angle.min = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "min angle",
                y,
                (spawnBurstBehavior?.config.angle.min ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    minAngleCB(v);
                },
                (v: string) => {
                    minAngleCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
                    spawnBurstBehavior!.config.angle.min += delta;
                    particleController.forceChange();
                }, true);
            y += ComponentSpacing.INPUT_SPACE;
            let maxAngleCB = (v: string) => {
                let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;

                spawnBurstBehavior!.config.angle.max = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "max angle",
                y,
                (spawnBurstBehavior?.config.angle.max ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    maxAngleCB(v);
                },
                (v: string) => {
                    maxAngleCB(v);
                    inputBlurCallback();
                }
                , (delta: number) => {
                    let spawnBurstBehavior = particleController.getExistingBehaviour("spawnBurst") as SpawnBurstBehavior | undefined;
                    spawnBurstBehavior!.config.angle.max += delta;
                    particleController.forceChange();
                }, true);
            y += ComponentSpacing.INPUT_SPACE;
        }
        return y;
    }

    renderMoveAccelerationSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Move Acceleration",
            y,
            particleController.getExistingBehaviour("moveAcceleration") !== undefined,
            (v: boolean) => {
                if (v) {
                    let moveAccelerationBehavior: MoveAccelerationBehavior = particleController.createOrGetBehaviour("moveAcceleration") as MoveAccelerationBehavior;
                    particleController.addBehaviour("moveAcceleration", moveAccelerationBehavior);
                } else {
                    particleController.removeBehavior("moveAcceleration");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );
        y += ComponentSpacing.TOGGLE_SPACE;

        if (particleController.getExistingBehaviour("moveAcceleration")) {
            //Changes a particle’s acceleration over its lifetime using an interpolation list.
            ComponentUtils.createLabel(this.view, "Move Acceleration", y, true);
            y += ComponentSpacing.LABEL_SPACE;
            let moveCCCB = (v: string) => {
                let startVal = parseFloat(v);
                let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;

                moveAccelerationBehavior!.config.accel.x = startVal;
                particleController.forceChange();
            }
            let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
            ComponentUtils.createInputField(
                this.view,
                "x",
                y,
                String(moveAccelerationBehavior?.config?.accel?.x ?? 0),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    moveCCCB(v);
                },
                (v: string) => {
                    moveCCCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                    moveAccelerationBehavior!.config.accel.x += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
            let moveAccelerationYCB = (v: string) => {
                let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                let startVal = parseFloat(v);
                moveAccelerationBehavior!.config.accel.y = startVal;
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "y",
                y,
                String(moveAccelerationBehavior?.config?.accel?.y ?? 0),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    moveAccelerationYCB(v);
                },
                (v: string) => {
                    moveAccelerationYCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                    moveAccelerationBehavior!.config.accel.y += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
            let moveAccelerationStartCB = (v: string) => {
                let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                let startVal = parseFloat(v);
                moveAccelerationBehavior!.config.minStart = startVal;
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "minStart",
                y,
                String(moveAccelerationBehavior?.config?.minStart ?? 0),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    moveAccelerationStartCB(v);
                },
                (v: string) => {
                    moveAccelerationStartCB(v);
                    inputBlurCallback();
                },

                (delta: number) => {
                    let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                    moveAccelerationBehavior!.config.minStart += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
            let moveAccelerationMaxCB = (v: string) => {
                let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                let startVal = parseFloat(v);
                moveAccelerationBehavior!.config.maxStart = startVal;
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "maxStart",
                y,
                String(moveAccelerationBehavior?.config?.maxStart ?? 0),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    moveAccelerationMaxCB(v);
                },
                (v: string) => {
                    moveAccelerationMaxCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                    moveAccelerationBehavior!.config.maxStart += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            ComponentUtils.createToggle(
                this.view,
                "Rotate",
                y,
                moveAccelerationBehavior?.config.rotate ?? false,
                (v: boolean) => {
                    let moveAccelerationBehavior = particleController.getExistingBehaviour("moveAcceleration") as MoveAccelerationBehavior | undefined;
                    if (moveAccelerationBehavior) {
                        moveAccelerationBehavior.config.rotate = v;
                        particleController.forceChange();
                    }
                }

            );
            y += ComponentSpacing.TOGGLE_SPACE;


        }
        return y;
    }

    renderRotationSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Rotation",
            y,
            particleController.getExistingBehaviour("rotationStatic") !== undefined,
            (v: boolean) => {
                if (v) {
                    let rotationBehavior: RotationStaticBehavior = particleController.createOrGetBehaviour("rotationStatic") as RotationStaticBehavior;
                    particleController.addBehaviour("rotationStatic", rotationBehavior);
                } else {
                    particleController.removeBehavior("rotationStatic");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );
        y += ComponentSpacing.TOGGLE_SPACE;


        if (particleController.getExistingBehaviour("rotationStatic")) {
            //Sets a fixed random starting rotation (within a min/max range) — the particle stays at that rotation.
            ComponentUtils.createLabel(this.view, "Rotation", y, true);
            y += ComponentSpacing.LABEL_SPACE;
            let rotationBehaviour = particleController.getExistingBehaviour("rotationStatic") as RotationStaticBehavior | undefined;
            let rotationMinCB = (v: string) => {
                let rotationBehaviour = particleController.getExistingBehaviour("rotationStatic") as RotationStaticBehavior | undefined;

                rotationBehaviour!.config.min = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "Min",
                y,
                (rotationBehaviour?.config.min ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    rotationMinCB(v);

                },
                (v: string) => {
                    rotationMinCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let rotationBehaviour = particleController.getExistingBehaviour("rotationStatic") as RotationStaticBehavior | undefined;
                    rotationBehaviour!.config.min += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
            let rotationMaxCB = (v: string) => {
                let rotationBehaviour = particleController.getExistingBehaviour("rotationStatic") as RotationStaticBehavior | undefined;

                rotationBehaviour!.config.max = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "Max",
                y,
                (rotationBehaviour?.config.max ?? 0).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    rotationMaxCB(v);

                },
                (v: string) => {
                    rotationMaxCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let rotationBehaviour = particleController.getExistingBehaviour("rotationStatic") as RotationStaticBehavior | undefined;
                    rotationBehaviour!.config.max += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
        }
        return y;
    }

    renderMovePathSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        ComponentUtils.createToggle(
            this.view,
            "Path Movement",
            y,
            particleController.getExistingBehaviour("movePath") !== undefined,
            (v: boolean) => {
                if (v) {
                    let pathBehavior: MovePathBehavior = particleController.createOrGetBehaviour("movePath") as MovePathBehavior;
                    particleController.addBehaviour("movePath", pathBehavior);
                } else {
                    particleController.removeBehavior("movePath");
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }

        );
        y += ComponentSpacing.TOGGLE_SPACE;

        if (particleController.getExistingBehaviour("movePath")) {
            //Moves particles along a custom path defined by an algebraic expression in terms of "x" (e.g. "sin(x/50) * 10").
            ComponentUtils.createLabel(this.view, "Path Movement", y, true);
            y += ComponentSpacing.LABEL_SPACE;

            let pathBehavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
            let pathCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
                behavior!.config.path = v;
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "Path Formula (x)",
                y,
                pathBehavior?.config.path ?? "sin(x/10) * 20",
                () => {
                    inputCallback();
                },
                (v: string) => { },
                (v: string) => {
                    pathCB(v);
                    inputBlurCallback();
                },
                null, false
            );

            y += ComponentSpacing.INPUT_SPACE;
            let startSpeedCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
                behavior!.config.speed.list[0].value = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "Start Speed",
                y,
                (pathBehavior?.config.speed.list[0].value ?? 100).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    startSpeedCB(v);
                },
                (v: string) => {
                    startSpeedCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
                    behavior!.config.speed.list[0].value += delta;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
            let endSpeedCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
                behavior!.config.speed.list[1].value = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "End Speed",
                y,
                (pathBehavior?.config.speed.list[1].value ?? 100).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    endSpeedCB(v);
                },
                (v: string) => {
                    endSpeedCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
                    behavior!.config.speed.list[1].value += delta;
                    particleController.forceChange();
                }, true
            );

            y += ComponentSpacing.INPUT_SPACE;
            let minMultCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
                behavior!.config.minMult = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view,
                "Minimum Speed Multiplier",
                y,
                (pathBehavior?.config.minMult ?? 1).toString(),
                () => {
                    inputCallback();
                },
                (v: string) => {
                    minMultCB(v);
                },
                (v: string) => {
                    minMultCB(v);
                    inputBlurCallback();
                },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("movePath") as MovePathBehavior | undefined;
                    behavior!.config.minMult += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
        }
        return y;
    }

    renderSpawnShapeSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        const getMode = (): string => {
            let shape = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
            if (shape) {
                if (shape.config.type === "rect") return "Rectangle";
                return (shape.config.data.innerRadius && shape.config.data.innerRadius > 0) ? "Ring" : "Circle";
            }
            return "Point";
        };

        ComponentUtils.createLabel(this.view, "Spawn Shape", y, true, 16);
        y += ComponentSpacing.LABEL_SPACE;

        ComponentUtils.createDropdown(
            this.view,
            "Shape",
            ["Point", "Rectangle", "Circle", "Ring"],
            y,
            getMode(),
            (val: string) => {
                particleController.removeBehavior("spawnShape");
                particleController.removeBehavior("spawnPoint");
                if (val === "Point") {
                    let behavior: SpawnPointBehavior = particleController.createOrGetBehaviour("spawnPoint") as SpawnPointBehavior;
                    particleController.addBehaviour("spawnPoint", behavior);
                } else if (val === "Rectangle") {
                    let behavior: SpawnShapeBehavior = {
                        type: "spawnShape",
                        config: { type: "rect", data: { x: -50, y: -50, w: 100, h: 100 } }
                    };
                    particleController.addBehaviour("spawnShape", behavior);
                } else if (val === "Circle") {
                    let behavior: SpawnShapeBehavior = {
                        type: "spawnShape",
                        config: { type: "torus", data: { x: 0, y: 0, radius: 100, innerRadius: 0, affectRotation: false } }
                    };
                    particleController.addBehaviour("spawnShape", behavior);
                } else if (val === "Ring") {
                    let behavior: SpawnShapeBehavior = {
                        type: "spawnShape",
                        config: { type: "torus", data: { x: 0, y: 0, radius: 100, innerRadius: 50, affectRotation: false } }
                    };
                    particleController.addBehaviour("spawnShape", behavior);
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }
        );
        y += ComponentSpacing.DROPDOWN_SPACE;

        let shapeBehavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
        if (shapeBehavior && shapeBehavior.config.type === "rect") {
            let xCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.x = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "X", y,
                shapeBehavior.config.data.x.toString(),
                () => { inputCallback(); },
                (v: string) => { xCB(v); },
                (v: string) => { xCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.x += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            let yCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.y = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "Y", y,
                shapeBehavior.config.data.y.toString(),
                () => { inputCallback(); },
                (v: string) => { yCB(v); },
                (v: string) => { yCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.y += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            let wCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.w = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "Width", y,
                (shapeBehavior.config.data.w ?? 100).toString(),
                () => { inputCallback(); },
                (v: string) => { wCB(v); },
                (v: string) => { wCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.w = (behavior!.config.data.w ?? 100) + delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            let hCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.h = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "Height", y,
                (shapeBehavior.config.data.h ?? 100).toString(),
                () => { inputCallback(); },
                (v: string) => { hCB(v); },
                (v: string) => { hCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.h = (behavior!.config.data.h ?? 100) + delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;
        }
        else if (shapeBehavior && shapeBehavior.config.type === "torus") {
            let xCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.x = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "X", y,
                shapeBehavior.config.data.x.toString(),
                () => { inputCallback(); },
                (v: string) => { xCB(v); },
                (v: string) => { xCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.x += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            let yCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.y = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "Y", y,
                shapeBehavior.config.data.y.toString(),
                () => { inputCallback(); },
                (v: string) => { yCB(v); },
                (v: string) => { yCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.y += delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            let radiusCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.radius = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "Maximum Radius", y,
                (shapeBehavior.config.data.radius ?? 100).toString(),
                () => { inputCallback(); },
                (v: string) => { radiusCB(v); },
                (v: string) => { radiusCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.radius = (behavior!.config.data.radius ?? 100) + delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            let innerRadiusCB = (v: string) => {
                let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                behavior!.config.data.innerRadius = parseFloat(v);
                particleController.forceChange();
            }
            ComponentUtils.createInputField(
                this.view, "Minimum Radius", y,
                (shapeBehavior.config.data.innerRadius ?? 0).toString(),
                () => { inputCallback(); },
                (v: string) => { innerRadiusCB(v); },
                (v: string) => { innerRadiusCB(v); inputBlurCallback(); },
                (delta: number) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    behavior!.config.data.innerRadius = (behavior!.config.data.innerRadius ?? 0) + delta;
                    particleController.forceChange();
                }, true
            );
            y += ComponentSpacing.INPUT_SPACE;

            ComponentUtils.createToggle(
                this.view,
                "Affect Rotation",
                y,
                shapeBehavior.config.data.affectRotation ?? false,
                (v: boolean) => {
                    let behavior = particleController.getExistingBehaviour("spawnShape") as SpawnShapeBehavior | undefined;
                    if (behavior) {
                        behavior.config.data.affectRotation = v;
                        particleController.forceChange();
                    }
                }
            );
            y += ComponentSpacing.TOGGLE_SPACE;
        }
        return y;
    }

    renderBlendModeSection(particleController: ParticleController, y: number, inputCallback: Function, inputBlurCallback: Function): number {
        const options = ["Normal", "Add", "Multiply", "Screen", "Darken", "Lighten", "Difference", "Exclusion"];

        const getMode = (): string => {
            let behavior = particleController.getExistingBehaviour("blendMode") as BlendModeBehavior | undefined;
            let found = options.find(o => o.toLowerCase() === behavior?.config.blendMode?.toLowerCase());
            return found ?? "Normal";
        };

        ComponentUtils.createLabel(this.view, "Blend Mode", y, true, 16);
        y += ComponentSpacing.LABEL_SPACE;

        ComponentUtils.createDropdown(
            this.view,
            "Blend Mode",
            options,
            y,
            getMode(),
            (val: string) => {
                particleController.removeBehavior("blendMode");
                if (val !== "Normal") {
                    let behavior: BlendModeBehavior = {
                        type: "blendMode",
                        config: { blendMode: val.toLowerCase() }
                    };
                    particleController.addBehaviour("blendMode", behavior);
                }
                particleController.forceChange();
                this.dispatchEvent("RE_RENDER", particleController.getView());
            }
        );
        y += ComponentSpacing.DROPDOWN_SPACE;

        return y;
    }

}



