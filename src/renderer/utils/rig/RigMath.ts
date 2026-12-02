/**
 * RigMath — pure 2D character-rig math for AI-driven animation (no PIXI, no editor state).
 *
 * zStudio animation templates keep a character's parts as flat siblings, and the timeline
 * tweens each part's x/y/rotation independently. A forearm's position then moves in a
 * straight line while its upper arm swings in an arc, so joints come apart BETWEEN keyframes
 * even when every keyframe is perfect. This module tweens JOINT ANGLES instead and runs
 * forward kinematics on every frame, so a baked animation can't detach.
 *
 * Conventions (same as PIXI / the editor):
 *  - A part's (x, y) is where its pivot lands in the template; rotation in radians;
 *    +y is down, so +rotation is clockwise on screen.
 *  - world = T(x, y) · R(rotation) · S(scale) · T(-pivot)
 */

export type Vec2 = [number, number];
export type Rect = [number, number, number, number]; // x0, y0, x1, y1 in the part's local (pivot) space

export interface Pose { x: number; y: number; rotation: number; }

export interface PartRest extends Pose {
    name: string;
    scaleX: number;
    scaleY: number;
    pivotX: number;
    pivotY: number;
    /** Local bounds of the part's art, in the same space as its pivot. Null if unknown. */
    rect: Rect | null;
}

export interface Joint {
    parent: string;
    /** Child pivot in the parent's rotated (unscaled) frame, at rest. */
    offset: Vec2;
    /** Child rotation minus parent rotation at rest, wrapped to [-π, π]. */
    restLocal: number;
    /** How far the child's pivot sits outside the parent's art at rest (px; 0 = on it). */
    offSprite: number;
    /** How much the joint moves in the parent's frame across the sampled frames (px). */
    motion: number;
}

export interface Rig {
    root: string;
    /** Parents before children. */
    order: string[];
    rest: { [name: string]: PartRest };
    joints: { [child: string]: Joint };
    /** End part → [upper, lower, end], for 2-bone IK (e.g. foot → thigh, shin, foot). */
    ikChains: { [end: string]: [string, string, string] };
}

const ROOT_NAMES = ["body", "torso", "root", "hips", "hip", "pelvis", "chest", "spine"];
const TAU = Math.PI * 2;

export function wrapPi(a: number): number {
    return ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

export function rotVec(vx: number, vy: number, th: number): Vec2 {
    const c = Math.cos(th), s = Math.sin(th);
    return [vx * c - vy * s, vx * s + vy * c];
}

function keysOf<T>(o: { [k: string]: T }): string[] {
    return Object.keys(o);
}

/** A world point in a part's art-pixel space (the space of its pivot and rect). */
function localOf(p: Pose & { scaleX?: number; scaleY?: number }, pivot: Vec2, wx: number, wy: number): Vec2 {
    const [lx, ly] = rotVec(wx - p.x, wy - p.y, -p.rotation);
    const sx = p.scaleX || 1, sy = p.scaleY || 1;
    return [lx / sx + pivot[0], ly / sy + pivot[1]];
}

function stdev(v: number[]): number {
    if (v.length < 2) return 0;
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    return Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length);
}

// ─── Rig inference ───────────────────────────────────────────────────────────

export interface InferOptions {
    root?: string;
    /** Partial child → parent overrides. */
    overrides?: { [child: string]: string };
}

/**
 * Works out which part hangs off which. Grown greedily from the root, so it never forms a
 * cycle. Cost of child C on parent P = how far C's pivot lies outside P's art (0 = on it)
 * + how much C's pivot moves in P's frame across `samples` (a real joint barely moves).
 */
