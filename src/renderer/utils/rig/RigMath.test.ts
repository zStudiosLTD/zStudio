import { PartRest, Pose, Rig, bake, buildRig, check, describeRig, fitKeys, inferParents, parseSpec, partReach } from "./RigMath";

// A small puppet in template space (+y down). Pivots sit at the top of each bone, as in
// zStudio: x/y is where the pivot lands.
//   body (pivot top-left) ── upperArm ── foreArm ── hand
//        └── thigh ── shin ── foot
// The arm hangs IN FRONT of the torso at rest, so the elbow and wrist pivots also lie on the
// torso's art: inference must still hang them off the arm.
const part = (name: string, x: number, y: number, rect: [number, number, number, number], rotation = 0): PartRest =>
    ({ name, x, y, rotation, scaleX: 1, scaleY: 1, pivotX: 0, pivotY: 0, rect });

const PARTS: PartRest[] = [
    part("body", 0, 0, [0, 0, 40, 100]),
    part("upperArm", 20, 10, [-5, 0, 5, 40]),
    part("foreArm", 20, 50, [-5, 0, 5, 40]),
    part("hand", 20, 90, [-5, 0, 5, 12]),
    part("thigh", 20, 100, [-6, 0, 6, 50]),
    part("shin", 20, 150, [-6, 0, 6, 50]),
    part("foot", 20, 200, [-4, 0, 20, 8]),
];

const rigOf = (parts = PARTS): Rig => {
    const inf = inferParents(parts);
    return buildRig(parts, inf.parents, inf.root, inf.costs);
};

