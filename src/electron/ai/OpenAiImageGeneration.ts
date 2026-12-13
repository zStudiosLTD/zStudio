import { notify } from "../UserNotices";
import OpenAI from "openai";
import fs from "fs";
import * as path from "path";
import * as os from "os";
import { app, dialog } from "electron";
import { DebugUtils } from "../../DebugUtils";

import { ManagedPolicy } from "../ManagedPolicy";

export class OpenAiImageGeneration {
    static async generateImage(prompt: string, width: number, height: number, transparentBackground: boolean, apiKey: string): Promise<string> {
        if (!ManagedPolicy.cloudAllowed()) throw new Error(ManagedPolicy.DISABLED_MESSAGE);

        const openai = new OpenAI({
            apiKey: apiKey!,
        });

        let size: "1024x1024" | "1536x1024" | "1024x1536";
        if (width === 1024 && height === 1024) {
            size = "1024x1024";
        } else if (width === 1536 && height === 1024) {
            size = "1536x1024";
        } else if (width === 1024 && height === 1536) {
            size = "1024x1536";
        } else {
            size = "1024x1024"; // default
        }

        try {
            DebugUtils.log("Sending request...");

            const result = await openai.images.generate({
                model: "gpt-image-1",
                prompt,
                size,
                background: transparentBackground ? "transparent" : undefined,
            });

            DebugUtils.log("Received response");
            if (!result.data || !result.data[0] || !result.data[0].b64_json) {
                notify({ type: "error", title: "Image Generation Failed", message: "No image data was returned from OpenAI. Please try again." });
                throw new Error("Failed to generate image: no base64 data returned");

            }
            const image_base64 = result.data[0].b64_json;
            const image_bytes = Buffer.from(image_base64, "base64");

            const tempDir = os.tmpdir();
            const filePath = path.join(tempDir, "tempFile" + Date.now() + ".png");
            fs.writeFileSync(filePath, image_bytes);
            return filePath;

        } catch (err: any) {
            console.error("OpenAI error:");
            console.error(err.status);
            console.error(err.message);
            console.error(err.response?.data);
            notify({ type: "error", title: "OpenAI API Error", message: err.message });
        }
        return "";



    }
}