export function inferParents(
    parts: PartRest[],
    samples?: { [name: string]: Pose[] },
    opts: InferOptions = {},
): { root: string; parents: { [child: string]: string }; costs: { [child: string]: [number, number] } } {
    const byName: { [n: string]: PartRest } = {};
    for (const p of parts) byName[p.name] = p;
    const names = parts.map(p => p.name);
    if (!names.length) throw new Error("No parts to rig");

    let root = opts.root;
    if (root && !byName[root]) throw new Error(`Root "${root}" is not a part. Parts: ${names.join(", ")}`);
    if (!root) {
        for (const k of ROOT_NAMES) {
            const hit = names.filter(n => n.toLowerCase() === k)[0];
            if (hit) { root = hit; break; }
        }
    }
    if (!root) {
        const area = (n: string) => { const r = byName[n].rect; return r ? (r[2] - r[0]) * (r[3] - r[1]) : 0; };
        root = names.slice().sort((a, b) => area(b) - area(a))[0];
    }

    const overrides = opts.overrides ?? {};
    for (const c of keysOf(overrides)) {
        if (!byName[c]) throw new Error(`Hierarchy override names unknown part "${c}"`);
        if (!byName[overrides[c]]) throw new Error(`Hierarchy override names unknown parent "${overrides[c]}"`);
    }

    // Joints sit at the ENDS of bones: a pivot deep inside a parent's art (an elbow over the
    // torso when the arm hangs in front of it) is a weaker match than one at the edge of the art.
    const DEPTH_WEIGHT = 0.25;
    const cost = (c: string, p: string): [number, number, number] => {
        const P = byName[p], C = byName[c];
        const r = P.rect;
        let geo = 1e9, depth = 0;
        if (r) {
            const [lx, ly] = localOf(P, [P.pivotX, P.pivotY], C.x, C.y);
            const dx = Math.max(r[0] - lx, 0, lx - r[2]);
            const dy = Math.max(r[1] - ly, 0, ly - r[3]);
            geo = Math.hypot(dx, dy);
            if (geo === 0) depth = Math.min(lx - r[0], r[2] - lx, ly - r[1], r[3] - ly);
        }
        let motion = 0;
        const sp = samples?.[p], sc = samples?.[c];
        if (sp && sc && sp.length > 1) {
            const n = Math.min(sp.length, sc.length);
            const xs: number[] = [], ys: number[] = [];
            for (let f = 0; f < n; f++) {
                const q = localOf({ ...sp[f], scaleX: P.scaleX, scaleY: P.scaleY }, [P.pivotX, P.pivotY], sc[f].x, sc[f].y);
                xs.push(q[0]); ys.push(q[1]);
            }
            motion = stdev(xs) + stdev(ys);
        }
        return [geo, motion, depth * DEPTH_WEIGHT];
    };

    const parents: { [c: string]: string } = {};
    const costs: { [c: string]: [number, number] } = {};
    const inTree: { [n: string]: boolean } = { [root]: true };
    let count = 1;
    while (count < names.length) {
        let best: { total: number; c: string; p: string; k: [number, number] } | null = null;
        for (const c of names) {
            if (inTree[c]) continue;
            if (overrides[c]) {
                if (inTree[overrides[c]]) { best = { total: -1, c, p: overrides[c], k: [0, 0] }; break; }
                continue;
            }
            for (const p of keysOf(inTree)) {
                const k = cost(c, p);
                const total = k[0] + k[1] + k[2];
                if (!best || total < best.total) best = { total, c, p, k: [k[0], k[1]] };
            }
        }
        if (!best) throw new Error("Hierarchy overrides form a cycle or point outside the tree");
        parents[best.c] = best.p;
        costs[best.c] = best.k;
        inTree[best.c] = true;
        count++;
    }
    return { root, parents, costs };
}

/** Builds joint offsets, rest angles and IK chains from a parent map and the rest pose. */
export function buildRig(
    parts: PartRest[],
    parents: { [child: string]: string },
    root: string,
    costs: { [child: string]: [number, number] } = {},
): Rig {
    const rest: { [n: string]: PartRest } = {};
    for (const p of parts) rest[p.name] = p;
    for (const c of keysOf(parents)) {
        if (!rest[c] || !rest[parents[c]]) throw new Error(`Bone "${c}" → "${parents[c]}" names a missing part`);
    }
    const order = [root];
    let guard = 0;
    while (order.length < parts.length && guard++ < parts.length + 1) {
        for (const c of keysOf(parents)) {
            if (order.indexOf(c) < 0 && order.indexOf(parents[c]) >= 0) order.push(c);
        }
    }
    const missing = parts.map(p => p.name).filter(n => order.indexOf(n) < 0);
    if (missing.length) throw new Error(`Parts not connected to root "${root}": ${missing.join(", ")}`);

    const joints: { [c: string]: Joint } = {};
    for (const c of keysOf(parents)) {
        const P = rest[parents[c]], C = rest[c];
        const off = rotVec(C.x - P.x, C.y - P.y, -P.rotation);
        joints[c] = {
            parent: parents[c],
            offset: off,
            restLocal: wrapPi(C.rotation - P.rotation),
            offSprite: costs[c]?.[0] ?? 0,
            motion: costs[c]?.[1] ?? 0,
        };
    }

    const kids: { [p: string]: string[] } = {};
    for (const c of keysOf(parents)) (kids[parents[c]] = kids[parents[c]] || []).push(c);
    const ikChains: { [end: string]: [string, string, string] } = {};
    for (const leaf of parts.map(p => p.name)) {
        if (kids[leaf] || leaf === root) continue;
        const ch = [leaf];
        while (parents[ch[ch.length - 1]] && parents[ch[ch.length - 1]] !== root && ch.length < 3) {
            ch.push(parents[ch[ch.length - 1]]);
        }
        if (ch.length === 3) ikChains[leaf] = [ch[2], ch[1], ch[0]];
    }
    return { root, order, rest, joints, ikChains };
}

