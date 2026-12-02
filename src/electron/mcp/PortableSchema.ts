// Strips JSON-Schema features that strict function-calling APIs reject (Gemini in
// particular): `$schema`, `exclusiveMinimum/Maximum`, and `anyOf` nullable unions.
// Everything else the tools use (type, properties, required, enum, items, default,
// description, minimum/maximum) is the widely supported subset.
export function toPortableSchema(node: any): any {
    if (Array.isArray(node)) return node.map(toPortableSchema);
    if (!node || typeof node !== "object") return node;
    const out: any = {};
    for (const [k, v] of Object.entries(node)) {
        if (k === "$schema" || k === "additionalProperties") continue;
        if (k === "exclusiveMinimum" && typeof v === "number") { out.minimum = v + (node.type === "integer" ? 1 : 0); continue; }
        if (k === "exclusiveMaximum" && typeof v === "number") { out.maximum = v - (node.type === "integer" ? 1 : 0); continue; }
        if (k === "anyOf" && Array.isArray(v)) {
            // { anyOf: [X, { type: "null" }] } → X
            const nonNull = v.filter((x: any) => x?.type !== "null");
            if (nonNull.length === 1) { Object.assign(out, toPortableSchema(nonNull[0])); continue; }
        }
        out[k] = toPortableSchema(v);
    }
    return out;
}