describe("RigMath", () => {
    describe("inferParents / buildRig", () => {
        it("finds the bone tree, preferring bone ends over pivots buried in the torso", () => {
            const rig = rigOf();
            expect(rig.root).toBe("body");
            const parentOf = (c: string) => rig.joints[c].parent;
            expect(parentOf("upperArm")).toBe("body");
            expect(parentOf("foreArm")).toBe("upperArm");
            expect(parentOf("hand")).toBe("foreArm");
            expect(parentOf("thigh")).toBe("body");
            expect(parentOf("shin")).toBe("thigh");
            expect(parentOf("foot")).toBe("shin");
            expect(rig.ikChains).toEqual({ hand: ["upperArm", "foreArm", "hand"], foot: ["thigh", "shin", "foot"] });
            expect(rig.order[0]).toBe("body");
        });

        it("uses motion when parts move: a joint that stays put in its parent's frame wins", () => {
            // Two candidate parents overlap the hand's pivot at rest; only the forearm carries it.
            const samples: { [n: string]: Pose[] } = {};
            for (const p of PARTS) samples[p.name] = [0, 1, 2, 3].map(() => ({ x: p.x, y: p.y, rotation: p.rotation }));
            samples.foreArm = [0, 0.3, 0.6, 0.9].map(r => ({ x: 20, y: 50, rotation: r }));
            samples.hand = samples.foreArm.map(f => ({ x: f.x - 40 * Math.sin(f.rotation), y: f.y + 40 * Math.cos(f.rotation), rotation: f.rotation }));
            const inf = inferParents(PARTS, samples);
            expect(inf.parents.hand).toBe("foreArm");
            expect(inf.costs.hand[1]).toBeLessThan(0.01);
        });

        it("honours overrides and a given root", () => {
            const inf = inferParents(PARTS, undefined, { overrides: { hand: "body" } });
            expect(inf.parents.hand).toBe("body");
            expect(() => inferParents(PARTS, undefined, { root: "tail" })).toThrow(/not a part/);
            expect(() => inferParents(PARTS, undefined, { overrides: { tail: "body" } })).toThrow(/unknown part/);
        });

        it("measures joint offsets in the parent's rotated frame and keeps rest angles", () => {
            const tilted = PARTS.map(p => (p.name === "upperArm" ? { ...p, rotation: Math.PI / 2 } : p));
            // The forearm hangs off the rotated upper arm's far end: 40px along its local +y
            tilted[2] = { ...tilted[2], x: 20 - 40, y: 10 };
            const rig = buildRig(tilted, { upperArm: "body", foreArm: "upperArm", hand: "foreArm", thigh: "body", shin: "thigh", foot: "shin" }, "body");
            expect(rig.joints.foreArm.offset[0]).toBeCloseTo(0);
            expect(rig.joints.foreArm.offset[1]).toBeCloseTo(40);
            expect(rig.joints.foreArm.restLocal).toBeCloseTo(-Math.PI / 2);
        });

        it("describes the tree as indented text", () => {
            expect(describeRig(rigOf()).split("\n")).toEqual(["body [root]", "  upperArm", "    foreArm", "      hand", "  thigh", "    shin", "      foot"]);
        });
    });

    describe("parseSpec", () => {
        const rig = rigOf();
        it("accepts a JSON string and sorts keys", () => {
            const s = parseSpec('{"frames":10,"keys":[{"f":5,"j":{"upperArm":10}},{"f":0}]}', rig);
            expect(s.keys.map(k => k.f)).toEqual([0, 5]);
        });
        it("names unknown parts and IK ends, with the valid ones", () => {
            expect(() => parseSpec({ frames: 10, keys: [{ f: 0, j: { arm: 3 } }] }, rig)).toThrow(/Unknown parts in j\/place: arm\. Parts: body, /);
            expect(() => parseSpec({ frames: 10, keys: [{ f: 0, ik: { shin: "rest" } }] }, rig)).toThrow(/Not IK chain ends: shin\. IK chains: hand, foot/);
        });
        it("rejects malformed specs with a reason", () => {
            expect(() => parseSpec("{nope", rig)).toThrow(/not valid JSON/);
            expect(() => parseSpec({ frames: 10, keys: [{ f: 2 }] }, rig)).toThrow(/first key must be at f: 0/);
            expect(() => parseSpec({ frames: 10, keys: [{ f: 0 }, { f: 10 }] }, rig)).toThrow(/past 9/);
            expect(() => parseSpec({ frames: 10, keys: [{ f: 0, ease: "bouncy" }] }, rig)).toThrow(/ease/);
            expect(() => parseSpec({ frames: 10, keys: [{ f: 0, root: [1, 2] }] }, rig)).toThrow(/root must be/);
            expect(() => parseSpec({ frames: 10, keys: [{ f: 0, ik: { foot: [1] } }] }, rig)).toThrow(/foot must be/);
        });
        it("allows a wrap-target key at f = frames when looping", () => {
            expect(parseSpec({ frames: 10, loop: true, keys: [{ f: 0 }, { f: 10 }] }, rig).keys).toHaveLength(2);
        });
    });

    describe("bake", () => {
        const rig = rigOf();
        const at = (frames: { [n: string]: Pose[] }, name: string, f: number) => frames[name][f];

        it("reproduces the rest pose exactly when nothing moves", () => {
            const { frames } = bake(rig, parseSpec({ frames: 3, keys: [{ f: 0, reset: true }, { f: 2 }] }, rig));
            for (const p of PARTS) {
                expect(at(frames, p.name, 1).x).toBeCloseTo(p.x, 9);
                expect(at(frames, p.name, 1).y).toBeCloseTo(p.y, 9);
                expect(at(frames, p.name, 1).rotation).toBeCloseTo(p.rotation, 9);
            }
        });

        it("keeps every joint attached on every frame, in-betweens included", () => {
            const spec = parseSpec({
                frames: 40,
                keys: [
                    { f: 0, ease: "easeInOut" },
                    { f: 20, ease: "easeIn", root: [5, -10, 30], j: { upperArm: -120, foreArm: 60, hand: 20, thigh: -70, shin: 90 } },
                    { f: 39, reset: true },
                ],
            }, rig);
            const { frames } = bake(rig, spec);
            const r = check(rig, frames);
            expect(r.maxDriftPx).toBeLessThan(1e-6);
            expect(r.pass).toBe(true);
            // and it really moved
            expect(at(frames, "hand", 20).x).not.toBeCloseTo(PARTS[3].x, 0);
        });

        it("keeps a pinned foot planted while the body crouches", () => {
            const spec = parseSpec({
                frames: 21,
                keys: [
                    { f: 0, ik: { foot: "rest" } },
                    { f: 20, root: [0, 25, 0], ik: { foot: "rest" } },
                ],
            }, rig);
            const { frames, warnings } = bake(rig, spec);
            expect(warnings).toEqual([]);
            for (let f = 0; f <= 20; f++) {
                expect(at(frames, "foot", f).x).toBeCloseTo(20, 6);
                expect(at(frames, "foot", f).y).toBeCloseTo(200, 6);
                expect(at(frames, "foot", f).rotation).toBeCloseTo(0, 6); // flat: j delta 0 from rest world angle
            }
            expect(at(frames, "body", 20).y).toBeCloseTo(25);
            expect(check(rig, frames).maxDriftPx).toBeLessThan(1e-6);
        });

        it("blends into and out of a pin across the segment instead of snapping", () => {
            // Foot planted at f0 with the body lowered (knee bent), leg kicked at f20 with no pin, planted again at f40
            const spec = parseSpec({
                frames: 41, bend: { foot: -1 },
                keys: [
                    { f: 0, root: [0, 25, 0], ik: { foot: "rest" } },
                    { f: 20, root: [0, 0, 0], j: { thigh: -70, shin: 80 } },
                    { f: 40, root: [0, 25, 0], j: { thigh: 0, shin: 0 }, ik: { foot: "rest" } },
                ],
            }, rig);
            const { frames } = bake(rig, spec);
            let worst = 0;
            for (const p of ["thigh", "shin", "foot"]) {
                for (let f = 1; f < 41; f++) worst = Math.max(worst, Math.abs(frames[p][f].rotation - frames[p][f - 1].rotation));
            }
            expect((worst * 180) / Math.PI).toBeLessThan(15);
            expect(frames.foot[0].y).toBeCloseTo(200, 6);
            expect(frames.foot[40].y).toBeCloseTo(200, 6);
            expect(check(rig, frames).maxDriftPx).toBeLessThan(1e-6);
        });

        it("detaches a placed part: it flies and spins on its own, its children follow, and it re-attaches", () => {
            // Throw the forearm (with the hand) up and catch it back onto the elbow
            const spec = parseSpec({
                frames: 61,
                keys: [
                    { f: 0 },
                    { f: 10, place: { foreArm: [20, 50, 0] } },
                    { f: 30, ease: "easeOut", place: { foreArm: [60, -80, 360] } },
                    { f: 50, ease: "easeIn", place: { foreArm: [20, 50, 720] } },
                    { f: 60 },
                ],
            }, rig);
            const { frames, detached } = bake(rig, spec);
            expect(frames.foreArm[30].x).toBeCloseTo(60);
            expect(frames.foreArm[30].y).toBeCloseTo(-80);
            expect(frames.foreArm[30].rotation).toBeCloseTo(2 * Math.PI);
            // the hand stays on the flying forearm
            expect(frames.hand[30].x).toBeCloseTo(60 + 40 * Math.sin(-2 * Math.PI), 6);
            expect(frames.hand[30].y).toBeCloseTo(-80 + 40, 6);
            expect(detached.foreArm[30]).toBe(true);
            expect(detached.foreArm[0]).toBe(false);
            expect(detached.foreArm[60]).toBe(false);
            // back on the elbow at the end
            expect(frames.foreArm[60].x).toBeCloseTo(20);
            expect(frames.foreArm[60].y).toBeCloseTo(50);
            // the open joint isn't reported as drift; without the mask it would be
            expect(check(rig, frames, { detached }).maxDriftPx).toBeLessThan(1e-6);
            expect(check(rig, frames).maxDriftPx).toBeGreaterThan(100);
        });

        it("rejects placing the root or a bad placement", () => {
            expect(() => parseSpec({ frames: 5, keys: [{ f: 0, place: { body: [0, 0, 0] } }] }, rig)).toThrow(/with "root"/);
            expect(() => parseSpec({ frames: 5, keys: [{ f: 0, place: { hand: [0, 0] } }] }, rig)).toThrow(/rotationDeg/);
            expect(() => parseSpec({ frames: 5, keys: [{ f: 0, place: { tail: [0, 0, 0] } }] }, rig)).toThrow(/j\/place: tail/);
        });

        it("bends the knee to the requested side", () => {
            const knee = (bend: number) => {
                const spec = parseSpec({ frames: 2, bend: { foot: bend }, keys: [{ f: 0, root: [0, 25, 0], ik: { foot: "rest" } }, { f: 1, root: [0, 25, 0], ik: { foot: "rest" } }] }, rig);
                return bake(rig, spec).frames.shin[0].x;
            };
            expect(knee(1)).not.toBeCloseTo(knee(-1), 1);
            expect(Math.sign(knee(1) - 20)).toBe(-Math.sign(knee(-1) - 20));
        });

        it("warns when a pinned limb can't reach its target", () => {
            const spec = parseSpec({ frames: 2, keys: [{ f: 0, root: [0, -40, 0], ik: { foot: "rest" } }, { f: 1, root: [0, -40, 0], ik: { foot: "rest" } }] }, rig);
            const { warnings, frames } = bake(rig, spec);
            expect(warnings[0]).toMatch(/out of reach by 40\.0px/);
            expect(check(rig, frames).maxDriftPx).toBeLessThan(1e-6); // still attached: the foot floats instead
        });

        it("spins a full backflip around the root pivot and loops seamlessly", () => {
            const spec = parseSpec({
                frames: 60, loop: true, rootPivot: [20, 100],
                keys: [{ f: 0 }, { f: 30, root: [0, -60, -180] }, { f: 60, root: [0, 0, -360] }],
            }, rig);
            const { frames } = bake(rig, spec);
            const r = check(rig, frames, { loop: true });
            expect(r.pass).toBe(true);
            expect(r.loopSeam).toBe(0);
            // halfway: upside down, rotated about the hips
            expect(at(frames, "body", 30).rotation).toBeCloseTo(-Math.PI);
            expect(at(frames, "body", 30).y).toBeCloseTo(100 - 60 + 100, 4);
        });
    });

    describe("fitKeys", () => {
        const line: Pose[] = Array.from({ length: 50 }, (_, f) => ({ x: f * 2, y: 10, rotation: 0.3 }));
        it("needs only the ends for motion a tween reproduces exactly", () => {
            expect(fitKeys(line, 1, 30)).toEqual([{ f: 0, ease: "linear" }, { f: 49, ease: "linear" }]);
        });
        it("picks the editor easing that matches the motion", () => {
            const eased = Array.from({ length: 41 }, (_, f) => { const t = f / 40; return { x: 100 * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)), y: 0, rotation: 0 }; });
            expect(fitKeys(eased, 0.5, 0)).toEqual([{ f: 0, ease: "easeInOut" }, { f: 40, ease: "linear" }]);
        });
        it("adds keys along an arc, more for a tighter tolerance", () => {
            // a point swinging around a pivot 60px away: the tween cuts the chord
            const arc: Pose[] = Array.from({ length: 61 }, (_, f) => { const a = (f / 60) * Math.PI; return { x: 60 * Math.cos(a), y: 60 * Math.sin(a), rotation: a }; });
            const loose = fitKeys(arc, 4, 20).length, tight = fitKeys(arc, 0.5, 20).length;
            expect(loose).toBeGreaterThan(2);
            expect(tight).toBeGreaterThan(loose);
            expect(tight).toBeLessThan(61);
        });
        it("adds keys for longer art when a part turns in place at an uneven speed", () => {
            const turn: Pose[] = Array.from({ length: 61 }, (_, f) => ({ x: 0, y: 0, rotation: (Math.PI / 2) * Math.sin((f / 60) * Math.PI) }));
            expect(fitKeys(turn, 0.5, 80).length).toBeGreaterThan(fitKeys(turn, 0.5, 10).length);
        });
        it("keys every frame at tolerance 0, and always honours must-keys", () => {
            expect(fitKeys(line, 0, 30)).toHaveLength(50);
            expect(fitKeys(line, 1, 30, [20]).map(k => k.f)).toEqual([0, 20, 49]);
        });
        it("never lets a key gap exceed half a turn (the editor tweens the short way)", () => {
            const spin: Pose[] = Array.from({ length: 31 }, (_, f) => ({ x: 0, y: 0, rotation: (f / 30) * 4 * Math.PI }));
            const ks = fitKeys(spin, 1, 30);
            for (let i = 1; i < ks.length; i++) expect(spin[ks[i].f].rotation - spin[ks[i - 1].f].rotation).toBeLessThan(Math.PI);
        });
        it("measures reach from the pivot to the furthest corner of the art", () => {
            expect(partReach({ name: "p", x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, pivotX: 0, pivotY: 0, rect: [-3, 0, 3, 4] })).toBeCloseTo(5);
            expect(partReach({ name: "p", x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, pivotX: 0, pivotY: 0, rect: null })).toBe(0);
        });
    });

    describe("check", () => {
        const rig = rigOf();
        it("reports detached joints, rotation spikes and loop pops", () => {
            const frames: { [n: string]: Pose[] } = {};
            for (const p of PARTS) frames[p.name] = [0, 1, 2].map(() => ({ x: p.x, y: p.y, rotation: p.rotation }));
            frames.hand[1] = { x: 30, y: 90, rotation: 1 }; // 10px off, and a 57° flick
            const r = check(rig, frames, { loop: true });
            expect(r.maxDriftPx).toBeCloseTo(10);
            expect(r.worst).toEqual({ frame: 1, part: "hand" });
            expect(r.framesOverTol).toBe(1);
            expect(r.spikes).toBe(2);
            expect(r.pass).toBe(false);
        });
    });
});