/** Indented bone tree for tool output, flagging doubtful attachments. */
export function describeRig(rig: Rig): string {
    // Children in the template's own order, so the text is stable whatever order the tree was found in
    const pos = keysOf(rig.rest);
    const kids: { [p: string]: string[] } = {};
    for (const c of keysOf(rig.joints)) (kids[rig.joints[c].parent] = kids[rig.joints[c].parent] || []).push(c);
    for (const p of keysOf(kids)) kids[p].sort((a, b) => pos.indexOf(a) - pos.indexOf(b));
    const lines: string[] = [];
    const walk = (n: string, d: number) => {
        const j = rig.joints[n];
        let flag = "";
        if (j && j.offSprite > 8) flag = "  <- pivot is off the parent's art: check";
        else if (j && j.motion > 3) flag = "  (joint drifts in the existing animation)";
        lines.push("  ".repeat(d) + n + (j ? "" : " [root]") + flag);
        for (const k of kids[n] ?? []) walk(k, d + 1);
    };
    walk(rig.root, 0);
    return lines.join("\n");
}

// ─── Forward / inverse kinematics ────────────────────────────────────────────

export type WorldPose = { [name: string]: [number, number, number] }; // x, y, world rotation

/**
 * local: absolute local angle (rad) per non-root part. `over`: world poses that replace a
 * part's FK pose (a detached part); its children then follow it.
 */
export function fk(rig: Rig, rootX: number, rootY: number, rootRot: number, local: { [n: string]: number }, over: WorldPose = {}): WorldPose {
    const out: WorldPose = { [rig.root]: [rootX, rootY, rootRot] };
    for (let i = 1; i < rig.order.length; i++) {
        const p = rig.order[i];
        if (over[p]) { out[p] = over[p]; continue; }
        const j = rig.joints[p];
        const [px, py, pr] = out[j.parent];
        const [ox, oy] = rotVec(j.offset[0], j.offset[1], pr);
        out[p] = [px + ox, py + oy, pr + local[p]];
    }
    return out;
}

/**
 * Two-bone IK: rotates upper+lower so the end part's pivot reaches `target`.
 * `bend` (+1/-1) = side of the middle joint as the sign of cross(hip→target, hip→knee) in the
 * chain parent's frame; 0 = keep the side closest to `hint` (the FK world angles).
 * Returns world rotations for upper and lower, and how far the target was out of reach.
 */
