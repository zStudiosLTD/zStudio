import { app } from "electron";
import { FileUtils } from "./FileUtils";
const fs = require("fs");
import * as path from "path";
import { DebugUtils } from "../DebugUtils";

export class PastFiles {
    static files: string[] = [];

    static async getPastScenes(): Promise<void> {
        return new Promise<void>(async (resolve) => {
            // Load past scenes and store them on the static `files` array.
            const maxAttempts = 3;
            const timeoutMs = 3000; // 5 seconds per attempt
            let attempts = 0;

            while (attempts < maxAttempts) {
                let timer: ReturnType<typeof setTimeout> | undefined;
                try {
                    const data: any = await Promise.race([
                        FileUtils.loadPastScenes(),
                        new Promise<never>((_, reject) => {
                            timer = setTimeout(() => reject(new Error('Timeout')), timeoutMs);
                        })
                    ]);
                    this.files = Array.isArray(data) ? data : [];
                    resolve();
                    return;
                } catch (err) {
                    attempts++;
                    if (attempts >= maxAttempts) {
                        this.files = [];
                        resolve();
                        return;
                    }
                } finally {
                    clearTimeout(timer);
                }
            }
        });

    }
    static async add(file: string) {
        const data: any = await FileUtils.loadPastScenes();
        //DebugUtils.log("pastScenesLoaded",data);
        if (data) {
            this.files = data;
            
            // Remove the file if it already exists (we'll re-add it to the end)
            const existingIndex = this.files.indexOf(file);
            if (existingIndex !== -1) {
                this.files.splice(existingIndex, 1);
            }
            
            this.files.push(file);
            if (this.files.length > 5) {
                this.files.shift();
            }
            //go over past scenes and remove any that no longer exist on disk, or are not valid scenes
            this.files = this.files.filter((f) => {
                try {
                    return fs.existsSync(f) && FileUtils.isValidSceneFile(f);
                } catch (_) {
                    return false;
                }
            });
            await FileUtils.savePastScenes(this.files);
        }
    }
    /** Takes a scene off the recent list. The scene file itself is left alone. */
    static async remove(file: string) {
        const data: any = await FileUtils.loadPastScenes();
        this.files = (Array.isArray(data) ? data : []).filter((f: string) => f !== file);
        await FileUtils.savePastScenes(this.files);
    }
    static getFiles() {
        return this.files;
    }


    static retrievePastSceneThumbnails(): { pastScenes: string[], thumbnails: string[] } {
        const userData = app.getPath('userData');
        const thumbsDir = path.join(userData, 'images', 'thumbnails');
        let pastScenes = PastFiles.getFiles();
        let thumbnails: string[] = [];

        if (fs.existsSync(thumbsDir)) {
            // Build the set of expected thumbnail filenames for current past scenes
            const validFilenames = new Set<string>();
            for (let i = 0; i < pastScenes.length; i++) {
                let pastScene = pastScenes[i];
                pastScene = pastScene!.replace(".json", "");
                while (pastScene!.indexOf(path.sep) !== -1) {
                    pastScene = pastScene!.replace(path.sep, ">");
                }
                validFilenames.add(pastScene + '.png');
            }

            // Delete any thumbnail that no longer has a matching past scene
            try {
                const existing = fs.readdirSync(thumbsDir) as string[];
                for (const file of existing) {
                    if (file.endsWith('.png') && !validFilenames.has(file)) {
                        try {
                            fs.unlinkSync(path.join(thumbsDir, file));
                        } catch (_) { /* ignore individual delete errors */ }
                    }
                }
            } catch (_) { /* ignore readdir errors */ }

            // Now collect the thumbnails for current past scenes
            for (let i = 0; i < pastScenes.length; i++) {
                let pastScene = pastScenes[i];
                pastScene = pastScene!.replace(".json", "");
                while (pastScene!.indexOf(path.sep) !== -1) {
                    pastScene = pastScene!.replace(path.sep, ">");
                }
                const myFile = thumbsDir + path.sep + pastScene + '.png';
                if (fs.existsSync(myFile)) {
                    thumbnails.push(myFile);
                } else {
                    thumbnails.push("");
                }
            }
        }

        return { pastScenes, thumbnails };
    }

    static savePastSceneThumbnail(placementsFile: string, previewImgBase64: string) {
        const userData = app.getPath('userData');
        const thumbsDir = path.join(userData, 'images', 'thumbnails');

        // Make sure the folder exists
        if (!fs.existsSync(thumbsDir)) {
            fs.mkdirSync(thumbsDir, { recursive: true });
        }

        placementsFile = placementsFile!.replace(".json", "");

        while (placementsFile!.indexOf(path.sep) !== -1) {
            placementsFile = placementsFile!.replace(path.sep, ">");
        }

        const myFile = thumbsDir + path.sep + placementsFile + '.png';
        const base64Data = previewImgBase64.replace(/^data:image\/png;base64,/, "");
        const buffer = Buffer.from(base64Data, "base64");
        fs.writeFileSync(myFile, buffer);
        DebugUtils.log("Preview image saved at:", myFile);
    }

}