export function solve2Bone(rig: Rig, chain: [string, string, string], pose: WorldPose, target: Vec2, bend: number, hint: Vec2): { upper: number; lower: number; miss: number } {
    const [up, lo, end] = chain;
    const [hx, hy] = pose[up];
    const o1 = rig.joints[lo].offset, o2 = rig.joints[end].offset;
    const L1 = Math.hypot(o1[0], o1[1]), L2 = Math.hypot(o2[0], o2[1]);
    const a1 = Math.atan2(o1[1], o1[0]), a2 = Math.atan2(o2[1], o2[0]);
    const [tx, ty] = target;
    const dRaw = Math.hypot(tx - hx, ty - hy);
    const d = Math.min(Math.max(dRaw, Math.abs(L1 - L2) + 1e-9), L1 + L2 - 1e-9);
    const miss = Math.abs(dRaw - d);
    const base = Math.atan2(ty - hy, tx - hx);
    const alpha = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
    const parentRot = pose[rig.joints[up].parent][2];
    let best: { score: number; u: number; l: number } | null = null;
    for (const s of [1, -1]) {
        const phi1 = base + s * alpha;
        const kx = hx + L1 * Math.cos(phi1), ky = hy + L1 * Math.sin(phi1);
        const ex = hx + d * Math.cos(base), ey = hy + d * Math.sin(base);
        const phi2 = Math.atan2(ey - ky, ex - kx);
        const u = phi1 - a1, l = phi2 - a2;
        const v1 = rotVec(tx - hx, ty - hy, -parentRot);
        const v2 = rotVec(kx - hx, ky - hy, -parentRot);
        const side = v1[0] * v2[1] - v1[1] * v2[0] > 0 ? 1 : -1;
        const score = bend ? (side === bend ? 0 : 1) : Math.abs(wrapPi(u - hint[0])) + Math.abs(wrapPi(l - hint[1]));
        if (!best || score < best.score) best = { score, u, l };
    }
    return { upper: best!.u, lower: best!.l, miss };
}

// ─── Animation spec ──────────────────────────────────────────────────────────

export type Easing = "linear" | "easeIn" | "easeOut" | "easeInOut" | "none";
const EASE: { [k: string]: (t: number) => number } = {
    linear: t => t,
    easeIn: t => t * t,
    easeOut: t => 1 - (1 - t) * (1 - t),
    easeInOut: t => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
    none: t => (t >= 1 ? 1 : 0),
};

export type IkTarget = "rest" | "hold" | Vec2;

export interface SpecKey {
    f: number;
    ease?: Easing;
    reset?: boolean;
    /** [dx, dy, rotationDeg] relative to rest; rotation is cumulative (a backflip ends at -360). */
    root?: number[];
    /** Part → angle delta from rest in degrees, local to its parent. */
    j?: { [part: string]: number };
    /** End part of an IK chain → target. */
    ik?: { [end: string]: IkTarget };
    /**
     * Part → [x, y, rotationDeg]: detach the part and put its pivot here (template space),
     * rotated rotationDeg from its rest angle (cumulative: 720 = two spins). Between two keys
     * that both place it, it moves freely; its children follow it.
     */
    place?: { [part: string]: number[] };
}

export interface AnimSpec {
    frames: number;
    loop?: boolean;
    /** Point (template space, rest pose) the root rotates around, e.g. the hips. */
    rootPivot?: Vec2;
    /** IK chain end → +1/-1 bend side. */
    bend?: { [end: string]: number };
    keys: SpecKey[];
}

/** Validates a spec (object or JSON string) against a rig. Throws with a message an AI can act on. */
export function parseSpec(input: string | object, rig: Rig): AnimSpec {
    let s: any = input;
    if (typeof input === "string") {
        try { s = JSON.parse(input); } catch (e: any) { throw new Error(`spec is not valid JSON: ${e?.message ?? e}`); }
    }
    if (!s || typeof s !== "object") throw new Error("spec must be an object");
    const frames = Math.round(Number(s.frames));
    if (!(frames >= 2)) throw new Error("spec.frames must be a number >= 2");
    if (!Array.isArray(s.keys) || !s.keys.length) throw new Error("spec.keys must be a non-empty array");
    const parts = rig.order;
    const chains = keysOf(rig.ikChains);
    const unknownParts: string[] = [], unknownIk: string[] = [];
    const keys: SpecKey[] = s.keys.map((k: any, i: number) => {
        if (typeof k?.f !== "number") throw new Error(`keys[${i}].f must be a frame number`);
        if (k.ease !== undefined && !EASE[k.ease]) throw new Error(`keys[${i}].ease "${k.ease}" — use linear, easeIn, easeOut, easeInOut or none`);
        if (k.root !== undefined && (!Array.isArray(k.root) || k.root.length !== 3 || k.root.some((v: any) => typeof v !== "number"))) {
            throw new Error(`keys[${i}].root must be [dx, dy, rotationDeg]`);
        }
        for (const p of keysOf(k.j ?? {})) {
            if (parts.indexOf(p) < 0) unknownParts.push(p);
            else if (typeof k.j[p] !== "number") throw new Error(`keys[${i}].j.${p} must be a number (degrees)`);
        }
        for (const p of keysOf(k.place ?? {})) {
            if (p === rig.root) throw new Error(`keys[${i}].place: move the root (${p}) with "root", not "place"`);
            if (parts.indexOf(p) < 0) unknownParts.push(p);
            const v = k.place[p];
            if (!Array.isArray(v) || v.length !== 3 || v.some((x: any) => typeof x !== "number")) {
                throw new Error(`keys[${i}].place.${p} must be [x, y, rotationDeg]`);
            }
        }
        for (const e of keysOf(k.ik ?? {})) {
            if (chains.indexOf(e) < 0) unknownIk.push(e);
            const t = k.ik[e];
            const ok = t === "rest" || t === "hold" || (Array.isArray(t) && t.length === 2 && typeof t[0] === "number" && typeof t[1] === "number");
            if (!ok) throw new Error(`keys[${i}].ik.${e} must be "rest", "hold" or [x, y]`);
        }
        return { f: Math.round(k.f), ease: k.ease, reset: !!k.reset, root: k.root, j: k.j, ik: k.ik, place: k.place };
    }).sort((a: SpecKey, b: SpecKey) => a.f - b.f);
    if (unknownParts.length) throw new Error(`Unknown parts in j/place: ${uniq(unknownParts).join(", ")}. Parts: ${parts.join(", ")}`);
    if (unknownIk.length) throw new Error(`Not IK chain ends: ${uniq(unknownIk).join(", ")}. IK chains: ${chains.join(", ") || "(none)"}`);
    if (keys[0].f !== 0) throw new Error("The first key must be at f: 0");
    const limit = s.loop ? frames : frames - 1;
    if (keys[keys.length - 1].f > limit) {
        throw new Error(`Key f=${keys[keys.length - 1].f} is past ${limit}. With loop: true a key at f=frames is the wrap target (frame 0's pose) and isn't written, so the loop has no duplicate frame.`);
    }
    for (let i = 1; i < keys.length; i++) if (keys[i].f === keys[i - 1].f) throw new Error(`Two keys at f=${keys[i].f}`);
    const bend: { [e: string]: number } = {};
    for (const e of keysOf(s.bend ?? {})) {
        if (chains.indexOf(e) < 0) throw new Error(`bend names "${e}", which is not an IK chain end. IK chains: ${chains.join(", ")}`);
        bend[e] = s.bend[e] > 0 ? 1 : -1;
    }
    let rootPivot: Vec2 | undefined;
    if (s.rootPivot === undefined && s.root_pivot !== undefined) s.rootPivot = s.root_pivot;
    if (s.rootPivot !== undefined) {
        if (!Array.isArray(s.rootPivot) || s.rootPivot.length !== 2) throw new Error("rootPivot must be [x, y]");
        rootPivot = [Number(s.rootPivot[0]), Number(s.rootPivot[1])];
    }
    return { frames, loop: !!s.loop, rootPivot, bend, keys };
}

function uniq(a: string[]): string[] {
    return a.filter((v, i) => a.indexOf(v) === i);
}

export interface BakeResult {
    /** Per part, one world pose per frame (0..frames-1). */
    frames: { [name: string]: Pose[] };
    /** Per part, the frames where it is (partly) detached from its parent by "place". */
    detached: { [name: string]: boolean[] };
    warnings: string[];
}

/** Tweens joint angles, runs FK (+ IK where pinned) on every frame. */
export function bake(rig: Rig, spec: AnimSpec): BakeResult {
    const n = spec.frames;
    const parts = rig.order;
    const nonRoot = parts.slice(1);
    const restLocal: { [p: string]: number } = {};
    for (const p of nonRoot) restLocal[p] = rig.joints[p].restLocal;
    const R0 = rig.rest[rig.root];
    const restPose = fk(rig, R0.x, R0.y, R0.rotation, restLocal);
    const [rpx, rpy] = spec.rootPivot ?? [R0.x, R0.y];
    const warnings: string[] = [];

    type Resolved = { f: number; ease: Easing; j: { [p: string]: number }; root: number[]; targets: { [e: string]: Vec2 }; place: { [p: string]: number[] } };
    const resolved: Resolved[] = [];
    let held: { [p: string]: number } = {};
    for (const p of nonRoot) held[p] = 0;
    let rootHeld = [0, 0, 0];

    const rootTf = (dx: number, dy: number, deg: number): [number, number, number] => {
        const th = (deg * Math.PI) / 180;
        const [bx, by] = rotVec(R0.x - rpx, R0.y - rpy, th);
        return [rpx + dx + bx, rpy + dy + by, R0.rotation + th];
    };
    const localFrom = (jd: { [p: string]: number }) => {
        const l: { [p: string]: number } = {};
        for (const p of nonRoot) l[p] = restLocal[p] + (jd[p] * Math.PI) / 180;
        return l;
    };

    for (const k of spec.keys) {
        if (k.reset) {
            held = {};
            for (const p of nonRoot) held[p] = 0;
            rootHeld = [0, 0, 0];
        }
        for (const p of keysOf(k.j ?? {})) {
            if (p === rig.root) rootHeld = [rootHeld[0], rootHeld[1], k.j![p]];
            else held[p] = k.j![p];
        }
        if (k.root) rootHeld = k.root.slice();
        const r: Resolved = { f: k.f, ease: k.ease ?? "linear", j: { ...held }, root: rootHeld.slice(), targets: {}, place: k.place ?? {} };
        for (const e of keysOf(k.ik ?? {})) {
            const t = k.ik![e];
            if (t === "rest") r.targets[e] = [restPose[e][0], restPose[e][1]];
            else if (t === "hold") {
                const [x, y, rr] = rootTf(r.root[0], r.root[1], r.root[2]);
                const pz = fk(rig, x, y, rr, localFrom(r.j));
                r.targets[e] = [pz[e][0], pz[e][1]];
            } else r.targets[e] = [t[0], t[1]];
        }
        resolved.push(r);
    }

    const out: { [p: string]: Pose[] } = {};
    const detached: { [p: string]: boolean[] } = {};
    for (const p of parts) { out[p] = []; detached[p] = []; }
    const placed = parts.filter(p => resolved.some(k => k.place[p]));
    let maxMiss = 0, missAt = "";
    for (let f = 0; f < n; f++) {
        let i = 0;
        for (let q = 0; q < resolved.length; q++) if (resolved[q].f <= f) i = q;
        const A = resolved[i];
        const B = resolved[i + 1] ?? A;
        const span = B.f - A.f;
        const t = span === 0 ? 0 : EASE[A.ease]((f - A.f) / span);
        const rootV = [0, 1, 2].map(q => A.root[q] + (B.root[q] - A.root[q]) * t);
        const jd: { [p: string]: number } = {};
        for (const p of nonRoot) jd[p] = A.j[p] + (B.j[p] - A.j[p]) * t;
        const [rx, ry, rr] = rootTf(rootV[0], rootV[1], rootV[2]);
        const local = localFrom(jd);
        // Detached parts: same blending rules as IK pins (placed at both ends: move freely;
        // placed at one end only: blend out of / into the placement across the segment).
        const over: WorldPose = {};
        const turn = TAU * Math.round((rr - R0.rotation) / TAU);
        const placeAt = (v: number[], p: string): [number, number, number] => [v[0], v[1], restPose[p][2] + (v[2] * Math.PI) / 180 + turn];
        for (const p of placed) {
            const pa = A.place[p], pb = B.place[p];
            let target: [number, number, number] | null = null, w = 0;
            if (pa && (pb || f === A.f)) {
                const a = placeAt(pa, p), b = placeAt(pb ?? pa, p);
                target = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
                w = 1;
            } else if (pa) { target = placeAt(pa, p); w = 1 - t; }
            else if (pb) { target = placeAt(pb, p); w = t; }
            if (!target || w <= 0) continue;
            const cur = fk(rig, rx, ry, rr, local, over)[p];
            over[p] = w === 1 ? target : [cur[0] + (target[0] - cur[0]) * w, cur[1] + (target[1] - cur[1]) * w, cur[2] + wrapPi(target[2] - cur[2]) * w];
            detached[p][f] = true;
        }
        let pose = fk(rig, rx, ry, rr, local, over);
        for (const e of keysOf(rig.ikChains)) {
            const ta = A.targets[e], tb = B.targets[e];
            if (!ta && !tb) continue;
            // Pinned at both ends: follow the interpolated target. Pinning only at the start
            // or only at the end of a segment: blend out of / into the pin across the segment,
            // so a foot leaving or touching the ground doesn't snap the leg.
            let target: Vec2, w: number;
            if (ta && (tb || f === A.f)) {
                const to = tb ?? ta;
                target = [ta[0] + (to[0] - ta[0]) * t, ta[1] + (to[1] - ta[1]) * t];
                w = 1;
            } else if (ta) {
                target = ta;
                w = 1 - t;
            } else {
                target = tb!;
                w = t;
            }
            if (w <= 0) continue;
            const [up, lo, end] = rig.ikChains[e];
            const sol = solve2Bone(rig, rig.ikChains[e], pose, target, spec.bend?.[e] ?? 0, [pose[up][2], pose[lo][2]]);
            const u = pose[up][2] + wrapPi(sol.upper - pose[up][2]);
            const l = pose[lo][2] + wrapPi(sol.lower - pose[lo][2]);
            const parRot = pose[rig.joints[up].parent][2];
            // While pinned, the end part's j is a delta from its REST WORLD angle (0 = foot flat),
            // kept on the same turn as the root so flips land without a 360° spin.
            let endWorld = restPose[end][2] + (jd[end] * Math.PI) / 180;
            endWorld += TAU * Math.round((rr - R0.rotation) / TAU);
            const ik = { [up]: u - parRot, [lo]: l - u, [end]: endWorld - l };
            for (const q of [up, lo, end]) local[q] += w * wrapPi(ik[q] - local[q]);
            pose = fk(rig, rx, ry, rr, local, over);
            if (w === 1 && sol.miss > maxMiss) { maxMiss = sol.miss; missAt = `frame ${f} (${e})`; }
        }
        for (const p of parts) out[p].push({ x: pose[p][0], y: pose[p][1], rotation: pose[p][2] });
    }
    // Stay on the same angle "turn" as the rest pose (avoids 2π re-bases in the timeline).
    for (const p of parts) {
        const k = Math.round((rig.rest[p].rotation - out[p][0].rotation) / TAU);
        if (k) for (const fr of out[p]) fr.rotation += TAU * k;
    }
    if (maxMiss > 0.5) {
        warnings.push(`IK target out of reach by ${maxMiss.toFixed(1)}px at ${missAt}: the limb can't reach it (the end floats). Lower the root (bigger dy) or move the target closer.`);
    }
    for (const p of parts) for (let f = 0; f < n; f++) detached[p][f] = !!detached[p][f];
    return { frames: out, detached, warnings };
}

// ─── Checking ────────────────────────────────────────────────────────────────

export interface CheckReport {
    frames: number;
    maxDriftPx: number;
    worst: { frame: number; part: string } | null;
    framesOverTol: number;
    spikes: number;
    worstSpike: { frame: number; part: string; deg: number } | null;
    loopSeam: number | null;
    pass: boolean;
}

/** Joint detachment on every frame, rotation spikes, and (with loop) the seam step. */
/** `detached`: per part, frames where its joint is deliberately open (bake's "place"); not counted. */
export function check(rig: Rig, frames: { [name: string]: Pose[] }, opts: { tol?: number; spikeDeg?: number; loop?: boolean; detached?: { [name: string]: boolean[] } } = {}): CheckReport {
    const tol = opts.tol ?? 0.5, spikeDeg = opts.spikeDeg ?? 25;
    const n = frames[rig.root].length;
    let maxDrift = 0, worst: CheckReport["worst"] = null, over = 0;
    for (let f = 0; f < n; f++) {
        let fw = 0;
        for (const c of keysOf(rig.joints)) {
            if (opts.detached?.[c]?.[f]) continue;
            const j = rig.joints[c];
            const P = frames[j.parent][f], C = frames[c][f];
            const [ox, oy] = rotVec(j.offset[0], j.offset[1], P.rotation);
            const e = Math.hypot(C.x - P.x - ox, C.y - P.y - oy);
            if (e > fw) fw = e;
            if (e > maxDrift) { maxDrift = e; worst = { frame: f, part: c }; }
        }
        if (fw > tol) over++;
    }
    let spikes = 0, worstSpike: CheckReport["worstSpike"] = null;
    for (const p of keysOf(frames)) {
        for (let f = 1; f < n; f++) {
            const d = (wrapPi(frames[p][f].rotation - frames[p][f - 1].rotation) * 180) / Math.PI;
            if (Math.abs(d) > spikeDeg) {
                spikes++;
                if (!worstSpike || Math.abs(d) > Math.abs(worstSpike.deg)) worstSpike = { frame: f, part: p, deg: Math.round(d) };
            }
        }
    }
    let loopSeam: number | null = null;
    if (opts.loop) {
        const step = (a: Pose, b: Pose) => Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.abs((wrapPi(a.rotation - b.rotation) * 180) / Math.PI));
        let seam = 0, interior = 0;
        for (const p of keysOf(frames)) {
            seam = Math.max(seam, step(frames[p][n - 1], frames[p][0]));
            for (let f = 1; f < n; f++) interior = Math.max(interior, step(frames[p][f - 1], frames[p][f]));
        }
        loopSeam = Math.max(0, seam - interior);
    }
    return {
        frames: n,
        maxDriftPx: round(maxDrift, 2),
        worst: maxDrift > 0.01 ? worst : null,
        framesOverTol: over,
        spikes,
        worstSpike,
        loopSeam: loopSeam === null ? null : round(loopSeam, 2),
        pass: maxDrift <= tol && (loopSeam === null || loopSeam <= 0.5),
    };
}

function round(v: number, d: number): number {
    const m = Math.pow(10, d);
    return Math.round(v * m) / m;
}

// ─── Keyframe fitting ────────────────────────────────────────────────────────

export interface FitKey { f: number; ease: Easing; }

const FIT_EASINGS: Easing[] = ["linear", "easeInOut", "easeOut", "easeIn"];
const MAX_SPAN = 120;

/** Shortest signed angle from a to b, as the editor's tween computes it. */
function shortestArc(a: number, b: number): number {
    const norm = (r: number) => ((r % TAU) + TAU) % TAU;
    let d = norm(b) - norm(a);
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
}

/** How far the part's art strays at worst if the editor tweens a→b instead of playing `track`. */
function segmentError(track: Pose[], a: number, b: number, ease: Easing, reach: number): number {
    const A = track[a], B = track[b];
    const d = shortestArc(A.rotation, B.rotation);
    let worst = 0;
    for (let f = a + 1; f < b; f++) {
        const t = EASE[ease]((f - a) / (b - a));
        const x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t, r = A.rotation + d * t;
        const P = track[f];
        // pivot offset + how far the art's furthest point swings from a rotation error
        const e = Math.hypot(x - P.x, y - P.y) + 2 * reach * Math.abs(Math.sin(wrapPi(r - P.rotation) / 2));
        if (e > worst) worst = e;
    }
    return worst;
}

/**
 * The fewest keyframes for one part such that the editor's own tween between them (with one of
 * its easings per segment) stays within `tol` px of the baked motion everywhere on the part's art.
 * `reach`: distance from the part's pivot to the furthest point of its art. `must`: frames that
 * get a key regardless. Always keys the first and last frame.
 */
export function fitKeys(track: Pose[], tol: number, reach: number, must: number[] = []): FitKey[] {
    const n = track.length;
    if (tol <= 0 || n < 3) return track.map((_, f) => ({ f, ease: "linear" as Easing }));
    const forced: { [f: number]: boolean } = {};
    for (const f of must) if (f > 0 && f < n - 1) forced[f] = true;
    const keys: FitKey[] = [];
    let a = 0;
    while (a < n - 1) {
        // The longest segment (up to MAX_SPAN) that one easing reproduces within tol. Searched
        // from the far end: a partial eased curve can fit nothing while the whole one fits exactly.
        let end = Math.min(n - 1, a + MAX_SPAN);
        for (let f = a + 1; f < end; f++) if (forced[f]) { end = f; break; }
        let best: FitKey = { f: a + 1, ease: "linear" };
        for (let b = end; b > a + 1; b--) {
            const ease = FIT_EASINGS.filter(e => segmentError(track, a, b, e, reach) <= tol)[0];
            if (ease) { best = { f: b, ease }; break; }
        }
        keys.push({ f: a, ease: best.ease });
        a = best.f;
    }
    keys.push({ f: n - 1, ease: "linear" });
    return keys;
}

/** Distance from a part's pivot to the furthest corner of its art (0 if unknown). */
export function partReach(p: PartRest): number {
    if (!p.rect) return 0;
    const [x0, y0, x1, y1] = p.rect;
    let r = 0;
    for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
        r = Math.max(r, Math.hypot((cx - p.pivotX) * (p.scaleX || 1), (cy - p.pivotY) * (p.scaleY || 1)));
    }
    return r;
}
